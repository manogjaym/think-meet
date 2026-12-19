import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { PrismaClient } from '@prisma/client'
import * as argon2 from 'argon2'

const origin = process.env.NOTIFICATIONS_TEST_ORIGIN || 'http://localhost:3000'

test('teacher preferences filter their own timed lessons, unjoined students and multi-page homework', async () => {
  const db = new PrismaClient()
  const ids = []
  try {
    const password = randomUUID()
    const passwordHash = await argon2.hash(password)
    async function account(role, name) {
      const user = await db.user.create({ data: { username: randomUUID(), role, name, passwordHash } })
      ids.push(user.id)
      return user
    }
    const teacher = await account('teacher', '선생님')
    const other = await account('teacher', '다른 선생님')
    const student = await account('student', '미입장')
    const joined = await account('student', '입장')
    async function client(user) {
      const headers = { 'X-ThinkMeet-Platform': 'web', 'X-ThinkMeet-Contract-Revision': '27', 'Content-Type': 'application/json' }
      const login = await fetch(origin + '/api/v1/auth/login', { method: 'POST', headers, body: JSON.stringify({ username: user.username, password }) })
      headers.Cookie = login.headers.get('set-cookie').split(';')[0]
      return body => fetch(origin + '/api/v1/teacher/notifications', { headers, method: body ? 'PUT' : 'GET', body: JSON.stringify(body) })
    }
    const request = await client(teacher)
    const forbidden = await client(student)
    const disable = { kind: 'lessonStart', enabled: false }
    assert.equal((await forbidden()).status, 403)
    assert.equal((await forbidden(disable)).status, 403)
    assert.equal((await request({ ...disable, teacherId: other.id })).status, 400)
    assert.equal((await request({ kind: 'role', enabled: true })).status, 400)
    const lesson = (minutes, owner = teacher, status = 'SCHEDULED') => db.lesson.create({ data: {
      teacherId: owner.id, title: owner.name, code: randomUUID(), roomName: randomUUID(), status,
      startsAt: new Date(Date.now() + minutes * 60_000 - 1000),
      members: { create: [owner, student, joined].map(user => ({ userId: user.id })) },
    } })
    await lesson(10)
    await lesson(0)
    await lesson(0, other)
    await lesson(0, teacher, 'CANCELLED')
    await lesson(-4)
    const late = await lesson(-5)
    await db.attendance.create({ data: { userId: joined.id, lessonId: late.id, admissionId: randomUUID(), leftAt: new Date() } })
    const submissionId = randomUUID()
    for (const page of [1, 2]) await db.classNoteImage.create({ data: {
      lessonId: late.id, authorId: student.id, studentId: student.id, kind: 'worksheet', requestId: randomUUID(),
      submissionId, page, objectKey: randomUUID(), contentType: 'image/jpeg', size: 10,
    } })
    const read = async () => (await request()).json()
    const { settings, notices } = await read()
    assert.deepEqual(settings, { beforeLesson: true, lessonStart: true, studentAbsent: true, homeworkSubmitted: true })
    assert.deepEqual(notices.map(n => n.kind).sort(), Object.keys(settings).sort())
    assert.equal(notices.find(n => n.kind === 'studentAbsent').detail, '선생님 · 미입장')
    for (const kind of Object.keys(settings)) {
      assert.equal((await request({ kind, enabled: false })).status, 200)
      assert.ok(!(await read()).notices.some(n => n.kind === kind))
    }
    assert.deepEqual((await read()).notices, [])
    assert.deepEqual((await (await client(other))().then(r => r.json())).settings, settings)
  } finally {
    try {
      await db.lesson.deleteMany({ where: { teacherId: { in: ids } } })
      await db.loginSession.deleteMany({ where: { userId: { in: ids } } })
      await db.user.deleteMany({ where: { id: { in: ids } } })
    } finally { await db.$disconnect() }
  }
})
