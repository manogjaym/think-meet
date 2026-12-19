import 'reflect-metadata'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { TrackSource } from 'livekit-server-sdk'
import { AssistanceSessions } from '../src/assistance'
import { Lessons } from '../src/lessons'
import { Gateway } from '../src/gateway'
import { FeaturePolicy } from '../src/features'
import { ApiError } from '../src/errors'
import type { AssistanceGeometry, CommandEnvelope, User } from '../src/generated/contracts'

const geometry: AssistanceGeometry = { width: 1080, height: 2400, rotation: 0, version: 1 }
async function fixture(features = new FeaturePolicy()) {
  const id = randomUUID(), clock = { now: Date.now() }
  const teacher: User = { id: randomUUID(), role: 'teacher', name: 'Teacher', username: 'teacher' }
  const student: User = { id: randomUUID(), role: 'student', name: 'Student', username: 'student' }
  const other: User = { id: randomUUID(), role: 'student', name: 'Other', username: 'other' }
  const identities = new Map([['teacher', teacher], ['student', student], ['other', other]])
  const lesson: any = { id, teacherId: teacher.id, title: 'Class', description: '', accessMode: 'INVITE_ONLY', status: 'LIVE', roomName: 'room',
    startsAt: new Date(), startedAt: new Date(), seq: 0, code: 'code', share: null,
    members: [teacher, student, other].map(user => ({ userId: user.id, banned: false, online: true, raised: false, admissionId: randomUUID() })) }
  const materials = new Map<string, { id: string; ownerId: string; kind: string; pages?: number; size: number; name: string; createdAt: Date }>()
  const writeLesson = (data: any) => {
    if (data.seq) lesson.seq += data.seq.increment
    if ('share' in data) lesson.share = data.share === Prisma.DbNull ? null : structuredClone(data.share)
    for (const key of ['status', 'endedAt', 'instructionPhase', 'instructionStartedAt']) if (key in data) lesson[key] = data[key]
    return lesson
  }
  // Conditional writes: scalar equality, an empty share, or a share JSON path value.
  const lessonMatches = (where: any) => Object.entries(where).every(([key, value]: [string, any]) =>
    key !== 'share' ? (lesson[key] ?? null) === value
      : value.equals === Prisma.DbNull ? lesson.share == null : lesson.share?.[value.path[0]] === value.equals)
  const db: any = {
    lesson: {
      findUnique: async () => lesson, findMany: async () => [lesson],
      update: async ({ data }: any) => writeLesson(data),
      updateMany: async ({ where, data }: any) => lessonMatches(where) ? (writeLesson(data), { count: 1 }) : { count: 0 },
    },
    lessonMember: {
      findUnique: async ({ where }: any) => lesson.members.find((m: any) => m.userId === where.lessonId_userId.userId),
      update: async ({ where, data }: any) => Object.assign(lesson.members.find((m: any) => m.userId === where.lessonId_userId.userId), data),
      updateMany: async ({ where, data }: any) => { for (const m of lesson.members) if (!where.userId || m.userId === where.userId) Object.assign(m, data) },
    },
    user: { findMany: async () => [teacher, student, other] }, message: { findMany: async () => [] }, stroke: { findMany: async () => [] },
    material: { findUnique: async ({ where }: { where: { id: string } }) => materials.get(where.id) },
    attendance: { findMany: async () => [], findFirst: async () => null, updateMany: async () => ({ count: 1 }) },
    loginSession: { deleteMany: async () => {} }, webhookEvent: { deleteMany: async () => {} },
    $transaction: async (operations: any) => typeof operations === 'function' ? operations(db) : Promise.all(operations),
  }
  const lessons = new Lessons(db)
  lessons.screenTrackWaitMs = 100
  ;(lessons as any).assistance = new AssistanceSessions(() => clock.now)
  const media = { published: true, trackSid: 'current-student-track' }
  lessons.livekit.getParticipant = async () => ({ identity: student.id, metadata: JSON.stringify({ admissionId: lesson.members[1].admissionId }), tracks: media.published ? [{ source: TrackSource.SCREEN_SHARE, muted: false, sid: media.trackSid }] : [] }) as any
  lessons.livekit.removeParticipant = async () => {}; lessons.livekit.deleteRoom = async () => {}
  lessons.livekit.listParticipants = async () => lesson.members.filter((m: any) => m.online).map((m: any) => ({ identity: m.userId }))
  const gateway = new Gateway({ userFromCookie: async (cookie: string) => {
    const user = identities.get(cookie)
    if (!user) throw new ApiError('UNAUTHENTICATED', 'expired', 401)
    return user
  } } as any, lessons, features)
  const makeSocket = (name: string, user: User, platform: string) => {
    const events: Array<{ event: string; payload: any }> = [], rooms = new Set<string>()
    return { id: name + randomUUID(), data: { user }, events, rooms,
      handshake: { headers: { cookie: name }, auth: { platform, contractRevision: 4 } },
      emit: (event: string, payload: any) => events.push({ event, payload }),
      volatile: { emit: (event: string, payload: any) => events.push({ event, payload }) },
      join: (room: string) => rooms.add(room), leave: (room: string) => rooms.delete(room), disconnect: () => rooms.clear(),
    }
  }
  const teacherSocket = makeSocket('teacher', teacher, 'web'), studentSocket = makeSocket('student', student, 'android'), otherSocket = makeSocket('other', other, 'android')
  const sockets = new Map([teacherSocket, studentSocket, otherSocket].map(socket => [socket.id, socket]))
  gateway.server = { sockets: { sockets }, to: () => ({ emit: () => {} }), emit: () => {} } as any
  gateway.onModuleInit()
  for (const socket of sockets.values()) assert.equal((await gateway.subscribe(socket as any, { lessonId: id })).ok, true)
  const command = (socket: typeof teacherSocket, type: CommandEnvelope['type'], payload: any, expectedShareId?: string) =>
    gateway.command(socket as any, { lessonId: id, type, payload, expectedShareId, requestId: randomUUID() })
  const request = async () => {
    const result = await command(teacherSocket, 'assistance.request', { studentId: student.id })
    assert.equal(result.ok, true, JSON.stringify(result))
    return (result as any).snapshot.assistance
  }
  const activate = async () => {
    const session = await request()
    assert.equal((await command(studentSocket, 'assistance.respond', { sessionId: session.id, approved: true })).ok, true)
    const started = await command(studentSocket, 'assistance.start', { sessionId: session.id, geometry })
    assert.equal(started.ok, true, JSON.stringify(started))
    return (started as any).snapshot.assistance
  }
  const pointer = (session: any, overrides = {}) => ({ lessonId: id, sessionId: session.id, shareId: session.shareId, geometryVersion: session.geometry.version, x: .25, y: .75, ...overrides })
  return { id, teacher, student, other, lesson, lessons, gateway, features, identities, media, clock, sockets, teacherSocket, studentSocket, otherSocket, makeSocket, command, request, activate, pointer, materials }
}
const code = (response: any) => response.error?.code
const pointers = (socket: { events: Array<{ event: string; payload: any }> }) => socket.events.filter(entry => entry.event === 'assistance.pointer')

test('textbook sharing publishes the selected first page to legacy students and preserves an open document', async () => {
  const f = await fixture()
  f.teacherSocket.handshake.auth.contractRevision = 11
  f.lesson.instructionPhase = 'classroom'
  const add = (ownerId: string, kind = 'document') => {
    const id = randomUUID()
    f.materials.set(id, { id, ownerId, kind, pages: 4, name: 'Class material', size: 16000, createdAt: new Date() })
    return id
  }
  const first = add(f.teacher.id)
  const second = add(f.teacher.id)
  const foreign = add(randomUUID())
  const video = add(f.teacher.id, 'media')
  const open = (materialId: string, page: number, socket = f.teacherSocket) =>
    f.command(socket, 'document.open', { materialId, page })
  const legacySnapshot = () => f.studentSocket.events.filter(event => event.event === 'snapshot').at(-1)?.payload

  const unavailable = f.makeSocket('teacher', f.teacher, 'web')
  unavailable.handshake.auth.contractRevision = 10
  assert.equal(code(await open(first, 3, unavailable)), 'CLIENT_UPDATE_REQUIRED')
  unavailable.handshake.auth.contractRevision = 11
  assert.equal(code(await open(first, 3, unavailable)), 'FORBIDDEN')
  f.otherSocket.handshake.auth.contractRevision = 11
  assert.equal(code(await open(first, 3, f.otherSocket)), 'FORBIDDEN')

  assert.equal((await open(first, 3)).ok, true)
  const shared = f.lesson.share
  assert.equal(shared.page, 3)
  assert.equal(legacySnapshot()?.share?.page, 3)
  assert.equal(legacySnapshot()?.share?.id, shared.id)
  for (const phase of ['preparing', 'mirroring']) {
    f.lesson.instructionPhase = phase
    assert.equal(code(await open(second, 1)), 'LESSON_MODE_REQUIRED')
    assert.equal(f.lesson.share.id, shared.id)
  }
  f.lesson.instructionPhase = 'classroom'
  f.lesson.members[0].online = false
  assert.equal(code(await open(second, 1)), 'NOT_CONNECTED')
  f.lesson.members[0].online = true
  assert.equal(code(await open(foreign, 1)), 'INVALID_MATERIAL')
  assert.equal(code(await open(video, 1)), 'INVALID_MATERIAL')
  assert.equal(code(await open(first, 5)), 'VALIDATION')
  assert.deepEqual(f.lesson.share, shared)

  assert.equal((await open(first, 4)).ok, true)
  assert.equal(f.lesson.share.id, shared.id)
  assert.equal(legacySnapshot()?.share?.page, 4)
  assert.equal((await open(second, 2)).ok, true)
  assert.notEqual(f.lesson.share.id, shared.id)
  assert.equal(legacySnapshot()?.share?.page, 2)

  f.lesson.instructionPhase = null
  assert.equal((await open(first, 1)).ok, true)
  assert.equal(legacySnapshot()?.share?.page, 1)
})

test('lesson modes require a connected owner and preserve the start time and legacy rooms', async () => {
  const f = await fixture()
  assert.equal(code(await f.command(f.teacherSocket, 'lesson.start', {})), 'CLIENT_UPDATE_REQUIRED')
  f.teacherSocket.handshake.auth.contractRevision = 10
  f.studentSocket.handshake.auth.contractRevision = 10
  assert.equal(code(await f.command(f.teacherSocket, 'lesson.start', {})), 'FEATURE_UNAVAILABLE')
  f.lesson.instructionPhase = 'preparing'
  assert.deepEqual((await f.lessons.snapshot(f.id)).instruction, { phase: 'preparing', startedAt: null })
  assert.equal(code(await f.command(f.studentSocket, 'lesson.start', {})), 'FORBIDDEN')
  f.lesson.members[0].online = false
  assert.equal(code(await f.command(f.teacherSocket, 'lesson.start', {})), 'NOT_CONNECTED')
  f.lesson.members[0].online = true
  assert.equal((await f.command(f.teacherSocket, 'share.stop', {}, randomUUID())).ok, true)
  const unconnected = f.makeSocket('teacher', f.teacher, 'web')
  unconnected.handshake.auth.contractRevision = 10
  assert.equal(code(await f.command(unconnected, 'lesson.start', {})), 'FORBIDDEN')
  assert.equal(code(await f.command(f.teacherSocket, 'share.start', { type: 'screen' })), 'LESSON_MODE_REQUIRED')
  assert.equal(code(await f.command(f.teacherSocket, 'assistance.request', { studentId: f.student.id })), 'LESSON_MODE_REQUIRED')
  assert.equal((await f.command(f.teacherSocket, 'lesson.start', {})).ok, true)
  const started = (await f.lessons.snapshot(f.id)).instruction
  assert.equal(started?.phase, 'classroom')
  assert.ok(started?.startedAt)
  assert.equal((await f.command(f.teacherSocket, 'lesson.start', {})).ok, true)
  assert.deepEqual((await f.lessons.snapshot(f.id)).instruction, started)
  assert.equal(code(await f.command(f.studentSocket, 'share.start', { type: 'screen' })), 'FORBIDDEN')
})

test('mode changes clear only confirmed shares or requests and reject late approvals and cleanup', async () => {
  const f = await fixture()
  f.teacherSocket.handshake.auth.contractRevision = 10
  f.studentSocket.handshake.auth.contractRevision = 10
  f.lesson.instructionPhase = 'classroom'
  const change = (mode: 'classroom' | 'mirroring', shareId: string | null, assistanceId: string | null, socket = f.teacherSocket) =>
    f.command(socket, 'lesson.mode.set', { mode, expectedMode: mode === 'classroom' ? 'mirroring' : 'classroom',
      expectedShareId: shareId, expectedAssistanceId: assistanceId })
  assert.equal(code(await change('mirroring', null, null, f.studentSocket)), 'FORBIDDEN')
  assert.equal((await f.command(f.teacherSocket, 'share.start', { type: 'screen' })).ok, true)
  const firstShare = f.lesson.share.id
  assert.equal(code(await change('mirroring', null, null)), 'LESSON_MODE_CHANGED')
  assert.equal(f.lesson.share.id, firstShare)
  assert.equal((await change('mirroring', firstShare, null)).ok, true)
  assert.equal(f.lesson.share, null)
  assert.equal(code(await f.command(f.teacherSocket, 'share.start', { type: 'screen' })), 'LESSON_MODE_REQUIRED')
  const denied = await f.request()
  assert.equal((await f.command(f.studentSocket, 'assistance.respond', { sessionId: denied.id, approved: false })).ok, true)
  const cancelled = await f.request()
  assert.equal((await f.command(f.teacherSocket, 'assistance.stop', { sessionId: cancelled.id })).ok, true)
  const pending = await f.request()
  assert.equal(code(await change('classroom', null, cancelled.id)), 'LESSON_MODE_CHANGED')
  assert.equal((await change('classroom', null, pending.id)).ok, true)
  assert.equal(code(await f.command(f.studentSocket, 'assistance.respond', { sessionId: pending.id, approved: true })), 'LESSON_MODE_REQUIRED')
  assert.equal((await change('mirroring', null, null)).ok, true)
  const mirrored = await f.activate()
  assert.equal('trackSid' in mirrored, false)
  f.lessons.receiver.receive = (async () => ({
    event: 'track_unpublished', room: { name: f.lesson.roomName }, participant: { identity: f.student.id },
    track: { source: TrackSource.SCREEN_SHARE, sid: 'previous-student-track' },
  })) as typeof f.lessons.receiver.receive
  await f.lessons.webhook('', '')
  assert.equal(f.lesson.share.id, mirrored.shareId)
  assert.equal((await change('classroom', mirrored.shareId, mirrored.id)).ok, true)
  assert.equal(f.lesson.share, null)
  assert.equal((await f.command(f.teacherSocket, 'share.start', { type: 'screen' })).ok, true)
  const newShare = f.lesson.share.id
  await f.command(f.teacherSocket, 'share.stop', {}, firstShare)
  assert.equal(f.lesson.share.id, newShare)
})

test('only the requested student can consent, and published screen plus approval are required', async () => {
  const f = await fixture(), session = await f.request()
  assert.equal(session.status, 'pending'); assert.equal(Date.parse(session.expiresAt) - f.clock.now, 60000)
  assert.equal('teacherSocketId' in session, false); assert.equal('studentSocketId' in session, false)
  assert.equal(code(await f.command(f.otherSocket, 'assistance.respond', { sessionId: session.id, approved: true })), 'FORBIDDEN')
  assert.equal(code(await f.command(f.teacherSocket, 'assistance.start', { sessionId: session.id, geometry })), 'FORBIDDEN')
  assert.equal(code(await f.command(f.studentSocket, 'assistance.start', { sessionId: session.id, geometry })), 'CONSENT_REQUIRED')
  const approved = await f.command(f.studentSocket, 'assistance.respond', { sessionId: session.id, approved: true })
  assert.equal(Date.parse((approved as any).snapshot.assistance.expiresAt) - f.clock.now, 120000)
  f.media.published = false
  assert.equal(code(await f.command(f.studentSocket, 'assistance.start', { sessionId: session.id, geometry })), 'SCREEN_NOT_PUBLISHED')
  assert.equal(f.lesson.share, null)
  // LiveKit reports a republished track only once its media arrives; start waits for it instead of failing.
  setTimeout(() => { f.media.published = true }, 30)
  const started = await f.command(f.studentSocket, 'assistance.start', { sessionId: session.id, geometry })
  assert.equal((started as any).snapshot.assistance.status, 'active')
  assert.equal((started as any).snapshot.assistance.expiresAt, null)
  assert.equal(f.lesson.share.assistanceId, session.id); assert.equal(f.lesson.share.ownerId, f.student.id)
})

test('teacher ownership, app/revision support and unavailable features cannot be bypassed by payloads', async () => {
  const f = await fixture()
  assert.equal(code(await f.command(f.studentSocket, 'assistance.request', { studentId: f.other.id, role: 'teacher' })), 'FORBIDDEN')
  f.studentSocket.handshake.auth.platform = 'web'
  assert.equal(code(await f.command(f.teacherSocket, 'assistance.request', { studentId: f.student.id })), 'ASSISTANCE_UNAVAILABLE')
  // iOS students receive the request and share through ReplayKit; only the overlay pointer is Android-only.
  f.studentSocket.handshake.auth.platform = 'ios'
  const ios = await f.request()
  assert.equal(ios.status, 'pending')
  assert.equal((await f.command(f.teacherSocket, 'assistance.stop', { sessionId: ios.id })).ok, true)
  f.studentSocket.handshake.auth.platform = 'android'; f.studentSocket.handshake.auth.contractRevision = 3
  assert.equal(code(await f.command(f.teacherSocket, 'assistance.request', { studentId: f.student.id })), 'CLIENT_UPDATE_REQUIRED')
  f.studentSocket.handshake.auth.contractRevision = 4
  const definitions = (f.features as any).definitions
  const original = definitions.get('meeting.remote-assistance')
  definitions.set('meeting.remote-assistance', { ...original, stage: 'planned', defaultEnabled: false })
  assert.equal(code(await f.command(f.teacherSocket, 'assistance.request', { studentId: f.student.id })), 'FEATURE_UNAVAILABLE')
  definitions.set('meeting.remote-assistance', original)
  const session = await f.activate()
  definitions.set('meeting.remote-assistance', { ...original, stage: 'planned', defaultEnabled: false })
  assert.equal((await f.command(f.studentSocket, 'assistance.stop', { sessionId: session.id })).ok, true)
  assert.equal(f.lesson.share, null); assert.equal(f.lessons.assistance.current(f.id), undefined)
})

test('pending and approved requests expire, denial is final and stale stop cannot clear a new share', async () => {
  const f = await fixture(), pending = await f.request()
  f.clock.now += 60000
  assert.equal(code(await f.command(f.studentSocket, 'assistance.respond', { sessionId: pending.id, approved: true })), 'STALE_ASSISTANCE')
  const approved = await f.request()
  await f.command(f.studentSocket, 'assistance.respond', { sessionId: approved.id, approved: true })
  f.clock.now += 120000
  assert.equal(code(await f.command(f.studentSocket, 'assistance.start', { sessionId: approved.id, geometry })), 'STALE_ASSISTANCE')
  const denied = await f.request()
  await f.command(f.studentSocket, 'assistance.respond', { sessionId: denied.id, approved: false })
  assert.equal(f.lessons.assistance.current(f.id), undefined)
  assert.equal(code(await f.command(f.studentSocket, 'assistance.start', { sessionId: denied.id, geometry })), 'STALE_ASSISTANCE')
  const active = await f.activate(), shareId = f.lesson.share.id
  assert.equal(code(await f.command(f.studentSocket, 'assistance.stop', { sessionId: denied.id })), 'STALE_ASSISTANCE')
  assert.equal(f.lesson.share.id, shareId); assert.equal(f.lessons.assistance.current(f.id)?.id, active.id)
})

test('pointer is teacher-only, session/share/geometry-bound and delivered to one Android student', async () => {
  const f = await fixture(), session = await f.activate()
  await f.gateway.assistancePointer(f.teacherSocket as any, f.pointer(session, { authorId: f.other.id, targetUserId: f.other.id }))
  assert.equal(pointers(f.studentSocket).length, 1); assert.equal(pointers(f.studentSocket)[0].payload.authorId, f.teacher.id)
  assert.equal('targetUserId' in pointers(f.studentSocket)[0].payload, false)
  assert.equal(pointers(f.teacherSocket).length, 0); assert.equal(pointers(f.otherSocket).length, 0)
  await f.gateway.assistancePointer(f.studentSocket as any, f.pointer(session))
  assert.equal(f.studentSocket.events.at(-1)?.payload.code, 'FORBIDDEN')
  for (const invalid of [{ x: -1 }, { y: Infinity }, { x: NaN }]) await f.gateway.assistancePointer(f.teacherSocket as any, f.pointer(session, invalid))
  assert.equal(f.teacherSocket.events.at(-1)?.payload.code, 'VALIDATION')
  for (const stale of [{ shareId: randomUUID() }, { sessionId: randomUUID() }, { geometryVersion: 99 }]) await f.gateway.assistancePointer(f.teacherSocket as any, f.pointer(session, stale))
  assert.equal(pointers(f.studentSocket).length, 1)
  assert.equal((await f.lessons.snapshot(f.id)).strokes.length, 0)
})

test('geometry updates require the approved student and increasing versions', async () => {
  const f = await fixture(), session = await f.activate(), next = { width: 2400, height: 1080, rotation: 90, version: 2 }
  assert.equal(code(await f.command(f.teacherSocket, 'assistance.geometry', { sessionId: session.id, geometry: next })), 'FORBIDDEN')
  assert.equal((await f.command(f.studentSocket, 'assistance.geometry', { sessionId: session.id, geometry: next })).ok, true)
  assert.equal(code(await f.command(f.studentSocket, 'assistance.geometry', { sessionId: session.id, geometry })), 'STALE_GEOMETRY')
  assert.equal(code(await f.command(f.studentSocket, 'assistance.geometry', { sessionId: session.id, geometry: { ...next, rotation: 45 } })), 'VALIDATION')
  await f.gateway.assistancePointer(f.teacherSocket as any, f.pointer(session))
  assert.equal(pointers(f.studentSocket).length, 0)
  await f.gateway.assistancePointer(f.teacherSocket as any, f.pointer(session, { geometryVersion: 2 }))
  assert.equal(pointers(f.studentSocket).length, 1)
})

test('replacement subscription and disconnect revoke consent without restoring it on reconnect', async () => {
  const f = await fixture(), session = await f.activate()
  const replacement = f.makeSocket('student', f.student, 'android'); f.sockets.set(replacement.id, replacement)
  assert.equal((await f.gateway.subscribe(replacement as any, { lessonId: f.id })).ok, true)
  assert.equal(f.lessons.assistance.current(f.id), undefined); assert.equal(f.lesson.share, null)
  assert.equal(code(await f.command(replacement, 'assistance.start', { sessionId: session.id, geometry })), 'STALE_ASSISTANCE')
  const pending = await f.request()
  assert.equal((await f.command(replacement, 'assistance.respond', { sessionId: pending.id, approved: true })).ok, true)
  f.gateway.handleDisconnect(f.studentSocket as any)
  assert.equal(f.lessons.assistance.current(f.id)?.id, pending.id, 'old socket disconnect cannot revoke the replacement consent')
  f.gateway.handleDisconnect(replacement as any)
  assert.equal(f.lessons.assistance.current(f.id), undefined, 'grant must be revoked before asynchronous database cleanup')
})

test('late pointer authorization cannot overtake a newer click or survive rotation/stop', async () => {
  for (const action of ['new-click', 'rotation', 'stop']) {
    const f = await fixture(), session = await f.activate()
    const authenticate = f.gateway.auth.userFromCookie.bind(f.gateway.auth)
    let unblock!: () => void, entered!: () => void, firstStudent = true
    const blocked = new Promise<void>(resolve => { unblock = resolve }), waiting = new Promise<void>(resolve => { entered = resolve })
    f.gateway.auth.userFromCookie = async cookie => {
      const user = await authenticate(cookie)
      if (user.id === f.student.id && firstStudent) { firstStudent = false; entered(); await blocked }
      return user
    }
    const late = f.gateway.assistancePointer(f.teacherSocket as any, f.pointer(session))
    await waiting
    if (action === 'new-click') await f.gateway.assistancePointer(f.teacherSocket as any, f.pointer(session, { x: .8 }))
    if (action === 'rotation') await f.command(f.studentSocket, 'assistance.geometry', { sessionId: session.id, geometry: { ...geometry, rotation: 180, version: 2 } })
    if (action === 'stop') await f.command(f.studentSocket, 'assistance.stop', { sessionId: session.id })
    unblock(); await late
    assert.deepEqual(pointers(f.studentSocket).map(entry => entry.payload.x), action === 'new-click' ? [.8] : [])
  }
})

test('expired endpoint authentication revokes consent and cannot deliver a pointer', async () => {
  for (const endpoint of ['teacher', 'student']) {
    const f = await fixture(), session = await f.activate()
    f.identities.delete(endpoint)
    await f.gateway.assistancePointer(f.teacherSocket as any, f.pointer(session))
    assert.equal(f.lessons.assistance.current(f.id), undefined)
    assert.equal((await f.lessons.snapshot(f.id)).share, null)
    assert.equal(pointers(f.studentSocket).length, 0)
    if (endpoint === 'student') assert.equal((await f.command(f.teacherSocket, 'assistance.request', { studentId: f.other.id })).ok, true, 'recipient expiry must not invalidate the teacher subscription')
  }
})

test('disconnect during capture creation cannot persist an orphan share or restore approval', async () => {
  const f = await fixture(), session = await f.request()
  await f.command(f.studentSocket, 'assistance.respond', { sessionId: session.id, approved: true })
  let unblock!: () => void, entered!: () => void
  const blocked = new Promise<void>(resolve => { unblock = resolve }), waiting = new Promise<void>(resolve => { entered = resolve })
  const updateMany = f.lessons.db.lesson.updateMany.bind(f.lessons.db.lesson)
  ;(f.lessons.db.lesson as any).updateMany = async (input: any) => {
    const result = await updateMany(input)
    if (input.data.share?.assistanceId === session.id) { entered(); await blocked }
    return result
  }
  const starting = f.command(f.studentSocket, 'assistance.start', { sessionId: session.id, geometry })
  await waiting
  const snapshot = f.lessons.snapshot(f.id)
  f.gateway.handleDisconnect(f.studentSocket as any)
  assert.equal(f.lessons.assistance.current(f.id), undefined)
  unblock()
  assert.equal(code(await starting), 'STALE_ASSISTANCE')
  assert.equal((await snapshot).share, null)
  assert.equal(f.lesson.share, null)
})

test('leave, kick, end and ordinary sharing clean up assistance; restarted state cannot restore approval', async () => {
  for (const action of ['leave', 'kick', 'end', 'share.stop', 'share.start', 'restart']) {
    const f = await fixture(), session = await f.activate()
    if (action === 'leave') await f.lessons.leave(f.id, f.student)
    if (action === 'kick') await f.lessons.kick(f.id, f.teacher, { userId: f.student.id })
    if (action === 'end') await f.lessons.end(f.id, f.teacher)
    if (action === 'share.stop') await f.command(f.studentSocket, 'share.stop', {})
    if (action === 'share.start') await f.command(f.teacherSocket, 'share.start', { type: 'screen' })
    if (action === 'restart') { (f.lessons as any).assistance = new AssistanceSessions(); await f.lessons.reconcile() }
    assert.equal(f.lessons.assistance.current(f.id), undefined, action)
    assert.notEqual(f.lesson.share?.assistanceId, session.id, action)
    if (action === 'share.start') assert.equal(f.lesson.share.ownerId, f.teacher.id, 'a replacement ordinary share must be preserved')
    else assert.equal(f.lesson.share, null, action)
  }
})

test('only the connected teacher controls student media and lesson-mode annotation permission', async () => {
  const f = await fixture()
  const control = (payload: any, socket = f.teacherSocket) => f.command(socket, 'participant.control', payload)
  const mediaEvents = (socket: { events: Array<{ event: string; payload: any }> }) => socket.events.filter(entry => entry.event === 'participant.media').map(entry => entry.payload)
  assert.equal(code(await control({ userId: f.student.id, microphone: false })), 'CLIENT_UPDATE_REQUIRED')
  for (const socket of f.sockets.values()) socket.handshake.auth.contractRevision = 13
  assert.equal(code(await control({ userId: f.other.id, microphone: false }, f.studentSocket)), 'FORBIDDEN')
  assert.equal(code(await control({ userId: f.teacher.id, camera: false })), 'PARTICIPANT_UNAVAILABLE')
  assert.equal(code(await control({ userId: f.student.id })), 'VALIDATION')
  assert.equal((await control({ userId: f.student.id, microphone: false, camera: true })).ok, true)
  assert.deepEqual(mediaEvents(f.studentSocket), [{ lessonId: f.id, userId: f.student.id, requestedBy: f.teacher.id, microphone: false, camera: true }])
  assert.deepEqual(mediaEvents(f.otherSocket), [])
  f.otherSocket.handshake.auth.contractRevision = 12
  assert.equal(code(await control({ userId: f.other.id, microphone: false })), 'PARTICIPANT_UNAVAILABLE')
  f.lesson.members[2].online = false
  f.otherSocket.handshake.auth.contractRevision = 13
  assert.equal(code(await control({ userId: f.other.id, microphone: false })), 'PARTICIPANT_UNAVAILABLE')
  assert.deepEqual(mediaEvents(f.otherSocket), [])

  // Lessons without modes keep free annotation; lesson-mode students need permission.
  assert.equal(code(await control({ userId: f.student.id, annotation: true })), 'LESSON_MODE_REQUIRED')
  assert.equal((await f.lessons.snapshot(f.id)).participants.every(entry => entry.annotationAllowed), true)
  f.lesson.instructionPhase = 'classroom'
  f.lesson.share = { id: randomUUID(), type: 'screen', ownerId: f.teacher.id, page: 1, playing: false, position: 0, updatedAt: new Date().toISOString() }
  Object.assign(f.lessons.db.stroke, { findUnique: async () => null, create: async () => ({}) })
  ;(f.lessons.db as any).annotationOperation = { deleteMany: async () => ({}), create: async () => ({}) }
  const stroke = () => f.command(f.studentSocket, 'stroke.add', { id: randomUUID(), shareId: f.lesson.share.id, page: 1, tool: 'pen', color: '#123456', points: [{ x: .1, y: .2 }] })
  const allowed = async () => Object.fromEntries((await f.lessons.snapshot(f.id)).participants.map(entry => [entry.user.id, entry.annotationAllowed]))
  assert.deepEqual(await allowed(), { [f.teacher.id]: true, [f.student.id]: false, [f.other.id]: false })
  assert.equal(code(await stroke()), 'ANNOTATION_NOT_ALLOWED')
  assert.equal(code(await f.command(f.studentSocket, 'annotation.undo', {})), 'ANNOTATION_NOT_ALLOWED')
  assert.equal(code(await control({ userId: f.student.id, annotation: true }, f.studentSocket)), 'FORBIDDEN')
  assert.equal((await control({ userId: f.student.id, annotation: true })).ok, true)
  assert.deepEqual(await allowed(), { [f.teacher.id]: true, [f.student.id]: true, [f.other.id]: false })
  assert.equal((await stroke()).ok, true)
  assert.equal((await control({ userId: f.student.id, annotation: false })).ok, true)
  assert.equal(code(await stroke()), 'ANNOTATION_NOT_ALLOWED')
  assert.deepEqual(mediaEvents(f.studentSocket).length, 1)
})

test('remote annotation: only an Android student app session accepts the teacher strokes, and a new layout starts a fresh page', async () => {
  const f = await fixture()
  const db: any = f.lessons.db
  const strokes: any[] = []
  db.stroke.findUnique = async ({ where }: any) => strokes.find(stroke => stroke.id === where.id) ?? null
  db.stroke.create = async ({ data }: any) => { strokes.push(data); return data }
  db.annotationOperation = { deleteMany: async () => ({ count: 0 }), create: async ({ data }: any) => data }
  const stroke = (overrides = {}) => ({ id: randomUUID(), shareId: f.lesson.share.id, page: f.lesson.share.page, tool: 'pen', color: '#ef6461', points: [{ x: .1, y: .2 }, { x: .3, y: .4 }], ...overrides })
  const previews = (socket: { events: Array<{ event: string; payload: any }> }) => socket.events.filter(entry => entry.event === 'stroke.preview')

  // Revision 4 Android app (before this feature) keeps pointer-only assistance.
  let session = await f.activate()
  assert.equal(session.annotation, false)
  assert.equal(code(await f.command(f.teacherSocket, 'stroke.add', stroke())), 'ANNOTATION_NOT_ALLOWED')
  assert.equal((await f.command(f.teacherSocket, 'assistance.stop', { sessionId: session.id })).ok, true)

  // iOS shares through ReplayKit and cannot draw over other apps, even on the newest revision.
  for (const socket of [f.teacherSocket, f.studentSocket, f.otherSocket]) socket.handshake.auth.contractRevision = 16
  f.studentSocket.handshake.auth.platform = 'ios'
  session = await f.activate()
  assert.equal(session.annotation, false)
  assert.equal(code(await f.command(f.teacherSocket, 'stroke.add', stroke())), 'ANNOTATION_NOT_ALLOWED')
  assert.equal(code(await f.command(f.teacherSocket, 'annotation.clear', {})), 'ANNOTATION_NOT_ALLOWED')
  await f.gateway.preview(f.teacherSocket as any, { lessonId: f.id, ...stroke(), id: undefined })
  assert.equal(previews(f.studentSocket).length, 0)
  assert.equal((await f.command(f.teacherSocket, 'assistance.stop', { sessionId: session.id })).ok, true)

  f.studentSocket.handshake.auth.platform = 'android'
  session = await f.activate()
  assert.equal(session.annotation, true)
  const first = stroke()
  assert.equal((await f.command(f.teacherSocket, 'stroke.add', first)).ok, true)
  assert.equal(strokes.length, 1)
  // Viewers other than the session teacher cannot draw on another student's device.
  assert.equal(code(await f.command(f.otherSocket, 'stroke.add', stroke())), 'ANNOTATION_NOT_ALLOWED')
  // Legacy rooms (no lesson mode) never let the sharing student draw over their own device.
  assert.equal(code(await f.command(f.studentSocket, 'stroke.add', stroke())), 'ANNOTATION_NOT_ALLOWED')
  await f.gateway.preview(f.otherSocket as any, { lessonId: f.id, ...stroke(), id: undefined })
  assert.equal(previews(f.studentSocket).length, 0)
  // In a lesson mode the sharing student draws only while the teacher allows it; other students still cannot.
  f.lesson.instructionPhase = 'mirroring'
  assert.equal(code(await f.command(f.studentSocket, 'stroke.add', stroke())), 'ANNOTATION_NOT_ALLOWED')
  f.lesson.members[1].annotationAllowed = true
  f.lesson.members[2].annotationAllowed = true
  assert.equal((await f.command(f.studentSocket, 'stroke.add', stroke())).ok, true)
  assert.equal(code(await f.command(f.otherSocket, 'stroke.add', stroke())), 'ANNOTATION_NOT_ALLOWED')
  await f.gateway.preview(f.studentSocket as any, { lessonId: f.id, ...stroke(), id: undefined })
  assert.equal(previews(f.teacherSocket).length, 1)
  f.lesson.members[1].annotationAllowed = false
  assert.equal(code(await f.command(f.studentSocket, 'stroke.add', stroke())), 'ANNOTATION_NOT_ALLOWED')
  f.lesson.instructionPhase = null; f.lesson.members[2].annotationAllowed = false
  strokes.length = 1
  await f.gateway.preview(f.teacherSocket as any, { lessonId: f.id, ...stroke(), id: undefined })
  assert.equal(previews(f.studentSocket).length, 1)

  // Same layout with a newer version keeps the page; a rotation moves strokes to a fresh page.
  assert.equal(f.lesson.share.page, 1)
  assert.equal((await f.command(f.studentSocket, 'assistance.geometry', { sessionId: session.id, geometry: { ...geometry, version: 2 } })).ok, true)
  assert.equal(f.lesson.share.page, 1)
  const rotated = await f.command(f.studentSocket, 'assistance.geometry', { sessionId: session.id, geometry: { width: 2400, height: 1080, rotation: 90, version: 3 } })
  assert.equal(rotated.ok, true, JSON.stringify(rotated))
  assert.equal(f.lesson.share.page, 2)
  assert.equal((rotated as any).snapshot.share.page, 2)
  assert.equal(code(await f.command(f.teacherSocket, 'stroke.add', stroke({ page: 1 }))), 'STALE_SHARE')
  assert.equal((await f.command(f.teacherSocket, 'stroke.add', stroke())).ok, true)
})

const inputs = (socket: { events: Array<{ event: string; payload: any }> }) => socket.events.filter(entry => entry.event === 'assistance.input')
async function controlFixture() {
  const f = await fixture()
  // The catalog switches the feature on once every platform is implemented; tests do not depend on that.
  const definitions = (f.features as any).definitions
  definitions.set('meeting.remote-control', { ...definitions.get('meeting.remote-control'), stage: 'in-progress', defaultEnabled: true })
  for (const socket of [f.teacherSocket, f.studentSocket, f.otherSocket]) socket.handshake.auth.contractRevision = 19
  const input = (session: any, action: string, overrides = {}) => ({ lessonId: f.id, sessionId: session.id, shareId: session.shareId,
    geometryVersion: session.geometry.version, action, x: .5, y: .25, time: 0, ...overrides })
  const send = (socket: any, payload: any) => f.gateway.assistanceInput(socket, payload)
  return { ...f, definitions, input, send }
}

test('remote control: only an Android app on revision 19 can be controlled, and the student must allow it per session', async () => {
  const f = await controlFixture()
  f.studentSocket.handshake.auth.contractRevision = 18
  let session = await f.activate()
  assert.equal(session.control, 'unavailable')
  assert.equal(code(await f.command(f.teacherSocket, 'assistance.control.request', { sessionId: session.id })), 'ASSISTANCE_UNAVAILABLE')
  assert.equal((await f.command(f.teacherSocket, 'assistance.stop', { sessionId: session.id })).ok, true)
  f.studentSocket.handshake.auth.contractRevision = 19; f.studentSocket.handshake.auth.platform = 'ios'
  session = await f.activate()
  assert.equal(session.control, 'unavailable')
  assert.equal((await f.command(f.teacherSocket, 'assistance.stop', { sessionId: session.id })).ok, true)

  f.studentSocket.handshake.auth.platform = 'android'
  const pending = await f.request()
  assert.equal(pending.control, 'off')
  // Control is asked for only after the screen is actually shared.
  assert.equal(code(await f.command(f.teacherSocket, 'assistance.control.request', { sessionId: pending.id })), 'CONFLICT')
  assert.equal((await f.command(f.teacherSocket, 'assistance.stop', { sessionId: pending.id })).ok, true)
  session = await f.activate()
  assert.equal(code(await f.command(f.studentSocket, 'assistance.control.request', { sessionId: session.id })), 'FORBIDDEN')
  assert.equal(code(await f.command(f.otherSocket, 'assistance.control.request', { sessionId: session.id })), 'FORBIDDEN')
  assert.equal(code(await f.command(f.studentSocket, 'assistance.control.respond', { sessionId: session.id, approved: true })), 'CONFLICT')
  const requested = await f.command(f.teacherSocket, 'assistance.control.request', { sessionId: session.id })
  assert.equal((requested as any).snapshot.assistance.control, 'pending')
  assert.equal(code(await f.command(f.teacherSocket, 'assistance.control.respond', { sessionId: session.id, approved: true })), 'FORBIDDEN')
  assert.equal(code(await f.command(f.otherSocket, 'assistance.control.respond', { sessionId: session.id, approved: true })), 'FORBIDDEN')
  assert.equal((await f.command(f.studentSocket, 'assistance.control.respond', { sessionId: session.id, approved: false })).ok, true)
  assert.equal(f.lessons.assistance.current(f.id)?.control, 'off')
  await f.command(f.teacherSocket, 'assistance.control.request', { sessionId: session.id })
  const allowed = await f.command(f.studentSocket, 'assistance.control.respond', { sessionId: session.id, approved: true })
  assert.equal((allowed as any).snapshot.assistance.control, 'active')
})

test('remote control: input reaches only the controlled student, in order, and stops with consent or the session', async () => {
  const f = await controlFixture()
  const session = await f.activate()
  await f.send(f.teacherSocket, f.input(session, 'down'))
  assert.equal(inputs(f.studentSocket).length, 0, 'not delivered before the student allows control')
  await f.command(f.teacherSocket, 'assistance.control.request', { sessionId: session.id })
  await f.send(f.teacherSocket, f.input(session, 'down'))
  assert.equal(inputs(f.studentSocket).length, 0, 'not delivered while the request is pending')
  await f.command(f.studentSocket, 'assistance.control.respond', { sessionId: session.id, approved: true })

  // Slow session lookups must not reorder a gesture.
  const auth = f.gateway.auth as any, original = auth.userFromCookie
  let calls = 0
  auth.userFromCookie = async (cookie: string) => { const delay = [30, 0, 15, 0][calls++ % 4]; await new Promise(resolve => setTimeout(resolve, delay)); return original(cookie) }
  await Promise.all([f.input(session, 'down'), f.input(session, 'move', { x: .6, time: 40 }), f.input(session, 'move', { x: .7, time: 80 }), f.input(session, 'up', { x: .7, time: 90 })]
    .map(payload => f.send(f.teacherSocket, { ...payload, authorId: f.other.id })))
  auth.userFromCookie = original
  assert.deepEqual(inputs(f.studentSocket).map(entry => [entry.payload.action, entry.payload.x]), [['down', .5], ['move', .6], ['move', .7], ['up', .7]])
  assert.equal(inputs(f.studentSocket)[0].payload.authorId, f.teacher.id)
  assert.equal(inputs(f.teacherSocket).length + inputs(f.otherSocket).length, 0)

  await f.send(f.teacherSocket, f.input(session, 'back', { x: undefined, y: undefined }))
  assert.equal(inputs(f.studentSocket).at(-1)?.payload.action, 'back')
  await f.send(f.teacherSocket, f.input(session, 'down', { x: undefined }))
  assert.equal(f.teacherSocket.events.at(-1)?.payload.code, 'VALIDATION')
  await f.send(f.studentSocket, f.input(session, 'down'))
  assert.equal(f.studentSocket.events.at(-1)?.payload.code, 'FORBIDDEN')
  await f.send(f.otherSocket, f.input(session, 'down'))
  assert.equal(f.otherSocket.events.at(-1)?.payload.code, 'FORBIDDEN')
  const delivered = inputs(f.studentSocket).length
  for (const stale of [{ shareId: randomUUID() }, { geometryVersion: 99 }]) await f.send(f.teacherSocket, f.input(session, 'down', stale))
  assert.equal(inputs(f.studentSocket).length, delivered)

  // The student takes control back; it stays a cleanup command even when the feature is switched off.
  f.definitions.set('meeting.remote-control', { ...f.definitions.get('meeting.remote-control'), stage: 'planned', defaultEnabled: false })
  assert.equal((await f.command(f.studentSocket, 'assistance.control.stop', { sessionId: session.id })).ok, true)
  assert.equal(f.lessons.assistance.current(f.id)?.control, 'off')
  f.definitions.set('meeting.remote-control', { ...f.definitions.get('meeting.remote-control'), stage: 'in-progress', defaultEnabled: true })
  await f.send(f.teacherSocket, f.input(session, 'down'))
  assert.equal(inputs(f.studentSocket).length, delivered)

  // A new session starts without control even for the same student.
  assert.equal((await f.command(f.teacherSocket, 'assistance.stop', { sessionId: session.id })).ok, true)
  assert.equal((await f.command(f.teacherSocket, 'assistance.control.stop', { sessionId: session.id })).ok, true)
  const next = await f.activate()
  assert.equal(next.control, 'off')
  await f.send(f.teacherSocket, f.input(next, 'down'))
  assert.equal(inputs(f.studentSocket).length, delivered)
})

test('emoticons require the current teacher and share and respect private lessons and recipient support', async () => {
  const f = await fixture()
  for (const s of f.sockets.values()) s.handshake.auth.contractRevision = 28
  const shareId = randomUUID()
  f.lesson.share = { id: shareId, type: 'document', ownerId: f.teacher.id, page: 1, playing: false, position: 0, updatedAt: new Date().toISOString() }
  const body = { lessonId: f.id, shareId, kind: 'score' }
  const send = (socket = f.teacherSocket, patch = {}) => f.gateway.emoticon(socket as any, { ...body, ...patch })
  assert.equal(code(await send(f.studentSocket)), 'FORBIDDEN')
  assert.equal(code(await send(undefined, { kind: 'other' })), 'VALIDATION')
  assert.equal(code(await send(undefined, { shareId: randomUUID() })), 'STALE_SHARE')
  assert.deepEqual(await send(), { ok: true })
  const received = [{ event: 'annotation.emoticon', payload: body }]
  assert.deepEqual(f.studentSocket.events, received)
  assert.deepEqual(f.otherSocket.events, received)
  assert.deepEqual(f.teacherSocket.events, [])
  f.lesson.privateStudentId = f.student.id
  assert.equal((await send()).ok, true)
  assert.equal(f.studentSocket.events.length, 2)
  assert.deepEqual(f.otherSocket.events, received)
  f.studentSocket.handshake.auth.contractRevision = 27
  assert.equal(code(await send()), 'PARTICIPANT_UNAVAILABLE')
  f.studentSocket.handshake.auth.contractRevision = 28
  f.identities.delete('student')
  assert.equal(code(await send()), 'PARTICIPANT_UNAVAILABLE')
  f.gateway.handleDisconnect(f.teacherSocket as any)
  assert.equal(code(await send()), 'FORBIDDEN')
  assert.equal(f.studentSocket.events.length, 2)
  assert.equal(f.lesson.seq, 0)
})

test('mirroring sends the emoticon only to the student sharing their screen', async () => {
  const f = await fixture()
  for (const s of f.sockets.values()) s.handshake.auth.contractRevision = 28
  const { shareId } = await f.activate()
  const body = { lessonId: f.id, shareId, kind: 'clap' }
  assert.equal((await f.gateway.emoticon(f.teacherSocket as any, body)).ok, true)
  assert.deepEqual(f.studentSocket.events.at(-1), { event: 'annotation.emoticon', payload: body })
  assert.equal(f.otherSocket.events.some(e => e.event === 'annotation.emoticon'), false)
})
