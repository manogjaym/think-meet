import { Body, Controller, Get, Put } from '@nestjs/common'
import { z } from 'zod'
import { Database } from '../auth'
import { ApiError } from '../errors'
import type { NotificationSettings, TeacherNotifications, TeacherNotice } from '../generated/contracts'
import type { PublicUser } from '../types'
import { CurrentUser } from './auth-guard'

const fields = { beforeLesson: true, lessonStart: true, studentAbsent: true, homeworkSubmitted: true } as const
const update = z.object({
  kind: z.enum(['beforeLesson', 'lessonStart', 'studentAbsent', 'homeworkSubmitted']),
  enabled: z.boolean(),
}).strict()

function teacherId(user: PublicUser) {
  if (user.role !== 'teacher' || user.guest) throw new ApiError('FORBIDDEN', '선생님만 알림을 설정할 수 있어요.', 403)
  return user.id
}

// A short overlap lets a foreground client miss a poll without losing an alert.
// Each occurrence has a stable id, including the scheduled time in case of rescheduling.
const minute = 60_000
export async function recentNotices(db: Database, owner: string, settings: NotificationSettings, now: number) {
  const notices: TeacherNotice[] = []
  const windowAt = (offset: number) => ({ gt: new Date(now + offset - minute), lte: new Date(now + offset) })
  const windows = []
  if (settings.beforeLesson) windows.push({ startsAt: windowAt(10 * minute), status: 'SCHEDULED' as const })
  if (settings.lessonStart) windows.push({ startsAt: windowAt(0) })
  if (settings.studentAbsent) windows.push({ startsAt: windowAt(-5 * minute) })
  if (windows.length) {
    const lessons = await db.lesson.findMany({
      where: { teacherId: owner, status: { in: ['SCHEDULED', 'LIVE'] }, OR: windows },
      select: {
        id: true, startsAt: true, title: true,
        members: { where: { banned: false, user: { role: 'student' } }, select: { userId: true, user: { select: { name: true } } } },
        attendance: { select: { userId: true } },
      },
    })
    for (const lesson of lessons) {
      const time = lesson.startsAt.getTime()
      const id = lesson.id + ':' + time
      if (now - time >= 5 * minute) {
        const joined = new Set(lesson.attendance.map(row => row.userId))
        const absent = lesson.members.filter(member => !joined.has(member.userId))
        if (absent.length) notices.push({ id: 'absent:' + id, kind: 'studentAbsent', detail: lesson.title + ' · ' + absent.map(m => m.user.name).join(', ') })
      } else {
        const kind = time > now ? 'beforeLesson' : 'lessonStart'
        notices.push({ id: kind + ':' + id, kind, detail: lesson.title })
      }
    }
  }
  if (settings.homeworkSubmitted) {
    const pages = await db.classNoteImage.findMany({
      where: { lesson: { teacherId: owner }, kind: 'worksheet', author: { role: 'student' }, createdAt: windowAt(0), OR: [{ page: 1 }, { submissionId: null }] },
      select: { id: true, submissionId: true, author: { select: { name: true } } },
    })
    for (const page of pages) notices.push({ id: page.submissionId ?? page.id, kind: 'homeworkSubmitted', detail: page.author.name })
  }
  return notices
}

@Controller('api/v1')
export class NotificationsController {
  constructor(readonly db: Database) {}

  @Get('teacher/notifications')
  async list(@CurrentUser() user: PublicUser): Promise<TeacherNotifications> {
    const id = teacherId(user)
    const settings = await this.db.user.findUniqueOrThrow({ where: { id }, select: fields })
    return { settings, notices: await recentNotices(this.db, id, settings, Date.now()) }
  }

  @Put('teacher/notifications')
  async save(@CurrentUser() user: PublicUser, @Body() body: unknown): Promise<NotificationSettings> {
    const id = teacherId(user)
    const { kind, enabled } = update.parse(body)
    return this.db.user.update({ where: { id }, data: { [kind]: enabled }, select: fields })
  }
}
