import { expect, test, type Page } from "@playwright/test"
import type { ApiLesson, User } from "../src/lib/api"

// Account, roster, and lesson requests are intercepted; this suite edits no live data.
// Run against local source with BASE_URL=http://127.0.0.1:8443.
const teacher: User = {
  id: "open-lesson-teacher",
  username: "teacher-fixture",
  name: "윤지아",
  role: "teacher",
}
const students: User[] = [
  {
    id: "open-student-1",
    username: "student1",
    name: "김민준",
    role: "student",
  },
  {
    id: "open-student-2",
    username: "student2",
    name: "이서윤",
    role: "student",
  },
]
type Reservation = {
  title: string
  description: string
  startsAt: string
  endsAt: string | null
  accessMode: "INVITE_ONLY" | "OPEN"
  studentIds: string[]
}

function lessonFixture(): ApiLesson {
  const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  const startsAt = new Date(`${day}T07:00:00.000Z`)
  return {
    id: "open-lesson-fixture",
    title: "함께 배우는 수학",
    description: "누구나 함께할 수 있는 수업",
    teacher,
    students: [],
    accessMode: "OPEN",
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 50 * 60000).toISOString(),
    status: "SCHEDULED",
    code: "open-fixture-code",
    startedAt: null,
    endedAt: null,
    participants: [],
    attendance: [],
  }
}

async function mockReservations(
  page: Page,
  initial: ApiLesson[] = [],
  user = teacher,
) {
  const lessons = new Map(initial.map((lesson) => [lesson.id, lesson]))
  const writes: {
    method: string
    payload: Reservation
  }[] = []
  const unexpectedRequests: string[] = []
  await page.route("**/socket.io/**", (route) => route.abort())
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const method = request.method()
    if (method === "GET" && path === "/api/v1/capabilities") {
      await route.fulfill({ status: 404 })
      return
    }
    if (method === "GET" && path === "/api/v1/auth/me") {
      await route.fulfill({ json: user })
      return
    }
    if (method === "GET" && path === "/api/v1/students") {
      await route.fulfill({ json: students })
      return
    }
    if (method === "GET" && path === "/api/v1/lessons") {
      await route.fulfill({ json: [...lessons.values()] })
      return
    }
    const id = path.match(/^\/api\/v1\/lessons\/([^/]+)$/)?.[1]
    if (method === "GET" && id && lessons.has(id)) {
      await route.fulfill({ json: lessons.get(id) })
      return
    }
    if (
      (method === "POST" && path === "/api/v1/lessons") ||
      (method === "PATCH" && id && lessons.has(id))
    ) {
      const payload = request.postDataJSON() as Reservation
      writes.push({ method, payload })
      const lesson = {
        ...(id ? lessons.get(id)! : lessonFixture()),
        ...payload,
        students: students.filter((student) =>
          payload.studentIds.includes(student.id),
        ),
      }
      lessons.set(lesson.id, lesson)
      await route.fulfill({ json: lesson })
      return
    }
    unexpectedRequests.push(`${method} ${path}`)
    await route.fulfill({
      status: 404,
      json: { message: "Unknown fixture request" },
    })
  })
  return {
    writes,
    expectNoUnexpectedRequests() {
      expect(unexpectedRequests).toEqual([])
    },
  }
}

test("another teacher can discover an open lesson without receiving host controls", async ({
  page,
}) => {
  const lesson = lessonFixture()
  const visitor = {
    ...teacher,
    id: "visiting-teacher",
    username: "visitor",
    name: "방문 교사",
  }
  const mock = await mockReservations(page, [lesson], visitor)
  await page.setViewportSize({ width: 390, height: 844 })
  // The schedule no longer lists lessons by title; the lesson page is opened by its address.
  await page.goto(`/lessons/${lesson.id}`)
  await expect(
    page.getByRole("heading", { name: lesson.title, exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "일정 수정", exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "예정 수업 취소", exact: true }),
  ).toHaveCount(0)
  await page.getByRole("button", { name: "입장 준비", exact: true }).click()
  await expect(
    page.getByRole("button", { name: "지금 참여하기", exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "수업 시작하기", exact: true }),
  ).toHaveCount(0)
  expect(mock.writes).toEqual([])
  mock.expectNoUnexpectedRequests()
})
