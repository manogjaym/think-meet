import 'reflect-metadata'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { Lessons } from '../src/lessons'
import { Gateway } from '../src/gateway'
import { ApiError } from '../src/errors'
import type { CommandEnvelope, User } from '../src/generated/contracts'

/** meeting.private-lesson: one teacher, the private student and a waiting student in a lesson-mode classroom. */
async function fixture() {
  const id = randomUUID()
  const teacher: User = { id: randomUUID(), role: 'teacher', name: 'Teacher', username: 'teacher' }
  const student: User = { id: randomUUID(), role: 'student', name: 'Student', username: 'student' }
  const other: User = { id: randomUUID(), role: 'student', name: 'Other', username: 'other' }
  const users = [teacher, student, other]
  const identities = new Map([['teacher', teacher], ['student', student], ['other', other]])
  const lesson: any = { id, teacherId: teacher.id, title: 'Class', description: '', accessMode: 'INVITE_ONLY', status: 'LIVE', roomName: 'room',
    startsAt: new Date(), startedAt: new Date(), seq: 0, code: 'code', share: null, instructionPhase: 'classroom', instructionStartedAt: new Date(),
    privateStudentId: null, privateStartedAt: null,
    members: users.map(user => ({ userId: user.id, banned: false, online: true, raised: false, annotationAllowed: false, admissionId: randomUUID() })) }
  const messages: any[] = []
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
      findUnique: async () => structuredClone(lesson), findMany: async () => [lesson],
      update: async ({ data }: any) => writeLesson(data),
      updateMany: async ({ where, data }: any) => lessonMatches(where) ? (writeLesson(data), { count: 1 }) : { count: 0 },
    },
    lessonMember: {
      findUnique: async ({ where }: any) => lesson.members.find((m: any) => m.userId === where.lessonId_userId.userId),
      update: async ({ where, data }: any) => Object.assign(lesson.members.find((m: any) => m.userId === where.lessonId_userId.userId), data),
      updateMany: async ({ where, data }: any) => { for (const m of lesson.members) if (!where.userId || m.userId === where.userId) Object.assign(m, data); return { count: 1 } },
    },
    user: { findMany: async () => users, findUnique: async ({ where }: any) => users.find(user => user.id === where.id) ?? null },
    message: {
      findMany: async () => [...messages].reverse(),
      upsert: async ({ create }: any) => { messages.push({ id: randomUUID(), createdAt: new Date(), ...create }) },
    },
    stroke: { findMany: async () => [] },
    attendance: { findMany: async () => [], findFirst: async () => null, updateMany: async () => ({ count: 1 }) },
    $transaction: async (operations: any) => typeof operations === 'function' ? operations(db) : Promise.all(operations),
  }
  const lessons = new Lessons(db)
  // LiveKit room: each participant publishes one microphone track; calls are recorded.
  const permissions = new Map(users.map(user => [user.id, true]))
  const calls: string[] = []
  lessons.livekit.listParticipants = async () => lesson.members.filter((m: any) => m.online).map((m: any) => ({
    identity: m.userId, tracks: [{ sid: `track-${m.userId}` }], permission: { canSubscribe: permissions.get(m.userId) },
  })) as any
  lessons.livekit.setCanSubscribe = async (_room: string, identity: string, canSubscribe: boolean) => {
    permissions.set(identity, canSubscribe); calls.push(`permission ${name(identity)} ${canSubscribe}`); return {} as any
  }
  lessons.livekit.updateSubscriptions = async (_room: string, identity: string, sids: string[], subscribe: boolean) => {
    calls.push(`${subscribe ? 'subscribe' : 'unsubscribe'} ${name(identity)} ${sids.map(sid => name(sid.slice(6))).sort().join(',')}`)
  }
  lessons.livekit.removeParticipant = async () => {}
  const name = (userId: string) => users.find(user => user.id === userId)?.username ?? userId
  // Feature availability is covered by feature-gating tests; this file checks private-lesson rules.
  const features: any = { assertEvent: () => {}, socketSupports: () => true }
  const gateway = new Gateway({ userFromCookie: async (cookie: string) => {
    const user = identities.get(cookie)
    if (!user) throw new ApiError('UNAUTHENTICATED', 'expired', 401)
    return user
  } } as any, lessons, features)
  const makeSocket = (cookie: string, user: User) => {
    const events: Array<{ event: string; payload: any }> = [], rooms = new Set<string>()
    return { id: cookie + randomUUID(), data: { user }, events, rooms,
      handshake: { headers: { cookie }, auth: { platform: 'android', contractRevision: 18 } },
      emit: (event: string, payload: any) => events.push({ event, payload }),
      volatile: { emit: (event: string, payload: any) => events.push({ event, payload }) },
      join: (room: string) => rooms.add(room), leave: (room: string) => rooms.delete(room), disconnect: () => rooms.clear() }
  }
  const sockets = { teacher: makeSocket('teacher', teacher), student: makeSocket('student', student), other: makeSocket('other', other) }
  gateway.server = { sockets: { sockets: new Map(Object.values(sockets).map(socket => [socket.id, socket])) }, to: () => ({ emit: () => {} }), emit: () => {} } as any
  gateway.onModuleInit()
  for (const socket of Object.values(sockets)) assert.equal((await gateway.subscribe(socket as any, { lessonId: id })).ok, true)
  const command = (socket: ReturnType<typeof makeSocket>, type: CommandEnvelope['type'], payload: any = {}) =>
    gateway.command(socket as any, { lessonId: id, type, payload, requestId: randomUUID() }) as Promise<any>
  const latest = (socket: ReturnType<typeof makeSocket>) => socket.events.filter(entry => entry.event === 'snapshot').at(-1)?.payload
  const setPrivate = (studentId: string | null, expected: Partial<{ expectedStudentId: string | null; expectedShareId: string | null; expectedAssistanceId: string | null }> = {}) =>
    command(sockets.teacher, 'lesson.private.set', { studentId, expectedStudentId: lesson.privateStudentId ?? null, expectedShareId: lesson.share?.id ?? null, expectedAssistanceId: null, ...expected })
  return { id, teacher, student, other, lesson, lessons, gateway, sockets, command, latest, setPrivate, calls, permissions, messages, makeSocket }
}

const share = (ownerId: string) => ({ id: randomUUID(), type: 'document', ownerId, materialId: randomUUID(), page: 1, playing: false, position: 0, updatedAt: new Date().toISOString() })

test('a private lesson ends the share, hides content from waiting students and restricts LiveKit media', async () => {
  const f = await fixture()
  f.lesson.share = share(f.teacher.id)
  // The teacher confirmed a different state: nothing changes.
  assert.equal((await f.setPrivate(f.student.id, { expectedShareId: null })).error?.code, 'LESSON_MODE_CHANGED')
  assert.equal(f.lesson.privateStudentId, null)
  assert.ok(f.lesson.share)

  const started = await f.setPrivate(f.student.id)
  assert.equal(started.ok, true, JSON.stringify(started))
  assert.equal(f.lesson.privateStudentId, f.student.id)
  assert.equal(f.lesson.share, null)
  assert.equal(started.snapshot.privateLesson.studentId, f.student.id)
  // Waiting students receive nothing; the teacher and the private student stop receiving the waiting student.
  assert.deepEqual(f.calls.filter(call => !call.startsWith('subscribe')), ['permission other false', 'unsubscribe teacher other', 'unsubscribe student other'])
  assert.equal(f.permissions.get(f.other.id), false)

  for (const viewer of ['teacher', 'student'] as const) assert.equal(f.latest(f.sockets[viewer]).privateLesson.studentId, f.student.id)
  const waiting = f.latest(f.sockets.other)
  assert.deepEqual(Object.keys(waiting.privateLesson), ['startedAt'])

  // A new share is visible only to the private lesson.
  f.lesson.share = share(f.teacher.id)
  await f.lessons.locked(f.id, () => f.lessons.broadcast(f.id))
  assert.equal(f.latest(f.sockets.student).share.id, f.lesson.share.id)
  assert.equal(f.latest(f.sockets.other).share, null)
  assert.deepEqual(f.latest(f.sockets.other).strokes, [])
  assert.equal((await f.lessons.snapshot(f.id, f.other)).share, null)
  assert.equal((await f.lessons.snapshot(f.id, f.student)).share?.id, f.lesson.share.id)

  // Same request again is a no-op.
  f.calls.length = 0
  const again = await f.setPrivate(f.student.id)
  assert.equal(again.ok, true)
  assert.equal(f.calls.length, 0)
})

test('waiting students can only raise a hand or clean up, and private chat stays private', async () => {
  const f = await fixture()
  assert.equal((await f.setPrivate(f.student.id)).ok, true)
  assert.equal((await f.command(f.sockets.other, 'chat.send', { text: 'hi', clientId: 'a' })).error?.code, 'PRIVATE_LESSON_ACTIVE')
  assert.equal((await f.command(f.sockets.other, 'stroke.add', {})).error?.code, 'PRIVATE_LESSON_ACTIVE')
  assert.equal((await f.command(f.sockets.other, 'lesson.private.set', { studentId: null, expectedStudentId: f.student.id, expectedShareId: null, expectedAssistanceId: null })).error?.code, 'PRIVATE_LESSON_ACTIVE')
  const hand = await f.command(f.sockets.other, 'hand.set', { raised: true })
  assert.equal(hand.ok, true, JSON.stringify(hand))
  assert.equal(hand.snapshot.share, null)
  assert.equal(f.latest(f.sockets.teacher).participants.find((entry: any) => entry.user.id === f.other.id).raised, true)

  assert.equal((await f.command(f.sockets.teacher, 'chat.send', { text: 'private', clientId: 'b' })).ok, true)
  assert.equal((await f.command(f.sockets.student, 'chat.send', { text: 'reply', clientId: 'c' })).ok, true)
  const texts = (socket: any) => f.latest(socket).messages.map((message: any) => message.text)
  assert.deepEqual(texts(f.sockets.teacher), ['private', 'reply'])
  assert.deepEqual(texts(f.sockets.student), ['private', 'reply'])
  assert.deepEqual(texts(f.sockets.other), [])
  assert.equal(f.latest(f.sockets.teacher).messages.some((message: any) => 'privateStudentId' in message), false)

  // Students cannot start or change a private lesson; the target must be a connected student.
  assert.equal((await f.command(f.sockets.student, 'lesson.private.set', { studentId: f.student.id, expectedStudentId: f.student.id, expectedShareId: null, expectedAssistanceId: null })).error?.code, 'FORBIDDEN')
  f.lesson.members[2].online = false
  assert.equal((await f.setPrivate(f.other.id)).error?.code, 'PARTICIPANT_UNAVAILABLE')
  assert.equal((await f.setPrivate(f.teacher.id)).error?.code, 'PARTICIPANT_UNAVAILABLE')
  f.lesson.members[2].online = true

  // After the private lesson the chat history keeps its audience.
  assert.equal((await f.setPrivate(null)).ok, true)
  assert.deepEqual(texts(f.sockets.other), [])
  assert.equal((await f.command(f.sockets.other, 'chat.send', { text: 'back', clientId: 'd' })).ok, true)
  assert.deepEqual(texts(f.sockets.student), ['private', 'reply', 'back'])
})

test('ending or leaving restores media, and mirroring requests stay within the private lesson', async () => {
  const f = await fixture()
  assert.equal((await f.setPrivate(f.student.id)).ok, true)
  f.lesson.instructionPhase = 'mirroring'
  const request = await f.command(f.sockets.teacher, 'assistance.request', { studentId: f.other.id })
  assert.equal(request.error?.code, 'PRIVATE_LESSON_ACTIVE')

  // Switching to the other student: the former private student waits, the new one regains media.
  f.calls.length = 0
  assert.equal((await f.setPrivate(f.other.id)).ok, true)
  assert.equal(f.permissions.get(f.student.id), false)
  assert.equal(f.permissions.get(f.other.id), true)
  assert.ok(f.calls.includes('subscribe other teacher'), f.calls.join('\n'))
  assert.ok(f.calls.includes('subscribe teacher other'), f.calls.join('\n'))
  assert.ok(f.calls.includes('unsubscribe teacher student'), f.calls.join('\n'))

  // The private student leaves: everyone learns together and resubscribes.
  f.calls.length = 0
  await f.lessons.leave(f.id, f.other)
  assert.equal(f.lesson.privateStudentId, null)
  assert.equal(f.permissions.get(f.student.id), true)
  assert.ok(f.calls.includes('subscribe student teacher'), f.calls.join('\n'))
  assert.equal(f.latest(f.sockets.student).privateLesson, undefined)
})

test('a waiting student joins without media and lessons without lesson modes cannot start a private lesson', async () => {
  const f = await fixture()
  assert.equal((await f.setPrivate(f.student.id)).ok, true)
  const grants: boolean[] = []
  f.lessons.livekit.listRooms = async () => [{ name: 'room' }] as any
  f.lessons.livekit.admissionToken = async (_room: string, _user: any, _admission: string, _role: any, canSubscribe = true) => { grants.push(canSubscribe); return 'token' }
  f.lessons.dto = async () => ({ id: f.id }) as any
  await f.lessons.join(f.id, f.other)
  await f.lessons.join(f.id, f.student)
  assert.deepEqual(grants, [false, true])

  assert.equal((await f.setPrivate(null)).ok, true)
  f.lesson.instructionPhase = null
  assert.equal((await f.setPrivate(f.student.id)).error?.code, 'LESSON_MODE_REQUIRED')
})
