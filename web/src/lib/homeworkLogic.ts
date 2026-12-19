import type { ClassNoteLesson, Homework, HomeworkStroke, HomeworkStudent, HomeworkTarget, TeacherSubject } from "../generated/contracts"

/* classroom.homework: logic without browser or network dependencies (unit tested). */

/** Total count of unmarked homework items across the teacher's roster. */
export function pendingHomeworkTotal(rows: readonly Pick<HomeworkStudent, "pending">[]): number {
  return rows.reduce((sum, row) => sum + (row.pending > 0 ? row.pending : 0), 0)
}

/** Display label for the teacher navigation badge; empty when nothing waits for marking. */
export function homeworkBadgeLabel(count: number): string {
  if (count <= 0) return ""
  return count > 99 ? "99+" : String(count)
}

/** Subjects that appear in a list of homework, in first-seen order. */
export function homeworkSubjects(items: Homework[]) {
  const subjects = new Map<string, string>()
  for (const item of items) if (item.subject) subjects.set(item.subject.id, item.subject.name)
  return [...subjects].map(([id, name]) => ({ id, name }))
}

/** `""` keeps everything, `"none"` keeps homework without a subject. */
export const filterHomework = (items: Homework[], subject: string) =>
  subject === "" ? items : items.filter(item => subject === "none" ? !item.subject : item.subject?.id === subject)

/** Selectable lessons from a homework target, with the default (most recently completed) lesson first. */
export function homeworkTargetLessons(target: HomeworkTarget | undefined): ClassNoteLesson[] {
  if (!target) return []
  if (target.lessons?.length) return target.lessons
  return target.lesson ? [target.lesson] : []
}

/** Default target lesson for homework submission (most recently completed lesson first). */
export function homeworkDefaultLesson(target: HomeworkTarget | undefined): ClassNoteLesson | undefined {
  return target?.lesson ?? target?.lessons?.[0]
}

/** Subjects available when submitting for `selectedLesson`, with that lesson's subject first. */
export function homeworkSubjectsForLesson(target: HomeworkTarget | undefined, selectedLesson: ClassNoteLesson | undefined): TeacherSubject[] {
  if (!target) return []
  const map = new Map<string, TeacherSubject>()
  if (selectedLesson?.subject) map.set(selectedLesson.subject.id, selectedLesson.subject)
  const sameTeacher = !selectedLesson || !target.lesson || selectedLesson.teacherName === target.lesson.teacherName
  const pool = sameTeacher
    ? target.subjects
    : homeworkTargetLessons(target).filter(item => item.teacherName === selectedLesson.teacherName).flatMap(item => item.subject ? [item.subject] : [])
  for (const subject of pool) if (!map.has(subject.id)) map.set(subject.id, subject)
  return [...map.values()]
}

/** True when the point is within `reach` (page fraction) of any segment of the stroke; used by the eraser. */
export function strokeNear(stroke: HomeworkStroke, x: number, y: number, reach: number) {
  const points = stroke.points
  for (let index = 0; index + 1 < points.length; index += 2) {
    const ax = points[index], ay = points[index + 1]
    // The last point (or a single dot) is checked as a zero-length segment.
    const bx = points[index + 2] ?? ax, by = points[index + 3] ?? ay
    const length = (bx - ax) ** 2 + (by - ay) ** 2
    const along = length ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0
    if (Math.hypot(ax + along * (bx - ax) - x, ay + along * (by - ay) - y) <= reach) return true
  }
  return false
}
