import 'reflect-metadata'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Lessons } from '../src/lessons'
import { Materials } from '../src/materials'
import type { User } from '../src/generated/contracts'

const teacher: User = { id: randomUUID(), role: 'teacher', name: 'Teacher', username: 'teacher' }
const code = async (promise: Promise<unknown>) => {
  try { await promise } catch (error: any) { return error.getResponse?.().code ?? error.message }
  return 'accepted'
}

test('subject-storage clients must create and keep lessons with a subject; older clients may omit it', async () => {
  const subjectId = randomUUID()
  const db: any = {
    teacherSubject: { findFirst: async ({ where }: any) => where.id === subjectId ? { id: subjectId } : null },
    teacherStudent: { count: async () => 0 },
    lesson: { create: async () => { throw new Error('created') } },
  }
  const lessons = new Lessons(db)
  const input = { title: '수학', startsAt: new Date(Date.now() + 3600_000).toISOString(), endsAt: null, accessMode: 'OPEN' }
  assert.equal(await code(lessons.create(teacher, input, true)), 'VALIDATION')
  assert.equal(await code(lessons.create(teacher, { ...input, subjectId: null }, true)), 'VALIDATION')
  assert.equal(await code(lessons.create(teacher, { ...input, subjectId: randomUUID() }, true)), 'FORBIDDEN')
  assert.equal(await code(lessons.create(teacher, { ...input, subjectId }, true)), 'created')
  assert.equal(await code(lessons.create(teacher, input, false)), 'created')

  // Editing keeps an omitted saved subject but cannot clear it or leave a legacy lesson unclassified.
  const validate = (lessons as any).validateSubject.bind(lessons)
  assert.equal(await code(validate(teacher.id, undefined, true, subjectId)), 'accepted')
  assert.equal(await code(validate(teacher.id, undefined, true, null)), 'VALIDATION')
  assert.equal(await code(validate(teacher.id, null, true, subjectId)), 'VALIDATION')
  assert.equal(await code(validate(teacher.id, null, false, subjectId)), 'accepted')
})

test('a lesson lists its owner subject materials plus unclassified ones', async () => {
  const subjectId = randomUUID()
  const queries: any[] = []
  const db: any = { material: { findMany: async (query: any) => { queries.push(query.where); return [] } } }
  const owned = { teacherId: teacher.id, subjectId }
  let lesson: any = owned
  const materials = new Materials(db, { teacher: () => {}, access: async () => lesson, materialDto: (row: unknown) => row } as any)

  // classroom.homework: the PDF built from a homework for a lesson (homeworkId set) never appears in the library.
  await materials.list(teacher, randomUUID())
  assert.deepEqual(queries.at(-1), { ownerId: teacher.id, homeworkId: null, OR: [{ subjectId }, { subjectId: null }] })
  await materials.list(teacher)
  assert.deepEqual(queries.at(-1), { ownerId: teacher.id, homeworkId: null })
  lesson = { teacherId: teacher.id, subjectId: null }
  await materials.list(teacher, randomUUID())
  assert.deepEqual(queries.at(-1), { ownerId: teacher.id, homeworkId: null })
  // Subjects belong to one teacher, so another teacher's lesson never classifies this teacher's library.
  lesson = { teacherId: randomUUID(), subjectId }
  await materials.list(teacher, randomUUID())
  assert.deepEqual(queries.at(-1), { ownerId: teacher.id, homeworkId: null })
})

test('subjects filters by a student enrolled subjects and falls back to all teacher subjects when unassigned', async () => {
  const math = { id: randomUUID(), name: '수학', kind: 'digital' as const }
  const barosem = { id: randomUUID(), name: '바로셈', kind: 'paper' as const }
  const enrolledStudent = randomUUID()
  const unassignedStudent = randomUUID()
  const outsiderStudent = randomUUID()
  const db: any = {
    teacherStudent: { count: async ({ where }: any) => where.studentId.in.every((id: string) => id === enrolledStudent || id === unassignedStudent) ? where.studentId.in.length : 0 },
    teacherSubject: { findMany: async () => [barosem, math] },
    studentSubject: {
      findMany: async ({ where }: any) => where.studentId === enrolledStudent ? [{ subjectId: math.id, subject: math }] : [],
    },
  }
  const lessons = new Lessons(db)

  assert.deepEqual(await lessons.subjects(teacher), [barosem, math])
  assert.deepEqual(await lessons.subjects(teacher, enrolledStudent), [math])
  assert.deepEqual(await lessons.subjects(teacher, unassignedStudent), [barosem, math])
  assert.equal(await code(lessons.subjects(teacher, outsiderStudent)), 'FORBIDDEN')

  const validateStudent = (lessons as any).validateStudentSubject.bind(lessons)
  assert.equal(await code(validateStudent(teacher.id, [enrolledStudent], math.id)), 'accepted')
  assert.equal(await code(validateStudent(teacher.id, [enrolledStudent], barosem.id)), 'FORBIDDEN')
  assert.equal(await code(validateStudent(teacher.id, [unassignedStudent], barosem.id)), 'accepted')
})

test('roster returns each student enrolled subjects with paper and digital kinds scoped to the teacher', async () => {
  const barosem = { id: randomUUID(), name: '바로셈', kind: 'paper' as const }
  const math = { id: randomUUID(), name: '수학', kind: 'digital' as const }
  const studentA = { id: randomUUID(), username: 'student1', name: '박서준', role: 'student' }
  const studentB = { id: randomUUID(), username: 'student2', name: '김민준', role: 'student' }
  let seenQuery: any
  const db: any = {
    teacherStudent: {
      findMany: async (query: any) => {
        seenQuery = query
        return [
          { student: { ...studentA, studentSubjects: [{ subject: barosem }, { subject: math }] } },
          { student: { ...studentB, studentSubjects: [] } },
        ]
      },
    },
  }
  const lessons = new Lessons(db)
  const result = await lessons.roster(teacher)

  assert.deepEqual(seenQuery.include.student.include.studentSubjects.where, { subject: { teacherId: teacher.id } })
  assert.deepEqual(result, [
    { ...studentA, subjects: [barosem, math] },
    { ...studentB, subjects: [] },
  ])
})
