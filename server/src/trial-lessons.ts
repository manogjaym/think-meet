import { Injectable } from '@nestjs/common'
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { Auth, Database, tokenHash } from './auth'
import { ApiError } from './errors'
import type { TrialEnterResult, TrialLessonInfo, TrialLessonLink } from './generated/contracts'
import { conflictOf } from './lesson-schedule'
import { subjectSelect } from './lesson/dto'
import { Lessons } from './lessons'
import type { PublicUser } from './types'

const DEFAULT_TRIAL_MINUTES = 30
const MAX_TRIAL_MINUTES = 240
const INVITE_GRACE_MS = 24 * 3600_000
const GUEST_SESSION_TTL_MS = 12 * 3600_000
const RATE_WINDOW_MS = 300_000
const RATE_LIMIT_ATTEMPTS = 30

const trialLessonInput = z.object({
  guestName: z.string().trim().min(1, '체험 학생 이름을 입력해 주세요.').max(60, '학생 이름은 60자까지 입력할 수 있어요.'),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }).nullable().optional(),
  subjectId: z.string().uuid('과목 정보를 확인해 주세요.').nullable().optional(),
})

function trialEncryptionKey() {
  const secret = process.env.TRIAL_TOKEN_SECRET || process.env.LIVEKIT_API_SECRET || process.env.PROXY_AUTH_SECRET || 'think-meet-trial-secret'
  return createHash('sha256').update(secret).digest()
}

export function encryptTrialToken(token: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', trialEncryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`
}

export function decryptTrialToken(ciphertext: string): string {
  const [ivRaw, tagRaw, dataRaw] = ciphertext.split('.')
  if (!ivRaw || !tagRaw || !dataRaw) throw new ApiError('INVALID', '수업 링크를 확인할 수 없어요.', 404)
  try {
    const decipher = createDecipheriv('aes-256-gcm', trialEncryptionKey(), Buffer.from(ivRaw, 'base64url'))
    decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'))
    return Buffer.concat([decipher.update(Buffer.from(dataRaw, 'base64url')), decipher.final()]).toString('utf8')
  } catch {
    throw new ApiError('INVALID', '수업 링크를 확인할 수 없어요.', 404)
  }
}

export function generateTrialToken(): string {
  return randomBytes(24).toString('base64url')
}

export function trialSharePath(token: string): string {
  return `/t/${token}`
}

@Injectable()
export class TrialLessons {
  private invalidAttempts = new Map<string, { count: number; until: number }>()

  constructor(private readonly db: Database, private readonly auth: Auth, private readonly lessons: Lessons) {}

  private checkRateLimit(ip: string | undefined) {
    const key = ip || 'unknown'
    const hit = this.invalidAttempts.get(key)
    if (hit && hit.until > Date.now() && hit.count >= RATE_LIMIT_ATTEMPTS) {
      throw new ApiError('RATE_LIMIT', '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.', 429)
    }
  }

  private recordInvalid(ip: string | undefined) {
    const key = ip || 'unknown'
    const now = Date.now()
    const hit = this.invalidAttempts.get(key)
    this.invalidAttempts.set(key, { count: hit && hit.until > now ? hit.count + 1 : 1, until: now + RATE_WINDOW_MS })
  }

  private clearInvalid(ip: string | undefined) {
    this.invalidAttempts.delete(ip || 'unknown')
  }

  private async findRootInvite(lessonId: string) {
    let currentId = lessonId
    const chainIds: string[] = [currentId]
    for (let hops = 0; hops < 20; hops++) {
      const invite = await this.db.trialLessonInvite.findUnique({ where: { lessonId: currentId } })
      if (invite) return { invite, chainIds }
      const previous = await this.db.lesson.findUnique({ where: { nextLessonId: currentId }, select: { id: true } })
      if (!previous) break
      currentId = previous.id
      chainIds.push(currentId)
    }
    return null
  }

  private async collectChainIds(rootLessonId: string) {
    const ids = [rootLessonId]
    let currentId = rootLessonId
    for (let hops = 0; hops < 20; hops++) {
      const row = await this.db.lesson.findUnique({ where: { id: currentId }, select: { nextLessonId: true } })
      if (!row?.nextLessonId) break
      currentId = row.nextLessonId
      ids.push(currentId)
    }
    return ids
  }

  private async resolveActiveInvite(rawToken: string, ip: string | undefined) {
    this.checkRateLimit(ip)
    const token = rawToken.trim()
    if (!token || token.length > 128 || !/^[A-Za-z0-9_-]+$/.test(token)) {
      this.recordInvalid(ip)
      throw new ApiError('INVALID', '링크가 올바르지 않거나 만료되었어요.', 404)
    }
    const invite = await this.db.trialLessonInvite.findUnique({
      where: { tokenHash: tokenHash(token) },
      include: { guestUser: true },
    })
    if (!invite || invite.revokedAt) {
      this.recordInvalid(ip)
      throw new ApiError('INVALID', '링크가 올바르지 않거나 만료되었어요.', 404)
    }
    this.clearInvalid(ip)
    let lesson = await this.lessons.get(invite.lessonId)
    for (let hops = 0; lesson.status === 'ENDED' && lesson.nextLessonId && hops < 20; hops++) {
      lesson = await this.lessons.get(lesson.nextLessonId)
    }
    const effectiveExpiry = Math.max(
      invite.expiresAt.getTime(),
      (lesson.endsAt?.getTime() ?? (lesson.startsAt.getTime() + DEFAULT_TRIAL_MINUTES * 60_000)) + INVITE_GRACE_MS,
    )
    return { invite, lesson, effectiveExpiry }
  }

  async create(user: PublicUser, input: unknown): Promise<TrialLessonLink> {
    this.lessons.teacher(user)
    const data = trialLessonInput.parse(input)
    const startsAt = new Date(data.startsAt)
    const endsAt = data.endsAt ? new Date(data.endsAt) : new Date(startsAt.getTime() + DEFAULT_TRIAL_MINUTES * 60_000)
    const durationMs = endsAt.getTime() - startsAt.getTime()
    if (durationMs <= 0) throw new ApiError('VALIDATION', '종료 시간은 시작 시간보다 늦어야 합니다.')
    if (durationMs > MAX_TRIAL_MINUTES * 60_000) throw new ApiError('VALIDATION', '무료체험 수업은 최대 4시간까지 만들 수 있어요.')
    if (data.subjectId) await this.lessons.validateSubject(user.id, data.subjectId, false)

    return this.lessons.locked(`schedule:${user.id}`, async () => {
      const busy = await this.lessons.busyLessons(user.id, startsAt, endsAt)
      if (conflictOf({ startsAt, endsAt }, busy)) {
        throw new ApiError('CONFLICT', '다른 수업과 시간이 겹쳐요. 수업 일정을 확인한 뒤 다른 시간을 골라 주세요.', 409)
      }
      const token = generateTrialToken()
      const expiresAt = new Date(Math.max(endsAt.getTime(), Date.now()) + INVITE_GRACE_MS)
      const created = await this.db.$transaction(async tx => {
        const guest = await tx.user.create({
          data: {
            username: `guest-${randomUUID()}`,
            name: data.guestName,
            role: 'student',
            isGuest: true,
            passwordHash: `!guest-${randomBytes(24).toString('hex')}`,
          },
        })
        const lesson = await tx.lesson.create({
          include: { members: true, subject: { select: subjectSelect } },
          data: {
            teacherId: user.id,
            title: `${data.guestName} 무료체험 수업`,
            description: '',
            accessMode: 'INVITE_ONLY',
            isTrial: true,
            subjectId: data.subjectId ?? null,
            startsAt,
            endsAt,
            code: randomBytes(6).toString('hex'),
            roomName: `lesson-${randomUUID()}`,
            members: { create: [{ userId: user.id }, { userId: guest.id }] },
          },
        })
        await tx.trialLessonInvite.create({
          data: {
            lessonId: lesson.id,
            guestUserId: guest.id,
            guestName: data.guestName,
            tokenHash: tokenHash(token),
            tokenCiphertext: encryptTrialToken(token),
            expiresAt,
          },
        })
        return lesson
      })
      this.lessons.notifyUsers([user.id])
      return {
        lesson: await this.lessons.dto(created),
        sharePath: trialSharePath(token),
        expiresAt: expiresAt.toISOString(),
      }
    })
  }

  async link(lessonId: string, user: PublicUser): Promise<TrialLessonLink> {
    const lesson = await this.lessons.access(lessonId, user, false, true)
    const found = await this.findRootInvite(lesson.id)
    if (!found || found.invite.revokedAt) throw new ApiError('INVALID', '무료체험 수업 링크를 찾을 수 없어요.', 404)
    const token = decryptTrialToken(found.invite.tokenCiphertext)
    return {
      lesson: await this.lessons.dto(lesson),
      sharePath: trialSharePath(token),
      expiresAt: found.invite.expiresAt.toISOString(),
    }
  }

  async rotateLink(lessonId: string, user: PublicUser): Promise<TrialLessonLink> {
    return this.lessons.locked(lessonId, async () => {
      const lesson = await this.lessons.access(lessonId, user, false, true)
      if (!['SCHEDULED', 'LIVE'].includes(lesson.status)) {
        throw new ApiError('CONFLICT', '예정되었거나 진행 중인 수업에서만 링크를 새로 만들 수 있어요.', 409)
      }
      const found = await this.findRootInvite(lesson.id)
      if (!found) throw new ApiError('INVALID', '무료체험 수업 링크를 찾을 수 없어요.', 404)
      const token = generateTrialToken()
      const expiresAt = new Date(Math.max(
        found.invite.expiresAt.getTime(),
        (lesson.endsAt?.getTime() ?? (lesson.startsAt.getTime() + DEFAULT_TRIAL_MINUTES * 60_000)) + INVITE_GRACE_MS,
        Date.now() + INVITE_GRACE_MS,
      ))
      const chainIds = await this.collectChainIds(found.invite.lessonId)
      await this.db.$transaction([
        this.db.trialLessonInvite.update({
          where: { lessonId: found.invite.lessonId },
          data: { tokenHash: tokenHash(token), tokenCiphertext: encryptTrialToken(token), revokedAt: null, expiresAt },
        }),
        this.db.loginSession.deleteMany({ where: { scopedLessonId: { in: chainIds } } }),
      ])
      return {
        lesson: await this.lessons.dto(lesson),
        sharePath: trialSharePath(token),
        expiresAt: expiresAt.toISOString(),
      }
    })
  }

  async info(rawToken: string, req: Request): Promise<TrialLessonInfo> {
    const { invite, lesson, effectiveExpiry } = await this.resolveActiveInvite(rawToken, req.ip)
    if (effectiveExpiry <= Date.now() && lesson.status === 'SCHEDULED') {
      throw new ApiError('ENDED', '만료된 무료체험 수업 링크예요.', 409)
    }
    const teacher = await this.db.user.findUnique({ where: { id: lesson.teacherId }, select: { name: true } })
    return {
      lessonId: lesson.id,
      status: lesson.status,
      title: lesson.title,
      guestName: invite.guestName,
      teacherName: teacher?.name ?? '선생님',
      startsAt: lesson.startsAt.toISOString(),
      endsAt: lesson.endsAt?.toISOString() ?? null,
      ...(lesson.subject ? { subject: lesson.subject } : {}),
    }
  }

  async enter(rawToken: string, req: Request, res: Response): Promise<TrialEnterResult> {
    const { invite, lesson, effectiveExpiry } = await this.resolveActiveInvite(rawToken, req.ip)
    if (lesson.status === 'CANCELLED') throw new ApiError('CANCELLED', '취소된 수업입니다.', 409)
    if (lesson.status === 'ENDED') throw new ApiError('ENDED', '이미 종료된 수업입니다.', 409)
    if (effectiveExpiry <= Date.now()) throw new ApiError('ENDED', '만료된 무료체험 수업 링크예요.', 409)
    const member = lesson.members.find(item => item.userId === invite.guestUserId)
    if (!member) throw new ApiError('ACCOUNT', '이 수업에 참여할 권한이 없습니다.', 403)
    if (member.banned) throw new ApiError('KICKED', '선생님에 의해 수업에서 퇴장되었습니다.', 403)
    const sessionExpiry = new Date(Math.min(Date.now() + GUEST_SESSION_TTL_MS, effectiveExpiry))
    const user = await this.auth.issueGuestSession(res, invite.guestUser, lesson.id, sessionExpiry)
    return { user, lesson: await this.lessons.dto(lesson) }
  }
}
