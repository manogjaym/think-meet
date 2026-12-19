import { test, expect, type Page } from "@playwright/test"
import { designContent as copy } from "../src/generated/design-content"
import { CAPABILITY_HEADERS, CONTRACT_REVISION } from "../src/generated/feature-policy"
import { login } from "./helpers"

// Mockup lesson room against a real server (API + LiveKit): one 1:1 lesson made without a subject, ended at the end.
const headers = { "content-type": "application/json", [CAPABILITY_HEADERS.platform]: "web", [CAPABILITY_HEADERS.revision]: String(CONTRACT_REVISION) }
const post = (page: Page, path: string, body?: unknown) => page.evaluate(async ([path, body, headers]) => {
  const response = await fetch(path as string, { method: "POST", headers: headers as Record<string, string>, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, json: await response.json().catch(() => null) }
}, [path, body, headers] as const)

test("a 1:1 lesson runs from device check to the end summary without call controls or mode buttons", async ({ browser, baseURL }) => {
  const options = { baseURL, ignoreHTTPSErrors: true, permissions: ["camera", "microphone"] }
  const teacherContext = await browser.newContext({ ...options, viewport: { width: 1280, height: 800 } })
  const studentContext = await browser.newContext({ ...options, viewport: { width: 390, height: 844 } })
  const teacher = await teacherContext.newPage()
  const student = await studentContext.newPage()
  let lessonId = ""
  try {
    await login(teacher, "teacher1")
    await login(student, "student1")
    const member = await teacher.evaluate(async () => (await (await fetch("/api/v1/students")).json()).find((row: { username: string }) => row.username === "student1") as { id: string; name: string })
    const created = await post(teacher, "/api/v1/lesson-schedules", { studentId: member.id, startsAt: new Date(Date.now() + 60_000).toISOString(), skipConflicts: false, repeat: null })
    expect(created.status, JSON.stringify(created.json)).toBe(201)
    lessonId = (created.json.lessons ?? created.json)[0].id
    const room = `/lessons/${lessonId}`

    // Device check, then the student waits on the dark screen until the teacher is in.
    await student.goto(`${room}/prejoin`)
    await expect(student.getByRole("region", { name: copy.prejoinDevices })).toBeVisible()
    await student.getByRole("button", { name: copy.prejoinEnter, exact: true }).click()
    await expect(student.getByRole("heading", { name: copy.waitingTeacherTitle })).toBeVisible()

    await teacher.goto(`${room}/prejoin`)
    await teacher.getByRole("button", { name: copy.prejoinEnterTeacher, exact: true }).click()
    await teacher.getByRole("button", { name: copy.recordingPromptSkip, exact: true }).click({ timeout: 5_000 }).catch(() => undefined)

    // The lesson has no subject yet: the picker opens by itself and names this same lesson.
    await expect(teacher.getByRole("heading", { name: copy.roomFirstSubjectTitle })).toBeVisible()
    await expect(teacher.locator(".room-subject")).toHaveText(copy.roomSubjectNone)
    await expect(teacher.locator(".room-subject-button")).toHaveText(copy.meetingMaterialsSubject)
    const subject = (await teacher.locator(".lesson-subject-card strong").first().textContent())!.trim()
    await teacher.locator(".lesson-subject-card").first().click()
    await expect(teacher.locator(".room-subject")).toHaveText(subject)
    await expect(teacher.locator(".room-subject-button")).toHaveText(copy.meetingMaterialsSubject)
    await expect(teacher).toHaveURL(new RegExp(`${room}/meeting$`))

    // Greeting: faces, attendance chip and one start button; no call bar and no mode buttons for either side.
    await expect(student.getByTestId("meeting")).toBeVisible()
    await expect(teacher.locator(".room-greet-chip.present")).toContainText(member.name)
    await expect(student.locator(".room-hint")).toHaveText(copy.roomStudentGreet)
    await expect(student.locator(".room-top h1")).toContainText(subject)
    for (const page of [teacher, student]) {
      await expect(page.locator(".call-controls")).toHaveCount(0)
      await expect(page.getByRole("button", { name: copy.meetingLessonClassroom, exact: true })).toHaveCount(0)
    }
    await expect(student.getByRole("button", { name: copy.roomStart, exact: true })).toHaveCount(0)
    await expect(student.locator(".room-top button")).toHaveCount(3)

    // Start: the stage with its guide, the materials tabs and the mirroring button.
    await teacher.getByRole("button", { name: copy.roomStart, exact: true }).click()
    await expect(teacher.locator(".room-stage-guide")).toBeVisible()
    await expect(teacher.locator(".room-top .room-timer")).toBeVisible()
    await expect(teacher.getByRole("button", { name: copy.roomMirroring, exact: true })).toBeEnabled()
    await teacher.locator(".room-tabs").getByRole("button", { name: copy.roomTabHomework }).click()
    // classroom.homework: the tab lists the student's homework (or says there is none).
    await expect(teacher.locator(".hw-room")).toBeVisible()
    await teacher.locator(".room-tabs").getByRole("button", { name: copy.roomTabFiles }).click()
    await expect(teacher.getByRole("button", { name: copy.roomShareScreen })).toBeVisible()

    // Chat takes the panel's place and the student is told through the notification.
    await teacher.getByRole("button", { name: copy.roomChat, exact: true }).click()
    await teacher.getByLabel("채팅 메시지").fill("안녕하세요")
    await teacher.getByRole("button", { name: "메시지 전송" }).click()
    await expect(student.getByTestId("chat-notification")).toContainText("안녕하세요")

    // The student can only leave through the home button, after a confirmation.
    await student.getByRole("button", { name: copy.roomLeaveAction, exact: true }).click()
    await expect(student.getByRole("heading", { name: copy.roomLeaveTitle })).toBeVisible()
    await student.getByRole("button", { name: "취소", exact: true }).click()

    await teacher.getByRole("button", { name: copy.roomEnd, exact: true }).click()
    await teacher.getByRole("button", { name: copy.roomEnd, exact: true }).last().click()
    await expect(teacher.getByRole("heading", { name: copy.endedTitle })).toBeVisible()
    await expect(teacher.locator(".ended-records li")).toContainText(subject)
    await expect(teacher.locator(".ended-stats")).toContainText(copy.endedPresent)
    await expect(student.getByRole("heading", { name: copy.endedTitle })).toBeVisible()
    await expect(student.locator(".ended-subjects")).toContainText(subject)
    lessonId = ""
  } finally {
    if (lessonId) await post(teacher, `/api/v1/lessons/${lessonId}/end`).catch(() => undefined)
    await teacherContext.close()
    await studentContext.close()
  }
})
