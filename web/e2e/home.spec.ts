import { test, expect, type Page } from "@playwright/test"
import type { ApiLesson, User } from "../src/lib/api"
import { designContent as copy } from "../src/generated/design-content"
import { CONTRACT_REVISION, FEATURE_DEFINITIONS } from "../src/generated/feature-policy"

/** Baseline features plus classroom.schedule, as a current server reports them. */
const scheduleCapabilities = { contractRevision: CONTRACT_REVISION, features: Object.fromEntries(FEATURE_DEFINITIONS.map(feature => [feature.id, feature.stage === "baseline" || feature.id === "classroom.schedule"])) }

// All account and lesson data is intercepted: this suite never edits a live room.
const teacher: User = { id: "teacher-fixture", username: "teacher1", name: "윤지아", role: "teacher" }
const students: User[] = [
  { id: "student-1", username: "student1", name: "김민준", role: "student" },
  { id: "student-2", username: "student2", name: "이서윤", role: "student" },
]
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date())
const day = (offset: number) => new Date(Date.parse(`${today}T12:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10)
function lesson(id: string, date: string, time: string, status: ApiLesson["status"], student = students[0]): ApiLesson {
  const startsAt = Date.parse(`${date}T${time}:00+09:00`)
  return {
    id, title: `수업 ${id}`, description: "", teacher, students: [student], accessMode: "INVITE_ONLY", status, code: id,
    startsAt: new Date(startsAt).toISOString(), endsAt: new Date(startsAt + 40 * 60_000).toISOString(),
    startedAt: status === "SCHEDULED" ? null : new Date(startsAt).toISOString(), endedAt: status === "ENDED" ? new Date(startsAt + 40 * 60_000).toISOString() : null,
    participants: [], attendance: [],
  }
}

async function mockHome(page: Page, user: User, initial: ApiLesson[]) {
  let lessons = initial
  let listRequests = 0
  await page.route("**/socket.io/**", route => route.abort())
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() !== "GET") return route.fulfill({ status: 405, json: { message: "Fixture is read only" } })
    // The schedule screens need classroom.schedule; everything else stays on the baseline.
    if (path === "/api/v1/capabilities") return route.fulfill({ json: scheduleCapabilities })
    if (path === "/api/v1/auth/me") return route.fulfill({ json: user })
    if (path === "/api/v1/students") return route.fulfill({ json: students })
    if (path === "/api/v1/subjects") return route.fulfill({ json: [] })
    if (path === "/api/v1/lessons") { listRequests++; return route.fulfill({ json: lessons }) }
    const found = lessons.find(item => path === `/api/v1/lessons/${item.id}`)
    return found ? route.fulfill({ json: found }) : route.fulfill({ status: 404, json: { message: "Unknown fixture" } })
  })
  await page.goto("/")
  await expect(page.locator("main.teacher-home, main.student-home")).toBeVisible()
  return {
    async update(next: ApiLesson[]) {
      lessons = next
      const before = listRequests
      await page.evaluate(() => window.dispatchEvent(new Event("focus")))
      await expect.poll(() => listRequests).toBeGreaterThan(before)
    },
  }
}

test("student: the lesson card follows today's lesson from due, to live, to finished", async ({ page }) => {
  const due = lesson("today", today, "23:00", "SCHEDULED")
  const next = lesson("next", day(1), "18:00", "SCHEDULED")
  const mock = await mockHome(page, students[0], [next, due])
  const hero = page.locator(".lesson-hero")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("민준아, 오늘 화상 수업이 있어요!")
  await expect(hero).toContainText("오후 11:00")
  await expect(hero).toContainText("윤지아 선생님")
  await expect(hero).not.toContainText(due.title)

  await mock.update([next, { ...due, status: "LIVE", participants: [{ userId: teacher.id, joinedAt: new Date().toISOString() }] }])
  await expect(hero).toContainText(copy.heroLive)
  await hero.getByRole("button", { name: copy.heroEnter }).click()
  await expect(page).toHaveURL(/\/lessons\/today\/prejoin$/)

  await page.goto("/")
  await mock.update([next, { ...due, status: "ENDED" }])
  await expect(hero).toContainText(copy.heroDone)
  await expect(hero).toContainText("오후 6:00")
  await expect(hero.getByRole("button", { name: copy.heroEnter })).toHaveCount(0)
})

test("student: a lesson on another day cannot be entered yet, and no lesson shows the empty card", async ({ page }) => {
  const mock = await mockHome(page, students[0], [lesson("next", day(1), "18:00", "SCHEDULED"), lesson("missed", day(-3), "18:00", "SCHEDULED")])
  const hero = page.locator(".lesson-hero")
  await expect(hero).toContainText(copy.heroNext)
  await expect(hero).toContainText(copy.heroEnterLater)
  await expect(hero.getByRole("button")).toHaveCount(0)
  await mock.update([lesson("missed", day(-3), "18:00", "SCHEDULED")])
  await expect(hero).toContainText(copy.heroEmptyTitle)
  await expect(page.getByPlaceholder("코드 또는 링크 붙여넣기")).toHaveCount(0)
})

test("teacher: today's list is ordered by time, highlights the lesson to enter and opens edit and entry", async ({ page }) => {
  const mock = await mockHome(page, teacher, [
    lesson("late", today, "23:00", "SCHEDULED", students[1]), lesson("done", today, "00:10", "ENDED"), lesson("soon", today, "22:00", "SCHEDULED"),
    lesson("cancelled", today, "21:00", "CANCELLED"), lesson("other", today, "20:00", "SCHEDULED", students[1]),
  ].map(item => item.id === "other" ? { ...item, teacher: { ...teacher, id: "another-teacher" } } : item))
  const rows = page.locator(".today-row")
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(0)).toContainText(copy.rowDone)
  await expect(rows.nth(0).getByRole("button")).toHaveText(copy.rowCheck)
  await expect(rows.nth(1)).toHaveClass(/is-current/)
  // Only the lesson's own teacher can change it.
  await expect(rows.nth(1).getByRole("button", { name: /변경/ })).toHaveCount(0)
  await expect(rows.nth(2).getByRole("button", { name: /변경/ })).toBeVisible()
  await rows.nth(2).getByRole("button", { name: /변경/ }).click()
  await expect(page).toHaveURL(/\/lessons\/soon\/edit$/)
  await expect(page.getByRole("button", { name: "이 수업 취소하기", exact: true })).toBeVisible()
  await page.goBack()
  await rows.nth(2).getByRole("button", { name: /입장/ }).click()
  await expect(page).toHaveURL(/\/lessons\/soon\/prejoin$/)

  await page.goto("/")
  await mock.update([])
  await expect(page.locator(".schedule-empty")).toContainText(copy.scheduleEmptyTitle)
})

test("teacher: week and month views list the same lessons, and navigation follows the screen width", async ({ page }) => {
  await mockHome(page, teacher, [lesson("today", today, "22:00", "SCHEDULED")])
  await page.getByRole("tab", { name: copy.viewWeek, exact: true }).click()
  await expect(page.locator(".week-day.is-today .week-lesson")).toContainText("22:00")
  await page.getByRole("tab", { name: copy.viewMonth, exact: true }).click()
  await expect(page.locator(".month-cell.is-today .month-lesson")).toContainText("김민준")
  await page.getByRole("button", { name: copy.monthNext, exact: true }).click()
  await expect(page.locator(".month-cell.is-today")).toHaveCount(0)

  const rail = page.getByRole("navigation", { name: "주요 화면" })
  await expect(rail.getByRole("button", { name: copy.navSchedule, exact: true })).toHaveAttribute("aria-current", "page")
  await page.setViewportSize({ width: 390, height: 844 })
  const box = await rail.boundingBox()
  expect(box && box.y + box.height).toBeGreaterThan(800)
  await expect(page.locator(".teacher-phone-head")).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
