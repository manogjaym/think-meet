import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref, type ReactNode, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react"
import { Track, type Room, type VideoTrack } from "livekit-client"
import type { PDFDocumentProxy } from "pdfjs-dist"
import { loadMaterialPdf } from "./pdfDocument"
import type { User } from "../../lib/api"
import { formatDuration, friendlyError, materialContentUrl, type Command, type MeetingSnapshot, type Point, type PreviewStroke, type Stroke } from "../../lib/meeting"
import type { AnnotationEmoticon } from "../../generated/contracts"
import { EmoticonPicker } from "./Emoticons"
import { Confirm, Icon } from "../ui"
import { AnimatedPresence } from "../AnimatedPresence"
import { VideoTile } from "./VideoTile"
import { ParticipantPagination, useParticipantArea, useParticipantPagination } from "./ParticipantPagination"
import { useParticipantControlState } from "./ParticipantControls"
import designLayout from "../../generated/design-layout.json"
import { designContent } from "../../generated/design-content"
import { useFeature } from "../../lib/useFeature"
import { activeAssistance, assistancePoint, geometryMatchesVideo, matchesAssistancePointer, remoteControlPoint, remoteControlState, REMOTE_CONTROL_HEARTBEAT_MS, REMOTE_CONTROL_INTERVAL_MS, REMOTE_POINTER_TTL_MS, type RemoteControlAction, type RemotePointer } from "../../lib/remoteAssistance"
import { useParticipantTrack, useRoomParticipants } from "../../lib/livekitMedia"

import { captureSharedFrame } from "./captureSharedFrame"
import { FEATURE_IDS } from "../../generated/feature-policy"
import { privateLessonView } from "../../lib/privateLesson"
import { isObserverRole } from "../../lib/observer"

export type SharedFrame = { capture: () => Promise<Blob> }

const colors = ["#1f2937", "#ef6461", "#f2b84b", "#4f9d76", "#4386d8", "#8b6bc1"]
const pathFor = (points: Point[]) => points.map((point, index) => `${index ? "L" : "M"}${point.x * 1000},${point.y * 1000}`).join(" ")
type Props = { user: User; snapshot: MeetingSnapshot; room: Room | null; command: Command; previews: Record<string, PreviewStroke>; sendEmoticon?: (event: AnnotationEmoticon) => void; sendPreview: (stroke: PreviewStroke) => void; remotePointer?: RemotePointer | null; sendAssistancePointer?: (x: number, y: number) => void; sendAssistanceInput?: (action: RemoteControlAction, point?: Point, time?: number) => void; assistanceConnected?: boolean; onAssistanceReady?: (ready: boolean) => void; serverOffset: number; outputDevice: string; onError: (message: string) => void; frameRef?: Ref<SharedFrame>; onFrameReady?: (ready: boolean) => void; textbookLayout?: boolean; dockedParticipants?: boolean; captureControl?: ReactNode }
export function SharedStage({ user, snapshot, room, command, previews, sendPreview, sendEmoticon, remotePointer, sendAssistancePointer, sendAssistanceInput, assistanceConnected = false, onAssistanceReady, serverOffset, outputDevice, onError, frameRef, onFrameReady, textbookLayout = false, dockedParticipants = false, captureControl }: Props) {
  const share = snapshot.share!
  const [tool, setTool] = useState<"pointer" | "control" | "pen" | "highlighter" | "eraser">("pen")
  const [annotating, setAnnotating] = useState(false)
  const [color, setColor] = useState(colors[1])
  // Phones fold the palette into one current-colour button; the list opens above it.
  const [colorsOpen, setColorsOpen] = useState(false)
  const colorsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!colorsOpen) return
    const close = (event: Event) => { if (!(event instanceof KeyboardEvent) || event.key === "Escape") setColorsOpen(false) }
    const outside = (event: PointerEvent) => { if (!colorsRef.current?.contains(event.target as Node)) setColorsOpen(false) }
    document.addEventListener("pointerdown", outside)
    document.addEventListener("keydown", close)
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", close) }
  }, [colorsOpen])
  const [zoom, setZoom] = useState(1)
  const [pages, setPages] = useState(share.material?.pages || 1)
  const [natural, setNatural] = useState({ w: 1280, h: 720 })
  const [screenDimensions, setScreenDimensions] = useState({ w: 0, h: 0 })
  const [settledGeometryKey, setSettledGeometryKey] = useState("")
  const assistanceEnabled = useFeature(FEATURE_IDS.MeetingRemoteAssistance)
  const remoteAnnotationEnabled = useFeature(FEATURE_IDS.MeetingRemoteAnnotation)
  const [available, setAvailable] = useState({ w: 800, h: 500 })
  const [loading, setLoading] = useState(false)
  const [renderedPage, setRenderedPage] = useState<number>()
  const [videoReady, setVideoReady] = useState(false)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false)
  const [position, setPosition] = useState(share.position || 0)
  const [duration, setDuration] = useState(share.material?.duration || 0)
  const [draft, setDraft] = useState<PreviewStroke | null>(null)
  const [clearConfirm, setClearConfirm] = useState(false)
  const [controlPending, setControlPending] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const surfaceRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const pdf = useRef<PDFDocumentProxy | null>(null)
  const drawing = useRef<PreviewStroke | null>(null)
  const previewAt = useRef(0)
  const erasePending = useRef(new Set<string>())
  const pointing = useRef<{ pointerId: number; point: Point | null } | null>(null)
  const pointingTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const pointerSender = useRef(sendAssistancePointer)
  pointerSender.current = sendAssistancePointer
  // meeting.remote-control: the teacher's gesture in progress (0~1 point, start time and last send).
  const controlling = useRef<{ pointerId: number; point: Point; sent: Point; startedAt: number; sentAt: number } | null>(null)
  const controlTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const inputSender = useRef(sendAssistanceInput)
  inputSender.current = sendAssistanceInput
  const finishControl = useCallback((action: "up" | "cancel") => {
    const current = controlling.current
    clearInterval(controlTimer.current); controlTimer.current = undefined
    controlling.current = null
    if (current) inputSender.current?.(action, action === "up" ? current.point : undefined, action === "up" ? Date.now() - current.startedAt : undefined)
  }, [])
  const stopPointing = useCallback(() => {
    clearInterval(pointingTimer.current)
    pointingTimer.current = undefined
    pointing.current = null
  }, [])
  const strokes = snapshot.strokes.filter(stroke => stroke.shareId === share.id && stroke.page === share.page && !stroke.deleted)
  const canControl = snapshot.lesson.teacher.id === user.id
  // meeting.observer: observers only watch; they get no annotation, page or playback control.
  const observer = isObserverRole(user.role)
  // Missing value means an older server, which allows everyone to annotate.
  const canAnnotate = !observer && (canControl || (snapshot.participants.find(entry => entry.user.id === user.id)?.annotationAllowed ?? true))
  useEffect(() => { if (!canAnnotate) { setAnnotating(false); drawing.current = null; setDraft(null) } }, [canAnnotate])
  const assistance = activeAssistance(snapshot)
  const remoteActive = Boolean(assistance)
  // Classroom and mirroring modes keep annotation on; legacy rooms still start and stop it explicitly.
  const alwaysAnnotate = snapshot.instruction?.phase === "classroom" || snapshot.instruction?.phase === "mirroring"
  // Students in lesson modes still need the teacher's annotation permission; the owner always has it.
  const annotationOn = (annotating || alwaysAnnotate) && canAnnotate
  const geometryKey = assistance ? `${assistance.id}:${assistance.geometry?.version}` : ""
  const canPoint = Boolean(assistanceEnabled && canControl && assistanceConnected && sendAssistancePointer && assistance && settledGeometryKey === geometryKey && geometryMatchesVideo(assistance.geometry, screenDimensions.w, screenDimensions.h))
  // The server marks sessions whose student app draws strokes over its own screen (Android only, never iOS).
  const remoteDraw = Boolean(remoteAnnotationEnabled && canControl && assistance?.annotation)
  const controlEnabled = useFeature(FEATURE_IDS.MeetingRemoteControl)
  const control = canControl && controlEnabled ? remoteControlState(assistance) : null
  const controlTool = tool === "control" && control === "active"
  // Mirroring without annotation, or with the pointer tool, keeps the press-and-drag pointer.
  const remotePointing = remoteActive && !controlTool && (!remoteDraw || tool === "pointer" || tool === "control")
  const drawOn = remoteActive ? remoteDraw && tool !== "pointer" && tool !== "control" && canPoint : annotationOn
  useEffect(() => {
    stopPointing()
    window.addEventListener("blur", stopPointing)
    document.addEventListener("visibilitychange", stopPointing)
    return () => {
      stopPointing()
      window.removeEventListener("blur", stopPointing)
      document.removeEventListener("visibilitychange", stopPointing)
    }
  }, [canPoint, geometryKey, stopPointing])
  const scale = Math.min(available.w / natural.w, available.h / natural.h) * (share.type === "document" ? zoom : 1)
  const width = Math.max(1, natural.w * scale), height = Math.max(1, natural.h * scale)
  const participants = useRoomParticipants(room)
  const owner = share.type === "screen" ? participants.find(person => person.identity === share.ownerId) : undefined
  const screenTrack = useParticipantTrack(owner, Track.Source.ScreenShare).track as VideoTrack | undefined
  const frameReady = !share.assistanceId && (share.type === "document" ? renderedPage === share.page : videoReady && (share.type !== "screen" || !!screenTrack))
  useImperativeHandle(frameRef, () => ({ capture() {
    const source = share.type === "document" ? canvasRef.current : videoRef.current
    if (!frameReady || !source || source instanceof HTMLVideoElement && (source.readyState < 2 || source.seeking)) throw new Error("공유 화면을 불러오는 중이에요.")
    return captureSharedFrame(source, strokes, width)
  } }), [frameReady, share.type, strokes, width])
  useEffect(() => {
    onFrameReady?.(frameReady)
    return () => onFrameReady?.(false)
  }, [frameReady, onFrameReady])
  const execute = async (type: string, payload?: Record<string, unknown>) => {
    setControlPending(true)
    try { await command(type, payload) } catch(e) { onError(friendlyError(e)) } finally { setControlPending(false) }
  }
  const measureVideo = (video: HTMLVideoElement) => {
    if (share.type !== "screen" || !video.videoWidth || !video.videoHeight) return
    setScreenDimensions({ w: video.videoWidth, h: video.videoHeight })
    setNatural({ w: video.videoWidth, h: video.videoHeight })
  }
  useEffect(() => {
    setDraft(null); drawing.current = null
    // A mirroring session starts with the pointer; ordinary shares never offer it.
    setTool(current => remoteActive ? "pointer" : current === "pointer" ? "pen" : current)
    if (remoteActive) setAnnotating(false)
  }, [remoteActive])
  // Allowing control selects the control tool; when control ends the teacher falls back to the pointer.
  useEffect(() => {
    if (control === "active") setTool("control")
    else { finishControl("cancel"); setTool(current => current === "control" ? "pointer" : current) }
  }, [control, finishControl])
  useEffect(() => () => finishControl("cancel"), [finishControl])
  useEffect(() => {
    setSettledGeometryKey("")
    if (!assistance) return
    // Same-aspect rotations need a grace period too; dimensions alone cannot identify their frame.
    const timer = window.setTimeout(() => setSettledGeometryKey(geometryKey), 500)
    return () => window.clearTimeout(timer)
  }, [geometryKey])
  useEffect(() => {
    onAssistanceReady?.(canPoint)
    return () => onAssistanceReady?.(false)
  }, [canPoint, onAssistanceReady])
  useEffect(() => {
    const element = contentRef.current
    if (!element) return
    const resize = () => { const style = getComputedStyle(element); setAvailable({ w: Math.max(100, element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)), h: Math.max(100, element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) }) }
    resize(); const observer = new ResizeObserver(resize); observer.observe(element); return () => observer.disconnect()
  }, [])
  useEffect(() => { setDraft(null); drawing.current = null; setZoom(1); setAutoplayBlocked(false); setScreenDimensions({ w: 0, h: 0 }) }, [share.id])
  useEffect(() => {
    if (share.type !== "screen") return
    const video = videoRef.current
    if (!video || !screenTrack) return
    setVideoReady(false)
    if ("setPlayoutDelay" in screenTrack && typeof screenTrack.setPlayoutDelay === "function") screenTrack.setPlayoutDelay(0)
    screenTrack.attach(video)
    measureVideo(video)
    return () => { screenTrack.detach(video) }
  }, [share.type, screenTrack])
  useEffect(() => {
    if (share.type !== "document" || !share.materialId) return
    let cancelled = false
    setLoading(true)
    const task = loadMaterialPdf(share.materialId, snapshot.lessonId)
    void task.promise.then(document => { if (cancelled) return; pdf.current = document; setPages(document.numPages); setLoading(false) }).catch(e => { if (!cancelled) { setLoading(false); onError(`PDF를 열지 못했어요. ${friendlyError(e)}`) } })
    return () => { cancelled = true; pdf.current = null; void task.destroy() }
  }, [share.id, share.materialId, share.type, snapshot.lessonId, onError])
  useEffect(() => {
    const document = pdf.current
    const canvas = canvasRef.current
    if (!document || !canvas || loading) return
    let cancelled = false
    let cancelRender: (() => void) | undefined
    setRenderedPage(undefined)
    void document.getPage(Math.max(1, Math.min(document.numPages, share.page))).then(page => {
      if (cancelled) return
      const original = page.getViewport({ scale: 1 })
      setNatural(current => current.w === original.width && current.h === original.height ? current : { w: original.width, h: original.height })
      const pageScale = Math.min(available.w / original.width, available.h / original.height) * zoom
      const viewport = page.getViewport({ scale: pageScale * Math.min(window.devicePixelRatio || 1, 2) })
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const render = page.render({ canvas, viewport })
      cancelRender = () => render.cancel()
      return render.promise.then(() => { if (!cancelled) setRenderedPage(share.page) })
    }).catch(e => { if (!cancelled && !(e instanceof Error && e.name === "RenderingCancelledException")) onError(friendlyError(e)) })
    return () => { cancelled = true; cancelRender?.() }
  }, [share.page, share.id, loading, available.w, available.h, zoom, onError])

  const syncVideo = useCallback(() => {
    const video = videoRef.current
    if (!video || share.type !== "media" || !video.readyState) return
    const elapsed = share.playing ? Math.max(0, (Date.now() + serverOffset - Date.parse(share.updatedAt)) / 1000) : 0
    const expected = Math.max(0, Math.min(Number.isFinite(video.duration) ? video.duration : Infinity, share.position + elapsed))
    if (Math.abs(video.currentTime - expected) > .65) video.currentTime = expected
    if (share.playing && expected < video.duration) { if (video.paused) void video.play().then(() => setAutoplayBlocked(false)).catch(() => setAutoplayBlocked(true)) }
    else if (!video.paused) video.pause()
  }, [share.type, share.playing, share.position, share.updatedAt, serverOffset])
  useEffect(() => { syncVideo(); const interval = window.setInterval(syncVideo, 800); return () => window.clearInterval(interval) }, [syncVideo])
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = share.type === "screen" || outputDevice === "muted"
    if (share.type === "media" && outputDevice !== "muted" && "setSinkId" in video) void video.setSinkId(outputDevice || "default").catch(e => onError(friendlyError(e)))
  }, [share.type, outputDevice, onError])

  const pointAt = (event: ReactPointerEvent<SVGSVGElement>): Point => {
    const rect = svgRef.current!.getBoundingClientRect()
    return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) }
  }
  const eraseAt = (point: Point) => {
    const ids = strokes.filter(stroke => (canControl || stroke.authorId === user.id) && !erasePending.current.has(stroke.id) && stroke.points.some(p => Math.hypot(p.x - point.x, (p.y - point.y) * height / width) < .02)).map(stroke => stroke.id)
    if (!ids.length) return
    ids.forEach(id => erasePending.current.add(id))
    void command("stroke.erase", { ids }).catch(e => onError(friendlyError(e))).finally(() => ids.forEach(id => erasePending.current.delete(id)))
  }
  const begin = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (controlTool) {
      if (!canPoint || event.button !== 0 || controlling.current) return
      event.preventDefault()
      const point = remoteControlPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
      if (!point) return
      event.currentTarget.setPointerCapture(event.pointerId)
      const now = Date.now()
      controlling.current = { pointerId: event.pointerId, point, sent: point, startedAt: now, sentAt: now }
      inputSender.current?.("down", point, 0)
      // Sends the latest position a move was throttled away from, and keeps a held, stationary finger alive
      // (the device lifts it after 1s of silence).
      controlTimer.current = setInterval(() => {
        const current = controlling.current
        if (!current || Date.now() - current.sentAt < (current.point !== current.sent ? REMOTE_CONTROL_INTERVAL_MS : REMOTE_CONTROL_HEARTBEAT_MS)) return
        current.sentAt = Date.now(); current.sent = current.point
        inputSender.current?.("move", current.point, current.sentAt - current.startedAt)
      }, REMOTE_CONTROL_INTERVAL_MS)
      return
    }
    if (remotePointing) {
      if (!canPoint || event.button !== 0 || pointing.current) return
      event.preventDefault()
      const point = assistancePoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
      if (!point) return
      event.currentTarget.setPointerCapture(event.pointerId)
      pointing.current = { pointerId: event.pointerId, point }
      pointerSender.current?.(point.x, point.y)
      // Refresh the student's existing expiry even while the held pointer is stationary.
      pointingTimer.current = setInterval(() => {
        const point = pointing.current?.point
        if (point) pointerSender.current?.(point.x, point.y)
      }, 250)
      return
    }
    if (!drawOn || event.button !== 0) return
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId)
    const point = pointAt(event)
    if (tool === "eraser") { eraseAt(point); return }
    if (tool === "pointer" || tool === "control") return
    drawing.current = { shareId: share.id, page: share.page, tool, color, points: [point] }
    setDraft({ ...drawing.current })
  }
  const move = (event: ReactPointerEvent<SVGSVGElement>) => {
    const steering = controlling.current
    if (steering) {
      if (steering.pointerId !== event.pointerId) return
      if (!canPoint || !(event.buttons & 1)) { finishControl("cancel"); return }
      event.preventDefault()
      steering.point = remoteControlPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect()) ?? steering.point
      const now = Date.now()
      if (now - steering.sentAt < REMOTE_CONTROL_INTERVAL_MS) return
      steering.sentAt = now; steering.sent = steering.point
      inputSender.current?.("move", steering.point, now - steering.startedAt)
      return
    }
    if (remotePointing) {
      const current = pointing.current
      if (!current || current.pointerId !== event.pointerId) return
      if (!canPoint || !(event.buttons & 1)) { stopPointing(); return }
      event.preventDefault()
      current.point = assistancePoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
      if (current.point) pointerSender.current?.(current.point.x, current.point.y)
      return
    }
    if (!drawOn || !(event.buttons & 1)) return
    const point = pointAt(event)
    if (tool === "eraser") { eraseAt(point); return }
    const current = drawing.current
    if (!current || current.points.length >= 2048) return
    const previous = current.points[current.points.length - 1]
    if (Math.hypot(previous.x - point.x, previous.y - point.y) < .001) return
    current.points.push(point); setDraft({ ...current, points: [...current.points] })
    if (Date.now() - previewAt.current > 80) { sendPreview({ ...current, points: current.points.slice(-256) }); previewAt.current = Date.now() }
  }
  const end = (event: ReactPointerEvent<SVGSVGElement>) => {
    const steering = controlling.current
    if (steering?.pointerId === event.pointerId) {
      // Only a real release lifts the finger where it is; a cancelled browser gesture is cancelled on the device too.
      if (event.type === "pointerup") steering.point = remoteControlPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect()) ?? steering.point
      finishControl(event.type === "pointerup" ? "up" : "cancel")
      return
    }
    if (pointing.current?.pointerId === event.pointerId) stopPointing()
    const current = drawing.current
    drawing.current = null
    if (!current) return
    if (current.points.length === 1) current.points.push({ x: Math.min(1, current.points[0].x + .0001), y: current.points[0].y })
    void command("stroke.add", { ...current, id: crypto.randomUUID() }).then(() => setDraft(null)).catch(e => { setDraft(null); onError(friendlyError(e)) }).finally(() => sendPreview({ ...current, points: [] }))
  }
  const draw = (stroke: Pick<Stroke, "tool" | "color" | "points">, key: string, confirmed = false) => <path key={key} data-stroke-id={confirmed ? key : undefined} d={pathFor(stroke.points)} fill="none" stroke={stroke.color} strokeWidth={stroke.tool === "highlighter" ? 18 : 4} strokeOpacity={stroke.tool === "highlighter" ? .38 : 1} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
  const documentControls = <div className="document-controls"><div className="control-group"><button aria-label="PDF 축소" onClick={() => setZoom(value => Math.max(.5, value - .25))}>−<i className="doc-wide"> 축소</i></button><span>{Math.round(zoom * 100)}%</span><button aria-label="PDF 확대" onClick={() => setZoom(value => Math.min(4, value + .25))}>＋<i className="doc-wide"> 확대</i></button><button aria-label="화면에 맞추기" onClick={() => setZoom(1)}><i className="doc-wide">화면에 맞추기</i><i className="doc-narrow">맞춤</i></button></div><div className="control-group"><button aria-label="PDF 이전 페이지" disabled={!canControl || share.page <= 1 || controlPending} onClick={() => void execute("document.page", { page: share.page - 1 })}><i className="doc-wide">이전</i><i className="doc-narrow"><Icon name="back" size={18} /></i></button><span>{share.page} / {pages}쪽</span><button aria-label="PDF 다음 페이지" disabled={!canControl || share.page >= pages || controlPending} onClick={() => void execute("document.page", { page: share.page + 1 })}><i className="doc-wide">다음</i><i className="doc-narrow"><Icon name="chevron" size={18} /></i></button></div>{captureControl}</div>
  const toolLabel = { pointer: designContent.remoteAssistPointerTool, pen: "펜", highlighter: "형광펜", eraser: "지우개" } as const
  const tools = remoteActive ? (["pointer", "pen", "highlighter", "eraser"] as const) : (["pen", "highlighter", "eraser"] as const)
  const emoticonsEnabled = useFeature(FEATURE_IDS.ClassroomEmoticons)
  const picker = canControl && emoticonsEnabled && sendEmoticon &&
    <EmoticonPicker onSend={kind => sendEmoticon({ kind, lessonId: snapshot.lessonId, shareId: share.id })} />
  const annotationControls = (remoteActive ? remoteDraw : canAnnotate) && (annotationOn || remoteActive ? <div className={`annotation-bar ${remoteActive ? "is-remote" : ""}`}><div className="annotation-tools">{tools.map(item => <button key={item} className={`annotation-tool ${tool === item ? "active" : ""}`} onClick={() => setTool(item)} aria-label={toolLabel[item]} aria-pressed={tool === item} title={toolLabel[item]}><Icon name={item} size={20} /><span>{toolLabel[item]}</span></button>)}</div><div ref={colorsRef} className={`annotation-colors ${colorsOpen ? "open" : ""}`} aria-label="판서 색상"><button className="color-toggle" aria-label="판서 색상 선택" aria-expanded={colorsOpen} onClick={() => setColorsOpen(open => !open)}><i style={{ backgroundColor: color }} /></button><div className="color-grid">{colors.map(item => <button key={item} className={color === item ? "selected" : ""} style={{ backgroundColor: item }} onClick={() => { setColor(item); setColorsOpen(false) }} aria-label={`색상 ${item}`}>{color === item && <Icon name="check" size={12} />}</button>)}</div></div><div className="annotation-history"><button aria-label="실행 취소" title="실행 취소" disabled={controlPending} onClick={() => void execute("annotation.undo")}><Icon name="undo" size={20} /><span>실행 취소</span></button><button aria-label="다시 실행" title="다시 실행" disabled={controlPending} onClick={() => void execute("annotation.redo")}><Icon name="redo" size={20} /><span>다시 실행</span></button></div><button className="annotation-clear" disabled={!strokes.some(stroke => canControl || stroke.authorId === user.id)} onClick={() => setClearConfirm(true)} aria-label={canControl ? "전체 지우기" : "내 판서 지우기"} title={canControl ? "전체 지우기" : "내 판서 지우기"}><Icon name="trash" size={18} /><span>{canControl ? "전체 지우기" : "내 판서 지우기"}</span></button>{!alwaysAnnotate && !remoteActive && <button className="annotation-exit" onClick={() => setAnnotating(false)}><Icon name="close" size={18} />판서 종료</button>}{picker}</div> : <button className="annotate-entry" onClick={() => setAnnotating(true)}><Icon name="pen" />판서 시작</button>)

  const controlBar = control && assistance && <div className="remote-control-bar" aria-label={designContent.remoteControlTool}>{control === "off"
    ? <button disabled={controlPending || !canPoint} onClick={() => void execute("assistance.control.request", { sessionId: assistance.id })}><Icon name="touch" size={17} />{designContent.remoteControlRequest}</button>
    : control === "pending"
      ? <><span role="status">{designContent.remoteControlWaiting}</span><button disabled={controlPending} onClick={() => void execute("assistance.control.stop", { sessionId: assistance.id })}>{designContent.remoteControlCancel}</button></>
      : <>
        <button className={`is-icon ${tool === "control" ? "active" : ""}`} aria-pressed={tool === "control"} aria-label={designContent.remoteControlTool} title={designContent.remoteControlTool} disabled={!canPoint} onClick={() => setTool("control")}><Icon name="touch" size={20} /></button>
        {(["back", "home", "recents"] as const).map(action => <button key={action} className="is-icon" disabled={!canPoint} aria-label={{ back: designContent.remoteControlBack, home: designContent.remoteControlHome, recents: designContent.remoteControlRecents }[action]} title={{ back: designContent.remoteControlBack, home: designContent.remoteControlHome, recents: designContent.remoteControlRecents }[action]} onClick={() => inputSender.current?.(action)}><Icon name={action} size={20} /></button>)}
        <button disabled={controlPending} onClick={() => void execute("assistance.control.stop", { sessionId: assistance.id })}><Icon name="close" size={17} />{designContent.remoteControlEnd}</button>
      </>}</div>
  const mediaControls = <div className="media-controls"><button aria-label="영상 재생" className={share.playing ? "active" : ""} disabled={!canControl || controlPending} onClick={() => void execute("media.update", { playing: true, position: videoRef.current?.currentTime || 0 })}><Icon name="play" size={17} />재생</button><button aria-label="영상 정지" className={!share.playing ? "active" : ""} disabled={!canControl || controlPending} onClick={() => void execute("media.update", { playing: false, position: videoRef.current?.currentTime || 0 })}><Icon name="pause" size={17} />정지</button><input aria-label="영상 재생 위치" type="range" min={0} max={Number.isFinite(duration) ? duration : 0} step={.1} value={Math.min(position, Number.isFinite(duration) ? duration : 0)} disabled={!canControl || controlPending} onChange={event => void execute("media.update", { playing: share.playing, position: Number(event.target.value) })} /><span>{formatDuration(position)} / {formatDuration(duration)}</span></div>
  const assistHint = !canPoint ? designContent.remoteAssistGeometryWaiting
    : controlTool || remoteDraw ? null
    : remoteAnnotationEnabled && assistance?.annotation === false ? designContent.remoteAssistAnnotationUnavailable
    : designContent.remoteAssistActive
  return <div className={`shared-stage ${textbookLayout ? "textbook-stage" : ""} ${dockedParticipants ? "textbook-stage-docked" : ""}`}>
    <div ref={contentRef} className="shared-content live-shared-content">
      {remoteActive && canControl && assistHint && <p className="remote-assist-hint" role="status">{assistHint}</p>}
      {loading && <p className="live-stage-message">문서를 불러오는 중이에요.</p>}
      {share.type === "screen" && !screenTrack && <p className="live-stage-message">공유 화면 연결을 기다리고 있어요.</p>}
      <div ref={surfaceRef} className="content-surface" style={{ width, height, maxWidth: "none", display: loading || share.type === "screen" && !screenTrack ? "none" : undefined }}>
        {share.type === "document" ? <canvas ref={canvasRef} aria-label={`${share.material?.name || "PDF"} ${share.page}페이지`} /> : <video ref={videoRef} data-testid={share.type === "screen" ? "shared-screen" : "shared-media"} src={share.type === "media" && share.materialId ? materialContentUrl(share.materialId, snapshot.lessonId) : undefined} autoPlay={share.type === "screen"} muted={share.type === "screen" || outputDevice === "muted"} playsInline preload={frameRef ? "auto" : "metadata"} onLoadedData={() => setVideoReady(true)} onCanPlay={() => setVideoReady(true)} onSeeked={() => setVideoReady(true)} onSeeking={() => setVideoReady(false)} onEmptied={() => setVideoReady(false)} onLoadedMetadata={event => { const video = event.currentTarget; setNatural({ w: video.videoWidth || 1280, h: video.videoHeight || 720 }); measureVideo(video); if (share.type === "media") { setDuration(video.duration); syncVideo() } }} onResize={event => { const video = event.currentTarget; if (video.videoWidth && video.videoHeight) setNatural({ w: video.videoWidth, h: video.videoHeight }); measureVideo(video) }} onTimeUpdate={event => setPosition(event.currentTarget.currentTime)} onEnded={() => { if (canControl && share.type === "media" && share.playing) void execute("media.update", { playing: false, position: duration }) }} onError={() => onError("공유 영상을 재생하지 못했어요. 파일 형식과 연결 상태를 확인해 주세요.")} />}
        <svg ref={svgRef} className={`annotation-overlay live-annotation ${!remoteActive && annotationOn || canPoint ? "is-drawing" : ""}`} viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label={remoteActive && canControl ? designContent.remoteAssistActive : "수업 판서 영역"} onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
          {strokes.map(stroke => draw(stroke, stroke.id, true))}
          {Object.entries(previews).filter(([, stroke]) => stroke.shareId === share.id && stroke.page === share.page).map(([id, stroke]) => draw(stroke, `preview-${id}`))}
          {draft && draft.shareId === share.id && draft.page === share.page && draw(draft, "draft")}
        </svg>
        {assistanceEnabled && remotePointer && matchesAssistancePointer(remotePointer, snapshot) && Date.now() - remotePointer.receivedAt < REMOTE_POINTER_TTL_MS && <span className="remote-pointer-mark" data-testid="remote-pointer" style={{ left: `${remotePointer.x * 100}%`, top: `${remotePointer.y * 100}%` }} aria-hidden="true"><i /></span>}
        {autoplayBlocked && share.playing && <button className="media-audio-prompt" onClick={() => { void videoRef.current?.play().then(() => setAutoplayBlocked(false)).catch(e => onError(friendlyError(e))) }}>영상과 소리 켜기</button>}
      </div>
    </div>

    {!dockedParticipants && <SharedParticipants snapshot={snapshot} user={user} room={room} textbook={textbookLayout} />}
    {/* Page or playback controls on the left and annotation tools on the right, always under the shared content. */}
    <div className="stage-footer">{share.type === "document" && documentControls}{share.type === "media" && mediaControls}{share.type !== "document" && !remoteActive && captureControl}{controlBar}{annotationControls}{remoteActive && !remoteDraw && picker}</div>

    <AnimatedPresence show={clearConfirm}><Confirm title={canControl ? "판서를 모두 지울까요?" : "내 판서를 지울까요?"} copy="현재 페이지의 판서를 삭제합니다. 이 작업은 되돌릴 수 없습니다." cancel={() => setClearConfirm(false)} confirm={() => { setClearConfirm(false); void execute("annotation.clear") }} confirmText="지우기" /></AnimatedPresence>
  </div>
}

export function SharedParticipants({ snapshot, user, room, docked = false, rail = false, textbook = false }: {
  snapshot: MeetingSnapshot
  user: User
  room: Room | null
  docked?: boolean
  /** Phone textbook strips use shorter tiles (see live-meeting.css). */
  textbook?: boolean
  /** Stack the docked tiles vertically above the owner's materials card. */
  rail?: boolean
}) {
  const participants = useRoomParticipants(room)
  const canControl = snapshot.lesson.teacher.id === user.id
  const controlsId = docked ? "textbook-participant-tiles" : "shared-participant-tiles"
  const [windowLayout, setParticipantLayout] = useState(() => window.innerWidth <= designLayout.meetingCompactBreakpoint ? "mobile" : window.innerWidth <= designLayout.meetingMediumBreakpoint ? "narrow" : "wide")
  const { areaRef, width: participantWidth, height: participantHeight } = useParticipantArea()
  const participantLayout = docked ? "mobile" : windowLayout
  useEffect(() => {
    const mobile = window.matchMedia(`(max-width:${designLayout.meetingCompactBreakpoint}px)`)
    const narrow = window.matchMedia(`(max-width:${designLayout.meetingMediumBreakpoint}px)`)
    const update = () => setParticipantLayout(mobile.matches ? "mobile" : narrow.matches ? "narrow" : "wide")
    update()
    mobile.addEventListener("change", update)
    narrow.addEventListener("change", update)
    return () => { mobile.removeEventListener("change", update); narrow.removeEventListener("change", update) }
  }, [])
  // meeting.private-lesson: waiting students' tiles stay out of the private lesson.
  const { hidden } = privateLessonView(snapshot, user.id, isObserverRole(user.role))
  const people = snapshot.participants.filter(entry => entry.online && !hidden(entry.user.id) && (canControl
    ? docked || entry.user.id !== snapshot.lesson.teacher.id
    : entry.user.id === snapshot.lesson.teacher.id))
  // The textbook dock lists the owner first; the owner rail lists students first, as in the lesson design.
  if (docked) people.sort((a, b) => (Number(b.user.id === user.id) - Number(a.user.id === user.id)) * (rail ? -1 : 1))
  const participantTileHeight = docked ? 90 : participantHeight ? Math.max(56, Math.min(participantLayout === "narrow" ? 115 : 132, participantHeight - 92)) : 132
  // Owner rail cells need a 60px tile plus the controls row (~100px) and the pager below; show one per page when two don't fit.
  const railPageSize = participantHeight ? Math.max(1, Math.min(2, Math.floor((participantHeight - 48 + 8) / (100 + 8)))) : 2
  // Phone strip: 4:3 tiles (120×90, textbook 85×64) with the owner's controls in a column beside each tile.
  const controlState = useParticipantControlState()
  const stripTileHeight = textbook ? 64 : 90
  const stripControlButtons = controlState && controlState.viewerId === controlState.teacherId ? (controlState.lessonModes ? 3 : 2) : 0
  const stripControlColumns = stripControlButtons && Math.ceil(stripControlButtons / Math.max(1, Math.floor((stripTileHeight + 2) / 30)))
  const stripCellWidth = Math.round(stripTileHeight * 4 / 3) + (stripControlColumns ? 4 + stripControlColumns * 28 + (stripControlColumns - 1) * 2 : 0)
  const participantPageSize = docked ? (rail && canControl ? railPageSize : 2) : participantLayout === "mobile"
    ? Math.max(1, Math.min(4, Math.floor((participantWidth + 8) / (stripCellWidth + 8))))
    : Math.max(1, Math.min(4, Math.floor((participantHeight - 40 - 52 + 12) / (participantTileHeight + 12))))
  const participantPages = useParticipantPagination(people.length, participantPageSize)
  const personParticipant = (id: string) => participants.find(person => person.identity === id)

  return <div ref={areaRef} className={`shared-participant-gallery ${docked ? "textbook-participants" : ""} ${docked && rail ? "rail-participants" : ""}`}>
      <div id={controlsId} className="shared-participants" style={{ "--shared-tile-height": `${participantTileHeight}px` } as CSSProperties}>{!docked && <div className="shared-participants-title"><Icon name="users" size={14} />{canControl ? `참여자 ${people.length}명` : "선생님"}</div>}{people.slice(participantPages.start, participantPages.end).map(({ user: person, raised }) => { const participant = personParticipant(person.id); const isTeacher = person.id === snapshot.lesson.teacher.id, isSelf = person.id === user.id
        // Lesson room name tags: "나", "나 (선생님)", "○○○ 선생님".
        const roomName = !snapshot.instruction ? undefined : isSelf ? (isTeacher ? designContent.roomSelfTeacher : designContent.roomSelf) : isTeacher ? designContent.roomTeacherName.replace("{teacher}", person.name) : person.name
        return <VideoTile key={person.id} userId={person.id} person={roomName ?? person.name} plainName={!!roomName} teacher={person.id === snapshot.lesson.teacher.id} participant={participant} small={!(docked && rail)} self={person.id === user.id} hand={raised} /> })}{!people.length && <div className="shared-participants-empty"><Icon name="users" size={18} />입장 대기 중</div>}</div>
      <ParticipantPagination page={participantPages.page} pageCount={participantPages.pageCount} start={participantPages.start} end={participantPages.end} total={people.length} onPageChange={participantPages.setPage} compact controlsId={controlsId} />
    </div>
}
