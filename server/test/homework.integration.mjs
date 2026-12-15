import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import { PrismaClient } from '@prisma/client'
import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3'
import * as argon2 from 'argon2'

// Run inside an API container built from this tree (needs its database and object storage):
// docker exec -i -w /app <api container> node --input-type=module - < server/test/homework.integration.mjs
const origin = process.env.HOMEWORK_TEST_ORIGIN || 'http://localhost:3000'
const current = { 'X-ThinkMeet-Platform': 'web', 'X-ThinkMeet-Contract-Revision': '22' }
const older = { 'X-ThinkMeet-Platform': 'web', 'X-ThinkMeet-Contract-Revision': '21' }

/** A small solid-colour PNG, so the server's image check has something real to decode. */
function png(width = 48, height = 64) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = buffer => { let c = 0xffffffff; for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]); const out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4); return out }
  const header = Buffer.alloc(13); header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0xee)])
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0))])
}

test('a student submits homework, the teacher marks it, and drafts stay with the teacher', async () => {
  const database = new PrismaClient()
  const userIds = []
  const password = randomUUID()
  async function api(path, { cookie, data, form, method, headers = current } = {}) {
    const response = await fetch(new URL(`/api/v1${path}`, origin), {
      method: method ?? (data === undefined && !form ? 'GET' : 'POST'),
      headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}), ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: form ?? (data === undefined ? undefined : JSON.stringify(data)),
    })
    const type = response.headers.get('content-type') || ''
    return { status: response.status, body: type.includes('json') ? await response.json().catch(() => null) : null, cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  const upload = fields => { const form = new FormData(); form.append('file', new Blob([png()], { type: 'image/png' }), 'page.png'); for (const [name, value] of Object.entries(fields)) form.append(name, String(value)); return form }
  try {
    const passwordHash = await argon2.hash(password)
    async function account(role) {
      const user = await database.user.create({ data: { username: `homework_${randomUUID()}`, name: `숙제 ${role}`, role, passwordHash } })
      userIds.push(user.id)
      const session = await api('/auth/login', { data: { username: user.username, password } })
      assert.equal(session.status, 201)
      return { id: user.id, cookie: session.cookie }
    }
    const teacher = await account('teacher'), student = await account('student'), stranger = await account('student'), otherTeacher = await account('teacher')
    await database.teacherStudent.create({ data: { teacherId: teacher.id, studentId: student.id } })
    const math = await database.teacherSubject.create({ data: { teacherId: teacher.id, name: '바로셈' } })
    const korean = await database.teacherSubject.create({ data: { teacherId: teacher.id, name: '국어' } })
    const foreign = await database.teacherSubject.create({ data: { teacherId: otherTeacher.id, name: '과학' } })
    const homeworkId = randomUUID()
    const page = (who, number, extra = {}, id = homeworkId) => api(`/homework/${id}/pages`, { ...who, form: upload({ requestId: randomUUID(), page: number, ...extra }) })

    // Without any lesson there is nobody to receive homework.
    assert.deepEqual((await api('/homework/target', student)).body, { teacherName: null, subjects: [] })
    assert.equal((await page(student, 1)).status, 409)
    assert.equal((await api('/homework/target', { ...student, headers: older })).status, 426)

    // A finished lesson with a subject: its teacher receives homework and the subject can be chosen.
    await database.lesson.create({ data: { teacherId: teacher.id, title: '숙제 검증', subjectId: math.id, startsAt: new Date(Date.now() - 3_600_000), status: 'ENDED', startedAt: new Date(Date.now() - 3_600_000), endedAt: new Date(),
      code: randomUUID().slice(0, 12), roomName: `homework-${randomUUID()}`, members: { create: [{ userId: teacher.id }, { userId: student.id }] } } })
    const target = (await api('/homework/target', student)).body
    assert.equal(target.teacherName, '숙제 teacher')
    assert.deepEqual(target.subjects.map(subject => subject.id), [math.id])
    assert.equal((await api('/homework/target', teacher)).status, 403)

    assert.equal((await page(student, 1, { subjectId: foreign.id })).status, 400)
    const first = await page(student, 1, { subjectId: math.id })
    assert.equal(first.status, 201, JSON.stringify(first.body))
    // Later pages follow the first page's subject, whatever they send.
    assert.equal((await page(student, 2)).status, 201)
    assert.equal((await page(student, 2)).status, 409)
    assert.equal((await page(stranger, 3)).status, 404)

    let mine = (await api('/homework', student)).body
    assert.equal(mine.length, 1)
    assert.deepEqual([mine[0].id, mine[0].status, mine[0].subject.id, mine[0].pages.length], [homeworkId, 'submitted', math.id, 2])
    assert.equal(mine[0].pages[0].original.id, first.body.id)
    assert.deepEqual((await api('/homework/students', teacher)).body.map(row => [row.student.id, row.pending, row.marked]), [[student.id, 1, 0]])
    assert.equal((await api(`/homework?studentId=${student.id}`, otherTeacher)).body.length, 0)
    assert.equal((await api('/homework/students', student)).status, 403)

    // A draft marking: the teacher sees it, the student does not (list and image).
    const pageId = mine[0].pages[0].id
    const strokes = [{ color: '#e5484d', width: 0.005, points: [0.1, 0.1, 0.4, 0.4] }]
    const mark = (draft, who = teacher) => api(`/homework/pages/${pageId}/marking`, { ...who, method: 'PUT', form: upload({ requestId: randomUUID(), draft, strokes: JSON.stringify(strokes) }) })
    assert.equal((await mark(true, otherTeacher)).status, 404)
    assert.equal((await mark(true, student)).status, 403)
    const draft = await mark(true)
    assert.equal(draft.status, 200, JSON.stringify(draft.body))
    const forTeacher = (await api(`/homework?studentId=${student.id}`, teacher)).body
    assert.deepEqual([forTeacher[0].status, forTeacher[0].pages[0].draft, forTeacher[0].pages[0].correction.id], ['submitted', true, draft.body.id])
    mine = (await api('/homework', student)).body
    assert.deepEqual([mine[0].status, mine[0].pages[0].correction, mine[0].pages[0].draft], ['submitted', null, false])
    assert.equal((await api(`/class-notes/images/${draft.body.id}`, student)).status, 404)
    assert.equal((await api(`/class-notes/images/${draft.body.id}`, teacher)).status, 200)
    assert.deepEqual((await api(`/homework/pages/${pageId}/marking`, teacher)).body, { draft: true, strokes })

    // Saving it for real replaces the draft and shows it to the student.
    const saved = await mark(false)
    assert.equal(saved.status, 200)
    assert.equal(await database.classNoteImage.count({ where: { originalId: pageId } }), 1)
    mine = (await api('/homework', student)).body
    assert.deepEqual([mine[0].status, mine[0].pages[0].correction.id, mine[0].pages[1].correction], ['marked', saved.body.id, null])
    assert.equal((await api(`/class-notes/images/${saved.body.id}`, student)).status, 200)
    assert.deepEqual((await api('/homework/students', teacher)).body.map(row => [row.pending, row.marked]), [[0, 1]])

    // In a lesson the homework is shown as a hidden PDF with one page per photo.
    const material = await api(`/homework/${homeworkId}/material`, { ...teacher, data: {} })
    assert.equal(material.status, 201, JSON.stringify(material.body))
    assert.deepEqual([material.body.type, material.body.pages], ['document', 2])
    assert.equal((await api(`/homework/${homeworkId}/material`, { ...teacher, data: {} })).body.id, material.body.id)
    assert.equal((await api('/materials', teacher)).body.some(row => row.id === material.body.id), false)
    assert.equal((await api(`/homework/${homeworkId}/material`, { ...otherTeacher, data: {} })).status, 404)

    // The teacher can file the homework under another of their subjects.
    assert.equal((await api(`/homework/${homeworkId}/subject`, { ...teacher, data: { subjectId: foreign.id } })).status, 403)
    assert.equal((await api(`/homework/${homeworkId}/subject`, { ...teacher, data: { subjectId: korean.id } })).body.subject.id, korean.id)
  } finally {
    const lessons = await database.lesson.findMany({ where: { teacherId: { in: userIds } }, select: { id: true } })
    // Stored objects go first: the rows are the only record of their keys.
    const materials = await database.material.findMany({ where: { ownerId: { in: userIds } }, select: { objectKey: true } })
    const images = await database.classNoteImage.findMany({ where: { lessonId: { in: lessons.map(row => row.id) } }, select: { objectKey: true } })
    const storage = new S3Client({ endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION || 'us-east-1', forcePathStyle: true, credentials: { accessKeyId: process.env.S3_ACCESS_KEY || '', secretAccessKey: process.env.S3_SECRET_KEY || '' } })
    for (const { objectKey } of [...materials, ...images]) await storage.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET || 'think-meet', Key: objectKey })).catch(() => {})
    await database.material.deleteMany({ where: { ownerId: { in: userIds } } })
    await database.classNoteImage.deleteMany({ where: { lessonId: { in: lessons.map(row => row.id) } } })
    await database.lesson.deleteMany({ where: { id: { in: lessons.map(row => row.id) } } })
    await database.teacherSubject.deleteMany({ where: { teacherId: { in: userIds } } })
    await database.teacherStudent.deleteMany({ where: { teacherId: { in: userIds } } })
    await database.loginSession.deleteMany({ where: { userId: { in: userIds } } })
    await database.user.deleteMany({ where: { id: { in: userIds } } })
    await database.$disconnect()
  }
})
