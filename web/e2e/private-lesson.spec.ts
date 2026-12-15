import { test, expect, type Page, type BrowserContext } from '@playwright/test'

// meeting.private-lesson against a running server, with one teacher and two students:
// BASE_URL=<origin> TEST_TEACHER=<username> TEST_STUDENTS=<a>,<b> TEST_PASSWORD=<password> npx playwright test e2e/private-lesson.spec.ts
// Optional: PRIVATE_LESSON_HOST_RULES="MAP 10.0.2.2 127.0.0.1" for an emulator-reachable verification origin,
// PRIVATE_LESSON_SCREENSHOTS=<dir> to save phone/tablet/desktop screenshots, PLAYWRIGHT_CHROMIUM_PATH=<chrome> for an installed browser.
const password = process.env.TEST_PASSWORD || 'test123'
const teacherName = process.env.TEST_TEACHER || 'teacher1'
const [studentA, studentB] = (process.env.TEST_STUDENTS || 'student1,student2').split(',')
const screenshots = process.env.PRIVATE_LESSON_SCREENSHOTS
const hostRules = process.env.PRIVATE_LESSON_HOST_RULES
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH
if (hostRules || chromiumPath) test.use({ launchOptions: { executablePath: chromiumPath || undefined, args: [
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required',
  '--ignore-certificate-errors', ...(hostRules ? [`--host-rules=${hostRules}`] : []),
] } })

async function login(page: Page, username: string) {
  await page.goto('/login')
  await page.getByLabel('아이디', { exact: true }).fill(username)
  await page.getByLabel('비밀번호', { exact: true }).fill(password)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await expect(page.locator('main.teacher-home, main.student-home')).toBeVisible()
}
/** Browser-side fetch: host rules apply to the page, not to Playwright's Node request client. */
async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method, path, body }) => {
    const response = await fetch(`/api/v1${path}`, { method, credentials: 'include',
      headers: { 'content-type': 'application/json', 'X-ThinkMeet-Platform': 'web', 'X-ThinkMeet-Contract-Revision': '18' },
      body: body === undefined ? undefined : JSON.stringify(body) })
    return { status: response.status, body: await response.json().catch(() => null) }
  }, { method, path, body })
}
/** Every RTCPeerConnection, so the test can read what media this page actually receives. */
async function trackPeers(context: BrowserContext) {
  await context.addInitScript(() => {
    const Native = window.RTCPeerConnection
    const peers: RTCPeerConnection[] = []
    ;(window as any).__peers = peers
    window.RTCPeerConnection = class extends Native { constructor(...args: any[]) { super(...args); peers.push(this) } } as any
  })
}
/** Remote audio tracks whose packets keep arriving (audio has no adaptive-stream pause, unlike hidden video). */
async function flowingAudio(page: Page) {
  const read = () => page.evaluate(async () => {
    const totals: Record<string, number> = {}
    for (const peer of (window as any).__peers as RTCPeerConnection[]) {
      if (peer.connectionState === 'closed') continue
      for (const stat of (await peer.getStats()).values()) if (stat.type === 'inbound-rtp' && stat.kind === 'audio') totals[`${stat.trackIdentifier}:${stat.ssrc}`] = stat.packetsReceived
    }
    return totals
  })
  const before = await read()
  await page.waitForTimeout(2500)
  const after = await read()
  return Object.keys(after).filter(key => after[key] > (before[key] ?? 0)).length
}
async function capture(page: Page, name: string, sizes: Array<[string, number, number]>) {
  if (!screenshots) return
  for (const [label, width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${screenshots}/${name}-${label}.png` })
  }
  await page.setViewportSize({ width: 1280, height: 800 })
}
const phone: [string, number, number] = ['phone', 390, 844]
const tablet: [string, number, number] = ['tablet', 834, 1194]
const desktop: [string, number, number] = ['desktop', 1280, 800]

// 목업 3단계: 수업방 화면에서 하단 통화 바·더보기·설정·모드 버튼·1:1 수업 버튼을 뺐습니다. 이 테스트는 예전 화면 조작에 묶여 있어 새 화면 기준으로 다시 써야 합니다(e2e/room.spec.ts가 새 흐름을 다룹니다).
test.fixme('a teacher teaches one student while the others wait without receiving the lesson', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const options = { baseURL, ignoreHTTPSErrors: true, permissions: ['camera', 'microphone'], viewport: { width: 1280, height: 800 } }
  const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext(options)))
  for (const context of contexts) await trackPeers(context)
  await contexts[0].addInitScript(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
      const context = canvas.getContext('2d')!
      let frame = 0
      setInterval(() => { context.fillStyle = frame++ % 2 ? '#295ca3' : '#92baff'; context.fillRect(0, 0, 640, 360) }, 100)
      return canvas.captureStream(15)
    }
  })
  const [teacher, amy, ben] = await Promise.all(contexts.map(context => context.newPage()))
  const errors: string[] = []
  for (const page of [teacher, amy, ben]) page.on('pageerror', error => errors.push(error.message))
  let lessonId: string | undefined
  try {
    await login(teacher, teacherName)
    const roster = (await api(teacher, 'GET', '/students')).body as Array<{ id: string; username: string; name: string }>
    const [a, b] = [studentA, studentB].map(name => roster.find(entry => entry.username === name)!)
    const subjects = (await api(teacher, 'GET', '/subjects')).body as Array<{ id: string }>
    const created = await api(teacher, 'POST', '/lessons', { title: `1:1 수업 검증 ${Date.now()}`, description: '1:1 수업 자동 검증', subjectId: subjects[0]?.id,
      startsAt: new Date(Date.now() + 3600000).toISOString(), endsAt: new Date(Date.now() + 7200000).toISOString(), studentIds: [a.id, b.id] })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    lessonId = created.body.id as string
    await login(amy, studentA)
    await login(ben, studentB)
    await teacher.goto(`/lessons/${lessonId}/prejoin`)
    await teacher.getByRole('button', { name: '수업방 입장', exact: true }).click()
    await teacher.getByRole('dialog', { name: '화면 녹화를 진행할까요?' }).getByRole('button', { name: '녹화 없이 시작', exact: true }).click()
    await expect(teacher.locator('.call-connected')).toHaveText('연결됨')
    for (const student of [amy, ben]) {
      await student.goto(`/lessons/${lessonId}/prejoin`)
      await student.getByRole('button', { name: '입장하기', exact: true }).click()
      await expect(student.locator('.call-connected')).toHaveText('연결됨')
    }
    // Start the lesson in classroom mode and close the screen picker.
    await teacher.getByRole('button', { name: '수업방 모드', exact: true }).click()
    await teacher.getByRole('dialog', { name: '화면 공유', exact: true }).getByRole('button', { name: '취소', exact: true }).click()
    await expect.poll(() => flowingAudio(teacher), { timeout: 30_000 }).toBe(2)
    await expect.poll(() => flowingAudio(ben), { timeout: 30_000 }).toBe(2)
    await expect(amy.getByRole('button', { name: '1:1 수업', exact: true })).toHaveCount(0)

    // Teacher starts a private lesson with Amy.
    await teacher.getByRole('button', { name: '1:1 수업', exact: true }).click()
    const dialog = teacher.getByRole('dialog', { name: '1:1로 수업할 학생 선택', exact: true })
    await dialog.getByRole('button', { name: a.name, exact: true }).click()
    await capture(teacher, 'teacher-dialog', [desktop, phone])
    await dialog.getByRole('button', { name: '1:1 수업 시작', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(teacher.getByRole('button', { name: '1:1 수업', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(teacher.locator('.private-lesson-status')).toContainText(`${a.name} 학생과 1:1 수업 중`)
    await expect(amy.locator('.private-lesson-status')).toContainText('선생님과 1:1 수업 중이에요.')
    await expect(ben.getByTestId('private-lesson-waiting')).toContainText('다른 수업 중입니다')
    await expect(ben.locator('.call-controls').getByRole('button', { name: '채팅', exact: true })).toHaveCount(0)
    await expect(amy.getByTestId('private-lesson-waiting')).toHaveCount(0)

    // LiveKit: Ben receives nothing; the teacher and Amy only hear each other.
    await expect.poll(() => flowingAudio(ben), { timeout: 30_000 }).toBe(0)
    await expect.poll(() => flowingAudio(teacher), { timeout: 30_000 }).toBe(1)
    await expect.poll(() => flowingAudio(amy), { timeout: 30_000 }).toBe(1)
    await expect(teacher.locator('.video-tile').filter({ hasText: b.name })).toHaveCount(0)
    await expect(amy.locator('.video-tile').filter({ hasText: b.name })).toHaveCount(0)

    // Classroom mode works inside the private lesson; Ben's snapshot has no share or private chat.
    await teacher.locator('.teacher-stage-guide').getByRole('button').click()
    const share = teacher.getByRole('dialog', { name: '화면 공유', exact: true })
    await share.getByRole('button').filter({ hasText: '전체 화면' }).click()
    await share.getByRole('button', { name: '화면 공유하기', exact: true }).click()
    await expect(amy.locator('.share-status-bar')).toBeVisible()
    await expect(ben.locator('.share-status-bar')).toHaveCount(0)
    await teacher.locator('.call-controls').getByRole('button', { name: /채팅/ }).click()
    await expect(teacher.getByText('1:1 수업 중에는 선생님과 학생 두 사람에게만 메시지가 전달돼요.')).toBeVisible()
    await teacher.getByLabel('채팅 메시지', { exact: true }).fill('김하늘 학생만 보는 메시지')
    await teacher.getByLabel('채팅 메시지', { exact: true }).press('Enter')
    await expect(amy.getByText('김하늘 학생만 보는 메시지').first()).toBeVisible()
    await teacher.locator('.call-controls').getByRole('button', { name: /채팅/ }).click()
    const benView = (await api(ben, 'GET', `/lessons/${lessonId}/snapshot`)).body
    expect(benView.share).toBeNull()
    expect(benView.privateLesson.studentId).toBeUndefined()
    expect(benView.messages.map((message: { text: string }) => message.text)).not.toContain('김하늘 학생만 보는 메시지')
    expect((await api(amy, 'GET', `/lessons/${lessonId}/snapshot`)).body.share).not.toBeNull()

    // A waiting student who reloads joins again without media.
    await ben.reload()
    await expect(ben.getByTestId('private-lesson-waiting')).toBeVisible()
    await expect(ben.locator('.call-connected')).toHaveText('연결됨')
    await expect.poll(() => flowingAudio(ben), { timeout: 30_000 }).toBe(0)

    await capture(teacher, 'teacher-private', [desktop, tablet, phone])
    await capture(amy, 'student-private', [phone, tablet])
    await capture(ben, 'student-waiting', [phone, tablet])

    // Ending (with an open share) asks first, then everyone learns together again.
    await teacher.locator('.private-lesson-status').getByRole('button', { name: '1:1 수업 끝내기', exact: true }).click()
    await teacher.getByRole('button', { name: '1:1 수업 끝내기', exact: true }).last().click()
    await expect(ben.getByRole('status').filter({ hasText: '다시 모두 함께 수업해요.' })).toBeVisible()
    await expect(ben.getByTestId('private-lesson-waiting')).toHaveCount(0)
    await expect(teacher.locator('.private-lesson-status')).toHaveCount(0)
    await expect(amy.locator('.share-status-bar')).toHaveCount(0)
    await expect.poll(() => flowingAudio(ben), { timeout: 30_000 }).toBe(2)
    await expect.poll(() => flowingAudio(teacher), { timeout: 30_000 }).toBe(2)
    await expect.poll(() => flowingAudio(amy), { timeout: 30_000 }).toBe(2)
    expect((await api(ben, 'GET', `/lessons/${lessonId}/snapshot`)).body.messages.map((message: { text: string }) => message.text)).not.toContain('김하늘 학생만 보는 메시지')
    expect(errors).toEqual([])
  } finally {
    if (lessonId) await api(teacher, 'POST', `/lessons/${lessonId}/end`).catch(() => {})
    await Promise.all(contexts.map(context => context.close()))
  }
})
