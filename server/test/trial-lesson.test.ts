import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { isAllowedForScopedGuest } from '../src/http/auth-guard'
import { decryptTrialToken, encryptTrialToken, generateTrialToken, TrialLessons } from '../src/trial-lessons'
import { Lessons } from '../src/lessons'
import { Auth, tokenHash } from '../src/auth'
import { ApiError } from '../src/errors'

test('trial token encryption round-trips and rejects tampered ciphertext', () => {
  const token = generateTrialToken()
  assert.ok(token.length >= 32)
  const cipher = encryptTrialToken(token)
  assert.notEqual(cipher, token)
  assert.equal(decryptTrialToken(cipher), token)
  assert.throws(() => decryptTrialToken('bad.cipher.value'), ApiError)
})

test('scoped guest HTTP allowlist permits only the single assigned lesson and auth endpoints', () => {
  const lessonId = randomUUID()
  const otherId = randomUUID()
  const clientId = randomUUID()
  const materialId = randomUUID()

  assert.equal(isAllowedForScopedGuest('GET', '/api/v1/auth/me', {}, lessonId), true)
  assert.equal(isAllowedForScopedGuest('POST', '/api/v1/auth/logout', {}, lessonId), true)
  assert.equal(isAllowedForScopedGuest('GET', `/api/v1/lessons/${lessonId}`, {}, lessonId), true)
  assert.equal(isAllowedForScopedGuest('GET', `/api/v1/lessons/${lessonId}/prejoin`, {}, lessonId), true)
  assert.equal(isAllowedForScopedGuest('POST', `/api/v1/lessons/${lessonId}/join`, {}, lessonId), true)
  assert.equal(isAllowedForScopedGuest('POST', `/api/v1/lessons/${lessonId}/connected`, {}, lessonId), true)
  assert.equal(isAllowedForScopedGuest('POST', `/api/v1/lessons/${lessonId}/leave`, {}, lessonId), true)
  assert.equal(isAllowedForScopedGuest('GET', `/api/v1/lessons/${lessonId}/snapshot`, {}, lessonId), true)
  assert.equal(isAllowedForScopedGuest('PUT', `/api/v1/lessons/${lessonId}/waiting/${clientId}`, {}, lessonId), true)
  assert.equal(isAllowedForScopedGuest('DELETE', `/api/v1/lessons/${lessonId}/waiting/${clientId}`, {}, lessonId), true)
  assert.equal(isAllowedForScopedGuest('GET', `/api/v1/materials/${materialId}/content`, { lessonId }, lessonId), true)

  // Forbidden routes for scoped guests
  assert.equal(isAllowedForScopedGuest('GET', '/api/v1/lessons', {}, lessonId), false)
  assert.equal(isAllowedForScopedGuest('GET', `/api/v1/lessons/${otherId}`, {}, lessonId), false)
  assert.equal(isAllowedForScopedGuest('POST', `/api/v1/lessons/${lessonId}/end`, {}, lessonId), false)
  assert.equal(isAllowedForScopedGuest('GET', '/api/v1/class-notes/captures', {}, lessonId), false)
  assert.equal(isAllowedForScopedGuest('POST', `/api/v1/lessons/${lessonId}/class-notes/captures`, {}, lessonId), false)
  assert.equal(isAllowedForScopedGuest('GET', '/api/v1/homework', {}, lessonId), false)
  assert.equal(isAllowedForScopedGuest('GET', '/api/v1/subjects', {}, lessonId), false)
  assert.equal(isAllowedForScopedGuest('GET', `/api/v1/materials/${materialId}/content`, { lessonId: otherId }, lessonId), false)
})

test('teacher subject listing returns all teacher subjects for a guest student in their trial lesson', async () => {
  const teacherId = randomUUID()
  const guestId = randomUUID()
  const subjects = [
    { id: randomUUID(), name: '국어' },
    { id: randomUUID(), name: '바로셈' },
    { id: randomUUID(), name: '수학' },
  ]
  let rosterChecked = false
  const db: any = {
    lessonMember: {
      findFirst: async ({ where }: any) => (where.userId === guestId && where.lesson.teacherId === teacherId ? { userId: guestId } : null),
    },
    teacherStudent: {
      count: async () => { rosterChecked = true; return 0 },
    },
    teacherSubject: {
      findMany: async () => subjects,
    },
  }
  const lessons = new Lessons(db, {} as any, {} as any)
  const result = await lessons.subjects({ id: teacherId, username: 't1', name: '김선생', role: 'teacher' }, guestId)
  assert.equal(rosterChecked, false)
  assert.deepEqual(result, subjects)
})

test('trial invite info is read-only and enter issues a lesson-scoped guest session; rotate revokes old link & sessions', async () => {
  const teacherId = randomUUID()
  const guestId = randomUUID()
  const lessonId = randomUUID()
  const subjectId = randomUUID()
  const teacherUser = { id: teacherId, username: 'teacher', name: '김선생', role: 'teacher' as const }
  const guestUser = { id: guestId, username: `guest-${guestId}`, name: '이하은', role: 'student' as const, isGuest: true }
  const startsAt = new Date(Date.now() + 3600_000)
  const endsAt = new Date(startsAt.getTime() + 1800_000)
  const expiresAt = new Date(endsAt.getTime() + 24 * 3600_000)

  const initialToken = generateTrialToken()
  const invite: any = {
    lessonId,
    guestUserId: guestId,
    guestName: '이하은',
    tokenHash: tokenHash(initialToken),
    tokenCiphertext: encryptTrialToken(initialToken),
    expiresAt,
    revokedAt: null,
    guestUser,
  }
  const sessions: Array<{ id: string; userId: string; scopedLessonId: string | null; expiresAt: Date }> = []
  const lessonRecord: any = {
    id: lessonId,
    teacherId,
    title: '이하은 무료체험 수업',
    description: '',
    accessMode: 'INVITE_ONLY',
    isTrial: true,
    subjectId,
    subject: { id: subjectId, name: '바로셈' },
    startsAt,
    endsAt,
    status: 'SCHEDULED',
    code: 'abc123',
    startedAt: null,
    endedAt: null,
    nextLessonId: null,
    seriesId: null,
    roomName: `lesson-${lessonId}`,
    members: [
      { lessonId, userId: teacherId, banned: false, online: false },
      { lessonId, userId: guestId, banned: false, online: false },
    ],
  }

  const db: any = {
    trialLessonInvite: {
      findUnique: async ({ where }: any) => {
        if (where.tokenHash && where.tokenHash === invite.tokenHash) return invite
        if (where.lessonId && where.lessonId === invite.lessonId) return invite
        return null
      },
      update: async ({ data }: any) => { Object.assign(invite, data); return invite },
    },
    lesson: {
      findUnique: async ({ where }: any) => (where.id === lessonId ? lessonRecord : null),
    },
    user: {
      findUnique: async ({ where }: any) => (where.id === teacherId ? teacherUser : where.id === guestId ? guestUser : null),
      findMany: async () => [teacherUser, guestUser],
    },
    attendance: { findMany: async () => [] },
    loginSession: {
      create: async ({ data }: any) => { sessions.push(data); return data },
      deleteMany: async ({ where }: any) => {
        const ids = where.scopedLessonId?.in ?? [where.scopedLessonId]
        for (let i = sessions.length - 1; i >= 0; i--) if (ids.includes(sessions[i].scopedLessonId)) sessions.splice(i, 1)
        return { count: 1 }
      },
    },
    $transaction: async (ops: any) => Promise.all(ops),
  }

  const auth = new Auth(db)
  const lessons = new Lessons(db, {} as any, {} as any)
  const trials = new TrialLessons(db, auth, lessons)

  // 1. Public GET info does not issue a session
  const info = await trials.info(initialToken, { ip: '127.0.0.1' } as any)
  assert.equal(info.lessonId, lessonId)
  assert.equal(info.guestName, '이하은')
  assert.equal(info.teacherName, '김선생')
  assert.equal(info.subject?.name, '바로셈')
  assert.equal(sessions.length, 0)

  // 2. Public POST enter creates a scoped guest session and sets cookie
  const headers: Record<string, string> = {}
  const res: any = { setHeader: (k: string, v: string) => { headers[k] = v } }
  const entered = await trials.enter(initialToken, { ip: '127.0.0.1' } as any, res)
  assert.equal(entered.user.id, guestId)
  assert.equal(entered.user.guest, true)
  assert.equal(entered.lesson.trial, true)
  assert.equal(sessions.length, 1)
  assert.equal(sessions[0].scopedLessonId, lessonId)
  assert.match(headers['Set-Cookie'], /think_meet_session=/)

  // 3. Rotate link replaces token and revokes old scoped guest sessions
  const rotated = await trials.rotateLink(lessonId, teacherUser)
  assert.notEqual(rotated.sharePath, `/t/${initialToken}`)
  assert.equal(sessions.length, 0)
  await assert.rejects(() => trials.info(initialToken, { ip: '127.0.0.1' } as any), ApiError)
  const rotatedToken = rotated.sharePath.replace('/t/', '')
  const infoAfterRotate = await trials.info(rotatedToken, { ip: '127.0.0.1' } as any)
  assert.equal(infoAfterRotate.lessonId, lessonId)
})
