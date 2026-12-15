import { test, expect, type Page } from "@playwright/test"
import { designContent as copy } from "../src/generated/design-content"
import { CAPABILITY_HEADERS, CONTRACT_REVISION } from "../src/generated/feature-policy"
import { login } from "./helpers"

// classroom.homework against a real server: student1 submits two photos to teacher1, who marks them.
// The homework rows stay in the database (there is no delete operation); run against a disposable copy.
const headers = { [CAPABILITY_HEADERS.platform]: "web", [CAPABILITY_HEADERS.revision]: String(CONTRACT_REVISION) }
const fill = (text: string, values: Record<string, string | number>) => Object.entries(values).reduce((result, [key, value]) => result.split(`{${key}}`).join(String(value)), text)

/** A worksheet-like photo made in the browser, so no fixture file is needed. */
async function photo(page: Page, label: string) {
  const data = await page.evaluate(async text => {
    const canvas = document.createElement("canvas")
    canvas.width = 480; canvas.height = 640
    const context = canvas.getContext("2d")!
    context.fillStyle = "#fdfaf2"; context.fillRect(0, 0, 480, 640)
    context.fillStyle = "#1e1b2e"; context.font = "bold 40px sans-serif"; context.fillText(text, 40, 120)
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!), "image/png"))
    return [...new Uint8Array(await blob.arrayBuffer())]
  }, label)
  return { name: `${label}.png`, mimeType: "image/png", buffer: Buffer.from(data) }
}

test("a student submits homework photos and sees the teacher's marking only after it is saved", async ({ browser, baseURL }) => {
  const options = { baseURL, ignoreHTTPSErrors: true }
  const teacherContext = await browser.newContext({ ...options, viewport: { width: 1280, height: 800 } })
  const studentContext = await browser.newContext({ ...options, viewport: { width: 390, height: 844 } })
  const teacher = await teacherContext.newPage()
  const student = await studentContext.newPage()
  try {
    await login(teacher, "teacher1")
    await login(student, "student1")
    const before = await student.evaluate(async headers => (await (await fetch("/api/v1/homework", { headers })).json()).length as number, headers)

    // Subject first, then the photos, sent as one homework.
    await student.goto("/class-notes?tab=worksheets")
    await student.getByRole("button", { name: copy.homeworkUploadPhoto }).first().click()
    await expect(student.getByRole("heading", { name: copy.homeworkSubjectTitle })).toBeVisible()
    await student.getByRole("radio", { name: copy.homeworkNoSubject }).click()
    await student.locator(".note-dialog input[type=file]").setInputFiles([await photo(student, "1장"), await photo(student, "2장")])
    await expect(student.locator(".hw-photo-grid li")).toHaveCount(2)
    await student.getByRole("button", { name: new RegExp(copy.homeworkSubmit) }).click()
    await expect(student.locator(".note-dialog")).toHaveCount(0)
    const card = student.locator(".hw-cards .hw-card").first()
    await expect(card).toContainText(copy.homeworkWaitingStudent)
    await expect(card).toContainText(copy.homeworkNoSubjectTag)
    const mine = await student.evaluate(async headers => (await (await fetch("/api/v1/homework", { headers })).json()) as { id: string; pages: { id: string }[] }[], headers)
    expect(mine.length).toBe(before + 1)
    expect(mine[0].pages.length).toBe(2)

    // The teacher finds it under the member, draws on the first page and keeps a draft.
    await teacher.goto("/class-notes?tab=worksheets")
    const row = teacher.locator(".hw-rows .hw-row").first()
    await expect(row).toContainText(copy.homeworkStatusPending)
    await row.getByRole("button", { name: copy.homeworkMark }).click()
    const layer = teacher.locator(".hw-canvas svg")
    await expect(teacher.locator(".hw-canvas img")).toBeVisible()
    const box = (await layer.boundingBox())!
    await teacher.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5)
    await teacher.mouse.down()
    await teacher.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6, { steps: 5 })
    await teacher.mouse.up()
    await expect(layer.locator("path")).toHaveCount(1)
    // The eraser removes the stroke it touches and 되돌리기 brings it back.
    await teacher.getByRole("button", { name: copy.homeworkEraser }).click()
    await teacher.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.55)
    await expect(layer.locator("path")).toHaveCount(0)
    await teacher.getByRole("button", { name: copy.homeworkUndo }).click()
    await expect(layer.locator("path")).toHaveCount(1)
    await teacher.getByRole("button", { name: copy.homeworkSaveDraft, exact: true }).click()
    await expect(teacher.getByText(copy.homeworkDraftSaved)).toBeVisible()

    // A draft is not shown to the student.
    await student.reload()
    await expect(student.locator(".hw-cards .hw-card").first()).toContainText(copy.homeworkWaitingStudent)

    // Leaving and coming back keeps the strokes editable; saving releases the marking.
    await teacher.getByRole("button", { name: "목록으로" }).click()
    await expect(teacher.locator(".hw-rows .hw-row").first()).toContainText(copy.homeworkDraftTag)
    await teacher.locator(".hw-rows .hw-row").first().getByRole("button", { name: copy.homeworkMark }).click()
    await expect(teacher.locator(".hw-canvas svg path")).toHaveCount(1)
    await teacher.getByRole("button", { name: copy.homeworkSaveMarking, exact: true }).click()
    await expect(teacher.getByText(copy.homeworkMarkingSaved)).toBeVisible()

    await student.reload()
    const marked = student.locator(".hw-cards .hw-card").first()
    await expect(marked).toContainText(copy.homeworkMarkedStudent)
    await marked.click()
    await expect(student.locator(".hw-detail-side")).toContainText(copy.homeworkMarkedStudent)
    await expect(student.locator(".hw-detail-stage img")).toBeVisible()
    await student.locator(".hw-strip button").nth(1).click()
    await expect(student.locator(".hw-detail-side")).toContainText(copy.homeworkPageUnmarked)

    // The member list counts it as marked.
    await teacher.getByRole("button", { name: "목록으로" }).click()
    await expect(teacher.locator(".hw-rows .hw-row").first()).toContainText(copy.homeworkStatusMarked)
    await expect(teacher.locator(".hw-member-homework > header")).toContainText(fill(copy.homeworkMarkedCount, { count: "" }).trim())
  } finally {
    await teacherContext.close()
    await studentContext.close()
  }
})
