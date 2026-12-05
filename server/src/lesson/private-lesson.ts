import type { ParticipantInfo } from 'livekit-server-sdk'
import { ApiError } from '../errors'
import type { ChatMessage } from '../generated/contracts'
import type { MeetingSnapshotDto } from './dto'
import type { LiveKitAdapter } from './livekit'
import { observerUserId } from './access'

/**
 * meeting.private-lesson: the teacher teaches one student while every other member waits.
 * The server enforces it in three places: LiveKit (waiting students receive no media, and the teacher and the
 * private student stop receiving theirs), snapshots (no share, strokes, mirroring or private chat for waiting
 * students) and commands (waiting students may only raise a hand or clean up).
 */
type PrivateState = { teacherId: string; privateStudentId?: string | null }

export function privateExcluded(lesson: PrivateState, userId: string) {
  return Boolean(lesson.privateStudentId) && userId !== lesson.teacherId && userId !== lesson.privateStudentId
}

const WAITING_COMMANDS = new Set(['hand.set', 'share.stop', 'assistance.stop', 'assistance.control.stop'])
const waitingMessage = '선생님이 다른 학생과 수업하고 있어요. 잠시만 기다려 주세요.'

/** Waiting students may raise a hand and run cleanup; other commands wait for the shared lesson. */
export function assertPrivateCommand(lesson: PrivateState, userId: string, type: string) {
  if (privateExcluded(lesson, userId) && !WAITING_COMMANDS.has(type)) throw new ApiError('PRIVATE_LESSON_ACTIVE', waitingMessage, 409)
}

/** Shared content (material files, frame captures) is not available to waiting students. */
export function assertPrivateViewer(lesson: PrivateState, userId: string) {
  if (privateExcluded(lesson, userId)) throw new ApiError('PRIVATE_LESSON_ACTIVE', waitingMessage, 409)
}

/** A chat message sent during a private lesson stays between the teacher and that student, also afterwards. */
export function messageVisible(message: { privateStudentId?: string | null }, teacherId: string, viewerId: string) {
  return !message.privateStudentId || viewerId === teacherId || viewerId === message.privateStudentId
}

/**
 * The snapshot one viewer may receive. Every snapshot sent to a client goes through here: it removes the internal
 * chat audience and, for waiting students, the share, strokes, mirroring session and the private student's id.
 * meeting.observer: observers see the whole lesson, including the private lesson and its chat.
 */
export function viewSnapshot(snapshot: MeetingSnapshotDto, viewerId: string, observer = false) {
  const teacherId: string = snapshot.lesson?.teacher?.id
  type InternalMessage = ChatMessage & { privateStudentId?: string | null }
  const messages: ChatMessage[] = ((snapshot.messages ?? []) as InternalMessage[]).filter(message => observer || messageVisible(message, teacherId, viewerId))
    .map(({ privateStudentId: _, ...message }) => message)
  const privateLesson = snapshot.privateLesson
  if (observer || !privateLesson || !privateExcluded({ teacherId, privateStudentId: privateLesson.studentId }, viewerId)) return { ...snapshot, messages }
  return { ...snapshot, messages, share: null, strokes: [], assistance: null, privateLesson: { startedAt: privateLesson.startedAt } }
}

type MediaLesson = PrivateState & { roomName: string }
const trackSids = (participants: ParticipantInfo[]) => participants.flatMap(participant => participant.tracks.map(track => track.sid))

/**
 * Applies the private lesson to the LiveKit room.
 * - Waiting students lose `canSubscribe`, so they cannot receive the teacher, the private student or screen shares.
 * - The teacher and the private student are unsubscribed from waiting students' tracks.
 * `restore` (start, change and end) also re-subscribes everyone who may watch to every allowed track, because a
 * granted permission or a former waiting student's tracks are not re-subscribed automatically. Clients never manage
 * subscriptions themselves (auto-subscribe), so this does not undo a client choice.
 * Failures are logged: the reconciler and participant joins apply it again.
 * meeting.observer: hidden observers are left alone; they cannot publish and keep receiving every track.
 */
export async function syncPrivateMedia(livekit: LiveKitAdapter, lesson: MediaLesson, participants?: ParticipantInfo[], restore = false) {
  let list = participants
  if (!list) {
    try { list = await livekit.listParticipants(lesson.roomName) } catch { return }
  }
  list = list.filter(participant => observerUserId(participant.identity) === undefined)
  const waiting = list.filter(participant => privateExcluded(lesson, participant.identity))
  const watching = list.filter(participant => !privateExcluded(lesson, participant.identity))
  const waitingTracks = trackSids(waiting)
  const run = (operation: Promise<unknown>, label: string) => operation.catch(error => console.error(`private lesson ${label} failed`, error?.message))
  for (const participant of waiting) {
    if (participant.permission?.canSubscribe !== false) await run(livekit.setCanSubscribe(lesson.roomName, participant.identity, false), 'permission')
  }
  for (const participant of watching) {
    const regained = participant.permission?.canSubscribe === false
    if (regained) await run(livekit.setCanSubscribe(lesson.roomName, participant.identity, true), 'permission')
    if (restore || regained) {
      const allowed = trackSids(watching.filter(other => other.identity !== participant.identity))
      if (allowed.length) await run(livekit.updateSubscriptions(lesson.roomName, participant.identity, allowed, true), 'subscribe')
    }
    if (waitingTracks.length) await run(livekit.updateSubscriptions(lesson.roomName, participant.identity, waitingTracks, false), 'unsubscribe')
  }
}
