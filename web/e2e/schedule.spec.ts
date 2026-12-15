import { test, expect, type Page } from "@playwright/test"
import { designContent as copy } from "../src/generated/design-content"
import { CAPABILITY_HEADERS, CONTRACT_REVISION } from "../src/generated/feature-policy"
import { login } from "./helpers"

// classroom.schedule against a real server: every lesson made here is cancelled again at the end.
const day = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(Date.now() + offset * 86_400_000))
type Row = { id: string; title: string; status: string; startsAt: string; seriesId?: string }
const lessons = (page: Page) => page.evaluate(async () => (await (await fetch("/api/v1/lessons")).json()) as Row[])
/** Lessons that existed before the test started; only lessons made by the test are checked and cancelled. */
let existing = new Set<string>()
const made = async (page: Page, name: string) => (await lessons(page)).filter(row => !existing.has(row.id) && row.status === "SCHEDULED" && row.title === `${name} 화상 수업`).sort((a, b) => a.startsAt.localeCompare(b.startsAt))
// Calls made outside the app's API client need the client headers that feature-gated routes check.
const headers = { "content-type": "application/json", [CAPABILITY_HEADERS.platform]: "web", [CAPABILITY_HEADERS.revision]: String(CONTRACT_REVISION) }
const post = (page: Page, path: string, body: unknown) => page.evaluate(async ([path, body, headers]) => {
  const response = await fetch(path as string, { method: "POST", headers: headers as Record<string, string>, body: JSON.stringify(body) })
  return { status: response.status, json: await response.json().catch(() => null) }
}, [path, body, headers] as const)
const studentId = (page: Page, username: string) => page.evaluate(async name => (await (await fetch("/api/v1/students")).json()).find((row: { username: string }) => row.username === name).id as string, username)
const seoulTime = (value: string) => new Date(Date.parse(value) + 9 * 3_600_000).toISOString().slice(11, 16)

async function openForm(page: Page, name: string, date: string, time: string) {
  await page.getByRole("button", { name: copy.navCreate, exact: true }).click()
  await page.getByRole("button", { name: `${name} ${copy.scheduleMake}`, exact: true }).click()
  await page.getByLabel(copy.scheduleStartDate, { exact: true }).fill(date)
  await page.getByLabel(copy.scheduleStartTime, { exact: true }).fill(time)
}

test("a teacher makes, reschedules and cancels 1:1 lessons, and overlapping times are refused", async ({ page }) => {
  await login(page, "teacher1")
  existing = new Set((await lessons(page)).map(row => row.id))
  const date = day(5)
  try {
    // One lesson for one member: 40 minutes, no title or subject to fill in.
    await openForm(page, "김민준", date, "07:00")
    await expect(page.getByLabel("학습 제목")).toHaveCount(0)
    await page.locator(".submit-button").click()
    await expect(page.getByRole("status")).toContainText("김민준 수업 1회를 만들었어요")
    const [single] = await made(page, "김민준")
    expect(seoulTime(single.startsAt)).toBe("07:00")
    expect(single.seriesId).toBeUndefined()

    // Another member at an overlapping time: the form explains, suggests free times and cannot be saved.
    await openForm(page, "이서윤", date, "07:20")
    await expect(page.getByRole("alert")).toContainText("김민준 수업이 있어서")
    await expect(page.locator(".submit-button")).toBeDisabled()
    await expect(page.locator(".free-times button").first()).toBeVisible()
    await expect(page.locator(".free-times button", { hasText: "07:" })).toHaveCount(0)

    // Weekly for three weeks: the first date overlaps and is left out on request.
    await page.getByRole("switch", { name: copy.scheduleRepeat }).click()
    await page.getByRole("button", { name: copy.scheduleWeeksLess }).click()
    await expect(page.locator(".submit-button")).toHaveText(copy.scheduleSubmitResolve)
    await page.getByLabel("겹치는 1회는 빼고 만들기").check()
    await expect(page.locator(".submit-button")).toHaveText("수업 2회 만들기")
    await page.locator(".submit-button").click()
    await expect(page.getByRole("status")).toContainText("이서윤 수업 2회를 만들었어요 · 겹치는 1회는 뺐어요")
    const series = await made(page, "이서윤")
    expect(series.map(row => seoulTime(row.startsAt))).toEqual(["07:20", "07:20"])
    expect(new Set(series.map(row => row.seriesId)).size).toBe(1)

    // Changing the time for this and the following lessons moves both.
    await page.goto(`/lessons/${series[0].id}/edit`)
    await expect(page.locator(".submit-button")).toHaveText(copy.changeSubmitIdle)
    await page.getByLabel(copy.changeTime, { exact: true }).fill("08:30")
    await page.getByRole("radio", { name: new RegExp(copy.changeScopeFollowing) }).click()
    await page.locator(".submit-button").click()
    await expect(page.getByRole("status")).toContainText("이서윤 수업 2회의 시간을 바꿨어요")
    expect((await made(page, "이서윤")).map(row => seoulTime(row.startsAt))).toEqual(["08:30", "08:30"])

    // Moving one lesson onto another lesson's time is refused before saving.
    await page.goto(`/lessons/${series[0].id}/edit`)
    await page.getByLabel(copy.changeDate, { exact: true }).fill(date)
    await page.getByLabel(copy.changeTime, { exact: true }).fill("06:40")
    await expect(page.getByRole("alert")).toContainText("김민준 수업이 있어서")
    await expect(page.locator(".submit-button")).toBeDisabled()
    await expect(page.getByRole("radio", { name: new RegExp(copy.changeScopeFollowing) })).toBeDisabled()
    // The last lesson of a series has nothing after it, so there is no scope to choose.
    await page.goto(`/lessons/${series[1].id}/edit`)
    await expect(page.getByLabel(copy.changeTime, { exact: true })).toBeVisible()
    await expect(page.getByRole("radiogroup", { name: copy.changeScope })).toHaveCount(0)

    // Cancelling from the change screen removes the lesson from the schedule.
    await page.goto(`/lessons/${single.id}/edit`)
    await page.getByRole("button", { name: copy.changeCancel, exact: true }).click()
    await page.getByRole("button", { name: copy.changeCancelConfirm, exact: true }).click()
    await expect(page.getByRole("status")).toContainText("김민준 수업을 취소했어요")
    expect(await made(page, "김민준")).toHaveLength(0)

    // The server refuses an overlap even when the screen is bypassed.
    const overlap = (await post(page, "/api/v1/lesson-schedules", { studentId: await studentId(page, "student1"), startsAt: (await made(page, "이서윤"))[0].startsAt })).status
    expect(overlap).toBe(409)
  } finally {
    for (const row of [...await made(page, "김민준"), ...await made(page, "이서윤")]) await page.request.post(`/api/v1/lessons/${row.id}/cancel`)
  }
})

test("a student sees the new lesson on the home card and cannot make schedules", async ({ page, browser }) => {
  const teacher = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage()
  await login(teacher, "teacher1")
  const startsAt = new Date(Date.parse(`${day(6)}T06:00:00+09:00`)).toISOString()
  const body = { studentId: await studentId(teacher, "student4"), startsAt }
  const created = await post(teacher, "/api/v1/lesson-schedules", body)
  expect(created.status).toBe(201)
  try {
    await login(page, "student4")
    await expect(page.locator(".lesson-hero")).toContainText("오전 6:00")
    expect((await post(page, "/api/v1/lesson-schedules", body)).status).toBe(403)
    await page.goto("/lessons/new")
    await expect(page.locator(".member-grid")).toHaveCount(0)
  } finally {
    for (const row of created.json?.lessons ?? []) await teacher.request.post(`/api/v1/lessons/${row.id}/cancel`)
    await teacher.context().close()
  }
})
