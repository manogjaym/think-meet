import 'reflect-metadata'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { groupHomework, Homework, selectHomeworkLessons, strokesInput } from '../src/homework'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 12, 1, minute))
function page(over: Record<string, unknown>) {
  return { id: randomUUID(), authorId: 'student', lessonId: 'lesson', submissionId: null, page: null, createdAt: at(0), subject: null, correction: null,
    lesson: { teacherId: 'teacher' }, ...over } as any
}
const names = new Map([['student', '김민준'], ['teacher', '윤지아']])

test('photos are grouped into homework in page order and drafts stay with the teacher', () => {
  const first = randomUUID(), second = randomUUID()
  const rows = [
    page({ submissionId: first, page: 2, createdAt: at(1), correction: { id: randomUUID(), createdAt: at(30), draft: true } }),
    page({ submissionId: first, page: 1, createdAt: at(2), subject: { id: 'math', name: '바로셈' } }),
    page({ submissionId: second, page: 1, createdAt: at(10), correction: { id: randomUUID(), createdAt: at(40), draft: false } }),
    // A photo uploaded before classroom.homework is a homework of one page.
    page({ createdAt: at(5) }),
  ]
  const teacher = groupHomework(rows, names, false)
  assert.deepEqual(teacher.map(item => [item.pages.length, item.status]), [[1, 'marked'], [1, 'submitted'], [2, 'submitted']])
  const two = teacher[2]
  assert.equal(two.id, first)
  assert.deepEqual(two.pages.map(item => item.draft), [false, true])
  assert.ok(two.pages[1].correction)
  assert.equal(two.subject?.name, '바로셈')
  assert.equal(two.studentName, '김민준')
  assert.equal(teacher[1].id, rows[3].id)

  const student = groupHomework(rows, names, true)
  assert.equal(student[2].pages[1].correction, null)
  assert.equal(student[2].pages[1].draft, false)
  assert.ok(student[0].pages[0].correction)
})

test('only the receiving teacher reaches a homework, and strokes are validated', async () => {
  const db: any = { classNoteImage: { findMany: async ({ where }: any) => { assert.equal(where.lesson.teacherId, 'teacher'); return [] }, findFirst: async () => null } }
  const homework = new Homework(db, { teacher: (user: any) => { if (user.role !== 'teacher') throw new Error('FORBIDDEN') } } as any, {} as any)
  const teacher: any = { id: 'teacher', role: 'teacher' }
  await assert.rejects(homework.material(teacher, randomUUID()), (error: any) => error.getResponse().code === 'NOT_FOUND')
  await assert.rejects(homework.marking(teacher, randomUUID()), (error: any) => error.getResponse().code === 'NOT_FOUND')
  await assert.rejects(homework.material({ id: 'student', role: 'student' } as any, randomUUID()), /FORBIDDEN/)
  assert.ok(strokesInput.safeParse([{ color: '#e5484d', width: 0.004, points: [0.1, 0.1, 0.2, 0.2] }]).success)
  assert.equal(strokesInput.safeParse([{ color: 'red', width: 0.004, points: [0.1, 0.1] }]).success, false)
  assert.equal(strokesInput.safeParse([{ color: '#e5484d', width: 0.004, points: [0.1] }]).success, false)
})

test('default homework lesson prefers the most recently completed attended lesson and keeps alternatives selectable', () => {
  const now = new Date('2026-12-16T00:00:00Z')
  const candidate = (id: string, status: string, startsAt: string, endedAt: string | null = null) =>
    ({ id, status, startsAt: new Date(startsAt), startedAt: null, endedAt: endedAt ? new Date(endedAt) : null })
  const olderEnded = candidate('older', 'ENDED', '2026-12-12T07:00:00Z', '2026-12-12T07:40:00Z')
  const latestEnded = candidate('latest', 'ENDED', '2026-12-15T07:00:00Z', '2026-12-15T07:40:00Z')
  const absentEnded = candidate('absent', 'ENDED', '2026-12-15T09:00:00Z', '2026-12-15T09:40:00Z')
  const live = candidate('live', 'LIVE', '2026-12-16T00:00:00Z')
  const nextScheduled = candidate('next', 'SCHEDULED', '2026-12-18T07:00:00Z')
  const farScheduled = candidate('far', 'SCHEDULED', '2026-12-25T07:00:00Z')

  const picked = selectHomeworkLessons([olderEnded, absentEnded, farScheduled, nextScheduled, live, latestEnded], new Set(['older', 'latest']), now)
  assert.equal(picked.defaultLesson?.id, 'latest')
  assert.deepEqual(picked.selectable.map(item => item.id), ['latest', 'older', 'absent', 'live', 'next'])

  // When a student has not completed any lesson yet, fall back to upcoming scheduled.
  const onlyScheduled = selectHomeworkLessons([farScheduled, nextScheduled], new Set(), now)
  assert.equal(onlyScheduled.defaultLesson?.id, 'next')
  assert.deepEqual(onlyScheduled.selectable.map(item => item.id), ['next'])
})
