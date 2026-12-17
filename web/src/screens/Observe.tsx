import { useCallback, useEffect, useRef, useState } from "react"
import type { NavigateFunction } from "react-router-dom"
import { ConnectionState, type AudioTrack, type Room } from "livekit-client"
import { designContent } from "../generated/design-content"
import type { ObservationLesson } from "../generated/contracts"
import { call, colorFor, type User } from "../lib/api"
import { APP_VERSION_LABEL } from "../lib/appVersion"
import { formatDuration, friendlyError, type Command } from "../lib/meeting"
import { useAudioPlaybackBlocked, useRemoteAudioTracks, useRoomParticipants } from "../lib/livekitMedia"
import { observerFeature, useObservation, type ObservationEnd } from "../lib/observer"
import { useFeature } from "../lib/useFeature"
import { getCapabilityState } from "../lib/features"
import type { Route } from "../routes"
import { Status } from "../app/Status"
import { Avatar, Icon } from "../components/ui"
import { BrandLogo, BrandSymbol } from "../components/BrandSymbol"
import { ParticipantGallery } from "../components/meeting/ParticipantGallery"
import { PrivateLessonStatus } from "../components/meeting/PrivateLesson"
import { SharedStage } from "../components/meeting/SharedStage"
import { VideoTile } from "../components/meeting/VideoTile"
import "../components/meeting/live-meeting.css"
import "./observe.css"

const roleLabel = (user: User) => user.role === "admin" ? designContent.observerRoleAdmin : designContent.observerRoleParent
const time = (value: string) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value))

/** meeting.observer: the whole app for admin and parent accounts — the observation list and the read-only lesson. */
export function ObserverApp({ user, route, navigate, onLogout }: { user: User; route: Route; navigate: NavigateFunction; onLogout: () => void }) {
  const enabled = useFeature(observerFeature)
  const capabilities = getCapabilityState()
  const [notice, setNotice] = useState("")
  const watching = route.page === "screen" && route.screen === "observe" && route.lessonId
  useEffect(() => {
    // Any other address (lesson pages, notes, joins) belongs to members; observers return to their list.
    if (!watching && (route.page !== "screen" || route.screen !== "home")) navigate("/", { replace: true })
  }, [watching, route.page, route.screen, navigate])
  const ended = useCallback((reason: ObservationEnd, message?: string) => {
    setNotice(reason === "left" ? "" : reason === "ended" || reason === "cancelled" ? designContent.observerEnded : message || "참관 연결이 끊어졌어요.")
    navigate("/", { replace: true })
  }, [navigate])
  if (!enabled) return capabilities.status === "loading" || capabilities.status === "idle" ? <Status /> : <Status error={designContent.observerUnavailable} />
  if (watching) return <ObserverMeeting key={route.lessonId} lessonId={route.lessonId!} user={user} onEnded={ended} />
  return <div className="app app-home observer-app">
    <header className="topbar topbar-home observer-topbar">
      <span className="brand"><BrandLogo size={36} /><span className="brand-product">{designContent.brandProduct}</span></span>
      <div className="observer-account">
        <Avatar name={user.name} color={colorFor(user.id)} small />
        <span><strong>{user.name}</strong><small>{roleLabel(user)}</small></span>
        <button className="secondary" onClick={onLogout}>로그아웃</button>
      </div>
    </header>
    <ObserverHome user={user} notice={notice} onWatch={lesson => { setNotice(""); navigate(`/lessons/${lesson.id}/observe`) }} />
  </div>
}

export function ObserverHome({ user, notice, onWatch }: { user: User; notice?: string; onWatch: (lesson: ObservationLesson["lesson"]) => void }) {
  const [items, setItems] = useState<ObservationLesson[] | null>(null)
  const [error, setError] = useState("")
  const load = useCallback(async (signal?: AbortSignal) => {
    try { const next = await call("listObservations", { signal }); if (!signal?.aborted) { setItems(next); setError("") } }
    catch (reason) { if (!signal?.aborted) setError(friendlyError(reason)) }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    // Observers are not lesson members, so no lessons:changed event reaches them; refresh on a timer.
    const timer = window.setInterval(() => void load(controller.signal), 15_000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [load])
  if (!items) return error ? <Status error={error} retry={() => void load()} /> : <Status />
  const live = items.filter(item => item.lesson.status === "LIVE")
  const scheduled = items.filter(item => item.lesson.status === "SCHEDULED")
  const parent = user.role === "parent"
  const section = (title: string, list: ObservationLesson[], empty: string) => <section className="observer-section" aria-label={title}>
    <h2>{title}<span>{list.length}</span></h2>
    {list.length ? <ul className="observer-list">{list.map(({ lesson, children }) => {
      const isLive = lesson.status === "LIVE"
      return <li key={lesson.id} className={`observer-card ${isLive ? "is-live" : ""}`}>
        <div className="observer-card-copy">
          <span className={`observer-state ${isLive ? "live" : ""}`}><i />{isLive ? designContent.observerLiveSection : time(lesson.startsAt)}</span>
          <strong>{lesson.title}</strong>
          <small>{[lesson.subject?.name, `${lesson.teacher.name} 선생님`, isLive && lesson.startedAt ? `${time(lesson.startedAt)} 시작` : undefined].filter(Boolean).join(" · ")}</small>
          {parent && children.length > 0 && <small className="observer-children">{designContent.observerChildren.replace("{names}", children.map(child => child.name).join(", "))}</small>}
        </div>
        {isLive
          ? <button className="primary observer-watch" onClick={() => onWatch(lesson)}><Icon name="video" size={18} />{designContent.observerWatch}</button>
          : <span className="observer-not-started">{designContent.observerNotStarted}</span>}
      </li>
    })}</ul> : <p className="observer-empty">{empty}</p>}
  </section>
  return <main className="observer-home">
    <header className="observer-heading">
      <p className="dashboard-greeting">{user.name} {roleLabel(user)}</p>
      <h1>{designContent.observerHomeTitle}</h1>
      <p>{parent ? designContent.observerHomeParentCopy : designContent.observerHomeAdminCopy}</p>
    </header>
    {notice && <p className="observer-notice" role="status">{notice}</p>}
    {error && <p className="observer-notice is-error" role="alert">{error}</p>}
    {parent && !items.length ? <p className="observer-empty">{designContent.observerNoChildren}</p> : <>
      {section(designContent.observerLiveSection, live, designContent.observerEmptyLive)}
      {section(designContent.observerScheduledSection, scheduled, designContent.observerEmptyScheduled)}
    </>}
    <p className="app-version">{APP_VERSION_LABEL}</p>
  </main>
}

const readOnly: Command = () => Promise.reject(new Error(designContent.observerChatReadOnly))

/** The read-only lesson: video, shares, strokes and chat. No device, share, hand or annotation control. */
export function ObserverMeeting({ lessonId, user, onEnded }: { lessonId: string; user: User; onEnded: (reason: ObservationEnd, message?: string) => void }) {
  const live = useObservation({ lessonId, user, onEnded })
  const { room, snapshot } = live
  const [panel, setPanel] = useState<"people" | "chat" | null>(null)
  const [muted, setMuted] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer) }, [])
  const audioBlocked = useAudioPlaybackBlocked(room)
  useEffect(() => {
    if (!room || !audioBlocked) return
    const unlock = () => { void room.startAudio().catch(() => {}) }
    window.addEventListener("pointerdown", unlock, true)
    return () => window.removeEventListener("pointerdown", unlock, true)
  }, [room, audioBlocked])
  // Observers are hidden, so LiveKit lists only the lesson's members here.
  const participants = useRoomParticipants(room).filter(person => person !== room?.localParticipant)
  const lesson = snapshot?.lesson
  const share = snapshot?.share
  const roster = lesson ? [lesson.teacher, ...lesson.students] : []
  const privateLesson = snapshot?.privateLesson
  const privateStudent = privateLesson?.studentId ? roster.find(person => person.id === privateLesson.studentId) : undefined
  const startedAt = snapshot?.instruction?.startedAt ?? lesson?.startedAt
  const elapsed = startedAt ? formatDuration((now + live.serverOffset - Date.parse(startedAt)) / 1000) : undefined
  const connectionText = live.connection === ConnectionState.Connected ? live.appConnected ? designContent.meetingConnected : "수업 상태 재연결 중" : live.connection === ConnectionState.Reconnecting || live.connection === ConnectionState.SignalReconnecting ? "재연결 중" : "연결 중"
  const online = snapshot?.participants.filter(entry => entry.online) ?? []
  const messagesEnd = useRef<HTMLDivElement>(null)
  useEffect(() => { messagesEnd.current?.scrollIntoView({ block: "end" }) }, [snapshot?.messages.length, panel])
  const leave = () => { if (leaving) return; setLeaving(true); live.leave() }
  return <main className={`meeting observer-meeting ${panel ? "has-panel" : ""}`} data-testid="observer-meeting">
    <header className="meeting-head"><div className="meeting-title-group"><span className="meeting-brand" aria-label={designContent.brandName}><BrandSymbol /></span><div><h1>{lesson?.title ?? "수업"}</h1><span className="meeting-subtitle">{lesson ? [lesson.subject?.name, `${lesson.teacher.name} 선생님`].filter(Boolean).join(" · ") : ""}</span></div></div>
      <div className="meeting-head-actions"><span className="observer-badge"><Icon name="user" size={15} />{designContent.observerBadge}</span><span className="call-connected" data-state={live.connection}><i />{connectionText}</span>{elapsed && <span className="meeting-timer"><Icon name="clock" size={16} />{elapsed}</span>}</div></header>
    {privateLesson && <PrivateLessonStatus text={designContent.meetingPrivateActiveTeacher.replace("{name}", privateStudent?.name || "학생")} />}
    {live.error && <div className="live-error" role="alert"><span>{live.error}</span><button aria-label="알림 닫기" onClick={() => live.setError("")}>닫기</button></div>}
    <div className="meeting-body"><div className="meeting-main">
      {share && <div className="share-status-bar"><Icon name="screen" size={17} /><span>{share.type === "screen" ? `${roster.find(person => person.id === share.ownerId)?.name || "참여자"} 님의 화면 공유 중` : `${share.material?.name || "수업 자료"} 공유 중`}</span></div>}
      <section className={`stage ${share ? "is-sharing" : ""}`} aria-label="수업 화면">
        {share && snapshot ? <div className="stage-view" key={share.id}><SharedStage user={user} snapshot={snapshot} room={room} command={readOnly} previews={live.previews} sendPreview={() => {}} serverOffset={live.serverOffset} outputDevice={muted ? "muted" : "default"} onError={live.setError} /></div>
          : participants.length ? <ParticipantGallery participants={participants} layout="grid" renderParticipant={participant => {
            const person = roster.find(item => item.id === participant.identity)
            const entry = snapshot?.participants.find(item => item.user.id === participant.identity)
            return <VideoTile key={participant.identity} person={person?.name || participant.name || "참여자"} participant={participant} teacher={participant.identity === lesson?.teacher.id} hand={entry?.raised} />
          }} />
          : <div className="observer-waiting" role="status"><Icon name="video" size={28} /><p>{designContent.observerWaitingVideo}</p></div>}
      </section>
    </div>
    <button className="panel-backdrop" aria-hidden={!panel} tabIndex={panel ? 0 : -1} aria-label="패널 닫기" onClick={() => setPanel(null)} />
    <div id="meeting-side-panel" className="meeting-panel-container" inert={!panel} aria-hidden={!panel}>
      {panel && <aside className="side-panel">
        <header><div><h2>{panel === "people" ? designContent.meetingPeoplePanel : designContent.meetingChatPanel}</h2>{panel === "people" && <span>{online.length}명 입장</span>}</div><button onClick={() => setPanel(null)} aria-label="패널 닫기"><Icon name="close" /></button></header>
        <div className="panel-view">
          {panel === "people" && <div className="panel-body">{online.map(entry => <div className="person-row" key={entry.user.id}>
            <Avatar name={entry.user.name} color={colorFor(entry.user.id)} small />
            <div><strong>{entry.user.name}</strong><span>{entry.user.id === lesson?.teacher.id ? "선생님" : "학생"}{privateLesson?.studentId === entry.user.id ? " · 1:1 수업 중" : ""}</span></div>
            {entry.raised && <span className="raised" aria-label="손들기"><Icon name="hand" size={16} /></span>}
          </div>)}</div>}
          {panel === "chat" && <div className="panel-body chat-body"><div className="chat-notice">{designContent.observerChatReadOnly}</div><div className="messages" aria-live="polite">
            {(snapshot?.messages ?? []).map(message => <div className="message" key={message.id}><Avatar name={message.userName} color={colorFor(message.userId)} small /><div><span><strong>{message.userName}</strong><small>{new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(message.createdAt))}</small></span><p>{message.text}</p></div></div>)}
            <div ref={messagesEnd} /></div></div>}
        </div>
      </aside>}
    </div></div>
    <footer className="call-controls observer-controls" aria-label="참관 조작">
      <div className="control-group meeting-tools">
        <button className={muted ? "off" : ""} onClick={() => setMuted(!muted)} aria-pressed={!muted} aria-label={muted ? designContent.observerSoundOn : designContent.observerSoundOff}>
          <span className="control-icon"><Icon name="speaker" size={22} /></span><small>{muted ? designContent.observerSoundOn : designContent.observerSoundOff}</small>
        </button>
        <button className={panel === "people" ? "selected" : ""} onClick={() => setPanel(panel === "people" ? null : "people")} aria-expanded={panel === "people"} aria-controls="meeting-side-panel" aria-label={`${designContent.meetingPeopleControl} ${online.length}명`}>
          <span className="control-icon"><Icon name="users" size={22} /><span className="control-count">{online.length}</span></span><small>{designContent.meetingPeopleControl}</small>
        </button>
        <button className={panel === "chat" ? "selected" : ""} onClick={() => setPanel(panel === "chat" ? null : "chat")} aria-expanded={panel === "chat"} aria-controls="meeting-side-panel">
          <span className="control-icon"><Icon name="chat" size={22} /></span><small>채팅</small>
        </button>
      </div>
      <button className="hangup" onClick={leave} disabled={leaving} aria-label={designContent.observerLeave}><Icon name="phone" size={23} /><small>{designContent.observerLeave}</small></button>
    </footer>
    <ObserverAudio room={room} muted={muted} />
  </main>
}

function ObserverAudio({ room, muted }: { room: Room | null; muted: boolean }) {
  const tracks = useRemoteAudioTracks(room)
  return <div hidden aria-hidden="true">{tracks.map(track => <RemoteAudio key={track.sid} track={track} muted={muted} />)}</div>
}
function RemoteAudio({ track, muted }: { track: AudioTrack; muted: boolean }) {
  const audio = useRef<HTMLAudioElement>(null)
  useEffect(() => { const element = audio.current; if (!element) return; track.attach(element); void element.play().catch(() => {}); return () => { track.detach(element) } }, [track])
  return <audio ref={audio} autoPlay muted={muted} data-testid="remote-audio" />
}
