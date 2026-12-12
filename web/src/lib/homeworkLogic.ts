import type { Homework, HomeworkStroke } from "../generated/contracts"

/* classroom.homework: logic without browser or network dependencies (unit tested). */

/** Subjects that appear in a list of homework, in first-seen order. */
export function homeworkSubjects(items: Homework[]) {
  const subjects = new Map<string, string>()
  for (const item of items) if (item.subject) subjects.set(item.subject.id, item.subject.name)
  return [...subjects].map(([id, name]) => ({ id, name }))
}

/** `""` keeps everything, `"none"` keeps homework without a subject. */
export const filterHomework = (items: Homework[], subject: string) =>
  subject === "" ? items : items.filter(item => subject === "none" ? !item.subject : item.subject?.id === subject)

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
