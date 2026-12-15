// classroom.schedule: lesson times, overlaps and free times of a member schedule, in Korea time.
// The screens use this for guidance; the server (server/src/lesson-schedule.ts) decides with the same rules.
import { MAX_SERIES_LESSONS, repeatDates, weekdayOf } from "./lessonRepeat.ts"
import { addDays, koreaDate } from "./schedule.ts"

export const LESSON_MINUTES = 40
const LESSON_MS = LESSON_MINUTES * 60_000
/** Suggested start times: every 30 minutes from 09:00 to 21:30. */
const SUGGESTION_TIMES = Array.from({ length: 26 }, (_, index) => `${String(9 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`)

export type SchedulePlan = {
  /** First date (YYYY-MM-DD) and start time (HH:mm), Asia/Seoul. */
  date: string
  time: string
  repeat: boolean
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  weekdays: number[]
  /** Repeat length in weeks; ignored when `until` is set. */
  weeks: number
  /** Explicit last date (YYYY-MM-DD, inclusive). */
  until?: string
}
export type BusyLesson = { id: string; startsAt: string; endsAt: string | null; status: string }
export type Slot = { date: string; start: number; end: number }

export const instantOf = (date: string, time: string) => Date.parse(`${date}T${time}:00+09:00`)
const slotOf = (date: string, time: string): Slot => { const start = instantOf(date, time); return { date, start, end: start + LESSON_MS } }
/** "16:40" for a lesson that starts at "16:00". */
export function endTimeOf(time: string) {
  const [hour, minute] = time.split(":").map(Number)
  const total = (hour * 60 + minute + LESSON_MINUTES) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
}
/** Last lesson date of a repeat: the chosen end date, or `weeks` full weeks from the start date. */
export const planUntil = (plan: SchedulePlan) => plan.until ?? addDays(plan.date, plan.weeks * 7 - 1)

/** Lesson dates of the plan. A repeat keeps at most MAX_SERIES_LESSONS + 1 dates so callers can report the limit. */
export function planDates(plan: SchedulePlan) {
  if (!plan.repeat) return [plan.date]
  return repeatDates(plan.date, planUntil(plan), "WEEKLY", plan.weekdays)
}
export const planSlots = (plan: SchedulePlan) => planDates(plan).map(date => slotOf(date, plan.time))

const occupies = (lesson: BusyLesson) => lesson.status === "SCHEDULED" || lesson.status === "LIVE"
/** The lesson that shares any time with the slot; touching ends do not overlap. Lessons without an end count as 40 minutes. */
export function conflictOf<T extends BusyLesson>(slot: Slot, lessons: T[], ignoreIds: readonly string[] = []) {
  return lessons.find(lesson => {
    if (!occupies(lesson) || ignoreIds.includes(lesson.id)) return false
    const start = Date.parse(lesson.startsAt)
    return start < slot.end && (lesson.endsAt ? Date.parse(lesson.endsAt) : start + LESSON_MS) > slot.start
  })
}
/** Slots of the plan that overlap another lesson, with that lesson. */
export function planConflicts<T extends BusyLesson>(plan: SchedulePlan, lessons: T[], ignoreIds: readonly string[] = []) {
  return planSlots(plan).flatMap(slot => { const lesson = conflictOf(slot, lessons, ignoreIds); return lesson ? [{ slot, lesson }] : [] })
}

/** Current time in Korea, as HH:mm (24-hour). */
export function koreaTime(now: Date | number = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(now))
  const hour = parts.find(item => item.type === "hour")?.value ?? "00"
  const minute = parts.find(item => item.type === "minute")?.value ?? "00"
  return `${hour}:${minute}`
}

/**
 * Up to `count` start times at which every date is free, nearest to `around` first and shown in time order.
 */
export function freeTimes(dates: string[], around: string, lessons: BusyLesson[], options: { ignoreIds?: readonly string[]; count?: number; now?: number } = {}) {
  const { ignoreIds = [], count = 4 } = options
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  return SUGGESTION_TIMES
    .filter(time => time !== around && dates.length > 0 && dates.every(date => { const slot = slotOf(date, time); return !conflictOf(slot, lessons, ignoreIds) }))
    .sort((a, b) => Math.abs(minutes(a) - minutes(around)) - Math.abs(minutes(b) - minutes(around)) || minutes(a) - minutes(b))
    .slice(0, count)
    .sort()
}

export type PlanProblem = "past" | "weekdays" | "until" | "empty" | "limit"
/** Why the plan cannot be saved as it is, before looking at overlaps. Earlier times are allowed. */
export function planProblem(plan: SchedulePlan, _now = Date.now()): PlanProblem | undefined {
  if (plan.repeat) {
    if (!plan.weekdays.length) return "weekdays"
    if (planUntil(plan) < plan.date) return "until"
    const dates = planDates(plan)
    if (!dates.length) return "empty"
    if (dates.length > MAX_SERIES_LESSONS) return "limit"
  }
  return undefined
}

/** A plan for a new schedule: today at the current Korea time, repeating on that weekday for four weeks once repeat is turned on. */
export function defaultPlan(now: Date | number = Date.now()): SchedulePlan {
  const date = koreaDate(now)
  return { date, time: koreaTime(now), repeat: false, weekdays: [weekdayOf(date) ?? 1], weeks: 4 }
}

/** Request body of createLessonSchedule. */
export function scheduleInput(plan: SchedulePlan, studentId: string, skipConflicts: boolean) {
  return {
    studentId, startsAt: new Date(instantOf(plan.date, plan.time)).toISOString(), skipConflicts,
    repeat: plan.repeat ? { weekdays: [...plan.weekdays].sort(), until: planUntil(plan) } : null,
  }
}
