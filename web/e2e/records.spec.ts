import { test, expect, type Page } from "@playwright/test"
import { designContent as copy } from "../src/generated/design-content"
import { CAPABILITY_HEADERS, CONTRACT_REVISION } from "../src/generated/feature-policy"
import { login } from "./helpers"

// Lesson records and member schedules against a real server. The weekly schedule made here is deleted again.
const headers = { "content-type": "application/json", [CAPABILITY_HEADERS.platform]: "web", [CAPABILITY_HEADERS.revision]: String(CONTRACT_REVISION) }
const request = (page: Page, method: string, path: string, body?: unknown) => page.evaluate(async ([method, path, body, headers]) => {
  const response = await fetch(path as string, { method: method as string, headers: headers as Record<string, string>, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, json: await response.json().catch(() => null) }
}, [method, path, body, headers] as const)
const fill = (text: string, values: Record<string, string | number>) => Object.entries(values).reduce((result, [key, value]) => result.split(`{${key}}`).join(String(value)), text)
/** Asia/Seoul weekday of an instant, 1 (Mon) to 7 (Sun). */
const weekday = (time: number) => new Date(time + 9 * 3_600_000).getUTCDay() || 7
const names = ["월", "화", "수", "목", "금", "토", "일"]

test("a member's weekly schedule is shown, changed from the next lesson on, and deleted", async ({ page }) => {
  await login(page, "teacher1")
  const member = await page.evaluate(async () => (await (await fetch("/api/v1/students")).json()).find((row: { username: string }) => row.username === "student3") as { id: string; name: string })
  // 23:00 Seoul two days from now, weekly on that weekday for three weeks: late enough to stay clear of other tests' lessons.
  const start = new Date(Date.now() + 2 * 86_400_000); start.setUTCHours(14, 0, 0, 0)
  const until = new Date(start.getTime() + 14 * 86_400_000 + 9 * 3_600_000).toISOString().slice(0, 10)
  const made = await request(page, "POST", "/api/v1/lesson-schedules", { studentId: member.id, startsAt: start.toISOString(), skipConflicts: false, repeat: { weekdays: [weekday(start.getTime())], until } })
  expect(made.status, JSON.stringify(made.json)).toBe(201)
  const seriesId = made.json.lessons[0].seriesId as string
  expect(made.json.lessons.length).toBe(3)
  try {
    // 회원 · 출결 shows the schedule as a chip; the member's 출결 tab shows it in full.
    await page.getByRole("button", { name: copy.navMembers, exact: true }).click()
    const row = page.locator(".rec-member-table .rec-row", { hasText: member.name })
    await expect(row.locator(".rec-schedule-chip")).toHaveText(`${names[weekday(start.getTime()) - 1]} 23:00`)
    await row.getByRole("button", { name: member.name }).click()
    await expect(page.locator(".rec-schedule-card")).toContainText(`매주 ${names[weekday(start.getTime()) - 1]} 23:00 ~ 23:40`)

    // Edit: half an hour earlier. The same three lessons move; none is cancelled.
    await page.getByRole("button", { name: copy.memberScheduleEdit }).click()
    await expect(page.getByRole("heading", { name: fill(copy.scheduleEditTitle, { name: member.name }) })).toBeVisible()
    await expect(page.getByRole("switch", { name: copy.scheduleRepeat })).toBeDisabled()
    await page.getByLabel(copy.scheduleStartTime, { exact: true }).fill("22:30")
    await expect(page.locator(".submit-button")).toHaveText(fill(copy.scheduleEditSubmit, { count: 3 }))
    await page.locator(".submit-button").click()
    await expect(page.locator(".rec-schedule-card")).toContainText("22:30 ~ 23:10")
    const moved = await page.evaluate(async id => (await (await fetch("/api/v1/lessons")).json()).filter((lesson: { seriesId?: string }) => lesson.seriesId === id) as { id: string; status: string; startsAt: string }[], seriesId)
    expect(moved.map(lesson => lesson.status)).toEqual(["SCHEDULED", "SCHEDULED", "SCHEDULED"])
    expect(moved.map(lesson => lesson.id).sort()).toEqual(made.json.lessons.map((lesson: { id: string }) => lesson.id).sort())
    expect(new Date(Date.parse(moved[0].startsAt) + 9 * 3_600_000).toISOString().slice(11, 16)).toBe("22:30")

    // Delete: the lessons that have not started are cancelled and the card is empty again.
    await page.getByRole("button", { name: copy.memberScheduleEdit }).click()
    await page.getByRole("button", { name: copy.scheduleDelete, exact: true }).click()
    await expect(page.getByText(copy.scheduleDeleteTitle)).toBeVisible()
    await page.getByRole("button", { name: copy.scheduleDelete, exact: true }).first().click()
    await expect(page.locator(".rec-schedule-card")).toContainText(copy.memberScheduleNone)
    // Lessons cancelled ahead of time are not records.
    // The member detail has a 수업 기록 tab too; the first one is the navigation entry.
    await page.getByRole("button", { name: copy.navRecords, exact: true }).first().click()
    await expect(page.getByRole("heading", { name: copy.recordsTitle })).toBeVisible()
    await expect(page.locator(".rec-row", { hasText: "23:10" })).toHaveCount(0)
  } finally {
    await request(page, "DELETE", `/api/v1/lesson-schedules/${seriesId}`).catch(() => undefined)
  }
})

test("a finished lesson appears in the records and opens as its record", async ({ browser, baseURL }) => {
  const options = { baseURL, ignoreHTTPSErrors: true, permissions: ["camera", "microphone"] }
  const teacherContext = await browser.newContext({ ...options, viewport: { width: 1280, height: 800 } })
  const studentContext = await browser.newContext({ ...options, viewport: { width: 390, height: 844 } })
  const teacher = await teacherContext.newPage(), student = await studentContext.newPage()
  let lessonId = ""
  try {
    await login(teacher, "teacher1")
    await login(student, "student1")
    const member = await teacher.evaluate(async () => (await (await fetch("/api/v1/students")).json()).find((row: { username: string }) => row.username === "student1") as { id: string; name: string })
    const created = await request(teacher, "POST", "/api/v1/lesson-schedules", { studentId: member.id, startsAt: new Date(Date.now() + 60_000).toISOString(), skipConflicts: false, repeat: null })
    expect(created.status, JSON.stringify(created.json)).toBe(201)
    lessonId = created.json.lessons[0].id
    await student.goto(`/lessons/${lessonId}/prejoin`)
    await student.getByRole("button", { name: copy.prejoinEnter, exact: true }).click()
    await teacher.goto(`/lessons/${lessonId}/prejoin`)
    await teacher.getByRole("button", { name: copy.prejoinEnterTeacher, exact: true }).click()
    await teacher.getByRole("button", { name: copy.recordingPromptSkip, exact: true }).click({ timeout: 5_000 }).catch(() => undefined)
    await teacher.locator(".lesson-subject-card").first().click()
    await expect(teacher.locator(".room-greet-chip.present")).toBeVisible()
    await teacher.getByRole("button", { name: copy.roomStart, exact: true }).click()
    await teacher.getByRole("button", { name: copy.roomEnd, exact: true }).click()
    await teacher.getByRole("button", { name: copy.roomEnd, exact: true }).last().click()
    await expect(teacher.getByRole("heading", { name: copy.endedTitle })).toBeVisible()
    lessonId = ""

    // 수업 기록 보기 on the end screen opens this lesson's record: both stays on the timeline, the member present.
    await teacher.getByRole("button", { name: copy.endedViewRecords }).click()
    await expect(teacher.locator(".rec-detail")).toBeVisible()
    await expect(teacher.locator(".rec-detail-head h1")).toHaveText(member.name)
    await expect(teacher.locator(".rec-track")).toHaveCount(2)
    await expect(teacher.locator(".rec-track-bar i.student")).toHaveCount(1)
    // The list has it as the newest row of this month, and the member's attendance counts it as 출석.
    await teacher.getByRole("button", { name: copy.navRecords, exact: true }).click()
    const first = teacher.locator(".rec-row.rec-open").first()
    await expect(first).toContainText(member.name)
    await expect(first).toHaveClass(/held/)
    await teacher.getByRole("button", { name: copy.navMembers, exact: true }).click()
    await teacher.locator(".rec-member-table").getByRole("button", { name: member.name }).click()
    await expect(teacher.locator(".rec-attendance-table .rec-row").nth(1).locator(".rec-status em")).toHaveText(copy.attendancePresent)
  } finally {
    if (lessonId) await request(teacher, "POST", `/api/v1/lessons/${lessonId}/end`).catch(() => undefined)
    await teacherContext.close(); await studentContext.close()
  }
})
