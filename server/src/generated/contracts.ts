// Generated from contracts/openapi.json and realtime.json. Do not edit.
export const CONTRACT_REVISION = 28 as const;
export const API_BASE_PATH = "/api/v1" as const;
export const SOCKET_PATH = "/socket.io" as const;
export const SOCKET_EVENTS = {
  "Subscribe": "subscribe",
  "Command": "command",
  "StrokePreview": "stroke.preview",
  "Snapshot": "snapshot",
  "LessonsChanged": "lessons:changed",
  "RoomError": "room:error",
  "SessionReplaced": "session:replaced",
  "AssistancePointer": "assistance.pointer",
  "AssistanceInput": "assistance.input",
  "ParticipantMedia": "participant.media",
  "AnnotationEmoticon": "annotation.emoticon"
} as const;
export const REALTIME_EVENTS = SOCKET_EVENTS;
export type Role = "teacher" | "student" | "admin" | "parent";
export type LessonAccessMode = "INVITE_ONLY" | "OPEN";
export type User = { id: string; username: string; name: string; role: Role; guest?: boolean; subjects?: Array<TeacherSubject> };
export type LessonParticipant = { userId: string; joinedAt: string };
export type Attendance = { userId: string; joinedAt: string; leftAt: (string) | null };
export type SubjectKind = "paper" | "digital";
export type TeacherSubject = { id: string; name: string; kind?: SubjectKind };
export type Lesson = { id: string; title: string; description: string; accessMode?: LessonAccessMode; teacher: User; subject?: TeacherSubject; instruction?: LessonInstruction; students: Array<User>; startsAt: string; endsAt: (string) | null; status: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED"; code: string; startedAt: (string) | null; endedAt: (string) | null; nextLessonId?: string; participants?: Array<LessonParticipant>; attendance?: Array<Attendance>; seriesId?: string; trial?: boolean };
export type LessonInput = { title: string; subjectId?: (string) | null; description?: string; startsAt: string; endsAt: (string) | null; accessMode?: LessonAccessMode; studentIds?: Array<string> };
export type JoinResult = { waiting: boolean; lesson: Lesson; token?: string; livekitUrl?: string; admissionId?: string };
export type Material = { id: string; name: string; type: "media" | "document"; size: number; duration?: (number) | null; pages?: (number) | null; createdAt: string; subject?: TeacherSubject };
export type Share = { id: string; type: "screen" | "media" | "document"; ownerId: string; materialId?: string; material?: Material; page: number; playing: boolean; position: number; updatedAt: string; assistanceId?: string };
export type Point = { x: number; y: number };
export type Stroke = { id: string; authorId: string; shareId: string; page: number; tool: "pen" | "highlighter"; color: string; points: Array<Point>; deleted: boolean };
export type PreviewStroke = { shareId: string; page: number; tool: "pen" | "highlighter"; color: string; points: Array<Point>; authorId?: string };
export type StrokePreview = { lessonId: string; shareId: string; page: number; tool: "pen" | "highlighter"; color: string; points: Array<Point>; authorId?: string };
export type MeetingParticipant = { user: User; online: boolean; raised: boolean; annotationAllowed?: boolean };
export type ChatMessage = { id: string; clientId: string; userId: string; userName: string; text: string; createdAt: string };
export type LessonInstruction = { phase: "preparing" | "classroom" | "mirroring"; startedAt: (string) | null };
export type MeetingSnapshot = { lessonId: string; lesson: Lesson; instruction?: LessonInstruction; participants: Array<MeetingParticipant>; messages: Array<ChatMessage>; share: (Share) | null; strokes: Array<Stroke>; seq: number; serverTime: string; assistance?: (AssistanceSession) | null; privateLesson?: PrivateLesson };
export type RealtimeError = { code: string; message: string };
export type ErrorResponse = { code: string; message: string };
export type ErrorCode = "ACCOUNT" | "ANNOTATION_NOT_ALLOWED" | "ASSISTANCE_BUSY" | "ASSISTANCE_UNAVAILABLE" | "CANCELLED" | "CLIENT_UPDATE_REQUIRED" | "CONFLICT" | "CONNECTION" | "CONSENT_REQUIRED" | "ENDED" | "FEATURE_UNAVAILABLE" | "FILE_TOO_LARGE" | "FORBIDDEN" | "INTERNAL" | "INVALID" | "INVALID_CREDENTIALS" | "INVALID_FILE" | "INVALID_MATERIAL" | "INVALID_SIGNATURE" | "KICKED" | "LESSON_MODE_CHANGED" | "LESSON_MODE_REQUIRED" | "LESSON_NOT_STARTED" | "LIVE" | "MATERIAL_IN_USE" | "NOTE_SHARE_CHANGED" | "NOTE_TARGET_CHANGED" | "NOT_CONNECTED" | "NOT_FOUND" | "NOT_READY" | "NO_SHARE" | "PARTICIPANT_UNAVAILABLE" | "PRIVATE_LESSON_ACTIVE" | "RATE_LIMIT" | "RECORDING_OFFSET" | "REQUEST_FAILED" | "SCREEN_NOT_PUBLISHED" | "SHARE_BUSY" | "STALE_ASSISTANCE" | "STALE_GEOMETRY" | "STALE_SHARE" | "UNAUTHENTICATED" | "UNKNOWN_COMMAND" | "UNSUPPORTED_CODEC" | "UNSUPPORTED_FILE" | "UPLOAD_CANCELLED" | "VALIDATION" | "WAITING";
export type LoginInput = { username: string; password: string };
export type KickInput = { userId: string };
export type InviteInput = { studentIds: Array<string> };
export type SubscribeInput = { lessonId: string };
export type CommandEnvelope = { lessonId: string; type: string; payload?: Record<string, unknown>; requestId?: string; expectedShareId?: string };
export type SuccessAck = { ok: true; snapshot: MeetingSnapshot };
export type ErrorAck = { ok: false; error: RealtimeError };
export type CommandAck = SuccessAck | ErrorAck;
export type AppReleaseInfo = { version: string; build: number; forceUpdate: boolean };
export type CapabilitiesResponse = { contractRevision: number; features: Record<string, boolean>; release?: AppReleaseInfo };
export type ChatSendPayload = { text: string; clientId: string };
export type HandSetPayload = { raised: boolean };
export type LessonModeSetPayload = { mode: "classroom" | "mirroring"; expectedMode: "classroom" | "mirroring"; expectedShareId: (string) | null; expectedAssistanceId: (string) | null };
export type DocumentOpenPayload = { materialId: string; page: number };
export type ShareStartPayload = { type: "screen" | "media" | "document"; materialId?: string };
export type EmptyPayload = Record<string, never>;
export type MediaUpdatePayload = { playing: boolean; position: number };
export type DocumentPagePayload = { page: number };
export type StrokeAddPayload = { id: string; shareId: string; page: number; tool: "pen" | "highlighter"; color: string; points: Array<Point> };
export type StrokeErasePayload = { ids: Array<string> };
export type ParticipantControlPayload = { userId: string; microphone?: boolean; camera?: boolean; annotation?: boolean };
export type ParticipantMediaRequest = { lessonId: string; userId: string; requestedBy: string; microphone?: boolean; camera?: boolean };
export type AssistanceGeometry = { width: number; height: number; rotation: 0 | 90 | 180 | 270; version: number };
export type AssistanceSession = { id: string; teacherId: string; studentId: string; status: "pending" | "approved" | "active"; expiresAt: (string) | null; shareId?: string; geometry?: AssistanceGeometry; annotation?: boolean; control?: "unavailable" | "off" | "pending" | "active" };
export type AssistancePointer = { lessonId: string; sessionId: string; shareId: string; geometryVersion: number; x: number; y: number; authorId?: string };
export type AssistanceInput = { lessonId: string; sessionId: string; shareId: string; geometryVersion: number; action: "down" | "move" | "up" | "cancel" | "back" | "home" | "recents"; x?: number; y?: number; time?: number; authorId?: string };
export type AssistanceRequestPayload = { studentId: string };
export type AssistanceRespondPayload = { sessionId: string; approved: boolean };
export type AssistanceStartPayload = { sessionId: string; geometry: AssistanceGeometry };
export type AssistanceGeometryPayload = { sessionId: string; geometry: AssistanceGeometry };
export type AssistanceStopPayload = { sessionId: string };
export type AssistanceControlPayload = { sessionId: string };
export type AssistanceControlRespondPayload = { sessionId: string; approved: boolean };
export type ClassNoteLesson = { id: string; title: string; startsAt: string; teacherName: string; subject?: TeacherSubject };
export type ClassNoteTarget = { lesson: (ClassNoteLesson) | null };
export type ClassNoteImage = { id: string; createdAt: string };
export type ClassNoteWorksheet = { lesson: ClassNoteLesson; studentName: string; original: ClassNoteImage; correction: (ClassNoteImage) | null };
export type ClassNoteCapture = { lesson: ClassNoteLesson; image: ClassNoteImage; source: "self" | "teacher" };
export type StudentAttendanceStatus = "PRESENT" | "LATE" | "ABSENT";
export type StudentAttendanceReason = "DEVICE" | "NETWORK" | "OTHER";
export type StudentAttendanceStudent = { id: string; name: string };
export type StudentAttendanceSummary = { rate: (number) | null; present: number; late: number; absent: number };
export type StudentAttendanceRow = { lessonId: string; lessonTitle: string; startsAt: string; firstJoinedAt: (string) | null; lastLeftAt: (string) | null; durationSeconds: number; status: StudentAttendanceStatus; reason: (StudentAttendanceReason) | null; memo: (string) | null };
export type StudentAttendanceMonth = { student: StudentAttendanceStudent; month: string; summary: StudentAttendanceSummary; rows: Array<StudentAttendanceRow> };
export type StudentAttendanceInput = { status: StudentAttendanceStatus; reason?: (StudentAttendanceReason) | null; memo?: (string) | null };
export type PrejoinStudent = { id: string; name: string };
export type PrejoinStatus = { status: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED"; waitingStudents?: Array<PrejoinStudent> };
export type LessonRecordingInput = { requestId: string; size: number; durationMs: number; width: number; height: number; startedAt: string };
export type LessonRecording = { id: string; lessonId: string; lessonTitle: string; status: "uploading" | "ready"; size: number; uploadedBytes: number; chunkSize: number; durationMs: number; width: number; height: number; startedAt: string; createdAt: string; expiresAt: string; lesson?: ClassNoteLesson };
export type LessonRepeatFrequency = "WEEKLY" | "BIWEEKLY";
export type LessonRepeat = { frequency: LessonRepeatFrequency; weekdays: Array<number>; until: string };
export type LessonSeriesInput = { lesson: LessonInput; repeat: LessonRepeat };
export type LessonSeries = { lessons: Array<Lesson> };
export type LessonSubjectSwitchInput = { subjectId: string };
export type PrivateLesson = { studentId?: string; startedAt: string };
export type PrivateLessonSetPayload = { studentId: (string) | null; expectedStudentId: (string) | null; expectedShareId: (string) | null; expectedAssistanceId: (string) | null };
export type ObservationLesson = { lesson: Lesson; children: Array<User> };
export type ObserveResult = { lesson: Lesson; token: string; livekitUrl: string };
export type LessonScheduleRepeat = { weekdays: Array<number>; until: string };
export type LessonScheduleInput = { studentId: string; startsAt: string; repeat?: (LessonScheduleRepeat) | null; skipConflicts?: boolean };
export type LessonSchedule = { lessons: Array<Lesson>; skipped: Array<string> };
export type LessonRescheduleScope = "ONE" | "FOLLOWING";
export type LessonRescheduleInput = { startsAt: string; scope?: LessonRescheduleScope };
export type LessonReschedule = { lessons: Array<Lesson> };
export type HomeworkTarget = { teacherName: (string) | null; subjects: Array<TeacherSubject>; lesson?: ClassNoteLesson; lessons?: Array<ClassNoteLesson> };
export type HomeworkPage = { id: string; original: ClassNoteImage; correction: (ClassNoteImage) | null; draft: boolean };
export type Homework = { id: string; studentId: string; studentName: string; teacherName: string; subject?: TeacherSubject; submittedAt: string; status: "submitted" | "marked"; pages: Array<HomeworkPage> };
export type HomeworkStudent = { student: User; pending: number; marked: number };
export type HomeworkStroke = { color: string; width: number; points: Array<number> };
export type HomeworkMarking = { draft: boolean; strokes: Array<HomeworkStroke> };
export type HomeworkSubjectInput = { subjectId: string };
export type TrialLessonInput = { guestName: string; startsAt: string; endsAt?: (string) | null; subjectId?: (string) | null };
export type TrialLessonLink = { lesson: Lesson; sharePath: string; expiresAt: string };
export type TrialLessonInfo = { lessonId: string; status: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED"; title: string; guestName: string; teacherName: string; startsAt: string; endsAt: (string) | null; subject?: TeacherSubject };
export type TrialEnterResult = { user: User; lesson: Lesson };
export type ApkUnlockInput = { password: string };
export type ApkOkResponse = { ok: boolean };
export type ApkFile = { name: string; key: string; size: number; updatedAt: string };
export type ApkListResponse = { folder: string; files: Array<ApkFile> };
export type NotificationKind = "beforeLesson" | "lessonStart" | "studentAbsent" | "homeworkSubmitted";
export type NotificationSettings = { beforeLesson: boolean; lessonStart: boolean; studentAbsent: boolean; homeworkSubmitted: boolean };
export type NotificationUpdate = { kind: NotificationKind; enabled: boolean };
export type TeacherNotice = { id: string; kind: NotificationKind; detail: string };
export type TeacherNotifications = { settings: NotificationSettings; notices: Array<TeacherNotice> };
export type AnnotationEmoticon = { lessonId: string; shareId: string; kind: "star" | "score" | "clap" | "medal" };
export type EmoticonAck = { ok: boolean; error?: RealtimeError };
export type ApiLesson = Lesson;
export const ERROR_CODES = ["ACCOUNT","ANNOTATION_NOT_ALLOWED","ASSISTANCE_BUSY","ASSISTANCE_UNAVAILABLE","CANCELLED","CLIENT_UPDATE_REQUIRED","CONFLICT","CONNECTION","CONSENT_REQUIRED","ENDED","FEATURE_UNAVAILABLE","FILE_TOO_LARGE","FORBIDDEN","INTERNAL","INVALID","INVALID_CREDENTIALS","INVALID_FILE","INVALID_MATERIAL","INVALID_SIGNATURE","KICKED","LESSON_MODE_CHANGED","LESSON_MODE_REQUIRED","LESSON_NOT_STARTED","LIVE","MATERIAL_IN_USE","NOTE_SHARE_CHANGED","NOTE_TARGET_CHANGED","NOT_CONNECTED","NOT_FOUND","NOT_READY","NO_SHARE","PARTICIPANT_UNAVAILABLE","PRIVATE_LESSON_ACTIVE","RATE_LIMIT","RECORDING_OFFSET","REQUEST_FAILED","SCREEN_NOT_PUBLISHED","SHARE_BUSY","STALE_ASSISTANCE","STALE_GEOMETRY","STALE_SHARE","UNAUTHENTICATED","UNKNOWN_COMMAND","UNSUPPORTED_CODEC","UNSUPPORTED_FILE","UPLOAD_CANCELLED","VALIDATION","WAITING"] as const;
export type ApiOperations = {
  health: { method: "GET"; path: "/health"; params: undefined; query: undefined; body: undefined; response: Record<string, unknown> };
  capabilities: { method: "GET"; path: "/capabilities"; params: undefined; query: undefined; body: undefined; response: CapabilitiesResponse };
  authMe: { method: "GET"; path: "/auth/me"; params: undefined; query: undefined; body: undefined; response: User };
  authLogin: { method: "POST"; path: "/auth/login"; params: undefined; query: undefined; body: LoginInput; response: User };
  authLogout: { method: "POST"; path: "/auth/logout"; params: undefined; query: undefined; body: undefined; response: Record<string, unknown> };
  listStudents: { method: "GET"; path: "/students"; params: undefined; query: undefined; body: undefined; response: Array<User> };
  listStudentAttendance: { method: "GET"; path: "/students/{studentId}/attendance"; params: { studentId: string }; query: { month: string }; body: undefined; response: StudentAttendanceMonth };
  saveStudentAttendance: { method: "PUT"; path: "/students/{studentId}/attendance/{lessonId}"; params: { studentId: string; lessonId: string }; query: undefined; body: StudentAttendanceInput; response: StudentAttendanceMonth };
  listTeacherSubjects: { method: "GET"; path: "/subjects"; params: undefined; query: { studentId?: string }; body: undefined; response: Array<TeacherSubject> };
  listLessons: { method: "GET"; path: "/lessons"; params: undefined; query: undefined; body: undefined; response: Array<Lesson> };
  createLesson: { method: "POST"; path: "/lessons"; params: undefined; query: undefined; body: LessonInput; response: Lesson };
  createLessonSeries: { method: "POST"; path: "/lesson-series"; params: undefined; query: undefined; body: LessonSeriesInput; response: LessonSeries };
  createLessonSchedule: { method: "POST"; path: "/lesson-schedules"; params: undefined; query: undefined; body: LessonScheduleInput; response: LessonSchedule };
  resolveLesson: { method: "GET"; path: "/join/{code}"; params: { code: string }; query: undefined; body: undefined; response: Lesson };
  getLesson: { method: "GET"; path: "/lessons/{id}"; params: { id: string }; query: undefined; body: undefined; response: Lesson };
  updateLesson: { method: "PATCH"; path: "/lessons/{id}"; params: { id: string }; query: undefined; body: LessonInput; response: Lesson };
  cancelLesson: { method: "POST"; path: "/lessons/{id}/cancel"; params: { id: string }; query: undefined; body: undefined; response: Lesson };
  rescheduleLesson: { method: "POST"; path: "/lessons/{id}/reschedule"; params: { id: string }; query: undefined; body: LessonRescheduleInput; response: LessonReschedule };
  connectedLesson: { method: "POST"; path: "/lessons/{id}/connected"; params: { id: string }; query: undefined; body: undefined; response: Lesson };
  endLesson: { method: "POST"; path: "/lessons/{id}/end"; params: { id: string }; query: undefined; body: undefined; response: Lesson };
  switchLessonSubject: { method: "POST"; path: "/lessons/{id}/subject-switch"; params: { id: string }; query: undefined; body: LessonSubjectSwitchInput; response: Lesson };
  joinLesson: { method: "POST"; path: "/lessons/{id}/join"; params: { id: string }; query: undefined; body: undefined; response: JoinResult };
  leaveLesson: { method: "POST"; path: "/lessons/{id}/leave"; params: { id: string }; query: undefined; body: undefined; response: Record<string, unknown> };
  kickParticipant: { method: "POST"; path: "/lessons/{id}/kick"; params: { id: string }; query: undefined; body: KickInput; response: Record<string, unknown> };
  inviteStudents: { method: "POST"; path: "/lessons/{id}/invites"; params: { id: string }; query: undefined; body: InviteInput; response: Lesson };
  getSnapshot: { method: "GET"; path: "/lessons/{id}/snapshot"; params: { id: string }; query: undefined; body: undefined; response: MeetingSnapshot };
  listMaterials: { method: "GET"; path: "/materials"; params: undefined; query: { lessonId?: string }; body: undefined; response: Array<Material> };
  uploadMaterial: { method: "POST"; path: "/materials"; params: undefined; query: { lessonId?: string }; body: FormData; response: Material };
  deleteMaterial: { method: "DELETE"; path: "/materials/{id}"; params: { id: string }; query: undefined; body: undefined; response: Record<string, unknown> };
  getMaterialContent: { method: "GET"; path: "/materials/{id}/content"; params: { id: string }; query: { lessonId?: string }; body: undefined; response: Response };
  livekitWebhook: { method: "POST"; path: "/webhooks/livekit"; params: undefined; query: undefined; body: string; response: Record<string, unknown> };
  getClassNoteTarget: { method: "GET"; path: "/class-notes/target"; params: undefined; query: undefined; body: undefined; response: ClassNoteTarget };
  listClassNoteWorksheets: { method: "GET"; path: "/class-notes/worksheets"; params: undefined; query: { month?: string; lessonId?: string }; body: undefined; response: Array<ClassNoteWorksheet> };
  submitClassNoteWorksheet: { method: "POST"; path: "/class-notes/lessons/{id}/worksheets"; params: { id: string }; query: undefined; body: FormData; response: ClassNoteImage };
  submitClassNoteCorrection: { method: "POST"; path: "/class-notes/worksheets/{id}/correction"; params: { id: string }; query: undefined; body: FormData; response: ClassNoteImage };
  listClassNoteCaptures: { method: "GET"; path: "/class-notes/captures"; params: undefined; query: undefined; body: undefined; response: Array<ClassNoteCapture> };
  saveClassNoteCapture: { method: "POST"; path: "/class-notes/lessons/{id}/captures"; params: { id: string }; query: undefined; body: FormData; response: ClassNoteImage };
  getClassNoteImage: { method: "GET"; path: "/class-notes/images/{id}"; params: { id: string }; query: undefined; body: undefined; response: Response };
  getPrejoinStatus: { method: "GET"; path: "/lessons/{id}/prejoin"; params: { id: string }; query: undefined; body: undefined; response: PrejoinStatus };
  renewPrejoinWait: { method: "PUT"; path: "/lessons/{id}/waiting/{clientId}"; params: { id: string; clientId: string }; query: undefined; body: undefined; response: void };
  clearPrejoinWait: { method: "DELETE"; path: "/lessons/{id}/waiting/{clientId}"; params: { id: string; clientId: string }; query: undefined; body: undefined; response: void };
  createLessonRecording: { method: "POST"; path: "/lessons/{id}/recordings"; params: { id: string }; query: undefined; body: LessonRecordingInput; response: LessonRecording };
  listLessonRecordings: { method: "GET"; path: "/recordings"; params: undefined; query: { lessonId?: string }; body: undefined; response: Array<LessonRecording> };
  uploadLessonRecordingChunk: { method: "PUT"; path: "/recordings/{id}/content"; params: { id: string }; query: { offset: number }; body: string; response: LessonRecording };
  getLessonRecordingContent: { method: "GET"; path: "/recordings/{id}/content"; params: { id: string }; query: { platform?: "web" | "android" | "ios"; contractRevision?: number }; body: undefined; response: Response };
  listObservations: { method: "GET"; path: "/observations"; params: undefined; query: undefined; body: undefined; response: Array<ObservationLesson> };
  observeLesson: { method: "POST"; path: "/lessons/{id}/observe"; params: { id: string }; query: undefined; body: undefined; response: ObserveResult };
  getHomeworkTarget: { method: "GET"; path: "/homework/target"; params: undefined; query: undefined; body: undefined; response: HomeworkTarget };
  listHomework: { method: "GET"; path: "/homework"; params: undefined; query: { month?: string; studentId?: string }; body: undefined; response: Array<Homework> };
  listHomeworkStudents: { method: "GET"; path: "/homework/students"; params: undefined; query: undefined; body: undefined; response: Array<HomeworkStudent> };
  submitHomeworkPage: { method: "POST"; path: "/homework/{id}/pages"; params: { id: string }; query: undefined; body: FormData; response: ClassNoteImage };
  setHomeworkSubject: { method: "POST"; path: "/homework/{id}/subject"; params: { id: string }; query: undefined; body: HomeworkSubjectInput; response: Homework };
  openHomeworkMaterial: { method: "POST"; path: "/homework/{id}/material"; params: { id: string }; query: undefined; body: undefined; response: Material };
  getHomeworkMarking: { method: "GET"; path: "/homework/pages/{id}/marking"; params: { id: string }; query: undefined; body: undefined; response: HomeworkMarking };
  saveHomeworkMarking: { method: "PUT"; path: "/homework/pages/{id}/marking"; params: { id: string }; query: undefined; body: FormData; response: ClassNoteImage };
  replaceLessonSchedule: { method: "PUT"; path: "/lesson-schedules/{seriesId}"; params: { seriesId: string }; query: undefined; body: LessonScheduleInput; response: LessonSchedule };
  cancelLessonSchedule: { method: "DELETE"; path: "/lesson-schedules/{seriesId}"; params: { seriesId: string }; query: undefined; body: undefined; response: LessonReschedule };
  createTrialLesson: { method: "POST"; path: "/trial-lessons"; params: undefined; query: undefined; body: TrialLessonInput; response: TrialLessonLink };
  getTrialLessonLink: { method: "GET"; path: "/lessons/{id}/trial-link"; params: { id: string }; query: undefined; body: undefined; response: TrialLessonLink };
  rotateTrialLessonLink: { method: "POST"; path: "/lessons/{id}/trial-link/rotate"; params: { id: string }; query: undefined; body: undefined; response: TrialLessonLink };
  getTrialLesson: { method: "GET"; path: "/trial/{token}"; params: { token: string }; query: undefined; body: undefined; response: TrialLessonInfo };
  enterTrialLesson: { method: "POST"; path: "/trial/{token}/enter"; params: { token: string }; query: undefined; body: undefined; response: TrialEnterResult };
  unlockApkDownloads: { method: "POST"; path: "/apks/unlock"; params: undefined; query: undefined; body: ApkUnlockInput; response: ApkOkResponse };
  lockApkDownloads: { method: "POST"; path: "/apks/lock"; params: undefined; query: undefined; body: undefined; response: ApkOkResponse };
  listApkDownloads: { method: "GET"; path: "/apks"; params: undefined; query: undefined; body: undefined; response: ApkListResponse };
  uploadApkDownload: { method: "POST"; path: "/apks"; params: undefined; query: undefined; body: FormData; response: ApkFile };
  downloadApkFile: { method: "GET"; path: "/apks/{name}/download"; params: { name: string }; query: undefined; body: undefined; response: Response };
  deleteApkDownload: { method: "DELETE"; path: "/apks/{name}"; params: { name: string }; query: undefined; body: undefined; response: ApkOkResponse };
  getTeacherNotifications: { method: "GET"; path: "/teacher/notifications"; params: undefined; query: undefined; body: undefined; response: TeacherNotifications };
  updateNotificationSetting: { method: "PUT"; path: "/teacher/notifications"; params: undefined; query: undefined; body: NotificationUpdate; response: NotificationSettings };
};
export type ApiOperationId = keyof ApiOperations;
export const API_OPERATIONS = {
  "health": {
    "method": "GET",
    "path": "/health"
  },
  "capabilities": {
    "method": "GET",
    "path": "/capabilities"
  },
  "authMe": {
    "method": "GET",
    "path": "/auth/me"
  },
  "authLogin": {
    "method": "POST",
    "path": "/auth/login"
  },
  "authLogout": {
    "method": "POST",
    "path": "/auth/logout"
  },
  "listStudents": {
    "method": "GET",
    "path": "/students"
  },
  "listStudentAttendance": {
    "method": "GET",
    "path": "/students/{studentId}/attendance"
  },
  "saveStudentAttendance": {
    "method": "PUT",
    "path": "/students/{studentId}/attendance/{lessonId}"
  },
  "listTeacherSubjects": {
    "method": "GET",
    "path": "/subjects"
  },
  "listLessons": {
    "method": "GET",
    "path": "/lessons"
  },
  "createLesson": {
    "method": "POST",
    "path": "/lessons"
  },
  "createLessonSeries": {
    "method": "POST",
    "path": "/lesson-series"
  },
  "createLessonSchedule": {
    "method": "POST",
    "path": "/lesson-schedules"
  },
  "resolveLesson": {
    "method": "GET",
    "path": "/join/{code}"
  },
  "getLesson": {
    "method": "GET",
    "path": "/lessons/{id}"
  },
  "updateLesson": {
    "method": "PATCH",
    "path": "/lessons/{id}"
  },
  "cancelLesson": {
    "method": "POST",
    "path": "/lessons/{id}/cancel"
  },
  "rescheduleLesson": {
    "method": "POST",
    "path": "/lessons/{id}/reschedule"
  },
  "connectedLesson": {
    "method": "POST",
    "path": "/lessons/{id}/connected"
  },
  "endLesson": {
    "method": "POST",
    "path": "/lessons/{id}/end"
  },
  "switchLessonSubject": {
    "method": "POST",
    "path": "/lessons/{id}/subject-switch"
  },
  "joinLesson": {
    "method": "POST",
    "path": "/lessons/{id}/join"
  },
  "leaveLesson": {
    "method": "POST",
    "path": "/lessons/{id}/leave"
  },
  "kickParticipant": {
    "method": "POST",
    "path": "/lessons/{id}/kick"
  },
  "inviteStudents": {
    "method": "POST",
    "path": "/lessons/{id}/invites"
  },
  "getSnapshot": {
    "method": "GET",
    "path": "/lessons/{id}/snapshot"
  },
  "listMaterials": {
    "method": "GET",
    "path": "/materials"
  },
  "uploadMaterial": {
    "method": "POST",
    "path": "/materials"
  },
  "deleteMaterial": {
    "method": "DELETE",
    "path": "/materials/{id}"
  },
  "getMaterialContent": {
    "method": "GET",
    "path": "/materials/{id}/content"
  },
  "livekitWebhook": {
    "method": "POST",
    "path": "/webhooks/livekit"
  },
  "getClassNoteTarget": {
    "method": "GET",
    "path": "/class-notes/target"
  },
  "listClassNoteWorksheets": {
    "method": "GET",
    "path": "/class-notes/worksheets"
  },
  "submitClassNoteWorksheet": {
    "method": "POST",
    "path": "/class-notes/lessons/{id}/worksheets"
  },
  "submitClassNoteCorrection": {
    "method": "POST",
    "path": "/class-notes/worksheets/{id}/correction"
  },
  "listClassNoteCaptures": {
    "method": "GET",
    "path": "/class-notes/captures"
  },
  "saveClassNoteCapture": {
    "method": "POST",
    "path": "/class-notes/lessons/{id}/captures"
  },
  "getClassNoteImage": {
    "method": "GET",
    "path": "/class-notes/images/{id}"
  },
  "getPrejoinStatus": {
    "method": "GET",
    "path": "/lessons/{id}/prejoin"
  },
  "renewPrejoinWait": {
    "method": "PUT",
    "path": "/lessons/{id}/waiting/{clientId}"
  },
  "clearPrejoinWait": {
    "method": "DELETE",
    "path": "/lessons/{id}/waiting/{clientId}"
  },
  "createLessonRecording": {
    "method": "POST",
    "path": "/lessons/{id}/recordings"
  },
  "listLessonRecordings": {
    "method": "GET",
    "path": "/recordings"
  },
  "uploadLessonRecordingChunk": {
    "method": "PUT",
    "path": "/recordings/{id}/content"
  },
  "getLessonRecordingContent": {
    "method": "GET",
    "path": "/recordings/{id}/content"
  },
  "listObservations": {
    "method": "GET",
    "path": "/observations"
  },
  "observeLesson": {
    "method": "POST",
    "path": "/lessons/{id}/observe"
  },
  "getHomeworkTarget": {
    "method": "GET",
    "path": "/homework/target"
  },
  "listHomework": {
    "method": "GET",
    "path": "/homework"
  },
  "listHomeworkStudents": {
    "method": "GET",
    "path": "/homework/students"
  },
  "submitHomeworkPage": {
    "method": "POST",
    "path": "/homework/{id}/pages"
  },
  "setHomeworkSubject": {
    "method": "POST",
    "path": "/homework/{id}/subject"
  },
  "openHomeworkMaterial": {
    "method": "POST",
    "path": "/homework/{id}/material"
  },
  "getHomeworkMarking": {
    "method": "GET",
    "path": "/homework/pages/{id}/marking"
  },
  "saveHomeworkMarking": {
    "method": "PUT",
    "path": "/homework/pages/{id}/marking"
  },
  "replaceLessonSchedule": {
    "method": "PUT",
    "path": "/lesson-schedules/{seriesId}"
  },
  "cancelLessonSchedule": {
    "method": "DELETE",
    "path": "/lesson-schedules/{seriesId}"
  },
  "createTrialLesson": {
    "method": "POST",
    "path": "/trial-lessons"
  },
  "getTrialLessonLink": {
    "method": "GET",
    "path": "/lessons/{id}/trial-link"
  },
  "rotateTrialLessonLink": {
    "method": "POST",
    "path": "/lessons/{id}/trial-link/rotate"
  },
  "getTrialLesson": {
    "method": "GET",
    "path": "/trial/{token}"
  },
  "enterTrialLesson": {
    "method": "POST",
    "path": "/trial/{token}/enter"
  },
  "unlockApkDownloads": {
    "method": "POST",
    "path": "/apks/unlock"
  },
  "lockApkDownloads": {
    "method": "POST",
    "path": "/apks/lock"
  },
  "listApkDownloads": {
    "method": "GET",
    "path": "/apks"
  },
  "uploadApkDownload": {
    "method": "POST",
    "path": "/apks"
  },
  "downloadApkFile": {
    "method": "GET",
    "path": "/apks/{name}/download"
  },
  "deleteApkDownload": {
    "method": "DELETE",
    "path": "/apks/{name}"
  },
  "getTeacherNotifications": {
    "method": "GET",
    "path": "/teacher/notifications"
  },
  "updateNotificationSetting": {
    "method": "PUT",
    "path": "/teacher/notifications"
  }
} as const satisfies Record<ApiOperationId, { method: string; path: string }>;
export type CommandType = "lesson.start" | "lesson.mode.set" | "lesson.private.set" | "chat.send" | "hand.set" | "share.start" | "share.stop" | "media.update" | "document.page" | "document.open" | "stroke.add" | "stroke.erase" | "annotation.undo" | "annotation.redo" | "annotation.clear" | "assistance.request" | "assistance.respond" | "assistance.start" | "assistance.geometry" | "assistance.stop" | "assistance.control.request" | "assistance.control.respond" | "assistance.control.stop" | "participant.control";
export type CommandPayloads = { "lesson.start": EmptyPayload; "lesson.mode.set": LessonModeSetPayload; "lesson.private.set": PrivateLessonSetPayload; "chat.send": ChatSendPayload; "hand.set": HandSetPayload; "share.start": ShareStartPayload; "share.stop": EmptyPayload; "media.update": MediaUpdatePayload; "document.page": DocumentPagePayload; "document.open": DocumentOpenPayload; "stroke.add": StrokeAddPayload; "stroke.erase": StrokeErasePayload; "annotation.undo": EmptyPayload; "annotation.redo": EmptyPayload; "annotation.clear": EmptyPayload; "assistance.request": AssistanceRequestPayload; "assistance.respond": AssistanceRespondPayload; "assistance.start": AssistanceStartPayload; "assistance.geometry": AssistanceGeometryPayload; "assistance.stop": AssistanceStopPayload; "assistance.control.request": AssistanceControlPayload; "assistance.control.respond": AssistanceControlRespondPayload; "assistance.control.stop": AssistanceControlPayload; "participant.control": ParticipantControlPayload };
