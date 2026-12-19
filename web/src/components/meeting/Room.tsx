import type { ReactNode } from "react"
import type { Participant, Room } from "livekit-client"
import { designContent as copy } from "../../generated/design-content"
import type { ApiLesson, User } from "../../lib/api"
import { useRoomParticipants } from "../../lib/livekitMedia"
import type { MeetingSnapshot } from "../../lib/meeting"
import { Icon } from "../ui"
import { participantControlsVisible, useParticipantControlState } from "./ParticipantControls"
import { VideoTile } from "./VideoTile"

const fill = (text: string, values: Record<string, string>) =>
  Object.entries(values).reduce((result, [key, value]) => result.split(`{${key}}`).join(value), text)

const clock = (iso: string) =>
  new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul" }).format(new Date(iso))

/**
 * Mockup lesson room header (light theme for both teacher and student).
 * Teacher: student, subject, timer, then chat, subject and end.
 * Student: leave, lesson name, mic/camera toggles and timer.
 */
export function RoomTopBar({ lesson, host, subject, elapsed, recording, connection, connected, unread, chatOpen, mic, cam, deviceToggle, shareStatus, onChat, onSubject, subjectDisabled, onEnd, onLeave }: {
  lesson: ApiLesson
  host: boolean
  subject?: string
  /** Lesson time; shown as 00:00 until the lesson starts. */
  elapsed?: string
  recording: boolean
  connection: string
  connected: boolean
  unread: number
  chatOpen: boolean
  mic: boolean
  cam: boolean
  /** Without meeting.participant-controls the student keeps their own switches. */
  deviceToggle?: { setMic: (value: boolean) => void; setCam: (value: boolean) => void }
  /** Active shared material/screen shown compactly in the title bar instead of a full-width stage banner. */
  shareStatus?: { label: string; onStop?: () => void }
  onChat: () => void
  onSubject?: () => void
  subjectDisabled: boolean
  onEnd: () => void
  onLeave: () => void
}) {
  const status = <span className={`call-connected ${connected ? "sr-only" : ""}`}><i />{connection}</span>
  const timer = elapsed && <span className="room-timer meeting-timer">{elapsed}</span>
  const rec = recording && <span className="recording-indicator" aria-label={copy.recordingActive}><i /><span>{copy.recordingActive}</span></span>
  const shareBadge = shareStatus && <div className="room-share-status share-status-bar">
    <Icon name="screen" size={13} />
    <span title={shareStatus.label}>{shareStatus.label}</span>
    {shareStatus.onStop && <button type="button" onClick={shareStatus.onStop}>공유 중지</button>}
  </div>
  if (host) {
    const students = lesson.students.map(student => student.name).join(", ")
    return <header className={`room-top ${shareBadge ? "has-share" : ""}`}>
      <div className="room-teacher-meta">
        <h1>{students || lesson.title}</h1>
        <div className="room-teacher-chips">
          <span className={`room-subject ${subject ? "" : "pending"}`}>{subject ?? copy.roomSubjectNone}</span>
          {timer}{rec}{status}
        </div>
      </div>
      {shareBadge}
      <span className="room-top-space" />
      <button className={`room-icon-button ${chatOpen ? "selected" : ""}`} onClick={onChat} aria-pressed={chatOpen} data-panel-trigger="chat"
        aria-label={unread ? `채팅, 읽지 않은 메시지 ${unread}개` : copy.roomChat}>
        <Icon name="chat" size={22} />
        {unread > 0 && <span className="control-chat-unread" aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {onSubject && <button className="room-subject-button" aria-haspopup="dialog" aria-label={subject ? `${copy.meetingMaterialsSubject} (${subject})` : copy.meetingMaterialsSubject} disabled={subjectDisabled} onClick={onSubject}>
        <Icon name="book" size={18} /><span>{copy.meetingMaterialsSubject}</span>
      </button>}
      <button className="room-end" onClick={onEnd}>{copy.roomEnd}</button>
    </header>
  }
  const teacher = fill(copy.roomTeacherName, { teacher: lesson.teacher.name })
  const device = (on: boolean, kind: "mic" | "cam") => {
    const label = kind === "mic" ? (on ? copy.roomMicOn : copy.roomMicOff) : on ? copy.roomCamOn : copy.roomCamOff
    const icon = <Icon name={kind === "mic" ? (on ? "mic" : "micOff") : on ? "video" : "videoOff"} size={20} />
    return deviceToggle
      ? <button className={`room-device ${on ? "" : "off"}`} aria-label={label} aria-pressed={on}
        onClick={() => (kind === "mic" ? deviceToggle.setMic : deviceToggle.setCam)(!on)}>{icon}</button>
      : <span className={`room-device ${on ? "" : "off"}`} role="img" aria-label={label} title={label}>{icon}</span>
  }
  return <header className={`room-top ${shareBadge ? "has-share" : ""}`}>
    <button className="room-home" onClick={onLeave} aria-label={copy.roomLeaveAction}><Icon name="home" size={20} /></button>
    <div className="room-title-block">
      <h1>{subject ?? copy.roomOneToOne} · {teacher}</h1>
      {shareBadge}
    </div>
    {status}
    <span className="room-top-space" />
    {device(mic, "mic")}{device(cam, "cam")}
    {rec}{timer}
  </header>
}

/** Faces side by side: greeting before the lesson starts and whenever nothing is shared. */
export function RoomFaces({ lesson, user, snapshot, room, footer }: {
  lesson: ApiLesson
  user: User
  snapshot: MeetingSnapshot | null
  room: Room | null
  /** The teacher's status line and start button, or the student's hint. */
  footer: ReactNode
}) {
  const participants = useRoomParticipants(room)
  const controlState = useParticipantControlState()
  const host = lesson.teacher.id === user.id
  const find = (id: string) => participants.find(person => person.identity === id)
  const online = (id: string) => Boolean(snapshot?.participants.find(entry => entry.user.id === id)?.online && find(id))
  const others = host ? lesson.students : [lesson.teacher]
  const present = others.filter(person => online(person.id))
  const self = find(user.id) ?? room?.localParticipant
  const reserveControls = participantControlsVisible(controlState, user.id, true)
  const waitingCard = <div className="room-face-waiting" role="status">
    <i className="room-spinner" aria-hidden="true" />
    <b>{host
      ? others.length === 1 ? fill(copy.roomWaitingStudent, { name: others[0].name }) : copy.roomWaitingStudentAny
      : copy.roomStudentWaitingTeacher}</b>
  </div>
  return <div className="room-faces">
    <div className="room-faces-grid" data-count={Math.max(1, present.length) + 1}>
      {present.length ? present.map(person => <FaceTile key={person.id} participant={find(person.id)} userId={person.id}
        name={host ? person.name : fill(copy.roomTeacherName, { teacher: person.name })} teacher={!host} />)
        : reserveControls ? <div className="participant-cell room-waiting-cell">{waitingCard}<div className="room-controls-spacer" aria-hidden="true" /></div>
          : waitingCard}
      <FaceTile participant={self} userId={user.id} name={host ? copy.roomSelfTeacher : copy.roomSelf} teacher={host} self />
    </div>
    {footer}
  </div>
}

function FaceTile({ participant, userId, name, teacher, self = false }: { participant?: Participant; userId: string; name: string; teacher: boolean; self?: boolean }) {
  return <VideoTile participant={participant} userId={userId} person={name} teacher={teacher} self={self} plainName />
}

/** Teacher's line under the faces: who is here, what happens next, and the one action for this moment. */
export function RoomGreetBar({ lesson, snapshot, subject, disabled, onStart, onSubject }: {
  lesson: ApiLesson
  snapshot: MeetingSnapshot | null
  subject?: string
  disabled: boolean
  onStart: () => void
  onSubject?: () => void
}) {
  const student = snapshot?.participants.find(entry => entry.online && entry.user.id !== lesson.teacher.id)
  const joinedAt = student && lesson.participants?.find(entry => entry.userId === student.user.id)?.joinedAt
  return <div className="room-greet">
    {student
      ? <span className="room-greet-chip present"><Icon name="check" size={16} />{fill(copy.roomAttended, { name: student.user.name, time: joinedAt ? clock(joinedAt) : "" }).replace("  ", " ")}</span>
      : <span className="room-greet-chip">{copy.roomWaitingChip}</span>}
    {!student && <p>{subject ? fill(copy.roomWaitingHint, { subject }) : copy.roomWaitingHintNoSubject}</p>}
    {student
      ? <button className="room-start" disabled={disabled} onClick={onStart}>{copy.roomStart}</button>
      : onSubject && <button className="room-start outline" onClick={onSubject}>{subject ? copy.roomChangeSubject : copy.meetingMaterialsSubject}</button>}
  </div>
}

/** Empty stage after the lesson started: how to put something on screen. */
export function RoomStageGuide() {
  return <div className="room-stage-guide" role="status">
    <span><Icon name="book" size={30} /></span>
    <b>{copy.roomStageGuideTitle}</b>
    <p>{copy.roomStageGuideCopy}</p>
  </div>
}

export type MirroringState = "idle" | "pending" | "active"

/** One button under the materials panel: request, cancel the request, or end mirroring. */
export function MirroringButton({ state, disabled, onStart, onStop }: { state: MirroringState; disabled: boolean; onStart: () => void; onStop: () => void }) {
  if (state === "idle") return <button className="room-mirroring" disabled={disabled} onClick={onStart}><Icon name="screen" size={18} />{copy.roomMirroring}</button>
  return <button className={`room-mirroring ${state}`} disabled={disabled} onClick={onStop}>
    <Icon name="screen" size={18} />{state === "pending" ? copy.roomMirroringPending : copy.roomMirroringStop}
  </button>
}

/** Shown over the room until the first media connection is up. */
export function RoomEntering({ host, teacher }: { host: boolean; teacher: string }) {
  return <div className="room-entering" role="status">
    <i className="room-spinner" aria-hidden="true" />
    <h2>{copy.enteringTitle}</h2>
    <p>{host ? copy.enteringCopyTeacher : fill(copy.enteringCopyStudent, { teacher })}</p>
    <div className="room-entering-steps">
      <span className="done"><Icon name="check" size={16} />{copy.enteringStepChecked}</span>
      <span className="now">{copy.enteringStepConnecting}</span>
      <span>{host ? copy.enteringStepStudent : copy.enteringStepTeacher}</span>
    </div>
  </div>
}
