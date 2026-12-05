import { ApiError } from '../errors'
import type { PublicUser } from '../types'

type AccessLesson = { teacherId: string; accessMode: string; status: string; members: Array<{ userId: string; banned: boolean }> }

/** meeting.observer: admin and parent accounts only watch lessons and never become lesson members. */
export function isObserver(user: Pick<PublicUser, 'role'>) { return user.role === 'admin' || user.role === 'parent' }

/**
 * Pure lesson authorization, shared by HTTP/Socket handlers and per-socket broadcast filtering
 * so a broadcast can check many sockets against one lesson read. Observers are refused here: only the read-only
 * paths that call `assertObserverAccess` let them in.
 */
export function assertLessonAccess<T extends AccessLesson>(lesson: T, user: PublicUser, requireLive = false, teacherOnly = false): T {
  if (isObserver(user)) throw new ApiError('FORBIDDEN', '참관 계정은 수업에 참여할 수 없어요.', 403)
  if (teacherOnly && lesson.teacherId !== user.id) throw new ApiError('FORBIDDEN', '수업을 관리할 권한이 없습니다.', 403)
  const member = lesson.members.find(member => member.userId === user.id)
  if (!member && lesson.teacherId !== user.id && (lesson.accessMode !== 'OPEN' || requireLive)) throw new ApiError('ACCOUNT', '이 수업에 참여할 권한이 없습니다.', 403)
  if (member?.banned) throw new ApiError('KICKED', '선생님에 의해 수업에서 퇴장되었습니다.', 403)
  if (requireLive && lesson.status !== 'LIVE') throw new ApiError(lesson.status === 'CANCELLED' ? 'CANCELLED' : lesson.status === 'ENDED' ? 'ENDED' : 'WAITING', '현재 참여할 수 없는 수업입니다.', 409)
  return lesson
}

/** The children of a parent account that are (not banned) members of this lesson. */
export function observedChildren(lesson: AccessLesson, childIds: readonly string[]) {
  return childIds.filter(id => lesson.members.some(member => member.userId === id && !member.banned))
}

/**
 * meeting.observer: an admin watches every lesson, a parent only lessons their children take part in.
 * `childIds` are the parent's linked students (ignored for admins).
 */
export function assertObserverAccess<T extends AccessLesson>(lesson: T, user: PublicUser, childIds: readonly string[], requireLive = false): T {
  if (!isObserver(user)) throw new ApiError('FORBIDDEN', '참관 계정에서만 이용할 수 있어요.', 403)
  if (user.role === 'parent' && !observedChildren(lesson, childIds).length) throw new ApiError('ACCOUNT', '자녀가 참여하는 수업만 참관할 수 있어요.', 403)
  if (requireLive && lesson.status !== 'LIVE') {
    if (lesson.status === 'SCHEDULED') throw new ApiError('LESSON_NOT_STARTED', '수업이 시작되면 참관할 수 있어요.', 409)
    throw new ApiError(lesson.status === 'CANCELLED' ? 'CANCELLED' : 'ENDED', lesson.status === 'CANCELLED' ? '취소된 수업입니다.' : '이미 종료된 수업입니다.', 409)
  }
  return lesson
}

/** LiveKit identity of an observer; never equal to a member identity (a user id). */
export const observerIdentity = (userId: string) => `observer:${userId}`
export function observerUserId(identity: string) { return identity.startsWith('observer:') ? identity.slice('observer:'.length) : undefined }
