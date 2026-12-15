// Schedule helpers for the home screens. Pure functions in Korea time so they can be unit tested.
export type ScheduleLesson = {
  id: string
  startsAt: string
  endsAt: string | null
  startedAt?: string | null
  status: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED"
  dateISO: string
  startTime: string
  endTime: string
  teacher?: { id: string }
  participants?: Array<{ userId: string }>
}

const DAY = 86_400_000
const weekdays = ["일", "월", "화", "수", "목", "금", "토"]

/** Calendar date in Korea, as YYYY-MM-DD. */
export const koreaDate = (now: Date | number = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now))
const utcNoon = (dateISO: string) => Date.parse(`${dateISO}T12:00:00Z`)
export const addDays = (dateISO: string, days: number) => new Date(utcNoon(dateISO) + days * DAY).toISOString().slice(0, 10)
/** 0 = Sunday … 6 = Saturday. */
export const weekdayOf = (dateISO: string) => new Date(utcNoon(dateISO)).getUTCDay()
export const weekdayLabel = (dateISO: string) => weekdays[weekdayOf(dateISO)]
/** "12월 11일 (금)" */
export const dateLabel = (dateISO: string) => `${Number(dateISO.slice(5, 7))}월 ${Number(dateISO.slice(8, 10))}일 (${weekdayLabel(dateISO)})`
/** "오후 6:00" */
export function clockLabel(time: string) {
  const [hour, minute] = time.split(":").map(Number)
  return `${hour < 12 ? "오전" : "오후"} ${hour % 12 || 12}:${String(minute).padStart(2, "0")}`
}

/** Monday to Sunday of the week that contains `dateISO`. */
export function weekDates(dateISO: string) {
  const monday = addDays(dateISO, -((weekdayOf(dateISO) + 6) % 7))
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

/** Calendar rows (Monday first) of the month `offset` months from the one that contains `dateISO`; null pads outside the month. */
export function monthGrid(dateISO: string, offset = 0) {
  const base = new Date(Date.UTC(Number(dateISO.slice(0, 4)), Number(dateISO.slice(5, 7)) - 1 + offset, 1, 12))
  const year = base.getUTCFullYear(), month = base.getUTCMonth()
  const days = new Date(Date.UTC(year, month + 1, 0, 12)).getUTCDate()
  const iso = (day: number) => `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
  const cells: (string | null)[] = [...Array((base.getUTCDay() + 6) % 7).fill(null), ...Array.from({ length: days }, (_, index) => iso(index + 1))]
  while (cells.length % 7) cells.push(null)
  return { year, month: month + 1, weeks: Array.from({ length: cells.length / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7)) }
}

const byStart = (a: ScheduleLesson, b: ScheduleLesson) => Date.parse(a.startsAt) - Date.parse(b.startsAt)
/** Lessons on one Korea date, earliest first. Cancelled lessons are not part of a schedule. */
export const lessonsOn = <T extends ScheduleLesson>(lessons: T[], dateISO: string) => lessons.filter(lesson => lesson.dateISO === dateISO && lesson.status !== "CANCELLED").sort(byStart)

export type StudentFocus<T> =
  | { kind: "live" | "today" | "next" | "done"; lesson: T; following?: T }
  | { kind: "empty" }

const DEFAULT_LESSON_MS = 40 * 60_000
const teacherInLesson = (lesson: ScheduleLesson) =>
  Boolean(lesson.teacher && lesson.participants?.some(participant => participant.userId === lesson.teacher!.id))
const byStartedDesc = (a: ScheduleLesson, b: ScheduleLesson) =>
  (Date.parse(b.startedAt ?? "") || 0) - (Date.parse(a.startedAt ?? "") || 0) || byStart(a, b)
const expectedEndMs = (lesson: ScheduleLesson) =>
  lesson.endsAt ? Date.parse(lesson.endsAt) : Date.parse(lesson.startsAt) + DEFAULT_LESSON_MS

/**
 * The one lesson a student's home shows:
 * 1) A LIVE lesson where the teacher is currently in the room, regardless of schedule.
 * 2) The nearest upcoming scheduled lesson (preferring today's not-yet-elapsed lesson, then today's finished, then future).
 */
export function studentFocus<T extends ScheduleLesson>(lessons: T[], now: Date | number = Date.now()): StudentFocus<T> {
  const nowMs = new Date(now).getTime()
  const today = koreaDate(nowMs)
  const live = lessons.filter(lesson => lesson.status === "LIVE" && teacherInLesson(lesson)).sort(byStartedDesc)[0]
  if (live) return { kind: "live", lesson: live }
  // A scheduled lesson whose day has passed was missed; it is not the next lesson.
  const upcoming = lessons.filter(lesson => lesson.status === "SCHEDULED" && lesson.dateISO >= today).sort(byStart)
  const todayScheduled = upcoming.filter(lesson => lesson.dateISO === today)
  if (todayScheduled.length) {
    const nearestToday = todayScheduled.find(lesson => expectedEndMs(lesson) > nowMs) ?? todayScheduled[0]
    return { kind: "today", lesson: nearestToday }
  }
  const next = upcoming[0]
  const done = lessons.filter(lesson => lesson.status === "ENDED" && lesson.dateISO === today).sort(byStart).at(-1)
  if (done) return { kind: "done", lesson: done, following: next }
  return next ? { kind: "next", lesson: next } : { kind: "empty" }
}

/** Whole minutes until the lesson starts; negative once it should have started. */
export const minutesUntil = (lesson: ScheduleLesson, now: Date | number = Date.now()) => Math.ceil((Date.parse(lesson.startsAt) - new Date(now).getTime()) / 60_000)

/** How a child is called by name: 박서준 → 서준아, 김민지 → 민지야. Names that are not Korean are used as they are. */
export function callName(name: string) {
  const full = name.trim()
  if (!/^[가-힣]+$/.test(full)) return full
  const given = full.length >= 3 ? full.slice(1) : full
  return given + ((given.charCodeAt(given.length - 1) - 0xac00) % 28 ? "아" : "야")
}
