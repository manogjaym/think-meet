import { expect, test } from "@playwright/test"
import { designContent as copy } from "../src/generated/design-content"
import { CAPABILITY_HEADERS, CONTRACT_REVISION } from "../src/generated/feature-policy"
import { login } from "./helpers"

const headers = { [CAPABILITY_HEADERS.platform]: "web", [CAPABILITY_HEADERS.revision]: String(CONTRACT_REVISION) }

test("the chosen subject retains its record after a lesson starts and ends", async ({ page }) => {
  await login(page, "teacher1")
  // The schedule screens no longer ask for a subject, so this lesson is made through the API with one.
  const title = `과목 완료 검증 ${Date.now()}`
  const subject = (await (await page.request.get("/api/v1/subjects", { headers })).json()).find((item: { name: string }) => item.name === "바로셈")
  const student = (await (await page.request.get("/api/v1/students")).json()).find((item: { name: string }) => item.name === "김민준")
  const startsAt = Date.now() + 7 * 86_400_000
  const made = await page.request.post("/api/v1/lessons", { headers, data: { title, subjectId: subject.id, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(startsAt + 40 * 60_000).toISOString(), studentIds: [student.id] } })
  expect(made.ok(), await made.text()).toBeTruthy()
  const lessonId = (await made.json()).id as string

  try {
    await page.goto(`/lessons/${lessonId}/prejoin`)
    await page.getByRole("button", { name: "수업방 입장", exact: true }).click()
    await page.getByRole("button", { name: copy.recordingPromptSkip, exact: true }).click({ timeout: 5_000 }).catch(() => undefined)
    await expect(page.locator(".call-connected")).toHaveText("연결됨")
    // The lesson already has its subject, so the first-subject picker stays closed.
    await expect(page.locator(".room-subject")).toHaveText("바로셈")
    await expect(page.getByRole("heading", { name: copy.roomFirstSubjectTitle })).toHaveCount(0)
    await page.getByRole("button", { name: copy.roomEnd, exact: true }).click()
    await page.getByRole("button", { name: copy.roomEnd, exact: true }).last().click()
    await expect(page.getByRole("heading", { name: copy.endedTitle })).toBeVisible()
    await expect(page.locator(".ended-records")).toContainText("바로셈")
  } finally {
    await page.request.post(`/api/v1/lessons/${lessonId}/end`, { timeout: 5_000 }).catch(() => undefined)
    await page.request.post(`/api/v1/lessons/${lessonId}/cancel`, { timeout: 5_000 }).catch(() => undefined)
  }
})
