import { designContent } from "../generated/design-content"
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { ConnectionState, RoomEvent, Track, type AudioTrack, type Room } from "livekit-client"
import { type ApiLesson, type JoinResult, type User } from "../lib/api"
import type { JoinDevices } from "./Join"
import { useMeeting } from "../lib/useMeeting"
import { useAudioPlaybackBlocked, useParticipantTrack, useRemoteAudioTracks, useRemoteSpeaker, useRoomParticipants } from "../lib/livekitMedia"
import { formatDuration, friendlyError, readDevicePreferences } from "../lib/meeting"
import type { Panel } from "../models"
import { Confirm, Icon } from "../components/ui"
import { BrandSymbol } from "../components/BrandSymbol"
import { ScreenShareDialog } from "../components/ScreenShareDialog"
import { CallControls } from "../components/meeting/CallControls"
import { MirroringStudentDialog } from "../components/meeting/MirroringStudentDialog"
import { PrivateLessonDialog, PrivateLessonStatus, PrivateLessonWaiting } from "../components/meeting/PrivateLesson"
import { privateLessonView } from "../lib/privateLesson"
import { RemoteAssistanceStatus } from "../components/meeting/RemoteAssistanceStatus"
import { StudentEmoticon } from "../components/meeting/Emoticons"
import { SharedParticipants, SharedStage, type SharedFrame } from "../components/meeting/SharedStage"
import designLayout from "../generated/design-layout.json"
import { SidePanel } from "../components/meeting/SidePanel"
import { TeacherStageGuide } from "../components/meeting/TeacherRail"
import { fillSubject, SubjectSwitch } from "../components/meeting/SubjectSwitch"
import { MirroringButton, RoomEntering, RoomFaces, RoomGreetBar, RoomStageGuide, RoomTopBar, type MirroringState } from "../components/meeting/Room"
import { VideoTile } from "../components/meeting/VideoTile"
import { ParticipantControlsContext, type ParticipantControlState } from "../components/meeting/ParticipantControls"
import { ParticipantGallery } from "../components/meeting/ParticipantGallery"
import { useMeetingLayout } from "../components/meeting/useMeetingLayout"
import { useChatNotifications } from "../components/meeting/useChatNotifications"
import { ChatNotification } from "../components/meeting/ChatNotification"
import { AnimatedPresence } from "../components/AnimatedPresence"
import { useFeature } from "../lib/useFeature"
import { notesFeature, uploadNote } from "../lib/classNotes"
import { NoteDialog, NotePreview, type NoteDraft } from "./ClassNotes"
import type { LessonModeSetPayload } from "../generated/contracts"
import { activeAssistance as mirroringOnStage, currentAssistance } from "../lib/remoteAssistance"
import "../components/meeting/live-meeting.css"
import "../components/meeting/chat-notifications.css"
import "../components/meeting/chat-notification-badges.css"
import { FEATURE_IDS } from "../generated/feature-policy"
import { handoffRecording, recordingSnapshot, releaseRecording, retainRecording, setRecordingMicrophone, startRecording, subscribeRecording, takeRecordingNotice } from "../lib/lessonRecording"

export type FollowMedia = { mic: boolean; cam: boolean }

export function Meeting(props: {
  lesson: ApiLesson; user: User; initialDevices: JoinDevices; admission?: JoinResult; onEnded: (reason?: string) => void; onWaiting?: () => void
  /** classroom.subject-switch: open `nextLessonId` with the current microphone and camera state. */
  onFollow?: (nextLessonId: string, media: FollowMedia) => void
  /** classroom.subject-switch: the same room now belongs to `next`; update the address without remounting. */
  onContinued?: (next: ApiLesson) => void
  /** This admission continues a lesson whose subject the teacher just changed. */
  switched?: boolean
}) {
  const { lesson, user } = props
  const media = useRef<FollowMedia>({ mic: props.initialDevices.mic, cam: props.initialDevices.cam })
  const onEnded = useCallback((reason?: string, nextLessonId?: string) => {
    if (!nextLessonId || !props.onFollow) { props.onEnded(reason === "switched" ? "ended" : reason); return }
    // The tab capture moves on; the finished file uploads for this lesson.
    handoffRecording(nextLessonId)
    props.onFollow(nextLessonId, media.current)
  }, [props.onEnded, props.onFollow])
  const notify = useRef<(message: string) => void>(() => {})
  const onContinued = useCallback((next: ApiLesson) => {
    // Before the lesson id changes: the running tab capture continues as the next lesson's file.
    handoffRecording(next.id)
    props.onContinued?.(next)
    if (next.subject) notify.current(fillSubject(next.teacher.id === user.id ? designContent.meetingSubjectSwitched : designContent.roomSubjectChangedStudent, next.subject.name))
  }, [props.onContinued, user.id])
  const live = useMeeting({ ...props, onEnded, onContinued })
  const [panel, setPanel] = useState<Panel>(null)
  const [lastPanel, setLastPanel] = useState<Panel>(null)
  const [end, setEnd] = useState(false)
  const [shareConfirm, setShareConfirm] = useState(false)
  const [showMirroringStudents, setShowMirroringStudents] = useState(false)
  const [modeConfirm, setModeConfirm] = useState<{ change: LessonModeSetPayload; materials: boolean } | null>(null)
  const [modeBusy, setModeBusy] = useState(false)
  const [layout, setLayout] = useState<"grid" | "speaker">("grid")
  const [now, setNow] = useState(Date.now())
  const [outputDevice, setOutputDevice] = useState(() => props.initialDevices.speakerId || readDevicePreferences().speakerId || "default")
  const [audioUnlock, setAudioUnlock] = useState(false)
  const [assistanceReady, setAssistanceReady] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const { gridRef, captureLayout } = useMeetingLayout()
  const { room, snapshot, command, setError } = live
  const mic = useParticipantTrack(room?.localParticipant, Track.Source.Microphone).enabled
  const cam = useParticipantTrack(room?.localParticipant, Track.Source.Camera).enabled
  // Before the first publish the tracks report off; keep the prejoin choice until media is connected.
  useEffect(() => { if (live.connection === ConnectionState.Connected) media.current = { mic, cam } }, [mic, cam, live.connection])
  const audioBlocked = useAudioPlaybackBlocked(room)
  // When the browser blocks autoplay, the lesson sound starts on the next tap or key press instead of a separate button.
  useEffect(() => {
    if (!room || !(audioBlocked || audioUnlock)) return
    const unlock = () => { void room.startAudio().then(() => setAudioUnlock(false)).catch(() => {}) }
    window.addEventListener("pointerdown", unlock, true)
    window.addEventListener("keydown", unlock, true)
    return () => { window.removeEventListener("pointerdown", unlock, true); window.removeEventListener("keydown", unlock, true) }
  }, [room, audioBlocked, audioUnlock])
  const { unreadCount, notification, dismissNotification } = useChatNotifications({ lessonId: live.lessonId, userId: user.id, messages: snapshot?.messages, chatOpen: panel === "chat" })
  const activeLesson = snapshot?.lesson || lesson
  const subjectsEnabled = useFeature(FEATURE_IDS.ClassroomSubjects)
  const subjectName = subjectsEnabled ? activeLesson.subject?.name : undefined
  const meetingSubtitle = subjectName
    ? `${subjectName} · ${activeLesson.teacher.name} 선생님`
    : `${activeLesson.teacher.name} 선생님과 함께하는 화상 수업`
  const isHost = activeLesson.teacher.id === user.id
  const share = snapshot?.share
  const ownScreen = share?.ownerId === user.id && share.type === "screen" && !share.assistanceId
  const assistance = snapshot?.assistance
  const activeAssistance = currentAssistance(assistance) ? assistance : null
  // The student's screen is on stage (session active and its share showing).
  const mirroredShare = mirroringOnStage(snapshot)
  const instruction = snapshot?.instruction
  const phase = instruction?.phase
  // The server enters a mode before its popup opens; only highlight a mode once its share or request actually exists.
  const activeMode = phase === "classroom" && share && !share.assistanceId ? "classroom"
    : phase === "mirroring" && (activeAssistance || share?.assistanceId) ? "mirroring" : null
  const lessonModes = useFeature(FEATURE_IDS.ClassroomLessonModes)
  // meeting.private-lesson: the server hides content from waiting students; the client hides their tiles and sound.
  const privateSupported = useFeature(FEATURE_IDS.MeetingPrivateLesson)
  const privateView = privateLessonView(snapshot, user.id)
  const waiting = privateView.waiting
  const privateStudent = privateView.studentId ? snapshot?.participants.find(entry => entry.user.id === privateView.studentId)?.user : undefined
  const [showPrivateLesson, setShowPrivateLesson] = useState(false)
  const [privateEndConfirm, setPrivateEndConfirm] = useState(false)
  const [privateBusy, setPrivateBusy] = useState(false)
  const assistanceSupported = useFeature(FEATURE_IDS.MeetingRemoteAssistance)
  const modeReady = live.appConnected && live.connection === ConnectionState.Connected &&
    snapshot?.participants.some(member => member.user.id === user.id && member.online)
  const canShare = !!snapshot && (phase === undefined || (isHost && phase === "classroom"))
  const privateEndsShare = !!share || !!assistance
  const setPrivateLesson = async (studentId: string | null) => {
    setPrivateBusy(true)
    try {
      await command("lesson.private.set", { studentId, expectedStudentId: privateView.studentId ?? null,
        expectedShareId: share?.id ?? null, expectedAssistanceId: assistance?.id ?? null })
    } finally { setPrivateBusy(false) }
  }
  const endPrivateLesson = () => {
    if (privateEndsShare) { setPrivateEndConfirm(true); return }
    void setPrivateLesson(null).catch(error => setError(friendlyError(error)))
  }
  const showMaterials = isHost && canShare
  const subjectSwitchSupported = useFeature(FEATURE_IDS.ClassroomSubjectSwitch) && subjectsEnabled
  const [subjectPicker, setSubjectPicker] = useState(false)
  const { followLesson } = live
  const switchedNotice = useRef(props.switched)
  const textbookSupported = useFeature(FEATURE_IDS.ClassroomTextbookPicker)
  const textbookEnabled = showMaterials && textbookSupported
  const textbookLayout = textbookEnabled && share?.type === "document"
  const overlayQuery = `(max-width:${designLayout.meetingOverlayBreakpoint}px)`
  const [overlayPanel, setOverlayPanel] = useState(() => window.matchMedia(overlayQuery).matches)
  useEffect(() => {
    const media = window.matchMedia(overlayQuery)
    const update = () => setOverlayPanel(media.matches)
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [overlayQuery])
  const compactQuery = `(max-width:${designLayout.meetingCompactBreakpoint}px)`
  const [compactMeeting, setCompactMeeting] = useState(() => window.matchMedia(compactQuery).matches)
  useEffect(() => {
    const media = window.matchMedia(compactQuery)
    const update = () => setCompactMeeting(media.matches)
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [compactQuery])
  const dockedTextbook = textbookLayout && panel === "content" && !overlayPanel
  // Mockup lesson room: every lesson that uses lesson modes. Rooms without them keep the earlier call layout.
  const roomLayout = lessonModes && !!instruction
  const started = phase === "classroom" || phase === "mirroring"
  // Wide owner screens keep participant videos and the materials panel in a right rail once the lesson started.
  const teacherRail = isHost && roomLayout && started && !overlayPanel
  const notesSupported = useFeature(notesFeature)
  const notesEnabled = notesSupported && (isHost || (user.role === "student" && !user.guest))
  const frame = useRef<SharedFrame>(null)
  const [frameReady, setFrameReady] = useState(false)
  const [capture, setCapture] = useState<{ shareId: string; page: number; draft: NoteDraft }>()
  const [captureBusy, setCaptureBusy] = useState(false)
  const [captureError, setCaptureError] = useState("")
  const [captureNotice, setCaptureNotice] = useState("")
  const captureUpload = useRef<AbortController | null>(null)
  useEffect(() => () => captureUpload.current?.abort(), [])
  const captureReady = !!(notesEnabled && live.admissionId && live.appConnected && live.connection === ConnectionState.Connected && share && !share.assistanceId && frameReady)
  const captureChanged = capture && (capture.shareId !== share?.id || capture.page !== share?.page || !!share.assistanceId)
  async function previewCapture() {
    if (!share || !captureReady || !frame.current || captureBusy) return
    setCaptureBusy(true); setCaptureError(""); setCaptureNotice("")
    try {
      const file = await frame.current.capture()
      setCapture({ shareId: share.id, page: share.page, draft: { file, requestId: crypto.randomUUID() } })
    } catch (error) { setError(friendlyError(error)) }
    finally { setCaptureBusy(false) }
  }
  async function saveCapture() {
    if (!capture || !live.admissionId || captureChanged || captureUpload.current) return
    const request = new AbortController()
    captureUpload.current = request
    setCaptureBusy(true); setCaptureError("")
    try {
      await uploadNote("saveClassNoteCapture", live.lessonId, capture.draft.file, capture.draft.requestId, {
        shareId: capture.shareId, page: String(capture.page), admissionId: live.admissionId,
      }, request.signal)
      setCapture(undefined); setCaptureNotice("화면을 저장했어요.")
    } catch (error) { if (!request.signal.aborted) setCaptureError(friendlyError(error)) }
    finally { captureUpload.current = null; if (!request.signal.aborted) setCaptureBusy(false) }
  }
  const raised = snapshot?.participants.find(person => person.user.id === user.id)?.raised || false
  const changePanel = useCallback((next: Panel) => {
    if (!next && panelRef.current?.contains(document.activeElement)) {
      const trigger = document.querySelector<HTMLButtonElement>('.call-controls [aria-controls="meeting-side-panel"][aria-expanded="true"]') || document.querySelector<HTMLButtonElement>('.call-controls [data-panel-trigger="more"]')
      trigger?.focus()
    }
    setPanel(next)
  }, [])
  useEffect(() => { if (panel) setLastPanel(panel) }, [panel])
  useEffect(() => {
    if (!showMaterials && panel === "content") changePanel(null)
  }, [changePanel, panel, showMaterials])
  useEffect(() => {
    if (!canShare) setShareConfirm(false)
  }, [canShare])
  useEffect(() => {
    if (phase !== "mirroring") setShowMirroringStudents(false)
  }, [phase])
  useEffect(() => {
    if (waiting && panel === "chat") changePanel(null)
  }, [waiting, panel, changePanel])
  const wasWaiting = useRef(waiting)
  useEffect(() => {
    if (wasWaiting.current && !waiting && !privateView.active) live.showNotice(designContent.meetingPrivateEnded)
    wasWaiting.current = waiting
  }, [waiting, privateView.active, live.showNotice])
  useEffect(() => {
    if (!isHost || !privateSupported) setShowPrivateLesson(false)
  }, [isHost, privateSupported])

  const openMode = (mode: LessonModeSetPayload["mode"], materials = false) => {
    if (materials) { changePanel("content"); return }
    changePanel(null)
    if (mode === "mirroring") setShowMirroringStudents(true)
    else if (!ownScreen || phase !== "classroom") setShareConfirm(true)
  }

  const updateInstruction = async (mode: LessonModeSetPayload["mode"], change?: LessonModeSetPayload, materials = false) => {
    if (!modeReady || modeBusy) return
    setModeBusy(true)
    try {
      let updated = change ? await command("lesson.mode.set", change) : await command("lesson.start")
      if (!change && mode === "mirroring" && updated.instruction?.phase === "classroom") {
        updated = await command("lesson.mode.set", { mode, expectedMode: "classroom", expectedShareId: null, expectedAssistanceId: null })
      }
      if (updated.instruction?.phase === mode) openMode(mode, materials)
    } catch (error) {
      setError(friendlyError(error))
    } finally { setModeBusy(false) }
  }

  /** `materials` opens the textbook panel instead of the mode's own popup once the mode is entered. */
  const selectMode = (mode: LessonModeSetPayload["mode"], materials = false) => {
    if (!modeReady || modeBusy) return
    if (phase === mode) {
      openMode(mode, materials)
      return
    }
    if (phase === "preparing") {
      void updateInstruction(mode, undefined, materials)
      return
    }
    if (phase !== "classroom" && phase !== "mirroring") return
    const change = { mode, expectedMode: phase, expectedShareId: share?.id ?? null,
      expectedAssistanceId: activeAssistance?.id ?? null }
    if (change.expectedShareId || change.expectedAssistanceId) setModeConfirm({ change, materials })
    else void updateInstruction(mode, change, materials)
  }
  // ---- Mockup lesson room: no mode buttons. Materials enter classroom mode, the mirroring button enters mirroring.
  const [roomConfirm, setRoomConfirm] = useState<{ kind: "mirroring" | "classroom"; resolve: (ok: boolean) => void } | null>(null)
  const askRoom = (kind: "mirroring" | "classroom") => new Promise<boolean>(resolve => setRoomConfirm({ kind, resolve }))
  const answerRoom = (ok: boolean) => { roomConfirm?.resolve(ok); setRoomConfirm(null) }
  const onlineStudents = snapshot?.participants.filter(member => member.online && member.user.role === "student" && member.user.id !== user.id && !privateView.hidden(member.user.id)).map(member => member.user) ?? []
  const startLesson = async () => {
    if (!modeReady || modeBusy || phase !== "preparing") return
    if (subjectSwitchSupported && !activeLesson.subject) { setSubjectPicker(true); return }
    setModeBusy(true)
    try { await command("lesson.start") } catch (error) { setError(friendlyError(error)) } finally { setModeBusy(false) }
  }
  /** Before a textbook, file or screen goes on stage: leave mirroring mode, asking first when the student's screen is in use. */
  const ensureClassroom = async () => {
    if (phase !== "mirroring") return phase === "classroom"
    if ((activeAssistance || share) && !(await askRoom("classroom"))) return false
    setModeBusy(true)
    try {
      const updated = await command("lesson.mode.set", { mode: "classroom", expectedMode: "mirroring", expectedShareId: share?.id ?? null, expectedAssistanceId: activeAssistance?.id ?? null })
      return updated.instruction?.phase === "classroom"
    } catch (error) { setError(friendlyError(error)); return false } finally { setModeBusy(false) }
  }
  const startMirroring = async () => {
    if (!modeReady || modeBusy || !started) return
    if (!onlineStudents.length) { live.showNotice(designContent.roomMirroringNoStudent); return }
    if (share && !(await askRoom("mirroring"))) return
    setModeBusy(true)
    try {
      if (phase !== "mirroring") {
        const updated = await command("lesson.mode.set", { mode: "mirroring", expectedMode: "classroom", expectedShareId: share?.id ?? null, expectedAssistanceId: null })
        if (updated.instruction?.phase !== "mirroring") return
      } else if (share) await live.stopShare(share)
      if (onlineStudents.length === 1) await command("assistance.request", { studentId: onlineStudents[0].id })
      else setShowMirroringStudents(true)
    } catch (error) { setError(friendlyError(error)) } finally { setModeBusy(false) }
  }
  const stopMirroring = () => {
    const session = activeAssistance ?? mirroredShare
    if (session) void command("assistance.stop", { sessionId: session.id }).catch(error => setError(friendlyError(error)))
  }
  const mirroringState: MirroringState = mirroredShare ? "active" : activeAssistance ? "pending" : "idle"
  const shareScreen = async () => {
    if (ownScreen && share) { void live.stopShare(share); return }
    if (await ensureClassroom()) setShareConfirm(true)
  }
  // The teacher names the lesson before the student arrives (classroom.schedule lessons have no subject yet).
  const firstSubjectAsked = useRef(false)
  useEffect(() => {
    if (firstSubjectAsked.current || !roomLayout || !isHost || !subjectSwitchSupported || !props.onFollow) return
    if (!live.appConnected || activeLesson.status !== "LIVE" || activeLesson.subject) return
    firstSubjectAsked.current = true
    setSubjectPicker(true)
  }, [roomLayout, isHost, subjectSwitchSupported, props.onFollow, live.appConnected, activeLesson.status, activeLesson.subject])
  // After something was shared, an empty stage is the closing greeting.
  const hadShare = useRef(false)
  if (share) hadShare.current = true
  const everConnected = useRef(false)
  if (live.connection === ConnectionState.Connected) everConnected.current = true
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  useEffect(() => { const close = (event: KeyboardEvent) => { if (event.key === "Escape") { changePanel(null); setShareConfirm(false); setEnd(false) } }; document.addEventListener("keydown", close); return () => document.removeEventListener("keydown", close) }, [changePanel])
  const participantControlsSupported = useFeature(FEATURE_IDS.MeetingParticipantControls)
  const snapshotParticipants = snapshot?.participants
  const participantControls = useMemo<ParticipantControlState | null>(() => participantControlsSupported && snapshotParticipants ? {
    viewerId: user.id, teacherId: activeLesson.teacher.id, lessonModes: phase !== undefined, compact: compactMeeting && !roomLayout,
    annotationAllowed: id => snapshotParticipants.find(entry => entry.user.id === id)?.annotationAllowed ?? true,
    online: id => Boolean(snapshotParticipants.find(entry => entry.user.id === id)?.online),
    command, setMic: live.setMic, setCam: live.setCam, onError: setError,
  } : null, [participantControlsSupported, snapshotParticipants, user.id, activeLesson.teacher.id, phase, compactMeeting, roomLayout, command, live.setMic, live.setCam, setError])
  // Students learn about annotation permission changes from the snapshot.
  const ownAnnotation = snapshotParticipants?.find(entry => entry.user.id === user.id)?.annotationAllowed
  const previousAnnotation = useRef(ownAnnotation)
  const { showNotice } = live
  notify.current = showNotice
  useEffect(() => {
    const previous = previousAnnotation.current
    previousAnnotation.current = ownAnnotation
    if (isHost || phase === undefined || previous === undefined || ownAnnotation === undefined || previous === ownAnnotation) return
    showNotice(ownAnnotation ? designContent.participantAnnotationAllowed : designContent.participantAnnotationRevoked)
  }, [ownAnnotation, isHost, phase, showNotice])
  // The owner's tab recording: the share picker ran in prejoin; writing starts once media is connected.
  const recording = useSyncExternalStore(subscribeRecording, recordingSnapshot)
  useEffect(() => { retainRecording(); return releaseRecording }, [])
  useEffect(() => {
    if (!room || !isHost) return
    const microphone = () => room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack
    const sync = () => setRecordingMicrophone(microphone())
    if (live.connection === ConnectionState.Connected) void startRecording(live.lessonId, microphone())
    room.on(RoomEvent.LocalTrackPublished, sync).on(RoomEvent.LocalTrackUnpublished, sync)
    return () => { room.off(RoomEvent.LocalTrackPublished, sync).off(RoomEvent.LocalTrackUnpublished, sync) }
  }, [room, isHost, live.connection, live.lessonId])
  useEffect(() => { const notice = takeRecordingNotice(); if (notice) showNotice(notice) }, [recording.notice, showNotice])
  useEffect(() => {
    if (!switchedNotice.current || !activeLesson.subject) return
    switchedNotice.current = false
    showNotice(fillSubject(designContent.meetingSubjectSwitched, activeLesson.subject.name))
  }, [activeLesson.subject, showNotice])
  useEffect(() => {
    if (!recording.active) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = "" }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [recording.active])
  const participants = useRoomParticipants(room)
  const speaking = useRemoteSpeaker(layout === "speaker" ? room : null, user.id)
  const featured = layout === "speaker" ? speaking || participants.find(person => person.identity === lesson.teacher.id) || room?.localParticipant : undefined
  const visibleParticipants = privateView.active ? participants.filter(person => !privateView.hidden(person.identity)) : participants
  const ordered = featured && visibleParticipants.includes(featured) ? [featured, ...visibleParticipants.filter(person => person !== featured)] : visibleParticipants
  const roster = [activeLesson.teacher, ...activeLesson.students]
  const timerStart = roomLayout && !started ? null : (instruction?.startedAt ?? activeLesson.startedAt)
  const startedAt = timerStart ? Date.parse(timerStart) : NaN
  const serverNow = live.serverClock ? live.serverClock.serverAt + Math.max(0, now - live.serverClock.receivedAt) : NaN
  const elapsed = Number.isFinite(startedAt) && Number.isFinite(serverNow) ? formatDuration((serverNow - startedAt) / 1000) : "00:00"
  const connectionText = live.connection === ConnectionState.Connected ? live.appConnected ? designContent.meetingConnected : "수업 상태 재연결 중" : live.connection === ConnectionState.Reconnecting || live.connection === ConnectionState.SignalReconnecting ? "재연결 중" : live.connection === ConnectionState.Disconnected ? "연결 끊김" : "연결 중"
  const captureControl = notesEnabled && <button className="share-save" disabled={!captureReady || captureBusy} onClick={() => void previewCapture()}>{designContent.notesCapture}</button>
  const shareLabel = share ? (share.type === "screen" ? `${roster.find(person => person.id === share.ownerId)?.name || "참여자"} 님의 화면 공유 중` : `${share.material?.name || "수업 자료"} 공유 중`) : undefined
  const stopCurrentShare = share && (isHost || share.ownerId === user.id) ? () => {
    if (mirroredShare) void command("assistance.stop", { sessionId: mirroredShare.id }).catch(error => setError(friendlyError(error)))
    else void live.stopShare(share)
  } : undefined
  const shareStatus = shareLabel ? { label: shareLabel, onStop: stopCurrentShare } : undefined
  return <main className={`meeting ${roomLayout ? `room ${isHost ? "room-teacher" : "room-student"}` : ""} ${panel || teacherRail ? "has-panel" : ""} ${teacherRail ? "has-teacher-rail" : ""}`} data-testid="meeting">
    {roomLayout ? <RoomTopBar lesson={activeLesson} host={isHost} subject={subjectName} elapsed={snapshot ? elapsed : undefined} recording={recording.active}
      connection={connectionText} connected={live.connection === ConnectionState.Connected && live.appConnected} unread={unreadCount} chatOpen={panel === "chat"} mic={mic} cam={cam}
      deviceToggle={{ setMic: value => void live.setMic(value), setCam: value => void live.setCam(value) }}
      shareStatus={shareStatus}
      onChat={() => changePanel(panel === "chat" ? null : "chat")} onSubject={subjectSwitchSupported && props.onFollow ? () => setSubjectPicker(true) : undefined}
      subjectDisabled={!live.appConnected || activeLesson.status !== "LIVE"} onEnd={() => setEnd(true)} onLeave={() => setEnd(true)} />
    : <header className="meeting-head"><div className="meeting-title-group"><span className="meeting-brand" aria-label={designContent.brandName}><BrandSymbol /></span><div><h1>{activeLesson.title}</h1><span className="meeting-subtitle">{meetingSubtitle}</span></div>{shareStatus && <div className="room-share-status share-status-bar is-dark"><Icon name="screen" size={13} /><span title={shareStatus.label}>{shareStatus.label}</span>{shareStatus.onStop && <button type="button" onClick={shareStatus.onStop}>공유 중지</button>}</div>}</div><div className="meeting-head-actions"><span className="call-connected" data-state={live.connection}><i />{connectionText}</span>{recording.active && <span className="recording-indicator" aria-label={designContent.recordingActive}><i /><span>{designContent.recordingActive}</span></span>}{phase !== "preparing" && <span className="meeting-timer"><Icon name="clock" size={16} />{elapsed}</span>}{!teacherRail && !share && !waiting && <button className="layout-toggle" onClick={() => { captureLayout(); setLayout(layout === "grid" ? "speaker" : "grid") }} aria-label={layout === "grid" ? "발표자 보기로 전환" : "바둑판 보기로 전환"}><Icon name={layout === "grid" ? "screen" : "users"} size={18} /><span>{layout === "grid" ? "발표자 보기" : "바둑판 보기"}</span></button>}</div></header>}
    {isHost && lessonModes && instruction && !roomLayout && <div className="meeting-lesson-modes" role="group" aria-label={designContent.meetingLessonModesLabel}>
      <button aria-pressed={activeMode === "classroom"} aria-haspopup="dialog" disabled={!modeReady || modeBusy} onClick={() => selectMode("classroom")}>{designContent.meetingLessonClassroom}</button>
      <button aria-pressed={activeMode === "mirroring"} aria-haspopup="dialog" disabled={!modeReady || modeBusy || !assistanceSupported} onClick={() => selectMode("mirroring")}>{designContent.meetingLessonMirroring}</button>
      {privateSupported && <button aria-pressed={privateView.active} aria-haspopup="dialog" disabled={!modeReady || privateBusy} onClick={() => { changePanel(null); setShowPrivateLesson(true) }}>{designContent.meetingLessonPrivate}</button>}
    </div>}
    {privateView.active && !waiting && <PrivateLessonStatus
      text={isHost ? designContent.meetingPrivateActiveTeacher.replace("{name}", privateStudent?.name || "학생") : designContent.meetingPrivateActiveStudent}
      onEnd={isHost && privateSupported ? endPrivateLesson : undefined} disabled={!modeReady || privateBusy} />}
    {!waiting && live.emoticon && <StudentEmoticon key={live.emoticon.sequence} kind={live.emoticon.kind} />}
    {live.notice && <div className="live-notice" role="status">{live.notice}</div>}
    {live.error && <div className="live-error" role="alert"><span>{live.error}</span><button aria-label="알림 닫기" onClick={() => setError("")}>닫기</button></div>}
    <ParticipantControlsContext.Provider value={participantControls}><div className="meeting-body"><div className="meeting-main">
      {/* The owner rail's stage guide shows a pending/preparing request and its cancel button itself. */}
      {/* While the student's screen is shared, the share bar alone carries the stop action; the guidance moves onto the stage. */}
      {!(isHost && roomLayout && !share) && !mirroredShare && <RemoteAssistanceStatus pointingReady={assistanceReady} snapshot={snapshot} userId={user.id} command={command} onError={setError} />}
      <section className={`stage ${share ? "is-sharing" : ""}`} aria-label="수업 화면">
        {waiting ? <PrivateLessonWaiting /> : share && snapshot ? <div className="stage-view" key={share.id}><SharedStage textbookLayout={textbookLayout} dockedParticipants={dockedTextbook || teacherRail} captureControl={captureControl} user={user} snapshot={snapshot} room={room} command={command} previews={live.previews} sendPreview={live.sendPreview} sendEmoticon={live.sendEmoticon} remotePointer={live.remotePointer} sendAssistancePointer={live.sendAssistancePointer} sendAssistanceInput={live.sendAssistanceInput} assistanceConnected={live.appConnected && live.connection === ConnectionState.Connected} onAssistanceReady={setAssistanceReady} serverOffset={live.serverOffset} outputDevice={outputDevice} onError={setError} frameRef={notesEnabled ? frame : undefined} onFrameReady={notesEnabled ? setFrameReady : undefined} /></div> : roomLayout ? (isHost && activeAssistance ? <TeacherStageGuide snapshot={snapshot} disabled command={command} onError={setError} onShare={() => {}} onPickStudent={() => {}} />
          : teacherRail ? <RoomStageGuide />
          : <RoomFaces lesson={activeLesson} user={user} snapshot={snapshot} room={room} footer={isHost
            ? !started && <RoomGreetBar lesson={activeLesson} snapshot={snapshot} subject={subjectName} disabled={!modeReady || modeBusy} onStart={() => void startLesson()}
              onSubject={subjectSwitchSupported && props.onFollow ? () => setSubjectPicker(true) : undefined} />
            : <p className="room-hint">{hadShare.current ? designContent.roomStudentBye : designContent.roomStudentGreet}</p>} />)
          : <ParticipantGallery participants={ordered} layout={layout} gridRef={gridRef} renderParticipant={participant => { const person = roster.find(item => item.id === participant.identity); const entry = snapshot?.participants.find(item => item.user.id === participant.identity); return <VideoTile key={participant.identity} person={person?.name || participant.name || "참여자"} participant={participant} teacher={participant.identity === activeLesson.teacher.id} self={participant.identity === user.id} hand={entry?.raised} /> }} />}
      </section>
    </div><button className="panel-backdrop" aria-hidden={!panel} tabIndex={panel ? 0 : -1} aria-label="패널 닫기" onClick={() => changePanel(null)} /><div ref={panelRef} id="meeting-side-panel" className={`meeting-panel-container ${dockedTextbook || teacherRail ? "textbook-dock" : ""} ${teacherRail ? "teacher-rail" : ""} ${teacherRail && (!panel || panel === "content") ? "room-materials" : ""}`} inert={!panel && !teacherRail} aria-hidden={!panel && !teacherRail}>
      {(dockedTextbook || teacherRail) && snapshot && <SharedParticipants snapshot={snapshot} user={user} room={room} docked rail={teacherRail} />}
      <SidePanel panel={teacherRail ? panel || "content" : panel || lastPanel} activePanel={teacherRail ? panel || "content" : panel}
        roomMode={roomLayout} ensureClassroom={ensureClassroom}
        captureStage={share?.type === "document" && !share.assistanceId && frameReady && frame.current ? () => frame.current!.capture() : undefined} onShareScreen={roomLayout && isHost ? () => void shareScreen() : undefined} screenSharing={ownScreen}
        textbookEnabled={roomLayout ? isHost && textbookSupported : textbookEnabled} textbookConnected={Boolean(modeReady)}
        onTextbookOpened={() => { if (window.matchMedia(overlayQuery).matches) changePanel(null) }}
        onSubject={isHost && subjectSwitchSupported && props.onFollow ? () => { changePanel(null); setSubjectPicker(true) } : undefined} setPanel={changePanel} user={user} lesson={activeLesson} room={room} snapshot={snapshot} command={command} onOutputChange={setOutputDevice} unreadChatCount={unreadCount} />
      {teacherRail && <MirroringButton state={mirroringState} disabled={!modeReady || modeBusy || !assistanceSupported} onStart={() => void startMirroring()} onStop={stopMirroring} />}</div></div>
    </ParticipantControlsContext.Provider>
    {notification && <ChatNotification message={notification} onOpen={() => changePanel("chat")} onDismiss={dismissNotification} />}
    {roomLayout ? isHost && started && !teacherRail && <footer className="room-actions" aria-label="수업 조작">
      <button className={panel === "content" ? "selected" : ""} aria-expanded={panel === "content"} aria-controls="meeting-side-panel" onClick={() => changePanel(panel === "content" ? null : "content")}><Icon name="folder" size={18} />{designContent.roomMaterials}</button>
      <MirroringButton state={mirroringState} disabled={!modeReady || modeBusy || !assistanceSupported} onStart={() => void startMirroring()} onStop={stopMirroring} />
    </footer>
    : <CallControls role={isHost ? "teacher" : "student"} raised={raised} setRaised={value => { void command("hand.set", { raised: value }).catch(e => setError(friendlyError(e))) }} panel={panel} setPanel={changePanel} mic={mic} cam={cam} setMic={value => void live.setMic(value)} setCam={value => void live.setCam(value)} participantCount={participants.length} screenSharing={ownScreen} showShare={phase === undefined && (canShare || ownScreen)} showMaterials={showMaterials && !teacherRail} onShareScreen={() => { if (ownScreen) void live.stopShare(share); else { changePanel(null); setShareConfirm(true) } }} onEnd={() => setEnd(true)} unreadChatCount={unreadCount} showChat={!waiting} />}
    {roomLayout && !everConnected.current && <RoomEntering host={isHost} teacher={activeLesson.teacher.name} />}
    <span className="sr-only" role="status">{captureNotice}</span>
    {notesEnabled && capture && <NoteDialog title={designContent.notesCapture} onClose={() => setCapture(undefined)} busy={captureBusy}>
      <NotePreview draft={capture.draft} label="저장할 수업 화면" />
      {isHost && <p>{privateView.active ? designContent.notesPrivateNotice : designContent.notesShareNotice}</p>}
      {(captureChanged || captureError) && <p role="alert">{captureChanged ? designContent.notesShareChanged : captureError}</p>}
      <div className="note-actions"><button className="primary" disabled={captureBusy || !!captureChanged || !live.appConnected} onClick={() => void saveCapture()}>{captureBusy ? "저장 중…" : "저장하기"}</button></div>
    </NoteDialog>}
    <RemoteAudioTracks room={room} muted={outputDevice === "muted"} hidden={privateView.hidden} onBlocked={() => setAudioUnlock(true)} />
    <AnimatedPresence show={end}><Confirm title={roomLayout ? (isHost ? designContent.roomEndTitle : designContent.roomLeaveTitle) : isHost ? "모두의 수업을 종료할까요?" : "수업에서 나갈까요?"} copy={roomLayout ? (isHost ? designContent.roomEndCopy : designContent.roomLeaveCopy) : isHost ? "참여 중인 모든 사람의 수업이 함께 종료됩니다." : "다른 참여자는 수업을 계속할 수 있어요."} cancel={() => setEnd(false)} confirm={() => { setEnd(false); void live.leave() }} confirmText={roomLayout && isHost ? designContent.roomEnd : isHost ? "모두 종료" : "수업 나가기"} /></AnimatedPresence>
    <AnimatedPresence show={roomConfirm !== null}><Confirm
      title={roomConfirm?.kind === "classroom" ? designContent.roomTextbookEndsMirroringTitle : designContent.roomMirroringEndsShareTitle}
      copy={roomConfirm?.kind === "classroom" ? designContent.roomTextbookEndsMirroring : designContent.roomMirroringEndsShare}
      cancel={() => answerRoom(false)} confirm={() => answerRoom(true)} confirmText={designContent.meetingLessonSwitchAction} /></AnimatedPresence>
    <AnimatedPresence show={modeConfirm !== null}><Confirm title={designContent.meetingLessonSwitchTitle} copy={designContent.meetingLessonSwitchCopy}
      cancel={() => setModeConfirm(null)} confirm={() => { if (modeConfirm) void updateInstruction(modeConfirm.change.mode, modeConfirm.change, modeConfirm.materials); setModeConfirm(null) }}
      confirmText={designContent.meetingLessonSwitchAction} /></AnimatedPresence>
    {subjectSwitchSupported && isHost && <SubjectSwitch lesson={activeLesson} open={subjectPicker} recording={recording.active} sharing={!!share || !!activeAssistance}
      onClose={() => setSubjectPicker(false)} onError={setError}
      onSwitched={next => {
        setSubjectPicker(false)
        // The first subject names this same lesson; only a change moves on to a new one.
        if (next.id === live.lessonId) { if (next.subject) showNotice(fillSubject(designContent.roomSubjectReady, next.subject.name)); return }
        showNotice(designContent.meetingSubjectSwitching); followLesson(next.id)
      }} />}
    <AnimatedPresence show={shareConfirm && canShare}><ScreenShareDialog cancel={() => setShareConfirm(false)} confirm={target => { setShareConfirm(false); void live.startScreen(target) }} /></AnimatedPresence>
    {showMirroringStudents && isHost && phase === "mirroring" && snapshot && <MirroringStudentDialog
      students={snapshot.participants.filter(member => member.online && member.user.role === "student" && member.user.id !== user.id && !privateView.hidden(member.user.id)).map(member => member.user)}
      connected={Boolean(modeReady)} blocked={activeAssistance ? designContent.meetingMirroringRequestInProgress : share ? designContent.remoteAssistStopShareFirst : undefined}
      onClose={() => setShowMirroringStudents(false)} onRequest={async studentId => { await command("assistance.request", { studentId }) }} />}
    {showPrivateLesson && isHost && privateSupported && snapshot && <PrivateLessonDialog
      students={snapshot.participants.filter(member => member.online && member.user.role === "student" && member.user.id !== user.id).map(member => member.user)}
      currentStudentId={privateView.studentId} connected={Boolean(modeReady)} endsShare={privateEndsShare}
      onClose={() => setShowPrivateLesson(false)} onSet={setPrivateLesson} />}
    <AnimatedPresence show={privateEndConfirm}><Confirm title={designContent.meetingPrivateEnd} copy={designContent.meetingPrivateShareNotice}
      cancel={() => setPrivateEndConfirm(false)} confirm={() => { setPrivateEndConfirm(false); void setPrivateLesson(null).catch(error => setError(friendlyError(error))) }}
      confirmText={designContent.meetingPrivateEnd} /></AnimatedPresence>
  </main>
}
function RemoteAudioTracks({ room, muted, hidden, onBlocked }: { room: Room | null; muted: boolean; hidden: (identity: string) => boolean; onBlocked: () => void }) {
  const tracks = useRemoteAudioTracks(room)
  // meeting.private-lesson: the server unsubscribes waiting students; this also covers the moment before it does.
  const hiddenTracks = new Set(room ? [...room.remoteParticipants.values()].filter(person => hidden(person.identity))
    .flatMap(person => [...person.audioTrackPublications.values()].map(publication => publication.trackSid)) : [])
  return <div hidden aria-hidden="true">{tracks.filter(track => !track.sid || !hiddenTracks.has(track.sid)).map(track => <RemoteAudio key={track.sid} track={track} muted={muted} onBlocked={onBlocked} />)}</div>
}
function RemoteAudio({ track, muted, onBlocked }: { track: AudioTrack; muted: boolean; onBlocked: () => void }) {
  const audio = useRef<HTMLAudioElement>(null)
  const blocked = useRef(onBlocked); blocked.current = onBlocked
  useEffect(() => { const element = audio.current; if (!element) return; track.attach(element); void element.play().catch(() => blocked.current()); return () => { track.detach(element) } }, [track])
  return <audio ref={audio} autoPlay muted={muted} data-testid="remote-audio" />
}
