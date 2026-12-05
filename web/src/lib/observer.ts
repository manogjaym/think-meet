import { useCallback, useEffect, useRef, useState } from "react"
import { ConnectionState, DisconnectReason, Room, RoomEvent } from "livekit-client"
import type { CommandAck as Ack, RealtimeError, StrokePreview } from "../generated/contracts"
import { SOCKET_EVENTS as Events } from "../generated/contracts"
import { FEATURE_IDS } from "../generated/feature-policy"
import { ApiError, call, type User } from "./api"
import { friendlyError, type MeetingSnapshot, type PreviewStroke } from "./meeting"
import { createAppSocket, requestSocket } from "./socket"

/** meeting.observer: admin and parent accounts only watch lessons. */
export const observerFeature = FEATURE_IDS.MeetingObserver
export const isObserverRole = (role: string | undefined) => role === "admin" || role === "parent"

export type ObservationEnd = "ended" | "cancelled" | "left" | "replaced" | "removed" | "failed"

/**
 * A hidden, subscribe-only LiveKit admission plus the lesson's realtime snapshot. Nothing is published and no
 * command is sent; the server refuses both for observers anyway. classroom.subject-switch: the ENDED snapshot's
 * `nextLessonId` keeps the same room, so the observer only moves its snapshot subscription.
 */
export function useObservation({ lessonId: admittedId, user, onEnded }: { lessonId: string; user: User; onEnded: (reason: ObservationEnd, message?: string) => void }) {
  const [lessonId, setLessonId] = useState(admittedId)
  const lessonIdRef = useRef(admittedId)
  const [room, setRoom] = useState<Room | null>(null)
  const [snapshot, setSnapshot] = useState<MeetingSnapshot | null>(null)
  const [connection, setConnection] = useState<ConnectionState>(ConnectionState.Connecting)
  const [appConnected, setAppConnected] = useState(false)
  const [previews, setPreviews] = useState<Record<string, PreviewStroke>>({})
  const [serverOffset, setServerOffset] = useState(0)
  const [error, setError] = useState("")
  const snapshotRef = useRef<MeetingSnapshot | null>(null)
  const closing = useRef(false)
  const following = useRef<string | null>(null)
  const resubscribe = useRef<() => void>(() => {})
  const onEndedRef = useRef(onEnded)
  onEndedRef.current = onEnded
  const finish = useCallback((reason: ObservationEnd, message?: string) => {
    if (closing.current) return
    closing.current = true
    onEndedRef.current(reason, message)
  }, [])
  const follow = useRef<(nextLessonId: string) => void>(() => {})
  const accept = useCallback((value: MeetingSnapshot) => {
    if (closing.current || value.lessonId !== lessonIdRef.current) return
    if (snapshotRef.current && value.seq < snapshotRef.current.seq) return
    if (value.lesson.status === "ENDED" && value.lesson.nextLessonId) { follow.current(value.lesson.nextLessonId); return }
    snapshotRef.current = value
    setSnapshot(value)
    setPreviews({})
    setServerOffset(Date.parse(value.serverTime) - Date.now())
    if (value.lesson.status === "ENDED") finish("ended")
    else if (value.lesson.status === "CANCELLED") finish("cancelled")
  }, [finish])
  follow.current = (nextLessonId: string) => {
    if (following.current === nextLessonId || closing.current) return
    following.current = nextLessonId
    lessonIdRef.current = nextLessonId
    snapshotRef.current = null
    void call("getSnapshot", { params: { id: nextLessonId } }).then(next => {
      if (lessonIdRef.current !== nextLessonId) return
      setLessonId(nextLessonId)
      accept(next)
      resubscribe.current()
    }).catch(() => finish("ended"))
  }

  useEffect(() => {
    closing.current = false
    let cancelled = false
    let connected: Room | null = null
    const socket = createAppSocket({ transports: ["websocket", "polling"], autoConnect: false })
    const subscribe = () => {
      if (cancelled || !socket.connected) return
      void requestSocket<Ack>(socket, Events.Subscribe, { lessonId: lessonIdRef.current }).then(ack => {
        if (cancelled) return
        if (ack?.ok) { accept(ack.snapshot); setAppConnected(true) }
        else if (ack?.error) {
          if (["ENDED", "CANCELLED"].includes(ack.error.code)) finish(ack.error.code === "ENDED" ? "ended" : "cancelled")
          else if (["ACCOUNT", "FORBIDDEN"].includes(ack.error.code)) finish("removed", ack.error.message)
          else setError(ack.error.message)
        }
      }).catch(reason => { if (!cancelled) setError(friendlyError(reason)) })
    }
    resubscribe.current = subscribe
    socket.on("connect", subscribe)
    socket.on("disconnect", () => { if (!cancelled) setAppConnected(false) })
    socket.on("connect_error", () => { if (!cancelled) setAppConnected(false) })
    socket.on(Events.Snapshot, accept)
    socket.on(Events.RoomError, (event: RealtimeError) => {
      if (["ACCOUNT", "FORBIDDEN"].includes(event.code)) finish("removed", event.message)
      else if (event.code === "ENDED") finish("ended")
      else setError(event.message)
    })
    socket.on(Events.StrokePreview, (value: StrokePreview) => {
      if (value.lessonId !== lessonIdRef.current || !value.authorId) return
      setPreviews(current => ({ ...current, [value.authorId!]: value }))
    })
    void (async () => {
      try {
        const admission = await call("observeLesson", { params: { id: admittedId } })
        if (cancelled) return
        const next = new Room({ adaptiveStream: true, dynacast: false, disconnectOnPageLeave: true })
        connected = next
        next.on(RoomEvent.ConnectionStateChanged, state => { if (!cancelled) setConnection(state) })
        next.on(RoomEvent.Reconnected, subscribe)
        next.on(RoomEvent.Disconnected, reason => {
          if (cancelled || closing.current) return
          if (reason === DisconnectReason.ROOM_DELETED) finish("ended")
          else if (reason === DisconnectReason.DUPLICATE_IDENTITY) finish("replaced")
          else if (reason === DisconnectReason.PARTICIPANT_REMOVED) finish("removed")
          else finish("failed")
        })
        setRoom(next)
        socket.connect()
        // Same optional localhost proxy as useMeeting; production uses the URL supplied by the API.
        const url = import.meta.env.DEV && import.meta.env.VITE_THINK_MEET_LIVEKIT_PROXY === "true"
          ? `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/livekit`
          : admission.livekitUrl
        await next.connect(url, admission.token)
        if (cancelled) { await next.disconnect(); return }
        accept(await call("getSnapshot", { params: { id: lessonIdRef.current } }))
      } catch (reason) {
        if (cancelled) return
        if (reason instanceof ApiError && ["ENDED", "CANCELLED"].includes(reason.code)) finish(reason.code === "ENDED" ? "ended" : "cancelled")
        else finish("failed", friendlyError(reason))
      }
    })()
    const poll = window.setInterval(() => {
      if (!closing.current) void call("getSnapshot", { params: { id: lessonIdRef.current } }).then(accept).catch(() => undefined)
    }, 12000)
    return () => {
      cancelled = true
      window.clearInterval(poll)
      socket.disconnect()
      if (connected) { connected.removeAllListeners(); void connected.disconnect(true) }
    }
  }, [admittedId, user.id, accept, finish])

  const leave = useCallback(() => {
    closing.current = true
    void room?.disconnect(true)
    onEndedRef.current("left")
  }, [room])
  return { lessonId, room, snapshot, connection, appConnected, previews, serverOffset, error, setError, leave }
}
