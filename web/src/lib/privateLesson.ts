import type { MeetingSnapshot } from "./meeting"

/**
 * meeting.private-lesson as seen by one viewer. The server already hides content from waiting students
 * (they get no `studentId`) and stops their media; `hidden` keeps their tiles and sound out of the private lesson.
 * meeting.observer: observers watch everyone and never wait.
 */
export function privateLessonView(snapshot: MeetingSnapshot | null | undefined, userId: string, observer = false) {
  const privateLesson = snapshot?.privateLesson
  if (!snapshot || !privateLesson) return { active: false, waiting: false, studentId: undefined, hidden: (_identity: string) => false }
  const teacherId = snapshot.lesson.teacher.id
  const waiting = !observer && userId !== teacherId && privateLesson.studentId !== userId
  return {
    active: true, waiting, studentId: privateLesson.studentId,
    hidden: (identity: string) => !observer && !waiting && identity !== teacherId && identity !== privateLesson.studentId,
  }
}
