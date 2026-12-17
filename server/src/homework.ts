import { Injectable } from '@nestjs/common'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { Prisma, type ClassNoteImage as StoredImage } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import { PDFDocument } from 'pdf-lib'
import { z } from 'zod'
import { Database } from './auth'
import { image, normalizeClassNoteImage, worksheetMonth } from './class-notes'
import { ApiError } from './errors'
import type { ClassNoteImage, ClassNoteLesson, Homework as HomeworkDto, HomeworkMarking, HomeworkStudent, HomeworkTarget } from './generated/contracts'
import { Lessons } from './lessons'
import { subjectSelect } from './lesson/dto'
import { Materials } from './materials'
import type { PublicUser } from './types'

/** classroom.homework: photos a student submits together, the teacher's marking per page, and showing them in a lesson. */
export const HOMEWORK_PAGE_LIMIT = 10
const uuid = z.string().uuid()
const notFound = () => new ApiError('NOT_FOUND', '숙제를 찾을 수 없어요.', 404)
const pageInput = z.object({ requestId: uuid, page: z.coerce.number().int().min(1).max(HOMEWORK_PAGE_LIMIT), subjectId: uuid.optional(), lessonId: uuid.optional() })
const stroke = z.object({ color: z.string().regex(/^#[0-9a-fA-F]{6}$/), width: z.number().positive().max(0.1), points: z.array(z.number().min(-0.5).max(1.5)).min(2).max(20_000) })
export const strokesInput = z.array(stroke).max(2_000)
const markingInput = z.object({ requestId: uuid, draft: z.enum(['true', 'false']).transform(value => value === 'true'), strokes: z.string().max(2_000_000).optional() })
const withPage = { lesson: true, correction: true, subject: { select: subjectSelect } } as const
type Row = Prisma.ClassNoteImageGetPayload<{ include: typeof withPage }>

/** Rows of one homework: photos uploaded before classroom.homework are a homework of one page each. */
export const homeworkId = (row: Pick<StoredImage, 'id' | 'submissionId'>) => row.submissionId ?? row.id
const samePage = (a: Row, b: Row) => (a.page ?? 1) - (b.page ?? 1) || a.createdAt.getTime() - b.createdAt.getTime()

/** Groups worksheet rows into homework, newest submission first. `forStudent` hides draft markings. */
export function groupHomework(rows: Row[], names: Map<string, string>, forStudent: boolean): HomeworkDto[] {
  const groups = new Map<string, Row[]>()
  for (const row of rows) groups.set(homeworkId(row), [...(groups.get(homeworkId(row)) ?? []), row])
  return [...groups.entries()].map(([id, pages]) => {
    pages.sort(samePage)
    const first = pages[0]
    const visible = (row: Row) => row.correction && !(forStudent && row.correction.draft) ? row.correction : null
    return {
      id, studentId: first.authorId, studentName: names.get(first.authorId) ?? '학생', teacherName: names.get(first.lesson.teacherId) ?? '선생님',
      ...(first.subject ? { subject: { id: first.subject.id, name: first.subject.name } } : {}),
      submittedAt: first.createdAt.toISOString(),
      status: pages.some(row => row.correction && !row.correction.draft) ? 'marked' as const : 'submitted' as const,
      pages: pages.map(row => ({ id: row.id, original: image(row), correction: visible(row) ? image(visible(row)!) : null, draft: !forStudent && Boolean(row.correction?.draft) })),
    }
  }).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
}

export type HomeworkLessonCandidate = {
  id: string
  status: string
  startsAt: Date
  startedAt: Date | null
  endedAt: Date | null
}

/**
 * Picks the student's default homework lesson (most recently completed lesson first, preferring attended ones,
 * then falling back to live or scheduled lessons) and builds the selectable lesson list in priority order.
 */
export function selectHomeworkLessons<T extends HomeworkLessonCandidate>(lessons: T[], attendedIds: ReadonlySet<string>, now = new Date()) {
  const endedTime = (row: T) => (row.endedAt ?? row.startsAt).getTime()
  const byEndedDesc = (a: T, b: T) => endedTime(b) - endedTime(a) || b.startsAt.getTime() - a.startsAt.getTime() || b.id.localeCompare(a.id)
  const byStartedDesc = (a: T, b: T) => (b.startedAt ?? b.startsAt).getTime() - (a.startedAt ?? a.startsAt).getTime() || b.startsAt.getTime() - a.startsAt.getTime() || b.id.localeCompare(a.id)
  const byStartAsc = (a: T, b: T) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id)
  const byStartDesc = (a: T, b: T) => b.startsAt.getTime() - a.startsAt.getTime() || b.id.localeCompare(a.id)
  const endedAttended = lessons.filter(row => row.status === 'ENDED' && attendedIds.has(row.id)).sort(byEndedDesc)
  const endedOther = lessons.filter(row => row.status === 'ENDED' && !attendedIds.has(row.id)).sort(byEndedDesc)
  const live = lessons.filter(row => row.status === 'LIVE').sort(byStartedDesc)
  const upcomingScheduled = lessons.filter(row => row.status === 'SCHEDULED' && row.startsAt.getTime() >= now.getTime()).sort(byStartAsc)
  const pastScheduled = lessons.filter(row => row.status === 'SCHEDULED' && row.startsAt.getTime() < now.getTime()).sort(byStartDesc)
  const ended = [...endedAttended, ...endedOther].slice(0, 20)
  const selectable = [
    ...ended,
    ...live,
    ...(upcomingScheduled[0] ? [upcomingScheduled[0]] : []),
    ...(!ended.length && !live.length && !upcomingScheduled.length && pastScheduled[0] ? [pastScheduled[0]] : []),
  ]
  return { defaultLesson: selectable[0] ?? null, selectable }
}

@Injectable()
export class Homework {
  constructor(private readonly db: Database, private readonly lessons: Lessons, private readonly materials: Materials) {}

  private student(user: PublicUser) {
    if (user.role !== 'student') throw new ApiError('FORBIDDEN', '학생 계정에서 이용할 수 있어요.', 403)
  }

  private async studentLessons(userId: string) {
    const rows = await this.db.lesson.findMany({
      where: { accessMode: 'INVITE_ONLY', status: { in: ['ENDED', 'LIVE', 'SCHEDULED'] }, members: { some: { userId, banned: false } } },
      include: { subject: { select: subjectSelect }, attendance: { where: { userId }, select: { id: true }, take: 1 } },
      orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
      take: 200,
    })
    return selectHomeworkLessons(rows, new Set(rows.filter(row => row.attendance.length > 0).map(row => row.id)))
  }

  /** The default receiving lesson: the student's most recently completed lesson, falling back to live or scheduled. */
  private async targetLesson(userId: string) {
    return (await this.studentLessons(userId)).defaultLesson
  }

  private async names(ids: string[]) {
    const users = await this.db.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true } })
    return new Map(users.map(user => [user.id, user.name]))
  }

  async target(user: PublicUser): Promise<HomeworkTarget> {
    this.student(user)
    const { defaultLesson: lesson, selectable } = await this.studentLessons(user.id)
    if (!lesson) return { teacherName: null, subjects: [] }
    // Subjects of this teacher that the student has had a lesson in, most recent first (default lesson's subject first).
    const learned = await this.db.lesson.findMany({
      where: { teacherId: lesson.teacherId, subjectId: { not: null }, status: { in: ['LIVE', 'ENDED'] }, members: { some: { userId: user.id } } },
      select: { subject: { select: subjectSelect } }, orderBy: [{ endedAt: 'desc' }, { startsAt: 'desc' }], take: 200,
    })
    const subjects = new Map<string, { id: string; name: string }>()
    if (lesson.subject) subjects.set(lesson.subject.id, { id: lesson.subject.id, name: lesson.subject.name })
    for (const row of learned) if (row.subject && !subjects.has(row.subject.id)) subjects.set(row.subject.id, { id: row.subject.id, name: row.subject.name })
    const names = await this.names([lesson.teacherId, ...selectable.map(row => row.teacherId)])
    const toLessonDto = (row: typeof lesson): ClassNoteLesson => ({
      id: row.id, title: row.title, startsAt: row.startsAt.toISOString(), teacherName: names.get(row.teacherId) ?? '선생님',
      ...(row.subject ? { subject: { id: row.subject.id, name: row.subject.name } } : {}),
    })
    return {
      teacherName: names.get(lesson.teacherId) ?? '선생님',
      subjects: [...subjects.values()],
      lesson: toLessonDto(lesson),
      lessons: selectable.map(toLessonDto),
    }
  }

  async list(user: PublicUser, month: unknown, studentId: unknown): Promise<HomeworkDto[]> {
    let filter: Prisma.ClassNoteImageWhereInput
    if (user.role === 'teacher') {
      filter = { authorId: uuid.parse(studentId), lesson: { teacherId: user.id } }
    } else {
      this.student(user)
      filter = { authorId: user.id }
    }
    const rows = await this.db.classNoteImage.findMany({
      where: { kind: 'worksheet', ...filter, ...(month === undefined ? {} : { createdAt: worksheetMonth(month) }) },
      include: withPage, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 500,
    })
    return groupHomework(rows, await this.names(rows.flatMap(row => [row.authorId, row.lesson.teacherId])), user.role !== 'teacher')
  }

  /** The teacher's members with how many of their homework wait for marking. */
  async students(user: PublicUser): Promise<HomeworkStudent[]> {
    this.lessons.teacher(user)
    const roster = await this.db.teacherStudent.findMany({ where: { teacherId: user.id }, include: { student: true }, orderBy: { student: { name: 'asc' } } })
    const rows = await this.db.classNoteImage.findMany({ where: { kind: 'worksheet', lesson: { teacherId: user.id }, authorId: { in: roster.map(row => row.studentId) } }, include: withPage })
    const names = new Map(roster.map(row => [row.studentId, row.student.name]))
    const homework = groupHomework(rows, names, false)
    return roster.map(({ student }) => {
      const own = homework.filter(item => item.studentId === student.id)
      const marked = own.filter(item => item.status === 'marked').length
      return { student: { id: student.id, username: student.username, name: student.name, role: student.role }, pending: own.length - marked, marked }
    })
  }

  /** Adds one photo to a homework. The first photo fixes the receiving lesson and the subject. */
  async submitPage(user: PublicUser, id: string, fields: unknown, file: Express.Multer.File | undefined): Promise<ClassNoteImage> {
    this.student(user)
    const submissionId = uuid.parse(id)
    const input = pageInput.parse(fields)
    const receipt = () => this.db.classNoteImage.findUnique({ where: { authorId_requestId: { authorId: user.id, requestId: input.requestId } } })
    const sent = await receipt()
    if (sent) {
      if (sent.submissionId !== submissionId || sent.page !== input.page) throw new ApiError('CONFLICT', '이미 다른 항목에 사용한 요청이에요.', 409)
      return image(sent)
    }
    const authorize = async () => {
      const pages = await this.db.classNoteImage.findMany({ where: { submissionId } })
      if (pages.some(row => row.authorId !== user.id || row.kind !== 'worksheet')) throw notFound()
      if (pages.some(row => row.page === input.page)) throw new ApiError('CONFLICT', '이미 올린 장이에요.', 409)
      if (pages.length >= HOMEWORK_PAGE_LIMIT) throw new ApiError('VALIDATION', `숙제는 한 번에 ${HOMEWORK_PAGE_LIMIT}장까지 낼 수 있어요.`)
      if (pages.length) return { lessonId: pages[0].lessonId, subjectId: pages[0].subjectId }
      const lesson = input.lessonId
        ? await this.db.lesson.findFirst({
          where: { id: input.lessonId, accessMode: 'INVITE_ONLY', status: { in: ['ENDED', 'LIVE', 'SCHEDULED'] }, members: { some: { userId: user.id, banned: false } } },
        })
        : await this.targetLesson(user.id)
      if (!lesson) {
        if (input.lessonId) throw new ApiError('VALIDATION', '제출할 수업을 다시 골라 주세요.')
        throw new ApiError('CONFLICT', '숙제를 받을 선생님이 아직 없어요. 수업이 잡히면 낼 수 있어요.', 409)
      }
      if (input.subjectId && !(await this.db.teacherSubject.findFirst({ where: { id: input.subjectId, teacherId: lesson.teacherId } }))) {
        throw new ApiError('VALIDATION', '과목을 다시 골라 주세요.')
      }
      return { lessonId: lesson.id, subjectId: input.subjectId ?? null }
    }
    const { subjectId } = await authorize()
    const body = await normalizeClassNoteImage(file)
    const key = subjectId ? `subjects/${subjectId}/class-notes/${randomUUID()}.jpg` : `class-notes/${randomUUID()}.jpg`
    let committed = false
    try {
      await this.materials.s3.send(new PutObjectCommand({ Bucket: this.materials.bucket, Key: key, Body: body, ContentType: 'image/jpeg', ContentLength: body.length }))
      return await this.lessons.locked(`homework:${submissionId}`, async () => {
        const duplicate = await receipt()
        if (duplicate) return image(duplicate)
        const target = await authorize()
        const row = await this.db.classNoteImage.create({ data: {
          ...target, kind: 'worksheet', studentId: user.id, authorId: user.id, requestId: input.requestId, submissionId, page: input.page,
          objectKey: key, contentType: 'image/jpeg', size: body.length,
        } })
        committed = true
        return image(row)
      })
    } finally {
      if (!committed) await this.materials.s3.send(new DeleteObjectCommand({ Bucket: this.materials.bucket, Key: key })).catch(error => console.error('homework image cleanup failed', error.name))
    }
  }

  /** Worksheet rows of one homework that was submitted to this teacher. */
  private async owned(user: PublicUser, id: string) {
    this.lessons.teacher(user)
    const key = uuid.parse(id)
    const rows = await this.db.classNoteImage.findMany({ where: { kind: 'worksheet', lesson: { teacherId: user.id }, OR: [{ submissionId: key }, { id: key, submissionId: null }] }, include: withPage })
    if (!rows.length) throw notFound()
    return rows.sort(samePage)
  }

  private async ownedPage(user: PublicUser, id: string) {
    this.lessons.teacher(user)
    const row = await this.db.classNoteImage.findFirst({ where: { id: uuid.parse(id), kind: 'worksheet', lesson: { teacherId: user.id } }, include: { correction: true } })
    if (!row) throw notFound()
    return row
  }

  async setSubject(user: PublicUser, id: string, input: unknown): Promise<HomeworkDto> {
    const { subjectId } = z.object({ subjectId: uuid }).parse(input)
    const rows = await this.owned(user, id)
    if (!(await this.db.teacherSubject.findFirst({ where: { id: subjectId, teacherId: user.id } }))) throw new ApiError('FORBIDDEN', '내 과목에서 골라 주세요.', 403)
    const ids = rows.flatMap(row => [row.id, ...(row.correction ? [row.correction.id] : [])])
    await this.db.classNoteImage.updateMany({ where: { id: { in: ids } }, data: { subjectId } })
    const updated = await this.owned(user, id)
    return groupHomework(updated, await this.names(updated.flatMap(row => [row.authorId, row.lesson.teacherId])), false)[0]
  }

  async marking(user: PublicUser, pageId: string): Promise<HomeworkMarking> {
    const row = await this.ownedPage(user, pageId)
    const strokes = strokesInput.safeParse(row.correction?.strokes ?? [])
    return { draft: Boolean(row.correction?.draft), strokes: strokes.success ? strokes.data : [] }
  }

  /** Replaces the page's marking: the flattened image the student sees, plus the strokes for later editing. */
  async saveMarking(user: PublicUser, pageId: string, fields: unknown, file: Express.Multer.File | undefined): Promise<ClassNoteImage> {
    const input = markingInput.parse(fields)
    let strokes: z.infer<typeof strokesInput> = []
    if (input.strokes) {
      try { strokes = strokesInput.parse(JSON.parse(input.strokes)) } catch { throw new ApiError('VALIDATION', '판서 내용을 확인해 주세요.') }
    }
    const original = await this.ownedPage(user, pageId)
    const receipt = () => this.db.classNoteImage.findUnique({ where: { authorId_requestId: { authorId: user.id, requestId: input.requestId } } })
    const sent = await receipt()
    if (sent) {
      if (sent.kind !== 'correction' || sent.originalId !== original.id) throw new ApiError('CONFLICT', '이미 다른 항목에 사용한 요청이에요.', 409)
      return image(sent)
    }
    const body = await normalizeClassNoteImage(file)
    const key = original.subjectId ? `subjects/${original.subjectId}/class-notes/${randomUUID()}.jpg` : `class-notes/${randomUUID()}.jpg`
    let committed = false
    let replaced: string | undefined
    try {
      await this.materials.s3.send(new PutObjectCommand({ Bucket: this.materials.bucket, Key: key, Body: body, ContentType: 'image/jpeg', ContentLength: body.length }))
      const saved = await this.lessons.locked(`homework-page:${original.id}`, async () => {
        const duplicate = await receipt()
        if (duplicate) return duplicate
        const current = await this.ownedPage(user, pageId)
        const [, row] = await this.db.$transaction([
          this.db.classNoteImage.deleteMany({ where: { originalId: current.id } }),
          this.db.classNoteImage.create({ data: {
            lessonId: current.lessonId, subjectId: current.subjectId, studentId: current.studentId, kind: 'correction', originalId: current.id,
            authorId: user.id, requestId: input.requestId, draft: input.draft, strokes, objectKey: key, contentType: 'image/jpeg', size: body.length,
          } }),
        ])
        committed = true
        replaced = current.correction?.objectKey
        return row
      })
      return image(saved)
    } finally {
      const stale = committed ? replaced : key
      if (stale) await this.materials.s3.send(new DeleteObjectCommand({ Bucket: this.materials.bucket, Key: stale })).catch(error => console.error('homework marking cleanup failed', error.name))
    }
  }

  /**
   * Builds the PDF a lesson shows through `document.open`: one page per photo, the marked version when there is one.
   * The material is hidden from the teacher's library and rebuilt on every call unless a live lesson is showing it.
   */
  async material(user: PublicUser, id: string) {
    const rows = await this.owned(user, id)
    const key = homeworkId(rows[0])
    return this.lessons.locked(`homework-material:${key}`, async () => {
      const existing = await this.db.material.findUnique({ where: { homeworkId: key } })
      if (existing && await this.db.lesson.findFirst({ where: { status: 'LIVE', share: { path: ['materialId'], equals: existing.id } } })) return this.lessons.materialDto(existing)
      const pdf = await PDFDocument.create()
      for (const row of rows) {
        const source = row.correction ?? row
        const object = await this.materials.s3.send(new GetObjectCommand({ Bucket: this.materials.bucket, Key: source.objectKey }))
        const jpeg = await pdf.embedJpg(await object.Body!.transformToByteArray())
        // A4 width in points; the page keeps the photo's proportions.
        const width = 595, height = Math.max(1, Math.round(width * jpeg.height / jpeg.width))
        pdf.addPage([width, height]).drawImage(jpeg, { x: 0, y: 0, width, height })
      }
      const body = Buffer.from(await pdf.save())
      const objectKey = `${user.id}/homework/${randomUUID()}.pdf`
      const student = (await this.names([rows[0].authorId])).get(rows[0].authorId) ?? '학생'
      const data = { name: `${student} 숙제${rows[0].subject ? ` · ${rows[0].subject.name}` : ''}`, subjectId: rows[0].subjectId, objectKey, size: body.length, pages: rows.length }
      await this.materials.s3.send(new PutObjectCommand({ Bucket: this.materials.bucket, Key: objectKey, Body: body, ContentType: 'application/pdf', ContentLength: body.length }))
      try {
        const saved = existing
          ? await this.db.material.update({ where: { id: existing.id }, data })
          : await this.db.material.create({ data: { ...data, ownerId: user.id, kind: 'document', contentType: 'application/pdf', homeworkId: key } })
        if (existing) await this.materials.s3.send(new DeleteObjectCommand({ Bucket: this.materials.bucket, Key: existing.objectKey })).catch(() => {})
        return this.lessons.materialDto(saved)
      } catch (error) {
        await this.materials.s3.send(new DeleteObjectCommand({ Bucket: this.materials.bucket, Key: objectKey })).catch(() => {})
        throw error
      }
    })
  }
}
