import 'reflect-metadata'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { decodeJwt } from 'jose'
import { Lessons } from '../src/lessons'
import { Gateway } from '../src/gateway'
import { ApiError } from '../src/errors'
import { observerIdentity } from '../src/lesson/access'
import { syncPrivateMedia } from '../src/lesson/private-lesson'
import type { CommandEnvelope, User } from '../src/generated/contracts'

process.env.LIVEKIT_API_KEY ||= 'test-key'
process.env.LIVEKIT_API_SECRET ||= 'test-secret-that-is-long-enough-for-hs256'
process.env.PROXY_AUTH_SECRET ||= 'proxy-secret'

/** meeting.observer: a live lesson with a teacher and two students, watched by an admin and a parent. */
async function fixture() {
  const id = randomUUID()
  const user = (role: User['role'], username: string): User => ({ id: randomUUID(), role, name: username, username })
  const teacher = user('teacher', 'teacher'), student = user('student', 'student'), other = user('student', 'other')
  const admin = user('admin', 'admin'), parent = user('parent', 'parent'), stranger = user('parent', 'stranger')
  const users = [teacher, student, other, admin, parent, stranger]
  const links = [{ parentId: parent.id, studentId: student.id }]
  const lesson: any = { id, teacherId: teacher.id, title: 'Class', description: '', accessMode: 'INVITE_ONLY', status: 'LIVE', roomName: 'room',
    startsAt: new Date(), startedAt: new Date(), seq: 0, code: 'code', share: null, instructionPhase: 'classroom', instructionStartedAt: new Date(),
    privateStudentId: null, privateStartedAt: null,
    members: [teacher, student, other].map(member => ({ userId: member.id, banned: false, online: true, raised: false, annotationAllowed: false, admissionId: randomUUID() })) }
  const messages: any[] = []
  const attendanceWrites: string[] = []
  const writeLesson = (data: any) => {
    if (data.seq) lesson.seq += data.seq.increment
    if ('share' in data) lesson.share = data.share === Prisma.DbNull ? null : structuredClone(data.share)
    for (const key of ['status', 'endedAt', 'instructionPhase', 'privateStudentId', 'privateStartedAt']) if (key in data) lesson[key] = data[key]
    return lesson
  }
  const lessonMatches = (where: any) => Object.entries(where).every(([key, value]: [string, any]) =>
    key !== 'share' ? (lesson[key] ?? null) === value : value.equals === Prisma.DbNull ? lesson.share == null : lesson.share?.[value.path[0]] === value.equals)
  const db: any = {
    lesson: {
      findUnique: async () => structuredClone(lesson),
      // Only the parent filter of `observations` matters here.
      findMany: async ({ where }: any) => {
        const childIds: string[] | undefined = where?.members?.some?.userId?.in
        return !childIds || lesson.members.some((m: any) => childIds.includes(m.userId) && !m.banned) ? [structuredClone(lesson)] : []
      },
      update: async ({ data }: any) => writeLesson(data),
      updateMany: async ({ where, data }: any) => lessonMatches(where) ? (writeLesson(data), { count: 1 }) : { count: 0 },
    },
    lessonMember: {
      findUnique: async ({ where }: any) => lesson.members.find((m: any) => m.userId === where.lessonId_userId.userId) ?? null,
      findMany: async () => lesson.members,
      update: async ({ where, data }: any) => Object.assign(lesson.members.find((m: any) => m.userId === where.lessonId_userId.userId), data),
      updateMany: async ({ where, data }: any) => { for (const m of lesson.members) if (!where.userId || m.userId === where.userId) Object.assign(m, data); return { count: 1 } },
      upsert: async () => { throw new Error('observers must never become members') },
    },
    user: {
      findMany: async ({ where }: any = {}) => users.filter(entry => !where?.id?.in || where.id.in.includes(entry.id)),
      findUnique: async ({ where }: any) => users.find(entry => entry.id === where.id) ?? null,
    },
    parentStudent: { findMany: async ({ where }: any) => links.filter(link => link.parentId === where.parentId) },
    message: {
      findMany: async () => [...messages].reverse(),
      upsert: async ({ create }: any) => { messages.push({ id: randomUUID(), createdAt: new Date(), ...create }) },
    },
    stroke: { findMany: async () => [] },
    attendance: {
      findMany: async () => [], findFirst: async () => null,
      updateMany: async ({ where }: any) => { attendanceWrites.push(where.userId); return { count: 1 } },
      upsert: async ({ create }: any) => { attendanceWrites.push(create.userId); return create },
      update: async () => ({}),
    },
    $transaction: async (operations: any) => typeof operations === 'function' ? operations(db) : Promise.all(operations),
  }
  const lessons = new Lessons(db)
  const removed: string[] = []
  lessons.livekit.listRooms = async () => [{ name: 'room' }] as any
  lessons.livekit.removeParticipant = async (_room: string, identity: string) => { removed.push(identity); return {} as any }
  lessons.livekit.setCanSubscribe = async () => ({}) as any
  lessons.livekit.updateSubscriptions = async () => ({}) as any
  const identities = new Map(users.map(entry => [entry.username, entry]))
  const features: any = { assertEvent: () => {}, socketSupports: () => true }
  const gateway = new Gateway({ userFromCookie: async (cookie: string) => {
    const found = identities.get(cookie)
    if (!found) throw new ApiError('UNAUTHENTICATED', 'expired', 401)
    return found
  } } as any, lessons, features)
  const makeSocket = (entry: User) => {
    const events: Array<{ event: string; payload: any }> = [], rooms = new Set<string>()
    return { id: entry.username + randomUUID(), data: { user: entry }, events, rooms,
      handshake: { headers: { cookie: entry.username }, auth: { platform: 'web', contractRevision: 20 } },
      emit: (event: string, payload: any) => events.push({ event, payload }),
      volatile: { emit: (event: string, payload: any) => events.push({ event, payload }) },
      join: (room: string) => rooms.add(room), leave: (room: string) => rooms.delete(room), disconnect: () => rooms.clear() }
  }
  const sockets = { teacher: makeSocket(teacher), student: makeSocket(student), admin: makeSocket(admin), parent: makeSocket(parent) }
  gateway.server = { sockets: { sockets: new Map(Object.values(sockets).map(socket => [socket.id, socket])) }, to: () => ({ emit: () => {} }), emit: () => {} } as any
  gateway.onModuleInit()
  for (const socket of Object.values(sockets)) assert.equal((await gateway.subscribe(socket as any, { lessonId: id })).ok, true)
  const command = (socket: ReturnType<typeof makeSocket>, type: CommandEnvelope['type'], payload: any = {}) =>
    gateway.command(socket as any, { lessonId: id, type, payload, requestId: randomUUID() }) as Promise<any>
  const latest = (socket: ReturnType<typeof makeSocket>) => socket.events.filter(entry => entry.event === 'snapshot').at(-1)?.payload
  return { id, lesson, lessons, gateway, sockets, command, latest, links, removed, attendanceWrites, messages, teacher, student, other, admin, parent, stranger }
}

test('admins list every lesson, parents only their children\'s, and observing grants a hidden subscribe-only token', async () => {
  const f = await fixture()
  const [adminView] = await f.lessons.observations(f.admin)
  assert.equal(adminView.lesson.id, f.id)
  assert.deepEqual(adminView.children, [])
  // Observers never appear as lesson students.
  assert.deepEqual(adminView.lesson.students.map(entry => entry.id).sort(), [f.student.id, f.other.id].sort())
  const [parentView] = await f.lessons.observations(f.parent)
  assert.deepEqual(parentView.children.map(child => child.id), [f.student.id])
  assert.deepEqual(await f.lessons.observations(f.stranger), [])
  await assert.rejects(f.lessons.observations(f.teacher), { status: 403 })
  await assert.rejects(f.lessons.list(f.admin), { status: 403 })

  const result = await f.lessons.observe(f.id, f.parent)
  const claims = decodeJwt(result.token) as any
  assert.equal(claims.sub, observerIdentity(f.parent.id))
  assert.deepEqual({ ...claims.video }, { roomJoin: true, room: 'room', canPublish: false, canSubscribe: true, canPublishData: false, hidden: true, canUpdateOwnMetadata: false })
  assert.equal(JSON.parse(claims.metadata).role, 'observer')

  await assert.rejects(f.lessons.observe(f.id, f.stranger), (error: ApiError) => (error.getResponse() as any).code === 'ACCOUNT')
  await assert.rejects(f.lessons.observe(f.id, f.student), { status: 403 })
  f.lesson.status = 'SCHEDULED'
  await assert.rejects(f.lessons.observe(f.id, f.admin), (error: ApiError) => (error.getResponse() as any).code === 'LESSON_NOT_STARTED')
  f.lesson.status = 'LIVE'
  f.lessons.livekit.listRooms = async () => []
  await assert.rejects(f.lessons.observe(f.id, f.admin), (error: ApiError) => (error.getResponse() as any).code === 'NOT_READY')
})

test('observers cannot join, leave or send commands, and their strokes are dropped', async () => {
  const f = await fixture()
  await assert.rejects(f.lessons.join(f.id, f.admin), { status: 403 })
  await assert.rejects(f.lessons.leave(f.id, f.parent), { status: 403 })
  await assert.rejects(f.lessons.connected(f.id, f.admin), { status: 403 })
  for (const type of ['chat.send', 'hand.set', 'stroke.add', 'share.stop', 'assistance.stop'] as const) {
    assert.equal((await f.command(f.sockets.admin, type, { text: 'hi', clientId: 'a', raised: true })).error?.code, 'FORBIDDEN', type)
  }
  f.lesson.share = { id: randomUUID(), type: 'document', ownerId: f.teacher.id, materialId: randomUUID(), page: 1, playing: false, position: 0, updatedAt: new Date().toISOString() }
  f.sockets.teacher.events.length = 0
  await f.gateway.preview(f.sockets.parent as any, { lessonId: f.id, shareId: f.lesson.share.id, page: 1, tool: 'pen', color: '#000000', points: [{ x: 0.1, y: 0.1 }] })
  assert.equal(f.sockets.teacher.events.length, 0)
  assert.deepEqual(f.messages, [])
})

test('observers watch the whole lesson, including a private lesson, until a parent loses access', async () => {
  const f = await fixture()
  assert.equal((await f.command(f.sockets.teacher, 'lesson.private.set', { studentId: f.other.id, expectedStudentId: null, expectedShareId: null, expectedAssistanceId: null })).ok, true)
  f.lesson.share = { id: randomUUID(), type: 'document', ownerId: f.teacher.id, materialId: randomUUID(), page: 1, playing: false, position: 0, updatedAt: new Date().toISOString() }
  assert.equal((await f.command(f.sockets.teacher, 'chat.send', { text: 'private', clientId: 'b' })).ok, true)
  for (const viewer of [f.sockets.admin, f.sockets.parent]) {
    const snapshot = f.latest(viewer)
    assert.equal(snapshot.privateLesson.studentId, f.other.id)
    assert.equal(snapshot.share.id, f.lesson.share.id)
    assert.deepEqual(snapshot.messages.map((message: any) => message.text), ['private'])
    assert.equal(snapshot.participants.some((entry: any) => [f.admin.id, f.parent.id].includes(entry.user.id)), false)
  }
  // The waiting student still sees nothing; observers receive the teacher's live strokes.
  assert.equal(f.latest(f.sockets.student).share, null)
  f.sockets.admin.events.length = 0
  await f.gateway.preview(f.sockets.teacher as any, { lessonId: f.id, shareId: f.lesson.share.id, page: 1, tool: 'pen', color: '#000000', points: [{ x: 0.1, y: 0.1 }] })
  assert.equal(f.sockets.admin.events.filter(entry => entry.event === 'stroke.preview').length, 1)

  // The child is removed from the lesson: the parent's socket leaves on the next delivery.
  f.lesson.members.find((m: any) => m.userId === f.student.id).banned = true
  await f.lessons.locked(f.id, () => f.lessons.broadcast(f.id))
  assert.equal(f.sockets.parent.rooms.has(`lesson:${f.id}`), false)
  assert.equal(f.sockets.parent.events.at(-1)?.event, 'room:error')
  assert.equal(f.sockets.admin.rooms.has(`lesson:${f.id}`), true)
})

test('LiveKit keeps observers out of presence and private-lesson media, and re-checks their access', async () => {
  const f = await fixture()
  const observer = (entry: User) => ({ identity: observerIdentity(entry.id), sid: randomUUID(), metadata: JSON.stringify({ userId: entry.id, role: 'observer' }), tracks: [], permission: { canSubscribe: true } })
  const before = f.lesson.seq
  await f.lessons.applyParticipant(f.lesson, observer(f.parent))
  assert.deepEqual(f.attendanceWrites, [])
  assert.deepEqual(f.removed, [])
  assert.equal(f.lesson.members.length, 3)
  assert.equal(f.lesson.seq, before)
  // A forged identity or a parent without a child in the lesson is removed.
  await f.lessons.applyParticipant(f.lesson, { ...observer(f.parent), metadata: JSON.stringify({ userId: f.parent.id }) })
  await f.lessons.applyParticipant(f.lesson, observer(f.stranger))
  assert.deepEqual(f.removed, [observerIdentity(f.parent.id), observerIdentity(f.stranger.id)])

  // The signalling proxy accepts the observer token only while the observer may watch the live lesson.
  const { token } = await f.lessons.observe(f.id, f.parent)
  assert.deepEqual(await f.lessons.authorizeLivekit('/livekit/rtc', 'proxy-secret', `Bearer ${token}`), { ok: true })
  f.links.length = 0
  await assert.rejects(f.lessons.authorizeLivekit('/livekit/rtc', 'proxy-secret', `Bearer ${token}`), { status: 403 })

  // A private lesson never revokes an observer's subscription.
  f.lesson.privateStudentId = f.student.id
  const calls: string[] = []
  f.lessons.livekit.setCanSubscribe = async (_room: string, identity: string) => { calls.push(identity); return {} as any }
  f.lessons.livekit.updateSubscriptions = async (_room: string, identity: string) => { calls.push(identity) }
  await syncPrivateMedia(f.lessons.livekit, f.lesson, [observer(f.admin) as any, { identity: f.other.id, tracks: [], permission: { canSubscribe: true } } as any])
  assert.deepEqual(calls, [f.other.id])
})
