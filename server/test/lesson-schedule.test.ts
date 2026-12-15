import 'reflect-metadata'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Lessons } from '../src/lessons'
import { conflictOf, lessonScheduleInput, scheduleSlots, splitConflicts } from '../src/lesson-schedule'
import type { User } from '../src/generated/contracts'

// 2030-01-07 is a Monday. 16:00 Asia/Seoul = 07:00 UTC.
const at = (day: number, time = '07:00') => `2030-01-${String(day).padStart(2, '0')}T${time}:00.000Z`
const seoul = (value: Date | string) => new Date(new Date(value).getTime() + 9 * 3600_000).toISOString().slice(0, 16)
const code = async (run: () => Promise<unknown>) => {
  try { await run() } catch (error: any) { return error.getResponse?.().code ?? error.issues?.[0]?.message ?? error.message }
  return 'accepted'
}
const teacher: User = { id: randomUUID(), role: 'teacher', name: 'Teacher', username: 'teacher' }
const studentId = randomUUID()

/** In-memory lessons table with just the queries the schedule code uses. */
function service(rows: any[] = []) {
  const lesson = {
    create: async ({ data }: any) => { const row = { ...data, id: randomUUID(), status: 'SCHEDULED' }; rows.push(row); return { ...row, members: [] } },
    findMany: async ({ where }: any) => rows.filter(row => row.teacherId === teacher.id
      && (!where.status?.in || where.status.in.includes(row.status)) && (!where.status || typeof where.status !== 'string' || row.status === where.status)
      && !(where.id?.notIn || []).includes(row.id) && (!where.id?.in || where.id.in.includes(row.id)) && (!where.seriesId || row.seriesId === where.seriesId)
      && (!where.startsAt?.gte || row.startsAt >= where.startsAt.gte) && (!where.startsAt?.lt || row.startsAt < where.startsAt.lt))
      .sort((a, b) => a.startsAt - b.startsAt)
      // Rows made through `create` keep Prisma's nested write shape; readers get the member list.
      .map(row => Array.isArray(row.members) ? row : { ...row, members: row.members?.create ?? [] }),
    findUnique: async ({ where }: any) => rows.find(row => row.id === where.id) ?? null,
    updateMany: async ({ where, data }: any) => {
      const ids = typeof where.id === 'string' ? [where.id] : where.id.in
      const matched = rows.filter(item => ids.includes(item.id) && item.status === where.status)
      matched.forEach(row => Object.assign(row, data))
      return { count: matched.length }
    },
  }
  const db: any = {
    lesson, teacherStudent: { count: async () => 1 },
    user: { findUnique: async () => ({ name: '박서준' }), findMany: async () => [teacher] },
    lessonMember: { findMany: async () => [] }, attendance: { findMany: async () => [] },
    $transaction: async (fn: any) => { const before = rows.map(row => ({ ...row })); try { return await fn({ lesson }) } catch (error) { rows.splice(0, rows.length, ...before); throw error } },
  }
  const lessons = new Lessons(db, {} as any, { notifyUsers() {}, notifyAllUsers() {} } as any)
  lessons.broadcast = async () => {}
  return { lessons, rows }
}
const existing = (startsAt: string, minutes: number | null = 40, extra: object = {}) => ({
  id: randomUUID(), teacherId: teacher.id, status: 'SCHEDULED', members: [], startsAt: new Date(startsAt),
  endsAt: minutes === null ? null : new Date(Date.parse(startsAt) + minutes * 60_000), ...extra,
})

test('a schedule is one 40-minute lesson, or one per chosen weekday from the start date', () => {
  const once = scheduleSlots(lessonScheduleInput.parse({ studentId, startsAt: at(9) }))
  assert.deepEqual(once.map(slot => [seoul(slot.startsAt), seoul(slot.endsAt)]), [['2030-01-09T16:00', '2030-01-09T16:40']])
  // Starting on a Wednesday with Tuesday and Friday chosen: the first lesson is that Friday.
  const weekly = scheduleSlots(lessonScheduleInput.parse({ studentId, startsAt: at(9), repeat: { weekdays: [2, 5], until: '2030-01-22' } }))
  assert.deepEqual(weekly.map(slot => seoul(slot.startsAt)), ['2030-01-11T16:00', '2030-01-15T16:00', '2030-01-18T16:00', '2030-01-22T16:00'])
  assert.ok(weekly.every(slot => slot.endsAt.getTime() - slot.startsAt.getTime() === 40 * 60_000))
})

test('lessons overlap when they share any time; touching ends and cancelled lessons do not', () => {
  const [slot] = scheduleSlots(lessonScheduleInput.parse({ studentId, startsAt: at(9) }))
  assert.ok(conflictOf(slot, [existing(at(9, '06:30'))]))
  assert.equal(conflictOf(slot, [existing(at(9, '06:20')), existing(at(9, '07:40'))]), undefined)
  // A lesson without an end time is treated as 40 minutes long.
  assert.ok(conflictOf(slot, [existing(at(9, '06:30'), null)]))
  assert.equal(conflictOf(slot, [existing(at(9, '06:10'), null)]), undefined)
  assert.equal(splitConflicts([slot], []).free.length, 1)
})

test('creating a schedule refuses overlaps unless they are skipped, and links repeated lessons', async () => {
  const busy = existing(at(15))
  const { lessons, rows } = service([busy, existing(at(11), 40, { status: 'CANCELLED' })])
  const body = { studentId, startsAt: at(9), repeat: { weekdays: [2, 5], until: '2030-01-22' } }
  assert.equal(await code(() => lessons.createSchedule(teacher, body)), 'CONFLICT')
  assert.equal(rows.length, 2)

  const result = await lessons.createSchedule(teacher, { ...body, skipConflicts: true })
  assert.deepEqual(result.lessons.map(lesson => seoul(lesson.startsAt)), ['2030-01-11T16:00', '2030-01-18T16:00', '2030-01-22T16:00'])
  assert.deepEqual(result.skipped.map(seoul), ['2030-01-15T16:00'])
  const created = rows.slice(2)
  assert.equal(new Set(created.map(row => row.seriesId)).size, 1)
  assert.ok(created[0].seriesId && created.every(row => row.title === '박서준 화상 수업' && row.subjectId === undefined && row.members.create.length === 2))
  assert.deepEqual(result.lessons.map(lesson => lesson.seriesId), created.map(row => row.seriesId))

  const single = await service().lessons.createSchedule(teacher, { studentId, startsAt: at(9) })
  assert.equal(single.lessons[0].seriesId, undefined)
  assert.equal(await code(() => service([existing(at(9))]).lessons.createSchedule(teacher, { studentId, startsAt: at(9), skipConflicts: true })), 'VALIDATION')
  assert.equal(await code(() => service().lessons.createSchedule({ ...teacher, role: 'student' }, { studentId, startsAt: at(9) })), 'FORBIDDEN')
  const past = await service().lessons.createSchedule(teacher, { studentId, startsAt: '2020-01-06T07:00:00.000Z' })
  assert.equal(past.lessons.length, 1)
  assert.equal(await code(() => service().lessons.createSchedule(teacher, { studentId, startsAt: at(9), repeat: { weekdays: [], until: '2030-01-22' } })), '수업 요일을 한 개 이상 선택해 주세요.')
})

test('rescheduling moves one lesson or the rest of its series, and never onto another lesson', async () => {
  const seriesId = randomUUID()
  const series = [existing(at(8), 40, { seriesId }), existing(at(11), 40, { seriesId }), existing(at(15), 40, { seriesId })]
  const other = existing(at(15, '08:00'))
  const { lessons, rows } = service([...series, other])
  const starts = () => series.map(row => seoul(row.startsAt))

  // One lesson: a new day and time; its length stays 40 minutes.
  const one = await lessons.reschedule(series[0].id, teacher, { startsAt: at(9, '08:00') })
  assert.deepEqual(one.lessons.map(lesson => [seoul(lesson.startsAt), seoul(lesson.endsAt!)]), [['2030-01-09T17:00', '2030-01-09T17:40']])
  // From the second lesson on: the same time change; the last one would land on another lesson, so nothing moves.
  assert.equal(await code(() => lessons.reschedule(series[1].id, teacher, { startsAt: at(11, '08:00'), scope: 'FOLLOWING' })), 'CONFLICT')
  assert.deepEqual(starts(), ['2030-01-09T17:00', '2030-01-11T16:00', '2030-01-15T16:00'])
  const following = await lessons.reschedule(series[1].id, teacher, { startsAt: at(11, '06:00'), scope: 'FOLLOWING' })
  assert.deepEqual(following.lessons.map(lesson => seoul(lesson.startsAt)), ['2030-01-11T15:00', '2030-01-15T15:00'])
  assert.deepEqual(starts(), ['2030-01-09T17:00', '2030-01-11T15:00', '2030-01-15T15:00'])

  assert.equal(await code(() => lessons.reschedule(series[1].id, teacher, { startsAt: at(12, '06:00'), scope: 'FOLLOWING' })), 'VALIDATION')
  assert.equal(await code(() => lessons.reschedule(other.id, teacher, { startsAt: at(16), scope: 'FOLLOWING' })), 'VALIDATION')
  assert.equal(await code(() => lessons.reschedule(other.id, teacher, { startsAt: at(15, '08:00') })), 'VALIDATION')
  rows.find(row => row.id === other.id).status = 'LIVE'
  assert.equal(await code(() => lessons.reschedule(other.id, teacher, { startsAt: at(16) })), 'CONFLICT')
  assert.equal(await code(() => lessons.reschedule(series[0].id, { ...teacher, id: randomUUID() }, { startsAt: at(10) })), 'FORBIDDEN')
})

test('a member schedule is replaced from the next lesson on, and deleting it cancels what is left', async () => {
  const seriesId = randomUUID()
  const members = [{ userId: teacher.id }, { userId: studentId }]
  // Monday and Wednesday 16:00 for two weeks, plus one lesson of the series that already ended.
  const held = existing('2026-01-05T07:00:00.000Z', 40, { seriesId, members, status: 'ENDED' })
  const series = [7, 9, 14, 16].map(day => existing(at(day), 40, { seriesId, members, title: '박서준 화상 수업' }))
  const other = existing(at(15, '08:00'))
  const { lessons, rows } = service([held, ...series, other])
  const input = (extra: object = {}) => ({ studentId, startsAt: at(8, '08:00'), repeat: { weekdays: [2], until: '2030-01-22' }, ...extra })

  assert.equal(await code(() => lessons.replaceSchedule(randomUUID(), teacher, input())), 'NOT_FOUND')
  assert.equal(await code(() => lessons.replaceSchedule(seriesId, teacher, input({ studentId: randomUUID() }))), 'VALIDATION')
  assert.equal(await code(() => lessons.replaceSchedule(seriesId, teacher, { ...input(), repeat: null })), 'VALIDATION')
  // Tuesday 17:00 on the 15th overlaps another member's lesson: nothing changes unless that week is skipped.
  assert.equal(await code(() => lessons.replaceSchedule(seriesId, teacher, input())), 'CONFLICT')
  assert.deepEqual(series.map(row => seoul(row.startsAt)), ['2030-01-07T16:00', '2030-01-09T16:00', '2030-01-14T16:00', '2030-01-16T16:00'])

  const result = await lessons.replaceSchedule(seriesId, teacher, input({ skipConflicts: true }))
  assert.deepEqual(result.skipped, [at(15, '08:00')])
  // The first two lessons moved (same ids), the other two were cancelled; the held lesson is untouched.
  assert.deepEqual(result.lessons.map(lesson => lesson.id), [series[0].id, series[1].id])
  assert.deepEqual(series.map(row => [seoul(row.startsAt), row.status]), [['2030-01-08T17:00', 'SCHEDULED'], ['2030-01-22T17:00', 'SCHEDULED'], ['2030-01-14T16:00', 'CANCELLED'], ['2030-01-16T16:00', 'CANCELLED']])
  assert.equal(held.status, 'ENDED')

  // A longer schedule adds lessons to the same series.
  const longer = await lessons.replaceSchedule(seriesId, teacher, { studentId, startsAt: at(8, '09:00'), repeat: { weekdays: [2], until: '2030-01-29' } })
  assert.equal(longer.lessons.length, 4)
  assert.equal(rows.filter(row => row.seriesId === seriesId && row.status === 'SCHEDULED').length, 4)

  const cancelled = await lessons.cancelSchedule(seriesId, teacher)
  assert.equal(cancelled.lessons.length, 4)
  assert.equal(rows.filter(row => row.seriesId === seriesId && row.status === 'SCHEDULED').length, 0)
  assert.equal(held.status, 'ENDED')
  assert.equal(other.status, 'SCHEDULED')
})
