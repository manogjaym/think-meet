import type { HomeworkStroke } from "../generated/contracts"
import { FEATURE_IDS } from "../generated/feature-policy"
import { call } from "./api"

export { filterHomework, homeworkBadgeLabel, homeworkDefaultLesson, homeworkSubjects, homeworkSubjectsForLesson, homeworkTargetLessons, pendingHomeworkTotal, strokeNear } from "./homeworkLogic"

/** classroom.homework: photos submitted together, the teacher's pen marking per page, and showing them in a lesson. */
export const homeworkFeature = FEATURE_IDS.ClassroomHomework
export const HOMEWORK_PAGE_LIMIT = 10
export const MARKING_COLORS = ["#e5484d", "#2f6bff"] as const
/** Pen width as a fraction of the page width. */
export const MARKING_WIDTH = 0.005

export const homeworkTarget = (signal?: AbortSignal) => call("getHomeworkTarget", { signal })
export const homeworkList = (query: { month?: string; studentId?: string }, signal?: AbortSignal) => call("listHomework", { query, signal })
export const homeworkStudents = (signal?: AbortSignal) => call("listHomeworkStudents", { signal })
export const homeworkMarking = (pageId: string, signal?: AbortSignal) => call("getHomeworkMarking", { params: { id: pageId }, signal })

export function submitHomeworkPage(homeworkId: string, page: number, file: Blob, requestId: string, subjectId: string | undefined, signal?: AbortSignal, lessonId?: string) {
  const body = new FormData()
  body.append("file", file, file.type === "image/png" ? "image.png" : "image.jpg")
  body.append("requestId", requestId)
  body.append("page", String(page))
  if (subjectId) body.append("subjectId", subjectId)
  if (lessonId) body.append("lessonId", lessonId)
  return call("submitHomeworkPage", { params: { id: homeworkId }, body, signal })
}

export function saveHomeworkMarking(pageId: string, file: Blob, draft: boolean, strokes: HomeworkStroke[], requestId: string, signal?: AbortSignal) {
  const body = new FormData()
  body.append("file", file, "marking.jpg")
  body.append("requestId", requestId)
  body.append("draft", String(draft))
  body.append("strokes", JSON.stringify(strokes))
  return call("saveHomeworkMarking", { params: { id: pageId }, body, signal })
}

/** Draws the strokes over the page photo and returns the JPEG the student will see. */
export async function flattenMarking(photo: Blob, strokes: HomeworkStroke[]): Promise<Blob> {
  const bitmap = await createImageBitmap(photo)
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext("2d")!
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  context.lineCap = "round"
  context.lineJoin = "round"
  for (const stroke of strokes) {
    context.strokeStyle = stroke.color
    context.lineWidth = Math.max(1, stroke.width * canvas.width)
    context.beginPath()
    for (let index = 0; index + 1 < stroke.points.length; index += 2) {
      const x = stroke.points[index] * canvas.width, y = stroke.points[index + 1] * canvas.height
      if (index) context.lineTo(x, y); else context.moveTo(x, y)
    }
    // A tap leaves a dot.
    if (stroke.points.length === 2) context.lineTo(stroke.points[0] * canvas.width + 0.01, stroke.points[1] * canvas.height)
    context.stroke()
  }
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("이미지를 만들지 못했어요.")), "image/jpeg", 0.9))
}
