import type { ClassNoteCapture, ClassNoteLesson, Lesson, User } from "../generated/contracts"

/*
 * Lesson records and attendance views derived from the lesson list (no extra API): each lesson already carries
 * who joined and left when. Pure functions only, so they are unit tested.
 */

/** A lesson is shown as "late" when the member's first entry is this many minutes after the scheduled start. */
export const LATE_MINUTES = 5
const DEFAULT_LESSON_MS = 40 * 60_000
const SEOUL_OFFSET = 9 * 3_600_000

/** One sitting: a lesson and the lessons a subject change continued it as (classroom.subject-switch), oldest first. */
export type Sitting = { id: string; lessons: Lesson[] }
export function lessonSittings(lessons: Lesson[]): Sitting[] {
  const byId = new Map(lessons.map(lesson => [lesson.id, lesson]))
  const continued = new Set(lessons.flatMap(lesson => lesson.nextLessonId && byId.has(lesson.nextLessonId) ? [lesson.nextLessonId] : []))
  return lessons.filter(lesson => !continued.has(lesson.id)).map(head => {
    const chain = [head]
    for (let next = head.nextLessonId && byId.get(head.nextLessonId); next && chain.length < 20; next = next.nextLessonId && byId.get(next.nextLessonId)) chain.push(next)
    return { id: chain[chain.length - 1].id, lessons: chain }
  })
}

/** When the user was connected during the sitting: merged [start, end] pairs in ms. Open intervals end with the lesson. */
export function attendanceIntervals(sitting: Sitting, userId: string, now: number): [number, number][] {
  const raw = sitting.lessons.flatMap(lesson => (lesson.attendance ?? []).filter(row => row.userId === userId)
    .map(row => [Date.parse(row.joinedAt), Date.parse(row.leftAt ?? lesson.endedAt ?? new Date(now).toISOString())] as [number, number]))
    .filter(([start, end]) => end > start).sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  // Entries a few seconds apart (a subject change, a quick reconnect) count as one stay.
  for (const [start, end] of raw) {
    const last = merged[merged.length - 1]
    if (last && start - last[1] <= 5_000) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  return merged
}

export type RecordState = "held" | "absent" | "cancelled" | "notHeld"
export type LessonRecord = {
  sitting: Sitting
  student?: User
  scheduledStart: number
  scheduledEnd: number
  /** held: the member attended · absent: ended without the member · cancelled · notHeld: the time passed and the teacher never opened it. */
  state: RecordState
  joinedAt?: number
  leftAt?: number
  /** Times the member came back after dropping out. */
  rejoins: number
  minutes: number
  teacherJoinedAt?: number
  lateMinutes: number
}

/** The record of a finished, cancelled or missed sitting; null while it is upcoming or live. */
export function lessonRecord(sitting: Sitting, now: number): LessonRecord | null {
  const first = sitting.lessons[0], last = sitting.lessons[sitting.lessons.length - 1]
  const scheduledStart = Date.parse(first.startsAt)
  const scheduledEnd = first.endsAt ? Date.parse(first.endsAt) : scheduledStart + DEFAULT_LESSON_MS
  const student = first.students[0]
  const base = { sitting, student, scheduledStart, scheduledEnd, rejoins: 0, minutes: 0, lateMinutes: 0 }
  // A lesson cancelled ahead of time (for example by a schedule change) is not a record until its time has passed.
  if (last.status === "CANCELLED") return scheduledStart <= now ? { ...base, state: "cancelled" } : null
  if (last.status === "SCHEDULED") return scheduledEnd < now ? { ...base, state: "notHeld" } : null
  if (last.status !== "ENDED") return null
  const teacher = attendanceIntervals(sitting, first.teacher.id, now)
  const stays = student ? attendanceIntervals(sitting, student.id, now) : []
  if (!stays.length) return { ...base, state: "absent", teacherJoinedAt: teacher[0]?.[0] }
  return {
    ...base, state: "held", joinedAt: stays[0][0], leftAt: stays[stays.length - 1][1], rejoins: stays.length - 1,
    minutes: Math.round(stays.reduce((total, [start, end]) => total + end - start, 0) / 60_000),
    teacherJoinedAt: teacher[0]?.[0], lateMinutes: Math.max(0, Math.floor((stays[0][0] - scheduledStart) / 60_000)),
  }
}

/** Records of the teacher's own lessons, newest scheduled start first. */
export function teacherRecords(lessons: Lesson[], teacherId: string, now: number): LessonRecord[] {
  return lessonSittings(lessons.filter(lesson => lesson.teacher.id === teacherId))
    .flatMap(sitting => lessonRecord(sitting, now) ?? []).sort((a, b) => b.scheduledStart - a.scheduledStart)
}

/** One entry in a student's 수업 기록 tab: either a saved screen capture or an attended ended lesson with no captures. */
export type StudentRecordEntry = { lesson: ClassNoteLesson; time: string; capture?: ClassNoteCapture }

/**
 * Student's 수업 기록 entries: saved screen captures plus every attended ended lesson that has no capture yet,
 * so completing a lesson always appears in the student's records and contributes its subject tags.
 */
export function studentRecordEntries(userId: string, lessons: Lesson[], captures: ClassNoteCapture[]): StudentRecordEntry[] {
  const capturedLessons = new Set(captures.map(capture => capture.lesson.id))
  const completedLessons: StudentRecordEntry[] = lessons
    .filter(lesson => lesson.status === "ENDED" && !capturedLessons.has(lesson.id) && Boolean(lesson.attendance?.some(row => row.userId === userId)))
    .map(lesson => ({
      lesson: {
        id: lesson.id,
        title: lesson.title,
        startsAt: lesson.startsAt,
        teacherName: lesson.teacher.name,
        ...(lesson.subject ? { subject: lesson.subject } : {}),
      },
      time: lesson.endedAt ?? lesson.startsAt,
    }))
  return [
    ...captures.map(capture => ({ lesson: capture.lesson, time: capture.image.createdAt, capture })),
    ...completedLessons,
  ]
}

/** Asia/Seoul calendar parts of an instant. */
export const seoulDay = (time: number) => new Date(time + SEOUL_OFFSET).toISOString().slice(0, 10)
export const seoulMonth = (time: number) => seoulDay(time).slice(0, 7)
export const seoulClock = (time: number) => new Date(time + SEOUL_OFFSET).toISOString().slice(11, 16)

export function recordsSummary(records: LessonRecord[]) {
  const held = records.filter(record => record.state === "held")
  return {
    ended: records.filter(record => record.state === "held" || record.state === "absent").length,
    averageMinutes: held.length ? Math.round(held.reduce((total, record) => total + record.minutes, 0) / held.length) : null,
    late: held.filter(record => record.lateMinutes >= LATE_MINUTES).length,
    notHeld: records.filter(record => record.state === "cancelled" || record.state === "notHeld").length,
  }
}

/** Subjects taught in the sitting, in order, without repeats. */
export const sittingSubjects = (sitting: Sitting) => [...new Map(sitting.lessons.flatMap(lesson => lesson.subject ? [[lesson.subject.id, lesson.subject.name] as const] : [])).values()]

export type MemberSchedule = { seriesId: string; weekdays: number[]; time: string; endTime: string; from: string; until: string; count: number }
/** The member's weekly schedules: lessons of one repeat series that have not started yet. Weekdays are 1 (Mon) to 7 (Sun). */
export function memberSchedules(lessons: Lesson[], studentId: string, now: number): MemberSchedule[] {
  const series = new Map<string, Lesson[]>()
  for (const lesson of lessons) {
    if (!lesson.seriesId || lesson.status !== "SCHEDULED" || Date.parse(lesson.startsAt) <= now || !lesson.students.some(student => student.id === studentId)) continue
    series.set(lesson.seriesId, [...(series.get(lesson.seriesId) ?? []), lesson])
  }
  return [...series].map(([seriesId, rows]) => {
    rows.sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    const starts = rows.map(row => Date.parse(row.startsAt))
    const weekdays = [...new Set(starts.map(time => new Date(time + SEOUL_OFFSET).getUTCDay() || 7))].sort((a, b) => a - b)
    const end = rows[0].endsAt ? Date.parse(rows[0].endsAt) : starts[0] + DEFAULT_LESSON_MS
    return { seriesId, weekdays, time: seoulClock(starts[0]), endTime: seoulClock(end), from: seoulDay(starts[0]), until: seoulDay(starts[starts.length - 1]), count: rows.length }
  }).sort((a, b) => a.from.localeCompare(b.from))
}

const WEEKDAY_NAMES = ["월", "화", "수", "목", "금", "토", "일"]
/** "매주 화 · 금 18:00 ~ 18:40" */
export const scheduleLabel = (schedule: MemberSchedule) => `매주 ${schedule.weekdays.map(day => WEEKDAY_NAMES[day - 1]).join(" · ")} ${schedule.time} ~ ${schedule.endTime}`
export const scheduleChip = (schedule: MemberSchedule) => `${schedule.weekdays.map(day => WEEKDAY_NAMES[day - 1]).join(" · ")} ${schedule.time}`
