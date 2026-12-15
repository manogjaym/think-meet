import { test, expect, type Page } from "@playwright/test"
import { login, password } from "./helpers"
import { createWaitingAdmission } from "../src/lib/waitingAdmission"
import { designContent } from "../src/generated/design-content"
/** A scheduled lesson for 김민준, made through the API (booking through the screens is covered by schedule.spec.ts). */
async function createLesson(page: Page, title: string) {
  const student = (await (await page.request.get("/api/v1/students")).json()).find((item: { name: string }) => item.name === "김민준")
  const startsAt = Date.now() + 7 * 86_400_000
  const made = await page.request.post("/api/v1/lessons", { data: { title, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(startsAt + 50 * 60_000).toISOString(), studentIds: [student.id] } })
  expect(made.ok(), await made.text()).toBeTruthy()
  return (await made.json()).id as string
}
test("invitation deep link retains destination through login and student waits", async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page, "teacher1")
  const id = await createLesson(page, `입장 대기 검증 ${Date.now()}`)
  const detail = await page.request.get(`/api/v1/lessons/${id}`)
  expect(detail.ok()).toBeTruthy()
  const lesson = (await detail.json()) as {
    code: string
    students: { username: string }[]
  }
  const context = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    permissions: ["camera", "microphone"],
  })
  try {
    const student = await context.newPage()
    await student.goto(`/join/${lesson.code}`)
    await expect(student).toHaveURL(/\/login\?next=/)
    await student
      .getByLabel("아이디", { exact: true })
      .fill(lesson.students[0].username)
    await student.getByLabel("비밀번호", { exact: true }).fill(password)
    await student.getByRole("button", { name: "로그인", exact: true }).click()
    await expect(student).toHaveURL(new RegExp(`/lessons/${id}/prejoin`))
    // With the prejoin check, a student waits for a scheduled lesson instead of joining directly.
    await student
      .getByRole("button", { name: designContent.prejoinEnter, exact: true })
      .click()
    await expect(student).toHaveURL(new RegExp(`/lessons/${id}/waiting`))
    await expect(
      student.getByRole("heading", { name: "선생님을 기다리고 있어요" }),
    ).toBeVisible()
    await student.reload()
    await expect(
      student.getByRole("heading", { name: "선생님을 기다리고 있어요" }),
    ).toBeVisible()
  } finally {
    await context.close()
    await page.request.post(`/api/v1/lessons/${id}/cancel`)
  }
})
test("invalid and uninvited links show actual server errors", async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page, "teacher1")
  await page.goto("/join/invalid-code-for-e2e")
  await expect(
    page.getByRole("heading", { name: "수업을 찾을 수 없어요" }),
  ).toBeVisible()
  await page.goto("/")
  const id = await createLesson(page, `초대 권한 검증 ${Date.now()}`)
  const lesson = (await (
    await page.request.get(`/api/v1/lessons/${id}`)
  ).json()) as {
    code: string
    students: { username: string }[]
  }
  const invited = new Set(lesson.students.map((student) => student.username))
  const other = ["student1", "student2", "student3", "student4"].find(
    (name) => !invited.has(name),
  )!
  const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
  try {
    const student = await context.newPage()
    await login(student, other)
    await student.goto(`/join/${lesson.code}`)
    await expect(
      student.getByRole("heading", { name: "초대된 계정이 아니에요" }),
    ).toBeVisible()
  } finally {
    await context.close()
    await page.request.post(`/api/v1/lessons/${id}/cancel`)
  }
})


test("repeated LIVE notifications mint one admission before React navigation cleanup", async () => {
  let calls = 0, admitted = 0
  let complete!: (result: { waiting: boolean }) => void
  const response = new Promise<{ waiting: boolean }>(resolve => { complete = resolve })
  const gate = createWaitingAdmission(async () => { calls++; return response }, () => { admitted++; void gate.request() }, error => { throw error })
  const first = gate.request()
  await Promise.all([gate.request(), gate.request()])
  expect(calls).toBe(1)
  complete({ waiting: false })
  await first
  // A socket callback can run after navigation was requested and before cleanup.
  await Promise.all([gate.request(), gate.request()])
  expect(calls).toBe(1)
  expect(admitted).toBe(1)
  gate.dispose()
})
test("waiting admission retries transient failures and ignores an unmounted view", async () => {
  let calls = 0, admitted = 0, errors = 0
  const gate = createWaitingAdmission(async () => {
    calls++
    if(calls === 1) throw new Error("Temporary connection failure")
    return {waiting: calls === 2}
  }, () => { admitted++ }, () => { errors++ })
  await gate.request()
  await gate.request()
  await gate.request()
  await gate.request()
  expect({calls, admitted, errors}).toEqual({calls: 3, admitted: 1, errors: 1})
  let resolve!: (result: {waiting:boolean}) => void
  const pending = new Promise<{waiting:boolean}>(done => {resolve=done})
  const disposed = createWaitingAdmission(() => pending, () => {admitted++}, () => {})
  const request=disposed.request(); disposed.dispose(); resolve({waiting:false}); await request
  expect(admitted).toBe(1)
})
