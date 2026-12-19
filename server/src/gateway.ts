import { WebSocketGateway, WebSocketServer, SubscribeMessage, ConnectedSocket, MessageBody, OnGatewayConnection, OnGatewayDisconnect } from '@nestjs/websockets'
import { OnModuleInit } from '@nestjs/common'
import { Server, Socket } from 'socket.io'
import { z } from 'zod'
import { Auth } from './auth'
import { Lessons } from './lessons'
import { ApiError, toErrorBody, type ErrorCode } from './errors'
import { assertLessonAccess, assertObserverAccess, isObserver } from './lesson/access'
import { readShare } from './lesson/share'
import type { LessonRealtimeSink } from './realtime-port'
import { FeaturePolicy } from './features'
import { socketFeatureClient } from './feature-policy'
import { FEATURE_IDS } from './generated/feature-policy'
import type { AssistanceBinding, AssistanceCommandContext } from './assistance'
import { SOCKET_EVENTS } from './generated/contracts'
import type { CommandEnvelope, SubscribeInput, StrokePreview, AssistancePointer, AssistanceInput, ParticipantMediaRequest, AnnotationEmoticon, EmoticonAck } from './generated/contracts'
import { parseParticipantControl } from './lesson/commands'
import { annotationAllowed } from './lesson/dto'
import { remoteAnnotationAllowed } from './lesson/annotations'
import type { PublicUser } from './types'
import type { MeetingSnapshotDto } from './lesson/dto'
import { privateExcluded, viewSnapshot } from './lesson/private-lesson'
const commandSchema = z.object({ lessonId: z.string().uuid(), type: z.string().min(1).max(100), payload: z.any().default({}), requestId: z.string().max(100).optional(), expectedShareId: z.string().uuid().optional() })
/** Socket acks use the same code/message mapping as HTTP responses. */
export function socketError(error: unknown) { return toErrorBody(error).body }
@WebSocketGateway({ cors: false, maxHttpBufferSize: 1024 * 1024, transports: ['websocket', 'polling'] })
export class Gateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, LessonRealtimeSink {
  @WebSocketServer() server!: Server
  private rates = new Map<string, { count: number; at: number }>()
  private subscriptions = new Map<string, string>()
  private pointerOrders = new WeakMap<AssistanceBinding, { received: number; delivered: number }>()
  /** Remote-control input is relayed strictly in arrival order per teacher socket; a lost `up` would leave a finger down. */
  private inputQueues = new Map<string, Promise<void>>()
  constructor(readonly auth: Auth, readonly lessons: Lessons, readonly features: FeaturePolicy = new FeaturePolicy()) {}
  /** Gateway is the lesson realtime transport (see realtime-port.ts). */
  onModuleInit() { this.lessons.realtime.attach(this) }
  /** Each socket receives its own view (meeting.private-lesson hides content from waiting students). */
  publishSnapshot(id: string, snapshot: MeetingSnapshotDto) {
    return this.emitAuthorized(id, SOCKET_EVENTS.Snapshot, snapshot, new Set(snapshot.participants.map((member: { user: { id: string } }) => member.user.id)), undefined, user => viewSnapshot(snapshot, user.id, isObserver(user)))
  }
  notifyUsers(ids: string[]) { for (const id of ids) this.server?.to(`user:${id}`).emit(SOCKET_EVENTS.LessonsChanged) }
  notifyAllUsers() { this.server?.emit(SOCKET_EVENTS.LessonsChanged) }
  disconnectUser(id: string, userId: string, code: ErrorCode | 'REPLACED') {
    if (!this.server) return
    // Replacement media disconnect is communicated by LiveKit's duplicate-identity event.
    // Do not evict the newly connecting socket together with the old socket.
    if (code === 'REPLACED') return
    for (const socket of this.server.sockets.sockets.values()) {
      if (socket.data.user?.id !== userId || !socket.rooms.has(`lesson:${id}`)) continue
      socket.emit(SOCKET_EVENTS.RoomError, { code, message: '선생님에 의해 수업에서 퇴장되었습니다.' })
      socket.leave(`lesson:${id}`)
    }
  }
  /**
   * Every delivery re-checks each socket's session, so a revoked session or kicked member stops
   * receiving immediately. Within one delivery the session lookup is shared per cookie and, when no
   * participant set is given, the lesson is read once and checked in memory.
   * meeting.observer: observers are never in the participant set; they are checked against the lesson instead
   * (without requiring LIVE, so the ENDED snapshot that ends or continues the lesson still reaches them).
   */
  async emitAuthorized(id: string, event: string, payload: any, allowed?: Set<string>, exceptSocketId?: string, view?: (user: PublicUser) => unknown) {
    if (!this.server) return
    const sockets = [...this.server.sockets.sockets.values()].filter(socket => socket.id !== exceptSocketId && socket.rooms.has(`lesson:${id}`))
    if (!sockets.length) return
    const sessions = new Map<string, ReturnType<Gateway['sessionFromSocket']>>()
    const sessionFor = (cookie = '') => { let session = sessions.get(cookie); if (!session) sessions.set(cookie, session = this.sessionFromSocket(cookie)); return session }
    let lesson: ReturnType<Lessons['get']> | undefined
    await Promise.all(sockets.map(async socket => {
      try {
        const { user, scopedLessonId } = await sessionFor(socket.handshake.headers.cookie)
        this.assertScopedLesson(scopedLessonId, id)
        if (isObserver(user)) assertObserverAccess(await (lesson ??= this.lessons.get(id)), user, await this.lessons.childIds(user))
        else if (allowed) { if (!allowed.has(user.id)) throw new ApiError('ACCOUNT', '이 수업의 초대 대상이 아닙니다.', 403) }
        else assertLessonAccess(await (lesson ??= this.lessons.get(id)), user, true)
        const delivered = view ? view(user) : payload
        if (delivered !== undefined) socket.emit(event, delivered)
      } catch (error) {
        socket.emit(SOCKET_EVENTS.RoomError, socketError(error))
        socket.leave(`lesson:${id}`)
        if (error instanceof ApiError && error.getStatus() === 401) socket.disconnect(true)
      }
    }))
  }
  private async sessionFromSocket(cookie = '') {
    return typeof this.auth.sessionFromCookie === 'function'
      ? this.auth.sessionFromCookie(cookie)
      : { user: await this.auth.userFromCookie(cookie), scopedLessonId: null as string | null }
  }
  private assertScopedLesson(scopedLessonId: string | null, lessonId: string) {
    if (scopedLessonId && scopedLessonId !== lessonId) throw new ApiError('FORBIDDEN', '무료체험 수업에서만 이용할 수 있어요.', 403)
  }
  async handleConnection(socket: Socket) {
    try {
      const origin = socket.handshake.headers.origin
      if (origin && !this.allowedOrigin(origin)) throw new ApiError('FORBIDDEN', '허용되지 않은 접속 주소입니다.', 403)
      const session = await this.sessionFromSocket(socket.handshake.headers.cookie)
      socket.data.user = session.user
      socket.data.scopedLessonId = session.scopedLessonId
      socket.join(`user:${socket.data.user.id}`)
    } catch (error) { socket.emit(SOCKET_EVENTS.RoomError, socketError(error)); socket.disconnect(true) }
  }
  handleDisconnect(socket: Socket) {
    this.rates.delete(socket.id)
    this.inputQueues.delete(socket.id)
    for (const [key, socketId] of this.subscriptions) if (socketId === socket.id) this.subscriptions.delete(key)
    void this.lessons.disconnectAssistance?.(socket.id).catch(error => console.error('assistance disconnect cleanup failed', error?.message))
  }
  private async assistanceUser(socket: Socket) {
    try { return await this.auth.userFromCookie(socket.handshake.headers.cookie) }
    catch (error) {
      if (error instanceof ApiError && error.getStatus() === 401) this.handleDisconnect(socket)
      throw error
    }
  }
  assistanceConnected(session: AssistanceBinding) {
    const room = `lesson:${session.lessonId}`
    return [[session.teacherId, session.teacherSocketId], [session.studentId, session.studentSocketId]].every(([userId, socketId]) => {
      const socket = this.server?.sockets.sockets.get(socketId)
      return socket?.rooms.has(room) && socket.data.user?.id === userId && this.subscriptions.get(`${session.lessonId}:${userId}`) === socketId
    })
  }
  private assertLessonSocket(socket: Socket, lessonId: string, userId: string) {
    if (!socket.rooms.has(`lesson:${lessonId}`) || this.subscriptions.get(`${lessonId}:${userId}`) !== socket.id) throw new ApiError('FORBIDDEN', '현재 수업에 연결된 기기에서 요청해 주세요.', 403)
  }
  /** Android shows the pointer over other apps; iOS shares the screen through ReplayKit without that overlay. */
  private assertAppRecipient(socket: Socket) {
    const client = socketFeatureClient(socket.handshake.headers, socket.handshake.auth)
    if (client.platform !== 'android' && client.platform !== 'ios') throw new ApiError('ASSISTANCE_UNAVAILABLE', '학생의 Android·iOS 앱에서 화면 보기를 사용할 수 있어요.', 409)
    this.features.assertEvent(SOCKET_EVENTS.AssistancePointer, {}, socket.handshake.headers, socket.handshake.auth)
  }
  /** Only the Android app draws the teacher's strokes over other apps; iOS shows the pointer in PiP only. */
  private annotationRecipient(socket: Socket) {
    return socketFeatureClient(socket.handshake.headers, socket.handshake.auth).platform === 'android'
      && this.features.socketSupports(FEATURE_IDS.MeetingRemoteAnnotation, socket.handshake.headers, socket.handshake.auth)
  }
  /** Only the Android app replays the teacher's touches (accessibility gestures); iOS has no public API for it. */
  private controlRecipient(socket: Socket) {
    return socketFeatureClient(socket.handshake.headers, socket.handshake.auth).platform === 'android'
      && this.features.socketSupports(FEATURE_IDS.MeetingRemoteControl, socket.handshake.headers, socket.handshake.auth)
  }
  allowedOrigin(origin: string) { return [process.env.PUBLIC_ORIGIN, 'https://localhost', 'https://127.0.0.1', ...(process.env.DEV_ORIGINS || 'http://localhost:8443,http://127.0.0.1:8443').split(',')].includes(origin) }
  rate(socket: Socket, maximum = 60) {
    let hit = this.rates.get(socket.id)
    if (!hit || Date.now() - hit.at > 1000) { hit = { count: 0, at: Date.now() }; this.rates.set(socket.id, hit) }
    if (++hit.count > maximum) throw new ApiError('RATE_LIMIT', '조작이 너무 빠릅니다. 잠시 후 다시 시도해 주세요.', 429)
  }
  @SubscribeMessage(SOCKET_EVENTS.Subscribe)
  async subscribe(@ConnectedSocket() socket: Socket, @MessageBody() input: any) {
    try {
      const { lessonId }: SubscribeInput = z.object({ lessonId: z.string().uuid() }).parse(input)
      const { user, scopedLessonId } = await this.sessionFromSocket(socket.handshake.headers.cookie)
      this.assertScopedLesson(scopedLessonId, lessonId)
      this.features.assertEvent(SOCKET_EVENTS.Subscribe, input, socket.handshake.headers, socket.handshake.auth)
      socket.data.user = user
      socket.data.scopedLessonId = scopedLessonId
      let snapshot = await this.lessons.snapshot(lessonId, user)
      const key = `${lessonId}:${user.id}`
      const previous = this.subscriptions.get(key)
      const moving = [...socket.rooms].some(room => room.startsWith('lesson:') && room !== `lesson:${lessonId}`)
      if (previous && previous !== socket.id) await this.lessons.disconnectAssistance(previous)
      if (moving) await this.lessons.disconnectAssistance(socket.id)
      for (const [oldKey, socketId] of this.subscriptions) if (socketId === socket.id && oldKey !== key) this.subscriptions.delete(oldKey)
      for (const room of socket.rooms) if (room.startsWith('lesson:')) socket.leave(room)
      socket.join(`lesson:${lessonId}`)
      this.subscriptions.set(key, socket.id)
      if (previous && previous !== socket.id || moving) snapshot = await this.lessons.snapshot(lessonId, user)
      return { ok: true, snapshot }
    } catch (error) { return { ok: false, error: socketError(error) } }
  }
  @SubscribeMessage(SOCKET_EVENTS.Command)
  async command(@ConnectedSocket() socket: Socket, @MessageBody() input: any) {
    try {
      this.rate(socket)
      const command: CommandEnvelope = commandSchema.parse(input)
      const session = command.type.startsWith('assistance.')
        ? { user: await this.assistanceUser(socket), scopedLessonId: (socket.data.scopedLessonId ?? null) as string | null }
        : await this.sessionFromSocket(socket.handshake.headers.cookie)
      const user = session.user
      this.assertScopedLesson(session.scopedLessonId, command.lessonId)
      if (isObserver(user)) throw new ApiError('FORBIDDEN', '참관 중에는 수업을 조작할 수 없어요.', 403)
      this.features.assertEvent(SOCKET_EVENTS.Command, command, socket.handshake.headers, socket.handshake.auth)
      if (command.type === 'lesson.start' || command.type === 'lesson.mode.set' || command.type === 'lesson.private.set' || command.type === 'document.open' || command.type === 'participant.control') this.assertLessonSocket(socket, command.lessonId, user.id)
      if (command.type === 'participant.control') return await this.participantControl(user, command)
      let context: AssistanceCommandContext | undefined
      if (command.type.startsWith('assistance.')) {
        this.assertLessonSocket(socket, command.lessonId, user.id)
        context = { socketId: socket.id }
        if (command.type === 'assistance.request') {
          const { studentId } = z.object({ studentId: z.string().uuid() }).parse(command.payload)
          const targetId = this.subscriptions.get(`${command.lessonId}:${studentId}`)
          const target = targetId ? this.server?.sockets.sockets.get(targetId) : undefined
          if (!target?.rooms.has(`lesson:${command.lessonId}`)) throw new ApiError('ASSISTANCE_UNAVAILABLE', '현재 수업에 앱으로 연결된 학생에게 요청해 주세요.', 409)
          const targetUser = await this.assistanceUser(target)
          if (targetUser.id !== studentId || targetUser.role !== 'student') throw new ApiError('FORBIDDEN', '수업에 참여한 학생에게 요청해 주세요.', 403)
          this.assertAppRecipient(target)
          context.studentSocketId = target.id
          context.studentAnnotation = this.annotationRecipient(target)
          context.studentControl = this.controlRecipient(target)
        }
        if (command.type === 'assistance.start') {
          const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(command.payload)
          await this.lessons.awaitAssistanceScreen(command.lessonId, sessionId, user)
        }
      }
      const snapshot = await this.lessons.command(user, { ...command, payload: command.payload || {} }, context)
      return { ok: true, snapshot }
    } catch (error) { return { ok: false, error: socketError(error) } }
  }
  /**
   * Microphone/camera requests go only to the student's current lesson socket, and only when that client
   * understands them; the lesson service checks teacher permission and stores annotation permission.
   */
  private async participantControl(user: PublicUser, command: CommandEnvelope) {
    const body = parseParticipantControl(command.payload)
    const media = body.microphone !== undefined || body.camera !== undefined
    let target: Socket | undefined
    if (media) {
      const targetId = this.subscriptions.get(`${command.lessonId}:${body.userId}`)
      target = targetId ? this.server?.sockets.sockets.get(targetId) : undefined
      if (!target?.rooms.has(`lesson:${command.lessonId}`) || target.data.user?.id !== body.userId) throw new ApiError('PARTICIPANT_UNAVAILABLE', '수업에 연결된 학생을 선택해 주세요.', 409)
      try { this.features.assertEvent(SOCKET_EVENTS.ParticipantMedia, {}, target.handshake.headers, target.handshake.auth) }
      catch { throw new ApiError('PARTICIPANT_UNAVAILABLE', '학생의 앱이 이 기능을 지원하지 않아요. 학생에게 앱 업데이트를 요청해 주세요.', 409) }
    }
    const snapshot = await this.lessons.command(user, { ...command, payload: body })
    if (target && media) {
      const request: ParticipantMediaRequest = { lessonId: command.lessonId, userId: body.userId, requestedBy: user.id,
        ...(body.microphone !== undefined && { microphone: body.microphone }), ...(body.camera !== undefined && { camera: body.camera }) }
      target.emit(SOCKET_EVENTS.ParticipantMedia, request)
    }
    return { ok: true, snapshot }
  }
  /** Transient teacher feedback. Never store it in snapshots or replay it on a replacement connection. */
  @SubscribeMessage(SOCKET_EVENTS.AnnotationEmoticon)
  async emoticon(@ConnectedSocket() socket: Socket, @MessageBody() input: unknown): Promise<EmoticonAck> {
    try {
      this.rate(socket)
      const body: AnnotationEmoticon = z.object({
        lessonId: z.string().uuid(), shareId: z.string().uuid(), kind: z.enum(['star', 'score', 'clap', 'medal']),
      }).strict().parse(input)
      const { lessonId, shareId } = body
      const { user, scopedLessonId } = await this.sessionFromSocket(socket.handshake.headers.cookie)
      this.assertScopedLesson(scopedLessonId, lessonId)
      this.features.assertEvent(SOCKET_EVENTS.AnnotationEmoticon, body, socket.handshake.headers, socket.handshake.auth)
      const lesson = await this.lessons.access(lessonId, user, true, true)
      this.assertLessonSocket(socket, lessonId, user.id)
      const share = readShare(lesson.share)
      if (share?.id !== shareId) throw new ApiError('STALE_SHARE', '공유 화면이 변경되었습니다.', 409)
      const mirror = share.assistanceId ? this.lessons.currentAssistance(lessonId) : undefined
      if (share.assistanceId && (!mirror || mirror.id !== share.assistanceId || mirror.shareId !== shareId ||
        mirror.status !== 'active' || mirror.teacherSocketId !== socket.id || mirror.studentId !== share.ownerId))
        throw new ApiError('STALE_SHARE', '미러링이 종료되었어요.', 409)

      const deliveries = await Promise.all(lesson.members.map(async member => {
        const id = member.userId
        if (!member.online || member.banned || id === user.id || privateExcluded(lesson, id) || (mirror && id !== mirror.studentId)) return false
        const key = `${lessonId}:${id}`
        const socketId = this.subscriptions.get(key)
        const target = socketId && this.server.sockets.sockets.get(socketId)
        if (!target || !this.features.socketSupports(FEATURE_IDS.ClassroomEmoticons, target.handshake.headers, target.handshake.auth)) return false
        const session = await this.sessionFromSocket(target.handshake.headers.cookie).catch(() => null)
        if (!session || session.user.id !== id || session.user.role !== 'student' || (session.scopedLessonId && session.scopedLessonId !== lessonId)) return false
        if (!target.rooms.has(`lesson:${lessonId}`) || this.subscriptions.get(key) !== target.id ||
          (mirror && (this.lessons.currentAssistance(lessonId) !== mirror || mirror.studentSocketId !== target.id))) return false
        target.emit(SOCKET_EVENTS.AnnotationEmoticon, body)
        return true
      }))
      if (!deliveries.some(Boolean)) throw new ApiError('PARTICIPANT_UNAVAILABLE', '이모티콘을 받을 수 있는 학생이 없어요.', 409)
      return { ok: true }
    } catch (error) { return { ok: false, error: socketError(error) } }
  }
  @SubscribeMessage(SOCKET_EVENTS.StrokePreview)
  async preview(@ConnectedSocket() socket: Socket, @MessageBody() input: any) {
    try {
      this.rate(socket)
      const body: StrokePreview = z.object({ lessonId: z.string().uuid(), shareId: z.string().uuid(), page: z.number().int().min(1), tool: z.enum(['pen','highlighter']), color: z.string().regex(/^#[0-9a-fA-F]{6}$/), points: z.array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })).max(1000) }).parse(input)
      const { user, scopedLessonId } = await this.sessionFromSocket(socket.handshake.headers.cookie)
      this.assertScopedLesson(scopedLessonId, body.lessonId)
      this.features.assertEvent(SOCKET_EVENTS.StrokePreview, body, socket.handshake.headers, socket.handshake.auth)
      const lesson = await this.lessons.access(body.lessonId, user, true)
      const share = readShare(lesson.share)
      if (!share || share.id !== body.shareId || share.page !== body.page || !annotationAllowed(lesson, user.id)) return
      if (!remoteAnnotationAllowed(this.lessons.currentAssistance(body.lessonId), share, user.id, lesson) || privateExcluded(lesson, user.id)) return
      const preview = { ...body, authorId: user.id }
      // Waiting students of a private lesson never receive its strokes; observers do (meeting.observer).
      await this.emitAuthorized(body.lessonId, SOCKET_EVENTS.StrokePreview, preview, undefined, socket.id, viewer => !isObserver(viewer) && privateExcluded(lesson, viewer.id) ? undefined : preview)
    } catch (error) {
      if (error instanceof ApiError && ['FEATURE_UNAVAILABLE', 'CLIENT_UPDATE_REQUIRED'].includes((error.getResponse() as { code: string }).code)) socket.emit(SOCKET_EVENTS.RoomError, socketError(error))
    }
  }
  @SubscribeMessage(SOCKET_EVENTS.AssistancePointer)
  async assistancePointer(@ConnectedSocket() socket: Socket, @MessageBody() input: any) {
    try {
      this.rate(socket)
      const body: AssistancePointer = z.object({ lessonId: z.string().uuid(), sessionId: z.string().uuid(), shareId: z.string().uuid(),
        geometryVersion: z.number().int().min(1).max(2147483647), x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).parse(input)
      const candidate = this.lessons.currentAssistance(body.lessonId)
      let order = candidate ? this.pointerOrders.get(candidate) : undefined
      if (candidate && !order) { order = { received: 0, delivered: 0 }; this.pointerOrders.set(candidate, order) }
      const received = order ? ++order.received : 0
      const user = await this.assistanceUser(socket)
      this.features.assertEvent(SOCKET_EVENTS.AssistancePointer, body, socket.handshake.headers, socket.handshake.auth)
      const lesson = await this.lessons.access(body.lessonId, user, true, true)
      const session = this.lessons.requireAssistance(body.lessonId, body.sessionId)
      if (session !== candidate || !order) return
      this.assertLessonSocket(socket, body.lessonId, user.id)
      if (session.teacherId !== user.id || session.teacherSocketId !== socket.id) throw new ApiError('FORBIDDEN', '이 요청의 선생님만 위치를 알려줄 수 있어요.', 403)
      const current = () => this.lessons.currentAssistance(body.lessonId) === session && session.status === 'active'
        && session.shareId === body.shareId && session.geometry?.version === body.geometryVersion && this.assistanceConnected(session)
      const share = readShare(lesson.share)
      if (!current() || share?.id !== body.shareId || share.assistanceId !== session.id || share.ownerId !== session.studentId || share.type !== 'screen') return
      const target = this.server?.sockets.sockets.get(session.studentSocketId)
      if (!target) return
      try {
        const student = await this.auth.userFromCookie(target.handshake.headers.cookie)
        await this.lessons.access(body.lessonId, student, true)
        if (student.id !== session.studentId) throw new ApiError('FORBIDDEN', '학생 연결이 변경되었어요.', 403)
        this.assertAppRecipient(target)
      } catch (error) {
        target.emit(SOCKET_EVENTS.RoomError, socketError(error)); target.leave(`lesson:${body.lessonId}`)
        await this.lessons.disconnectAssistance(target.id)
        if (error instanceof ApiError && error.getStatus() === 401) target.disconnect(true)
        throw error
      }
      if (!current() || received <= order.delivered) return
      order.delivered = received
      target.volatile.emit(SOCKET_EVENTS.AssistancePointer, { ...body, authorId: user.id })
    } catch (error) { socket.emit(SOCKET_EVENTS.RoomError, socketError(error)) }
  }
  @SubscribeMessage(SOCKET_EVENTS.AssistanceInput)
  assistanceInput(@ConnectedSocket() socket: Socket, @MessageBody() input: any) {
    // Validation awaits session lookups; chaining keeps down → move → up in the order the teacher sent them.
    const next = (this.inputQueues.get(socket.id) ?? Promise.resolve()).then(() => this.relayInput(socket, input))
    this.inputQueues.set(socket.id, next)
    void next.finally(() => { if (this.inputQueues.get(socket.id) === next) this.inputQueues.delete(socket.id) })
    return next
  }
  private async relayInput(socket: Socket, input: any) {
    try {
      this.rate(socket)
      const body: AssistanceInput = z.object({ lessonId: z.string().uuid(), sessionId: z.string().uuid(), shareId: z.string().uuid(),
        geometryVersion: z.number().int().min(1).max(2147483647), action: z.enum(['down', 'move', 'up', 'cancel', 'back', 'home', 'recents']),
        x: z.number().min(0).max(1).optional(), y: z.number().min(0).max(1).optional(), time: z.number().int().min(0).max(600000).optional() })
        .refine(value => !['down', 'move', 'up'].includes(value.action) || (value.x !== undefined && value.y !== undefined), '좌표가 필요합니다.').parse(input)
      const user = await this.assistanceUser(socket)
      this.features.assertEvent(SOCKET_EVENTS.AssistanceInput, body, socket.handshake.headers, socket.handshake.auth)
      const lesson = await this.lessons.access(body.lessonId, user, true, true)
      const session = this.lessons.requireAssistance(body.lessonId, body.sessionId)
      this.assertLessonSocket(socket, body.lessonId, user.id)
      if (session.teacherId !== user.id || session.teacherSocketId !== socket.id) throw new ApiError('FORBIDDEN', '이 요청의 선생님만 학생 기기를 조작할 수 있어요.', 403)
      const current = () => this.lessons.currentAssistance(body.lessonId) === session && session.status === 'active' && session.control === 'active'
        && session.shareId === body.shareId && session.geometry?.version === body.geometryVersion && this.assistanceConnected(session)
      const share = readShare(lesson.share)
      if (!current() || share?.id !== body.shareId || share.assistanceId !== session.id || share.ownerId !== session.studentId || share.type !== 'screen') return
      const target = this.server?.sockets.sockets.get(session.studentSocketId)
      if (!target) return
      try {
        const student = await this.auth.userFromCookie(target.handshake.headers.cookie)
        await this.lessons.access(body.lessonId, student, true)
        if (student.id !== session.studentId) throw new ApiError('FORBIDDEN', '학생 연결이 변경되었어요.', 403)
        if (!this.controlRecipient(target)) throw new ApiError('ASSISTANCE_UNAVAILABLE', '학생 앱이 원격 조작을 지원하지 않아요.', 409)
      } catch (error) {
        target.emit(SOCKET_EVENTS.RoomError, socketError(error)); target.leave(`lesson:${body.lessonId}`)
        await this.lessons.disconnectAssistance(target.id)
        if (error instanceof ApiError && error.getStatus() === 401) target.disconnect(true)
        throw error
      }
      if (!current()) return
      target.emit(SOCKET_EVENTS.AssistanceInput, { ...body, authorId: user.id })
    } catch (error) { socket.emit(SOCKET_EVENTS.RoomError, socketError(error)) }
  }
}
