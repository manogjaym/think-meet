import 'reflect-metadata'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { groupHomework, Homework, strokesInput } from '../src/homework'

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
