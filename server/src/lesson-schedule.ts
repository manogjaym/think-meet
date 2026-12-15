import { z } from 'zod'
import { ApiError } from './errors'
import { lessonOccurrences } from './lesson-series'

/** classroom.schedule: every 1:1 lesson made from a member schedule lasts this long. */
export const SCHEDULE_LESSON_MINUTES = 40
const LESSON_MS = SCHEDULE_LESSON_MINUTES * 60_000
const SEOUL_OFFSET = 9 * 60 * 60 * 1000

export const lessonScheduleInput = z.object({
  studentId: z.string().uuid('회원을 선택해 주세요.'),
  startsAt: z.string().datetime({ offset: true }),
  repeat: z.object({
    weekdays: z.array(z.number().int().min(1).max(7)).min(1, '수업 요일을 한 개 이상 선택해 주세요.').max(7)
      .refine(days => new Set(days).size === days.length, '중복된 요일이 있습니다.'),
    until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '반복 종료일을 확인해 주세요.')
      .refine(value => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), '반복 종료일을 확인해 주세요.'),
  }).nullable().optional(),
  skipConflicts: z.boolean().default(false),
})
export const lessonRescheduleInput = z.object({
  startsAt: z.string().datetime({ offset: true }),
  scope: z.enum(['ONE', 'FOLLOWING']).default('ONE'),
})

export type Slot = { startsAt: Date; endsAt: Date }
/** A lesson that already occupies the teacher's time. Lessons without an end time count as one schedule lesson long. */
export type BusyLesson = { id: string; startsAt: Date; endsAt: Date | null }

/** Lesson times of a schedule: one lesson, or one per chosen weekday from the start date through `until` (Asia/Seoul). */
export function scheduleSlots(data: z.infer<typeof lessonScheduleInput>): Slot[] {
  const start = Date.parse(data.startsAt)
  const first = { startsAt: new Date(start), endsAt: new Date(start + LESSON_MS) }
  if (!data.repeat) return [first]
  return lessonOccurrences(first.startsAt.toISOString(), first.endsAt.toISOString(), { frequency: 'WEEKLY', ...data.repeat }) as Slot[]
}

const busyEnd = (lesson: BusyLesson) => (lesson.endsAt ?? new Date(lesson.startsAt.getTime() + LESSON_MS)).getTime()
/** The first busy lesson that shares any time with `slot`; touching ends do not overlap. */
export const conflictOf = (slot: Slot, busy: BusyLesson[]) => busy.find(lesson => lesson.startsAt.getTime() < slot.endsAt.getTime() && busyEnd(lesson) > slot.startsAt.getTime())

/** Splits slots into those the teacher is free for and those that overlap another lesson. */
export function splitConflicts(slots: Slot[], busy: BusyLesson[]) {
  const free: Slot[] = [], taken: Slot[] = []
  for (const slot of slots) (conflictOf(slot, busy) ? taken : free).push(slot)
  return { free, taken }
}

/** Asia/Seoul calendar date (YYYY-MM-DD) of an instant. */
export const seoulDate = (time: Date) => new Date(time.getTime() + SEOUL_OFFSET).toISOString().slice(0, 10)

export function assertFuture(startsAt: Date, now = Date.now()) {
  if (startsAt.getTime() < now - 60_000) throw new ApiError('VALIDATION', '현재 시간 이후로 정해 주세요.')
}
