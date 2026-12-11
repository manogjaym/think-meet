import { expect, test } from "@playwright/test"
import { login } from "./helpers"

test("the chosen subject retains its record after a lesson starts and ends", async ({ page }) => {
  await login(page, "teacher1")
  // The schedule screens no longer ask for a subject, so this lesson is made through the API with one.
  const title = `과목 완료 검증 ${Date.now()}`
  const subject = (await (await page.request.get("/api/v1/subjects")).json()).find((item: { name: string }) => item.name === "바로셈")
  const student = (await (await page.request.get("/api/v1/students")).json()).find((item: { name: string }) => item.name === "김민준")
  const startsAt = Date.now() + 7 * 86_400_000
  const made = await page.request.post("/api/v1/lessons", { data: { title, subjectId: subject.id, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(startsAt + 40 * 60_000).toISOString(), studentIds: [student.id] } })
  expect(made.ok(), await made.text()).toBeTruthy()
  const lessonId = (await made.json()).id as string

  try {
    await page.goto(`/lessons/${lessonId}/prejoin`)
    await page.getByRole("button", { name: "화상미팅 입장", exact: true }).click()
    await expect(page.locator(".call-connected")).toHaveText("연결됨")
    await expect(page.locator(".meeting-subtitle")).toContainText("바로셈")
    const start = page.getByRole("group", { name: "수업 모드", exact: true })
      .getByRole("button", { name: /^(수업 시작|수업방 모드)$/ })
    await expect(start).toBeEnabled()
    const opensShare = (await start.textContent())?.trim() === "수업방 모드"
    await start.click()
    if (opensShare) {
      await page.getByRole("dialog", { name: "화면 공유", exact: true }).getByRole("button", { name: "취소", exact: true }).click()
    }
    await expect(page.locator(".meeting-timer")).toBeVisible()
    await page.getByRole("button", { name: "수업 종료", exact: true }).click()
    await page.getByRole("button", { name: "모두 종료", exact: true }).click()
    await expect(page.getByRole("heading", { name: "수업이 모두 종료되었어요" })).toBeVisible()
    await expect(page.locator(".ended-summary")).toContainText("바로셈")
    await page.goto(`/lessons/${lessonId}`)
    await expect(page.getByText("실제 진행 시간", { exact: true })).toBeVisible()
  } finally {
    await page.request.post(`/api/v1/lessons/${lessonId}/end`, { timeout: 5_000 }).catch(() => undefined)
    await page.request.post(`/api/v1/lessons/${lessonId}/cancel`, { timeout: 5_000 }).catch(() => undefined)
  }
})
