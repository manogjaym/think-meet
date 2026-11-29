import type { MeetingSnapshot } from "./meeting"

/**
 * meeting.private-lesson as seen by one viewer. The server already hides content from waiting students
 * (they get no `studentId`) and stops their media; `hidden` keeps their tiles and sound out of the private lesson.
 */
export function privateLessonView(snapshot: MeetingSnapshot | null | undefined, userId: string) {
  const privateLesson = snapshot?.privateLesson
  if (!snapshot || !privateLesson) return { active: false, waiting: false, studentId: undefined, hidden: (_identity: string) => false }
  const teacherId = snapshot.lesson.teacher.id
  const waiting = userId !== teacherId && privateLesson.studentId !== userId
  return {
    active: true, waiting, studentId: privateLesson.studentId,
    hidden: (identity: string) => !waiting && identity !== teacherId && identity !== privateLesson.studentId,
  }
}
