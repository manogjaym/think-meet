import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { TrackSource } from 'livekit-server-sdk'
import { randomUUID, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { Database, publicUser } from './auth'
import { ApiError } from './errors'
import type { PublicUser, Command } from './types'
import { AssistanceSessions, type AssistanceBinding, type AssistanceCommandContext } from './assistance'
import { LessonRealtime } from './realtime-port'
import { assertLessonAccess, assertObserverAccess, isObserver, observedChildren, observerIdentity, observerUserId } from './lesson/access'
import { commandContext, commandHandler } from './lesson/commands'
import { lessonDto, materialDto, meetingSnapshot, subjectDto, subjectSelect } from './lesson/dto'
import { admissionMetadata, LiveKitAdapter } from './lesson/livekit'
import { LessonReconciler } from './lesson/reconciler'
import { lessonOccurrences, lessonRepeatInput } from './lesson-series'
import { conflictOf, lessonRescheduleInput, lessonScheduleInput, scheduleSlots, seoulDate, splitConflicts, type BusyLesson } from './lesson-schedule'
import { readShare } from './lesson/share'
import { assertPrivateCommand, privateExcluded, syncPrivateMedia, viewSnapshot } from './lesson/private-lesson'
const ids = z.array(z.string().uuid()).min(1).max(100)
export const lessonInput = z.object({
  title: z.string().trim().min(1, '학습 제목을 입력해 주세요.').max(200),
  subjectId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(5000).default(''),
  startsAt: z.string().datetime({ offset: true }), endsAt: z.string().datetime({ offset: true }).nullable(),
  accessMode: z.enum(['INVITE_ONLY', 'OPEN']).default('INVITE_ONLY'), studentIds: z.array(z.string().uuid()).max(100).default([]),
}).superRefine((data, ctx) => {
  if (data.accessMode === 'INVITE_ONLY' && !data.studentIds.length) ctx.addIssue({ code: 'custom', path: ['studentIds'], message: '참여할 학생을 한 명 이상 선택해 주세요.' })
  if (data.endsAt !== null && Date.parse(data.endsAt) <= Date.parse(data.startsAt)) ctx.addIssue({ code: 'custom', message: '종료 시간은 시작 시간보다 늦어야 합니다.' })
})

function newLessonData(teacherId: string, data: z.infer<typeof lessonInput>, startsAt: Date, endsAt: Date | null) {
  return {
    teacherId, title: data.title, description: data.description, accessMode: data.accessMode, startsAt, endsAt,
    subjectId: data.subjectId,
    code: randomBytes(6).toString('hex'), roomName: `lesson-${randomUUID()}`,
    members: { create: [teacherId, ...data.studentIds].map(userId => ({ userId })) },
  }
}

/**
 * Lesson lifecycle facade used by controllers, the gateway and other services.
 * Commands, annotations, remote assistance, reconciliation, DTOs and LiveKit live in ./lesson/.
 * Every state change for one lesson runs inside `locked(lessonId)` (single API instance).
 */
@Injectable()
export class Lessons implements OnModuleInit, OnModuleDestroy {
  /** Remote-assistance consent; intentionally memory-only, so a restart never restores consent. */
  readonly assistance = new AssistanceSessions()
  private readonly reconciler = new LessonReconciler(this)
  private locks = new Map<string, Promise<any>>()
  private timer?: NodeJS.Timeout
  constructor(readonly db: Database, readonly livekit: LiveKitAdapter = new LiveKitAdapter(), readonly realtime: LessonRealtime = new LessonRealtime()) {}
  get receiver() { return this.livekit.receiver }
  onModuleInit() {
    this.timer = setInterval(() => {
      void this.reconcile().catch(error => console.error('reconciliation failed', error.message))
      void this.db.prejoinWait.deleteMany({ where: { expiresAt: { lte: new Date() } } })
        .catch(error => console.error('prejoin wait cleanup failed', error.message))
    }, 10_000)
    this.timer.unref()
  }
  onModuleDestroy() { clearInterval(this.timer) }
  publishSnapshot(id: string, snapshot: Parameters<LessonRealtime['publishSnapshot']>[1]) { return this.realtime.publishSnapshot(id, snapshot) }
  notifyUsers(userIds: string[]) { this.realtime.notifyUsers(userIds) }
  notifyAllUsers() { this.realtime.notifyAllUsers() }
  disconnectUser(id: string, userId: string, code: 'KICKED') { this.realtime.disconnectUser(id, userId, code) }
  assistanceConnected(session: AssistanceBinding) { return this.realtime.assistanceConnected(session) }
  currentAssistance(lessonId: string) { return this.assistance.current(lessonId) }
  requireAssistance(lessonId: string, sessionId: string) { return this.assistance.require(lessonId, sessionId) }
  /** How long assistance.start waits for LiveKit to report the student's new screen track (tests shorten it). */
  screenTrackWaitMs = 5_000
  /**
   * The student's app asks to start as soon as its own capture produces frames, but LiveKit lists a published track
   * only after its media reaches the server. A single lookup therefore raced a republished share (SCREEN_NOT_PUBLISHED).
   * Wait outside the lesson lock, and only for the approved student of the current session; the locked command
   * still performs the authoritative check.
   */
  async awaitAssistanceScreen(lessonId: string, sessionId: string, user: PublicUser) {
    const session = this.assistance.current(lessonId)
    if (!session || session.id !== sessionId || session.status !== 'approved' || session.studentId !== user.id) return
    const lesson = await this.access(lessonId, user, true)
    const deadline = Date.now() + this.screenTrackWaitMs
    for (;;) {
      const participant = await this.livekit.getParticipant(lesson.roomName, user.id).catch(() => null)
      if (participant?.tracks.some(track => track.source === TrackSource.SCREEN_SHARE && !track.muted)) return
      if (Date.now() >= deadline || this.assistance.current(lessonId) !== session || session.status !== 'approved') return
      await new Promise(resolve => setTimeout(resolve, 200))
    }
  }
  async locked<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(id) || Promise.resolve()
    const next = previous.catch(() => {}).then(fn)
    this.locks.set(id, next)
    try { return await next } finally { if (this.locks.get(id) === next) this.locks.delete(id) }
  }
  async clearAssistanceShare(session: AssistanceBinding) {
    if (!session.shareId) return
    const lesson = await this.get(session.lessonId)
    const share = readShare(lesson.share)
    if (share?.id === session.shareId && share.assistanceId === session.id) await this.db.lesson.update({ where: { id: lesson.id }, data: { share: Prisma.DbNull } })
  }
  disconnectAssistance(socketId: string) {
    // Revoke synchronously, before waiting for any in-flight lesson command.
    const removed = this.assistance.removeForSocket(socketId)
    return Promise.all(removed.map(session => this.locked(session.lessonId, async () => {
      await this.clearAssistanceShare(session)
      await this.broadcast(session.lessonId)
    })))
  }
  private async stopAssistanceForUser(id: string, userId: string) {
    const removed = this.assistance.removeForUser(id, userId)
    if (removed) await this.clearAssistanceShare(removed)
    return !!removed
  }
  private async validateAssistance(lesson: any) {
    const session = this.assistance.current(lesson.id)
    const share = readShare(lesson.share)
    const matches = session && lesson.status === 'LIVE' && session.teacherId === lesson.teacherId && this.assistanceConnected(session)
      && [session.teacherId, session.studentId].every(userId => lesson.members.some((member: any) => member.userId === userId && member.online && !member.banned))
      && (session.status === 'active' ? !!share && share.id === session.shareId && share.assistanceId === session.id && share.ownerId === session.studentId && share.type === 'screen' : !share)
    if (!matches) this.assistance.remove(lesson.id)
    if (share?.assistanceId && (!matches || session?.status !== 'active')) {
      // A restarted process has no consent, even if an old capture is still publishing.
      await this.db.lesson.update({ where: { id: lesson.id }, data: { share: Prisma.DbNull } })
      lesson.share = null
    }
  }
  teacher(user: PublicUser) { if (user.role !== 'teacher') throw new ApiError('FORBIDDEN', '선생님만 이용할 수 있습니다.', 403) }
  async roster(user: PublicUser) {
    this.teacher(user)
    const rows = await this.db.teacherStudent.findMany({
      where: { teacherId: user.id },
      include: {
        student: {
          include: {
            studentSubjects: {
              where: { subject: { teacherId: user.id } },
              select: { subject: { select: subjectSelect } },
              orderBy: { subject: { name: 'asc' } },
            },
          },
        },
      },
      orderBy: { student: { name: 'asc' } },
    })
    return rows.map(row => ({
      ...publicUser(row.student),
      subjects: (row.student.studentSubjects ?? []).map(item => subjectDto(item.subject)),
    }))
  }
  async subjects(user: PublicUser, studentId?: string) {
    this.teacher(user)
    if (studentId !== undefined && studentId !== '') {
      const parsedStudentId = z.string().uuid('학생 정보를 확인해 주세요.').parse(studentId)
      // classroom.trial-lesson: guest students have no enrolled subjects, so teachers may pick from all their subjects.
      const guestInTeacherLesson = await this.db.lessonMember?.findFirst?.({
        where: { userId: parsedStudentId, user: { isGuest: true }, lesson: { teacherId: user.id } },
        select: { userId: true },
      })
      if (!guestInTeacherLesson) {
        await this.validateRoster(user.id, [parsedStudentId])
        const enrolled = await this.db.studentSubject.findMany({
          where: { studentId: parsedStudentId, subject: { teacherId: user.id } },
          select: { subject: { select: subjectSelect } },
          orderBy: { subject: { name: 'asc' } },
        })
        if (enrolled.length > 0) return enrolled.map(row => subjectDto(row.subject))
      }
    }
    const rows = await this.db.teacherSubject.findMany({ where: { teacherId: user.id }, select: subjectSelect, orderBy: { name: 'asc' } })
    return rows.map(subjectDto)
  }
  private async validateStudentSubject(teacherId: string, studentIds: string[], subjectId: string) {
    if (studentIds.length !== 1) return
    const enrolled = await this.db.studentSubject.findMany({
      where: { studentId: studentIds[0], subject: { teacherId } },
      select: { subjectId: true },
    })
    if (enrolled.length > 0 && !enrolled.some(row => row.subjectId === subjectId)) {
      throw new ApiError('FORBIDDEN', '이 학생이 수강 중인 과목에서 선택해 주세요.', 403)
    }
  }
  /** `requireSubject` applies to classroom.subject-storage clients; older clients may still omit or clear the subject. */
  async validateSubject(teacherId: string, subjectId: string | null | undefined, requireSubject: boolean, savedSubjectId?: string | null) {
    if (requireSubject && (subjectId === null || (subjectId === undefined && !savedSubjectId))) throw new ApiError('VALIDATION', '과목을 선택해 주세요.')
    if (!subjectId) return
    const subject = await this.db.teacherSubject.findFirst({ where: { id: subjectId, teacherId }, select: { id: true } })
    if (!subject) throw new ApiError('FORBIDDEN', '내 과목 목록에서 선택해 주세요.', 403)
  }
  async validateRoster(teacherId: string, studentIds: string[]) {
    if (new Set(studentIds).size !== studentIds.length) throw new ApiError('VALIDATION', '중복된 학생이 있습니다.')
    const count = await this.db.teacherStudent.count({ where: { teacherId, studentId: { in: studentIds } } })
    if (count !== studentIds.length) throw new ApiError('FORBIDDEN', '담당 학생만 초대할 수 있습니다.', 403)
  }
  async get(id: string) {
    if (!z.string().uuid().safeParse(id).success) throw new ApiError('INVALID', '수업을 찾을 수 없습니다.', 404)
    const lesson = await this.db.lesson.findUnique({ where: { id }, include: { members: true, subject: { select: subjectSelect } } })
    if (!lesson) throw new ApiError('INVALID', '수업을 찾을 수 없습니다.', 404)
    return lesson
  }
  async access(id: string, user: PublicUser, requireLive = false, teacherOnly = false) {
    return assertLessonAccess(await this.get(id), user, requireLive, teacherOnly)
  }
  dto(lesson: any) { return lessonDto(this.db, lesson) }
  /** meeting.observer: the students linked to a parent account; empty for every other role. */
  async childIds(user: PublicUser) {
    if (user.role !== 'parent') return []
    const rows = await this.db.parentStudent.findMany({ where: { parentId: user.id }, select: { studentId: true } })
    return rows.map(row => row.studentId)
  }
  async observerAccess(id: string, user: PublicUser, requireLive = false) {
    return assertObserverAccess(await this.get(id), user, await this.childIds(user), requireLive)
  }
  /** Read-only lesson access: members and owners through `access`, observers through `observerAccess`. */
  viewAccess(id: string, user: PublicUser, requireLive = false) {
    return isObserver(user) ? this.observerAccess(id, user, requireLive) : this.access(id, user, requireLive)
  }
  /**
   * meeting.observer: lessons an admin (all) or a parent (their children's) may watch. Scheduled lessons whose start
   * passed more than a day ago are left out, as they were never held.
   */
  async observations(user: PublicUser) {
    if (!isObserver(user)) throw new ApiError('FORBIDDEN', '참관 계정에서만 이용할 수 있어요.', 403)
    const childIds = await this.childIds(user)
    if (user.role === 'parent' && !childIds.length) return []
    const lessons = await this.db.lesson.findMany({
      where: {
        OR: [{ status: 'LIVE' }, { status: 'SCHEDULED', startsAt: { gte: new Date(Date.now() - 86_400_000) } }],
        ...(user.role === 'parent' ? { members: { some: { userId: { in: childIds }, banned: false } } } : {}),
      },
      include: { members: true, subject: { select: subjectSelect } },
      orderBy: [{ status: 'desc' }, { startsAt: 'asc' }],
      take: 100,
    })
    const children = new Map((await this.db.user.findMany({ where: { id: { in: childIds } } })).map(child => [child.id, publicUser(child)]))
    return Promise.all(lessons.map(async lesson => ({
      lesson: await this.dto(lesson),
      children: observedChildren(lesson, childIds).map(id => children.get(id)!).filter(Boolean),
    })))
  }
  /** meeting.observer: a hidden, subscribe-only LiveKit admission. Observers never join the lesson's members. */
  async observe(id: string, user: PublicUser) {
    const lesson = await this.observerAccess(id, user, true)
    // Observers never create the room: the teacher's admission does.
    const rooms = await this.livekit.listRooms([lesson.roomName])
    if (!rooms.length) throw new ApiError('NOT_READY', '수업 영상이 아직 연결되지 않았어요. 잠시 후 다시 시도해 주세요.', 409)
    const token = await this.livekit.observerToken(lesson.roomName, user, observerIdentity(user.id))
    return { lesson: await this.dto(lesson), token, livekitUrl: this.livekit.publicUrl() }
  }
  /** Whether this LiveKit participant is a still-authorized observer of the live lesson. */
  async observerAllowed(lesson: any, participant: { identity: string; metadata?: string | null }) {
    const userId = observerUserId(participant.identity)
    const metadata = admissionMetadata(participant.metadata)
    if (!userId || !z.string().uuid().safeParse(userId).success || metadata.role !== 'observer' || metadata.userId !== userId) return false
    const row = await this.db.user.findUnique({ where: { id: userId } })
    if (!row) return false
    const user = publicUser(row)
    try { assertObserverAccess(lesson, user, await this.childIds(user), true); return true } catch { return false }
  }
  /** Observers add no attendance or presence; an unauthorized one is removed from the room. */
  async applyObserver(lesson: any, participant: { identity: string; metadata?: string | null }) {
    if (!await this.observerAllowed(lesson, participant)) await this.livekit.removeParticipant(lesson.roomName, participant.identity).catch(() => {})
  }
  async list(user: PublicUser) {
    if (isObserver(user)) throw new ApiError('FORBIDDEN', '참관 계정은 참관 목록에서 수업을 확인해 주세요.', 403)
    const lessons = await this.db.lesson.findMany({ where: { OR: [{ teacherId: user.id }, { members: { some: { userId: user.id } } }, { accessMode: 'OPEN', status: { in: ['SCHEDULED', 'LIVE'] } }] }, include: { members: true, subject: { select: subjectSelect } }, orderBy: { startsAt: 'asc' } })
    return Promise.all(lessons.map(lesson => this.dto(lesson)))
  }
  async create(user: PublicUser, input: unknown, requireSubject = false) {
    this.teacher(user)
    const data = lessonInput.parse(input)
    await this.validateSubject(user.id, data.subjectId, requireSubject)
    if (data.studentIds.length) await this.validateRoster(user.id, data.studentIds)
    const lesson = await this.db.lesson.create({ include: { subject: { select: subjectSelect } }, data: newLessonData(user.id, data, new Date(data.startsAt), data.endsAt === null ? null : new Date(data.endsAt)) })
    this.notifyUsers([user.id, ...data.studentIds])
    if (data.accessMode === 'OPEN') this.notifyAllUsers()
    return this.dto(lesson)
  }
  /** classroom.repeat-schedule: one lesson per repeat date, created all-or-nothing. */
  async createSeries(user: PublicUser, input: unknown, requireSubject = false) {
    this.teacher(user)
    const body = z.object({ lesson: z.unknown(), repeat: lessonRepeatInput }).parse(input)
    const data = lessonInput.parse(body.lesson)
    const slots = lessonOccurrences(data.startsAt, data.endsAt, body.repeat)
    await this.validateSubject(user.id, data.subjectId, requireSubject)
    if (data.studentIds.length) await this.validateRoster(user.id, data.studentIds)
    const lessons = await this.db.$transaction(async tx => {
      const created = []
      for (const slot of slots) created.push(await tx.lesson.create({ include: { subject: { select: subjectSelect } }, data: newLessonData(user.id, data, slot.startsAt, slot.endsAt) }))
      return created
    }, { timeout: 30_000 })
    this.notifyUsers([user.id, ...data.studentIds])
    if (data.accessMode === 'OPEN') this.notifyAllUsers()
    return { lessons: await Promise.all(lessons.map(lesson => this.dto(lesson))) }
  }
  /** classroom.schedule: the teacher's lessons that occupy time between `from` and `to`, except `excludeIds`. */
  async busyLessons(teacherId: string, from: Date, to: Date, excludeIds: string[] = []): Promise<BusyLesson[]> {
    // A day of margin covers lessons that started earlier and are still running at `from`.
    return this.db.lesson.findMany({
      where: { teacherId, status: { in: ['SCHEDULED', 'LIVE'] }, id: { notIn: excludeIds }, startsAt: { gte: new Date(from.getTime() - 86_400_000), lt: to } },
      select: { id: true, startsAt: true, endsAt: true },
    })
  }
  /** classroom.schedule: 1:1 lessons for one member, once or weekly. One lock per teacher keeps two saves from taking the same time. */
  async createSchedule(user: PublicUser, input: unknown) {
    this.teacher(user)
    const data = lessonScheduleInput.parse(input)
    const slots = scheduleSlots(data)
    await this.validateRoster(user.id, [data.studentId])
    const student = await this.db.user.findUnique({ where: { id: data.studentId }, select: { name: true } })
    if (!student) throw new ApiError('FORBIDDEN', '담당 학생만 초대할 수 있습니다.', 403)
    return this.locked(`schedule:${user.id}`, async () => {
      const { free, taken } = splitConflicts(slots, await this.busyLessons(user.id, slots[0].startsAt, slots[slots.length - 1].endsAt))
      if (taken.length && !data.skipConflicts) throw new ApiError('CONFLICT', '다른 수업과 시간이 겹쳐요. 수업 일정을 확인한 뒤 다른 시간을 골라 주세요.', 409)
      if (!free.length) throw new ApiError('VALIDATION', '겹치는 수업을 빼면 만들 수업이 없어요.')
      const seriesId = data.repeat ? randomUUID() : null
      const lessons = await this.db.$transaction(async tx => {
        const created = []
        for (const slot of free) created.push(await tx.lesson.create({ data: {
          teacherId: user.id, title: `${student.name} 화상 수업`, accessMode: 'INVITE_ONLY', startsAt: slot.startsAt, endsAt: slot.endsAt, seriesId,
          code: randomBytes(6).toString('hex'), roomName: `lesson-${randomUUID()}`,
          members: { create: [user.id, data.studentId].map(userId => ({ userId })) },
        } }))
        return created
      }, { timeout: 30_000 })
      this.notifyUsers([user.id, data.studentId])
      return { lessons: await Promise.all(lessons.map(lesson => this.dto(lesson))), skipped: taken.map(slot => slot.startsAt.toISOString()) }
    })
  }
  /** classroom.schedule-edit: the series' lessons that have not started yet, in start order. Throws when the series is not this teacher's. */
  private async remainingOfSeries(user: PublicUser, seriesId: unknown) {
    this.teacher(user)
    const id = z.string().uuid().parse(seriesId)
    const lessons = await this.db.lesson.findMany({ where: { seriesId: id, teacherId: user.id }, include: { members: true }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] })
    if (!lessons.length) throw new ApiError('NOT_FOUND', '화상 스케줄을 찾을 수 없어요.', 404)
    const studentId = lessons[0].members.find(member => member.userId !== user.id)?.userId
    return { id, studentId, title: lessons[0].title, remaining: lessons.filter(lesson => lesson.status === 'SCHEDULED' && lesson.startsAt.getTime() > Date.now()) }
  }
  /**
   * classroom.schedule-edit: changes a member's weekly schedule from the next lesson on. Lessons that have not started
   * move to the new times in order (keeping what is attached to them, such as submitted homework); when the new
   * schedule is shorter the rest are cancelled, when it is longer lessons are added.
   */
  async replaceSchedule(seriesId: string, user: PublicUser, input: unknown) {
    const data = lessonScheduleInput.parse(input)
    if (!data.repeat) throw new ApiError('VALIDATION', '수업 요일과 반복 기간을 정해 주세요.')
    const slots = scheduleSlots(data)
    return this.locked(`schedule:${user.id}`, async () => {
      const series = await this.remainingOfSeries(user, seriesId)
      if (series.studentId !== data.studentId) throw new ApiError('VALIDATION', '이 스케줄의 회원을 확인해 주세요.')
      const { free, taken } = splitConflicts(slots, await this.busyLessons(user.id, slots[0].startsAt, slots[slots.length - 1].endsAt, series.remaining.map(lesson => lesson.id)))
      if (taken.length && !data.skipConflicts) throw new ApiError('CONFLICT', '다른 수업과 시간이 겹쳐요. 수업 일정을 확인한 뒤 다른 시간을 골라 주세요.', 409)
      if (!free.length) throw new ApiError('VALIDATION', '겹치는 수업을 빼면 만들 수업이 없어요.')
      const now = new Date()
      const lessons = await this.db.$transaction(async tx => {
        const kept = []
        for (const [index, slot] of free.entries()) {
          const existing = series.remaining[index]
          if (existing) {
            // The status condition keeps a lesson that started meanwhile where it is.
            const moved = await tx.lesson.updateMany({ where: { id: existing.id, status: 'SCHEDULED' }, data: { startsAt: slot.startsAt, endsAt: slot.endsAt } })
            if (!moved.count) throw new ApiError('CONFLICT', '수업 상태가 바뀌었어요. 다시 시도해 주세요.', 409)
            kept.push(existing.id)
          } else kept.push((await tx.lesson.create({ data: {
            teacherId: user.id, title: series.title, accessMode: 'INVITE_ONLY', startsAt: slot.startsAt, endsAt: slot.endsAt, seriesId: series.id,
            code: randomBytes(6).toString('hex'), roomName: `lesson-${randomUUID()}`,
            members: { create: [user.id, data.studentId].map(userId => ({ userId })) },
          } })).id)
        }
        await tx.lesson.updateMany({ where: { id: { in: series.remaining.slice(free.length).map(lesson => lesson.id) }, status: 'SCHEDULED' }, data: { status: 'CANCELLED', endedAt: now } })
        return tx.lesson.findMany({ where: { id: { in: kept } }, include: { members: true, subject: { select: subjectSelect } }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] })
      }, { timeout: 30_000 })
      this.notifyUsers([user.id, data.studentId])
      return { lessons: await Promise.all(lessons.map(lesson => this.dto(lesson))), skipped: taken.map(slot => slot.startsAt.toISOString()) }
    })
  }
  /** classroom.schedule-edit: cancels every lesson of the series that has not started yet. */
  async cancelSchedule(seriesId: string, user: PublicUser) {
    return this.locked(`schedule:${user.id}`, async () => {
      const series = await this.remainingOfSeries(user, seriesId)
      const ids = series.remaining.map(lesson => lesson.id)
      await this.db.lesson.updateMany({ where: { id: { in: ids }, status: 'SCHEDULED' }, data: { status: 'CANCELLED', endedAt: new Date() } })
      const lessons = await this.db.lesson.findMany({ where: { id: { in: ids }, status: 'CANCELLED' }, include: { members: true, subject: { select: subjectSelect } }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] })
      this.notifyUsers([user.id, ...(series.studentId ? [series.studentId] : [])])
      return { lessons: await Promise.all(lessons.map(lesson => this.dto(lesson))) }
    })
  }
  /** classroom.schedule: moves one scheduled lesson, or it and the later lessons of its series, by the same amount of time. */
  async reschedule(id: string, user: PublicUser, input: unknown) {
    const data = lessonRescheduleInput.parse(input)
    const result = await this.locked(`schedule:${user.id}`, async () => {
      const lesson = await this.access(id, user, false, true)
      if (lesson.status !== 'SCHEDULED') throw new ApiError('CONFLICT', '예정된 수업만 변경할 수 있습니다.', 409)
      const startsAt = new Date(data.startsAt)
      const delta = startsAt.getTime() - lesson.startsAt.getTime()
      if (!delta) throw new ApiError('VALIDATION', '바꿀 날짜나 시간을 골라 주세요.')
      let targets = [lesson as { id: string; startsAt: Date; endsAt: Date | null }]
      if (data.scope === 'FOLLOWING') {
        if (!lesson.seriesId) throw new ApiError('VALIDATION', '반복으로 만든 수업만 이후 수업을 함께 바꿀 수 있어요.')
        if (seoulDate(startsAt) !== seoulDate(lesson.startsAt)) throw new ApiError('VALIDATION', '이후 수업을 함께 바꿀 때는 시간만 바꿀 수 있어요.')
        targets = await this.db.lesson.findMany({
          where: { seriesId: lesson.seriesId, teacherId: user.id, status: 'SCHEDULED', startsAt: { gte: lesson.startsAt } },
          select: { id: true, startsAt: true, endsAt: true }, orderBy: { startsAt: 'asc' },
        })
      }
      const moved = targets.map(target => ({
        id: target.id, startsAt: new Date(target.startsAt.getTime() + delta), endsAt: target.endsAt && new Date(target.endsAt.getTime() + delta),
      }))
      const ids = moved.map(target => target.id)
      const last = moved[moved.length - 1]
      const busy = await this.busyLessons(user.id, moved[0].startsAt, last.endsAt ?? new Date(last.startsAt.getTime() + 86_400_000), ids)
      if (moved.some(target => conflictOf({ startsAt: target.startsAt, endsAt: target.endsAt ?? new Date(target.startsAt.getTime() + 60_000) }, busy)))
        throw new ApiError('CONFLICT', '다른 수업과 시간이 겹쳐요. 수업 일정을 확인한 뒤 다른 시간을 골라 주세요.', 409)
      await this.db.$transaction(async tx => {
        for (const target of moved) {
          // The status condition keeps a concurrent start/cancel from being overwritten.
          const { count } = await tx.lesson.updateMany({ where: { id: target.id, status: 'SCHEDULED' }, data: { startsAt: target.startsAt, endsAt: target.endsAt } })
          if (!count) throw new ApiError('CONFLICT', '예정된 수업만 변경할 수 있습니다.', 409)
        }
      }, { timeout: 30_000 })
      return ids
    })
    for (const lessonId of result) await this.broadcast(lessonId)
    return { lessons: await Promise.all(result.map(async lessonId => this.dto(await this.get(lessonId)))) }
  }
  async edit(id: string, user: PublicUser, input: unknown, requireSubject = false) {
    return this.locked(id, async () => {
      const lesson = await this.access(id, user, false, true)
      if (lesson.status !== 'SCHEDULED') throw new ApiError('CONFLICT', '예정된 수업만 수정할 수 있습니다.', 409)
      const data = lessonInput.parse(input)
      await this.validateSubject(user.id, data.subjectId, requireSubject, lesson.subjectId)
      if (data.studentIds.length) await this.validateRoster(user.id, data.studentIds)
      await this.db.$transaction(async tx => {
        // Worksheets already submitted to this scheduled lesson move with its subject.
        if (data.subjectId !== undefined && data.subjectId !== lesson.subjectId) await tx.classNoteImage.updateMany({ where: { lessonId: id }, data: { subjectId: data.subjectId } })
        // The status condition keeps a concurrent start/cancel from being overwritten.
        const updated = await tx.lesson.updateMany({ where: { id, status: 'SCHEDULED' }, data: { title: data.title, description: data.description, accessMode: data.accessMode, startsAt: new Date(data.startsAt), endsAt: data.endsAt === null ? null : new Date(data.endsAt), subjectId: data.subjectId } })
        if (!updated.count) throw new ApiError('CONFLICT', '예정된 수업만 수정할 수 있습니다.', 409)
        if (data.accessMode === 'INVITE_ONLY') await tx.lessonMember.deleteMany({ where: { lessonId: id, userId: { notIn: [user.id, ...data.studentIds] } } })
        for (const userId of data.studentIds) await tx.lessonMember.upsert({ where: { lessonId_userId: { lessonId: id, userId } }, create: { lessonId: id, userId }, update: {} })
      })
      await this.broadcast(id)
      if (lesson.accessMode === 'OPEN' || data.accessMode === 'OPEN') this.notifyAllUsers()
      return this.dto(await this.get(id))
    })
  }
  async cancel(id: string, user: PublicUser) {
    return this.locked(id, async () => {
      const lesson = await this.access(id, user, false, true)
      if (lesson.status !== 'SCHEDULED') throw new ApiError('CONFLICT', '예정된 수업만 취소할 수 있습니다.', 409)
      const cancelled = await this.db.lesson.updateMany({ where: { id, status: 'SCHEDULED' }, data: { status: 'CANCELLED', endedAt: new Date(), share: Prisma.DbNull } })
      if (!cancelled.count) throw new ApiError('CONFLICT', '예정된 수업만 취소할 수 있습니다.', 409)
      this.assistance.remove(id)
      await this.livekit.deleteRoom(lesson.roomName).catch(() => {})
      await this.broadcast(id)
      await this.db.loginSession.deleteMany({ where: { scopedLessonId: id } })
      if (lesson.accessMode === 'OPEN') this.notifyAllUsers()
      return this.dto(await this.get(id))
    })
  }
  async resolve(code: string, user: PublicUser) {
    const match = await this.db.lesson.findUnique({ where: { code }, select: { id: true } })
    if (!match) throw new ApiError('INVALID', '링크 또는 참여 코드가 올바르지 않습니다.', 404)
    let lesson = await this.access(match.id, user)
    // A link to a lesson whose subject changed opens the lesson that continues it.
    for (let hops = 0; lesson.status === 'ENDED' && lesson.nextLessonId && hops < 20; hops++) lesson = await this.access(lesson.nextLessonId, user)
    if (lesson.status === 'CANCELLED' || lesson.status === 'ENDED') throw new ApiError(lesson.status, lesson.status === 'ENDED' ? '이미 종료된 수업입니다.' : '취소된 수업입니다.', 409)
    return this.dto(lesson)
  }
  async prejoin(id: string, user: PublicUser) {
    const lesson = await this.access(id, user)
    if (lesson.teacherId !== user.id) return { status: lesson.status }
    const members = lesson.status === 'SCHEDULED' ? await this.db.lessonMember.findMany({
      where: { lessonId: id, banned: false, prejoinWaits: { some: { expiresAt: { gt: new Date() } } } },
      select: { userId: true },
    }) : []
    const waitingStudents = members.length ? await this.db.user.findMany({
      where: { role: 'student', id: { in: members.map(member => member.userId) } },
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }) : []
    return { status: lesson.status, waitingStudents }
  }
  async renewPrejoinWait(id: string, clientId: string, user: PublicUser) {
    if (!z.uuid().safeParse(clientId).success) throw new ApiError('VALIDATION', '대기 정보를 확인해 주세요.')
    await this.locked(id, async () => {
      const lesson = await this.access(id, user)
      if (user.role !== 'student' || lesson.teacherId === user.id || !lesson.members.some(member => member.userId === user.id))
        throw new ApiError('FORBIDDEN', '이 수업에서 대기할 권한이 없습니다.', 403)
      if (lesson.status !== 'SCHEDULED') throw new ApiError(lesson.status, '대기 상태가 종료되었어요.', 409)
      const key = { lessonId: id, userId: user.id, clientId }
      const expiresAt = new Date(Date.now() + 20_000)
      await this.db.prejoinWait.upsert({ where: { lessonId_userId_clientId: key }, create: { ...key, expiresAt }, update: { expiresAt } })
    })
  }
  async clearPrejoinWait(id: string, clientId: string, user: PublicUser) {
    if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(clientId).success)
      throw new ApiError('VALIDATION', '대기 정보를 확인해 주세요.')
    await this.locked(id, async () => {
      await this.db.prejoinWait.deleteMany({ where: { lessonId: id, userId: user.id, clientId } })
    })
  }
  async join(id: string, user: PublicUser, supportsLessonModes = false) {
    return this.locked(id, async () => {
      let lesson = await this.access(id, user)
      if (lesson.status === 'ENDED' || lesson.status === 'CANCELLED') throw new ApiError(lesson.status, '이미 종료되거나 취소된 수업입니다.', 409)
      if (await this.stopAssistanceForUser(id, user.id)) await this.broadcast(id)
      if (!lesson.members.some(member => member.userId === user.id)) {
        await this.db.lessonMember.upsert({ where: { lessonId_userId: { lessonId: id, userId: user.id } }, create: { lessonId: id, userId: user.id }, update: {} })
        lesson = await this.get(id)
        await this.broadcast(id)
      }
      if (user.id !== lesson.teacherId && lesson.status !== 'LIVE') return { waiting: true, lesson: await this.dto(lesson) }
      // Room creation is server-only; LiveKit room.auto_create is disabled.
      const rooms = await this.livekit.listRooms([lesson.roomName])
      if (!rooms.length) await this.livekit.createRoom({ name: lesson.roomName, emptyTimeout: 600, departureTimeout: 60, maxParticipants: 101 })
      const admissionId = randomUUID()
      const admit = this.db.lessonMember.update({ where: { lessonId_userId: { lessonId: id, userId: user.id } }, data: { admissionId } })
      if (supportsLessonModes && user.id === lesson.teacherId && lesson.status === 'SCHEDULED' && lesson.instructionPhase == null) {
        await this.db.$transaction([admit, this.db.lesson.updateMany({ where: { id, status: 'SCHEDULED', instructionPhase: null }, data: { instructionPhase: 'preparing' } })])
      } else await admit
      // meeting.private-lesson: a waiting student joins without receiving media, before any sync can run.
      const token = await this.livekit.admissionToken(lesson.roomName, user, admissionId, user.id === lesson.teacherId ? 'teacher' : 'student', !privateExcluded(lesson, user.id))
      return { waiting: false, lesson: await this.dto(lesson), admissionId, token, livekitUrl: this.livekit.publicUrl() }
    })
  }
  async connected(id: string, user: PublicUser) {
    return this.locked(id, async () => {
      const lesson = await this.access(id, user)
      if (lesson.status === 'ENDED' || lesson.status === 'CANCELLED') throw new ApiError(lesson.status, '참여할 수 없는 수업입니다.', 409)
      const participant = await this.livekit.getParticipant(lesson.roomName, user.id).catch(() => null)
      if (!participant) throw new ApiError('NOT_CONNECTED', '영상 서버에 연결한 후 다시 시도해 주세요.', 409)
      await this.applyParticipant(lesson, participant)
      await this.broadcast(id)
      return this.dto(await this.get(id))
    })
  }
  async applyParticipant(lesson: any, participant: any) {
    if (observerUserId(participant.identity) !== undefined) return this.applyObserver(lesson, participant)
    const member = await this.db.lessonMember.findUnique({ where: { lessonId_userId: { lessonId: lesson.id, userId: participant.identity } } })
    if (!member || member.banned || member.admissionId !== admissionMetadata(participant.metadata).admissionId || ['ENDED','CANCELLED'].includes(lesson.status)) {
      await this.livekit.removeParticipant(lesson.roomName, participant.identity).catch(() => {})
      return
    }
    const previous = await this.db.attendance.findFirst({ where: { lessonId: lesson.id, userId: member.userId, leftAt: null } })
    const replaced = !!previous && previous.livekitSid !== participant.sid
    if (replaced) await this.stopAssistanceForUser(lesson.id, member.userId)
    const starts = member.userId === lesson.teacherId && lesson.status === 'SCHEDULED'
    const now = new Date()
    // Attendance, presence and the teacher's SCHEDULED -> LIVE start commit together.
    const results = await this.db.$transaction([
      ...(replaced ? [this.db.attendance.update({ where: { id: previous.id }, data: { leftAt: now } })] : []),
      ...(!previous || replaced ? [this.db.attendance.upsert({ where: { livekitSid: participant.sid }, create: { lessonId: lesson.id, userId: member.userId, admissionId: member.admissionId!, livekitSid: participant.sid }, update: {} })] : []),
      this.db.lessonMember.update({ where: { lessonId_userId: { lessonId: lesson.id, userId: member.userId } }, data: { online: true, disconnectedAt: null } }),
      ...(starts ? [this.db.lesson.updateMany({ where: { id: lesson.id, status: 'SCHEDULED' }, data: { status: 'LIVE', startedAt: now } })] : []),
    ])
    if (starts && (results.at(-1) as Prisma.BatchPayload).count && lesson.accessMode === 'OPEN') this.notifyAllUsers()
    // A (re)joined teacher or private student auto-subscribes to everyone; a waiting student may hold an old grant.
    if (lesson.privateStudentId) await syncPrivateMedia(this.livekit, lesson)
  }
  /**
   * meeting.private-lesson: the private student left the lesson (leave, kick), so everyone learns together again.
   * Caller holds the lesson lock and broadcasts.
   */
  private async endPrivateFor(id: string, userId: string) {
    const { count } = await this.db.lesson.updateMany({ where: { id, privateStudentId: userId }, data: { privateStudentId: null, privateStartedAt: null } })
    if (count) await syncPrivateMedia(this.livekit, await this.get(id), undefined, true)
  }
  async leave(id: string, user: PublicUser) {
    return this.locked(id, async () => {
      const lesson = await this.access(id, user)
      await this.stopAssistanceForUser(id, user.id)
      if (!lesson.members.some(member => member.userId === user.id)) return { ok: true }
      // Admission, attendance, presence and an owned share change together; LiveKit is called after commit.
      await this.db.$transaction([
        this.db.lessonMember.update({ where: { lessonId_userId: { lessonId: id, userId: user.id } }, data: { admissionId: null } }),
        ...this.offlineWrites(id, user.id),
        this.clearShareOwnedBy(id, user.id),
      ])
      await this.livekit.removeParticipant(lesson.roomName, user.id).catch(() => {})
      await this.endPrivateFor(id, user.id)
      await this.broadcast(id)
      return { ok: true }
    })
  }
  async offline(id: string, userId: string, sid?: string) {
    // A delayed disconnect from an old tab must not mark its replacement offline.
    if (sid) {
      const latest = await this.db.attendance.findFirst({ where: { lessonId: id, userId, leftAt: null } })
      if (latest?.livekitSid !== sid) return
    }
    await this.stopAssistanceForUser(id, userId)
    await this.db.$transaction(this.offlineWrites(id, userId))
  }
  private offlineWrites(id: string, userId: string, at = new Date()) {
    return [
      this.db.attendance.updateMany({ where: { lessonId: id, userId, leftAt: null }, data: { leftAt: at } }),
      this.db.lessonMember.updateMany({ where: { lessonId: id, userId, online: true }, data: { online: false, disconnectedAt: at, raised: false } }),
    ]
  }
  /** Clears the share only if this user still owns it, so a newer share is never removed. */
  private clearShareOwnedBy(id: string, userId: string) {
    return this.db.lesson.updateMany({ where: { id, share: { path: ['ownerId'], equals: userId } }, data: { share: Prisma.DbNull } })
  }
  async end(id: string, user: PublicUser) {
    return this.locked(id, async () => {
      const lesson = await this.access(id, user, false, true)
      if (lesson.status === 'ENDED') return this.dto(lesson)
      if (lesson.status !== 'LIVE') throw new ApiError('CONFLICT', '진행 중인 수업만 종료할 수 있습니다.', 409)
      const now = new Date()
      const ended = await this.db.$transaction(async tx => {
        // Members and attendance close only when this request performs the LIVE -> ENDED transition.
        const { count } = await tx.lesson.updateMany({ where: { id, status: 'LIVE' }, data: { status: 'ENDED', endedAt: now, share: Prisma.DbNull, privateStudentId: null, privateStartedAt: null } })
        if (!count) return false
        await tx.lessonMember.updateMany({ where: { lessonId: id }, data: { online: false, raised: false, admissionId: null } })
        await tx.attendance.updateMany({ where: { lessonId: id, leftAt: null }, data: { leftAt: now } })
        return true
      })
      if (!ended) {
        const current = await this.get(id)
        if (current.status === 'ENDED') return this.dto(current)
        throw new ApiError('CONFLICT', '진행 중인 수업만 종료할 수 있습니다.', 409)
      }
      this.assistance.remove(id)
      await this.broadcast(id)
      await this.db.loginSession.deleteMany({ where: { scopedLessonId: id } })
      await this.livekit.deleteRoom(lesson.roomName).catch(() => {})
      if (lesson.accessMode === 'OPEN') this.notifyAllUsers()
      return this.dto(await this.get(id))
    })
  }
  /**
   * classroom.subject-switch: ends this live lesson and continues it as a live lesson in another subject with the same
   * title and members. The LiveKit room, admissions and presence move to the new lesson, so connected participants keep
   * their media connection; clients follow `nextLessonId` in place. Shares and mirroring end with the old lesson.
   * Captures, recordings and materials then belong to the new lesson and its subject.
   */
  async switchSubject(id: string, user: PublicUser, input: unknown) {
    const { subjectId } = z.object({ subjectId: z.string().uuid('과목을 선택해 주세요.') }).parse(input)
    const result = await this.locked(id, async () => {
      const lesson = await this.access(id, user, false, true)
      if (lesson.status !== 'LIVE' || lesson.nextLessonId) throw new ApiError('CONFLICT', '진행 중인 수업에서만 과목을 바꿀 수 있어요.', 409)
      if (lesson.subjectId === subjectId) throw new ApiError('VALIDATION', '지금 진행 중인 과목이에요.')
      await this.validateSubject(lesson.teacherId, subjectId, true)
      await this.validateStudentSubject(lesson.teacherId, lesson.members.filter(member => member.userId !== lesson.teacherId).map(member => member.userId), subjectId)
      // classroom.schedule lessons start without a subject: the first choice names this lesson instead of
      // ending it, so there is no subject-less record. Images saved before the choice follow the lesson.
      if (!lesson.subjectId) {
        const [{ count }] = await this.db.$transaction([
          this.db.lesson.updateMany({ where: { id, status: 'LIVE', subjectId: null, nextLessonId: null }, data: { subjectId } }),
          this.db.classNoteImage.updateMany({ where: { lessonId: id, subjectId: null }, data: { subjectId } }),
        ])
        if (!count) throw new ApiError('CONFLICT', '진행 중인 수업에서만 과목을 바꿀 수 있어요.', 409)
        return { next: null, memberIds: lesson.members.map(member => member.userId) }
      }
      const now = new Date()
      // Lesson modes continue in the new lesson; its timer restarts with the new lesson.
      const phase = lesson.instructionPhase
      const next = await this.db.$transaction(async tx => {
        // Same closing writes as end(); the status condition keeps a concurrent end from being overwritten.
        // The room name is released first so the new lesson can take the running room.
        // The share ends here: clients stop their captures when this ENDED snapshot clears it.
        const { count } = await tx.lesson.updateMany({ where: { id, status: 'LIVE', nextLessonId: null }, data: { status: 'ENDED', endedAt: now, share: Prisma.DbNull, roomName: `ended-${randomUUID()}` } })
        if (!count) throw new ApiError('CONFLICT', '진행 중인 수업에서만 과목을 바꿀 수 있어요.', 409)
        const created = await tx.lesson.create({ data: {
          teacherId: lesson.teacherId, title: lesson.title, description: lesson.description, accessMode: lesson.accessMode, isTrial: lesson.isTrial, subjectId,
          startsAt: now, endsAt: lesson.endsAt && lesson.endsAt > now ? lesson.endsAt : null,
          status: 'LIVE', startedAt: now, instructionPhase: phase, instructionStartedAt: phase && phase !== 'preparing' ? now : null,
          // A private lesson continues: the room keeps its LiveKit permissions and subscriptions.
          privateStudentId: lesson.privateStudentId, privateStartedAt: lesson.privateStartedAt,
          code: randomBytes(6).toString('hex'), roomName: lesson.roomName,
          members: { create: lesson.members.map(member => ({
            userId: member.userId, banned: member.banned, annotationAllowed: member.annotationAllowed,
            admissionId: member.admissionId, online: member.online, disconnectedAt: member.disconnectedAt,
          })) },
        } })
        await tx.lesson.update({ where: { id }, data: { nextLessonId: created.id } })
        await tx.loginSession.updateMany({ where: { scopedLessonId: id }, data: { scopedLessonId: created.id } })
        await tx.lessonMember.updateMany({ where: { lessonId: id }, data: { online: false, raised: false, admissionId: null } })
        // Open attendance moves with its LiveKit participant (livekitSid is unique), so presence keeps working.
        const open = await tx.attendance.findMany({ where: { lessonId: id, leftAt: null } })
        await tx.attendance.updateMany({ where: { lessonId: id, leftAt: null }, data: { leftAt: now, livekitSid: null } })
        for (const row of open) await tx.attendance.create({ data: { lessonId: created.id, userId: row.userId, admissionId: row.admissionId, livekitSid: row.livekitSid, joinedAt: now } })
        return created
      }, { timeout: 30_000 })
      this.assistance.remove(id)
      await this.broadcast(id)
      if (lesson.accessMode === 'OPEN') this.notifyAllUsers()
      return { next, memberIds: lesson.members.map(member => member.userId) }
    })
    const nextId = result.next?.id ?? id
    const dto = await this.locked(nextId, () => this.broadcast(nextId).then(snapshot => snapshot.lesson))
    this.notifyUsers(result.memberIds)
    return dto
  }
  async kick(id: string, user: PublicUser, input: any) {
    const { userId } = z.object({ userId: z.string().uuid() }).parse(input)
    return this.locked(id, async () => {
      const lesson = await this.access(id, user, true, true)
      if (userId === lesson.teacherId || !lesson.members.some(member => member.userId === userId)) throw new ApiError('VALIDATION', '퇴장시킬 학생을 선택해 주세요.')
      await this.stopAssistanceForUser(id, userId)
      await this.db.$transaction([
        this.db.lessonMember.update({ where: { lessonId_userId: { lessonId: id, userId } }, data: { banned: true, admissionId: null, raised: false } }),
        ...this.offlineWrites(id, userId),
        this.clearShareOwnedBy(id, userId),
      ])
      this.disconnectUser(id, userId, 'KICKED')
      await this.db.loginSession.deleteMany({ where: { scopedLessonId: id, userId } })
      await this.livekit.removeParticipant(lesson.roomName, userId).catch(() => {})
      await this.endPrivateFor(id, userId)
      await this.broadcast(id)
      return { ok: true }
    })
  }
  async invite(id: string, user: PublicUser, input: any) {
    const { studentIds } = z.object({ studentIds: ids }).parse(input)
    return this.locked(id, async () => {
      const lesson = await this.access(id, user, false, true)
      if (!['SCHEDULED','LIVE'].includes(lesson.status)) throw new ApiError('CONFLICT', '종료된 수업에는 초대할 수 없습니다.', 409)
      await this.validateRoster(user.id, studentIds)
      await this.db.$transaction(studentIds.map(userId => this.db.lessonMember.upsert({ where: { lessonId_userId: { lessonId: id, userId } }, create: { lessonId: id, userId }, update: {} })))
      await this.broadcast(id)
      return this.dto(await this.get(id))
    })
  }
  async snapshot(id: string, user?: PublicUser) { return this.locked(id, () => this.snapshotUnlocked(id, user)) }
  /** Caller must hold the lesson lock. With `user`, this is that user's view; without it, the full internal snapshot. */
  async snapshotUnlocked(id: string, user?: PublicUser) {
    const lesson = user ? await this.viewAccess(id, user) : await this.get(id)
    await this.validateAssistance(lesson)
    const snapshot = await meetingSnapshot(this.db, lesson, readShare(lesson.share), await this.dto(lesson), this.assistance.publicState(id))
    return user ? viewSnapshot(snapshot, user.id, isObserver(user)) : snapshot
  }
  async broadcast(id: string) {
    await this.db.lesson.update({ where: { id }, data: { seq: { increment: 1 } } })
    const snapshot = await this.snapshotUnlocked(id)
    await this.publishSnapshot(id, snapshot)
    this.notifyUsers(snapshot.participants.map((member: any) => member.user.id))
    return snapshot
  }
  materialDto(material: any) { return materialDto(material) }
  /** Runs one contract command under the lesson lock; see ./lesson/commands.ts for the handlers. */
  async command(user: PublicUser, command: Command, context?: AssistanceCommandContext) {
    if (isObserver(user)) throw new ApiError('FORBIDDEN', '참관 중에는 수업을 조작할 수 없어요.', 403)
    return this.locked(command.lessonId, async () => {
      const handler = commandHandler(command.type)
      const lesson = await this.access(command.lessonId, user, command.type !== 'assistance.stop' && command.type !== 'assistance.control.stop')
      assertPrivateCommand(lesson, user.id, command.type)
      const result = await handler(commandContext(this, user, lesson, readShare(lesson.share), command, context))
      return viewSnapshot(result ?? await this.broadcast(command.lessonId), user.id)
    })
  }
  async authorizeLivekit(uri: string, proxySecret: string, authorization?: string) {
    if (!process.env.PROXY_AUTH_SECRET || proxySecret !== process.env.PROXY_AUTH_SECRET) throw new ApiError('FORBIDDEN', '접근할 수 없습니다.', 403)
    const url = new URL(uri, 'http://internal')
    const queryToken = url.searchParams.get('access_token')
    const bearerToken = authorization?.match(/^Bearer ([^\s]+)$/i)?.[1]
    // Native SDKs use a header; browser clients may still use a query token.
    // Conflicting credentials must never select a different admission implicitly.
    if (queryToken && bearerToken && queryToken !== bearerToken) throw new ApiError('UNAUTHENTICATED', '입장 토큰이 일치하지 않습니다.', 401)
    const token = bearerToken || queryToken
    if (!token) throw new ApiError('UNAUTHENTICATED', '입장 토큰이 필요합니다.', 401)
    const claims = await this.livekit.verifyToken(token)
    if (!claims) throw new ApiError('UNAUTHENTICATED', '입장 토큰이 유효하지 않습니다.', 401)
    // meeting.observer: the observer must still be allowed to watch this live lesson.
    if (observerUserId(claims.sub ?? '') !== undefined) {
      const watched = claims.video?.room ? await this.db.lesson.findUnique({ where: { roomName: claims.video.room }, include: { members: true } }) : null
      if (!watched || !await this.observerAllowed(watched, { identity: claims.sub!, metadata: claims.metadata })) throw new ApiError('FORBIDDEN', '수업을 참관할 권한이 없습니다.', 403)
      return { ok: true }
    }
    const lesson = await this.db.lesson.findUnique({ where: { roomName: claims.video?.room }, include: { members: true } })
    const member = lesson?.members.find(member => member.userId === claims.sub)
    if (!lesson || !member || member.banned || member.admissionId !== admissionMetadata(claims.metadata).admissionId || !['LIVE','SCHEDULED'].includes(lesson.status) || (lesson.status === 'SCHEDULED' && lesson.teacherId !== member.userId)) throw new ApiError('FORBIDDEN', '수업에 참여할 권한이 없습니다.', 403)
    return { ok: true }
  }
  async webhook(body: string, authorization: string) {
    const event = await this.receiver.receive(body, authorization).catch(() => { throw new ApiError('INVALID_SIGNATURE', '유효하지 않은 webhook입니다.', 401) })
    if (event.id && await this.db.webhookEvent.findUnique({ where: { id: event.id } })) return { ok: true }
    const lesson = event.room?.name ? await this.db.lesson.findUnique({ where: { roomName: event.room.name }, include: { members: true } }) : null
    // meeting.observer: observers change no lesson state, so their joins and leaves are not broadcast.
    const observer = !!event.participant && observerUserId(event.participant.identity) !== undefined
    if (lesson && observer && event.event === 'participant_joined') await this.locked(lesson.id, async () => { await this.applyObserver(await this.get(lesson.id), event.participant!) })
    else if (lesson && !observer) await this.locked(lesson.id, async () => {
      if (event.event === 'participant_joined' && event.participant) await this.applyParticipant(await this.get(lesson.id), event.participant)
      if (event.event === 'participant_left' && event.participant) await this.offline(lesson.id, event.participant.identity, event.participant.sid)
      // A waiting student's new camera or microphone track must not reach the private lesson.
      if (event.event === 'track_published') {
        const current = await this.get(lesson.id)
        if (current.privateStudentId) await syncPrivateMedia(this.livekit, current)
      }
      if (event.event === 'track_unpublished' && event.participant && event.track?.source === TrackSource.SCREEN_SHARE) {
        const share = readShare((await this.get(lesson.id)).share)
        // Regular shares can republish on reconnect. Approved assistance keeps its immediate cleanup.
        const assistance = this.assistance.current(lesson.id)
        if (share?.type === 'screen' && share.assistanceId && share.ownerId === event.participant.identity &&
            assistance?.id === share.assistanceId && assistance.trackSid === event.track.sid) {
          await this.db.lesson.update({ where: { id: lesson.id }, data: { share: Prisma.DbNull } })
        }
      }
      await this.broadcast(lesson.id)
    })
    if (event.id) await this.db.webhookEvent.upsert({ where: { id: event.id }, create: { id: event.id }, update: {} })
    return { ok: true }
  }
  reconcile() { return this.reconciler.run() }
}
