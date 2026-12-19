// Generated from contracts/openapi.json. Do not edit.
@file:OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
package com.woongjin.thinkmeet.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.json.JsonObject

typealias Role = String

typealias LessonAccessMode = String

@Serializable
data class User(
    val id: String,
    val username: String,
    val name: String,
    val role: Role,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val guest: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val subjects: List<TeacherSubject>? = null,
) {
    val isTeacher: Boolean get() = role == "teacher"
    /** meeting.observer: admin and parent accounts only watch lessons. */
    val isObserver: Boolean get() = role == "admin" || role == "parent"
}

@Serializable
data class LessonParticipant(
    val userId: String,
    val joinedAt: String,
)

@Serializable
data class Attendance(
    val userId: String,
    val joinedAt: String,
    val leftAt: String? = null,
)

typealias SubjectKind = String

@Serializable
data class TeacherSubject(
    val id: String,
    val name: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val kind: SubjectKind? = null,
)

@Serializable
data class Lesson(
    val id: String,
    val title: String,
    val description: String = "",
    val accessMode: LessonAccessMode = "INVITE_ONLY",
    val teacher: User,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val subject: TeacherSubject? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val instruction: LessonInstruction? = null,
    val students: List<User> = emptyList(),
    val startsAt: String,
    val endsAt: String? = null,
    val status: String,
    val code: String,
    val startedAt: String? = null,
    val endedAt: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val nextLessonId: String? = null,
    val participants: List<LessonParticipant> = emptyList(),
    val attendance: List<Attendance> = emptyList(),
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val seriesId: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val trial: Boolean? = null,
) {
    val canJoin: Boolean get() = status == "SCHEDULED" || status == "LIVE"
    val isOpen: Boolean get() = accessMode == "OPEN"
    fun isOwner(user: User): Boolean = teacher.id == user.id
}

@Serializable
data class LessonInput(
    val title: String,
    val subjectId: String? = null,
    val description: String = "",
    val startsAt: String,
    val endsAt: String?,
    val accessMode: LessonAccessMode = "INVITE_ONLY",
    val studentIds: List<String> = emptyList(),
)

@Serializable
data class JoinResult(
    val waiting: Boolean,
    val lesson: Lesson,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val token: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val livekitUrl: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val admissionId: String? = null,
)

@Serializable
data class Material(
    val id: String,
    val name: String,
    val type: String,
    val size: Long,
    val duration: Double? = null,
    val pages: Int? = null,
    val createdAt: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val subject: TeacherSubject? = null,
)

@Serializable
data class Share(
    val id: String,
    val type: String,
    val ownerId: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val materialId: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val material: Material? = null,
    val page: Int = 1,
    val playing: Boolean = false,
    val position: Double = 0.0,
    val updatedAt: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val assistanceId: String? = null,
)

@Serializable
data class Point(
    val x: Double,
    val y: Double,
)

@Serializable
data class Stroke(
    val id: String,
    val authorId: String,
    val shareId: String,
    val page: Int,
    val tool: String,
    val color: String,
    val points: List<Point>,
    val deleted: Boolean = false,
)

@Serializable
data class PreviewStroke(
    val shareId: String,
    val page: Int,
    val tool: String,
    val color: String,
    val points: List<Point>,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val authorId: String? = null,
)

@Serializable
data class StrokePreview(
    val lessonId: String,
    val shareId: String,
    val page: Int,
    val tool: String,
    val color: String,
    val points: List<Point>,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val authorId: String? = null,
)

@Serializable
data class MeetingParticipant(
    val user: User,
    val online: Boolean = false,
    val raised: Boolean = false,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val annotationAllowed: Boolean? = null,
)

@Serializable
data class ChatMessage(
    val id: String,
    val clientId: String,
    val userId: String,
    val userName: String,
    val text: String,
    val createdAt: String,
)

@Serializable
data class LessonInstruction(
    val phase: String,
    val startedAt: String?,
)

@Serializable
data class MeetingSnapshot(
    val lessonId: String,
    val lesson: Lesson,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val instruction: LessonInstruction? = null,
    val participants: List<MeetingParticipant> = emptyList(),
    val messages: List<ChatMessage> = emptyList(),
    val share: Share? = null,
    val strokes: List<Stroke> = emptyList(),
    val seq: Long = 0L,
    val serverTime: String,
    val assistance: AssistanceSession? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val privateLesson: PrivateLesson? = null,
)

@Serializable
data class RealtimeError(
    val code: String = "CONNECTION",
    val message: String = "연결을 확인해 주세요.",
)

@Serializable
data class ErrorResponse(
    val code: String,
    val message: String,
)

typealias ErrorCode = String

@Serializable
data class LoginInput(
    val username: String,
    val password: String,
)

@Serializable
data class KickInput(
    val userId: String,
)

@Serializable
data class InviteInput(
    val studentIds: List<String>,
)

@Serializable
data class SubscribeInput(
    val lessonId: String,
)

@Serializable
data class CommandEnvelope(
    val lessonId: String,
    val type: String,
    val payload: JsonObject = JsonObject(emptyMap()),
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val requestId: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val expectedShareId: String? = null,
)

@Serializable
data class SuccessAck(
    val ok: Boolean = true,
    val snapshot: MeetingSnapshot,
)

@Serializable
data class ErrorAck(
    val ok: Boolean = false,
    val error: RealtimeError,
)

typealias CommandAck = JsonObject

@Serializable
data class AppReleaseInfo(
    val version: String,
    val build: Int,
    val forceUpdate: Boolean,
)

@Serializable
data class CapabilitiesResponse(
    val contractRevision: Int,
    val features: Map<String, Boolean>,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val release: AppReleaseInfo? = null,
)

@Serializable
data class ChatSendPayload(
    val text: String,
    val clientId: String,
)

@Serializable
data class HandSetPayload(
    val raised: Boolean,
)

@Serializable
data class LessonModeSetPayload(
    val mode: String,
    val expectedMode: String,
    val expectedShareId: String?,
    val expectedAssistanceId: String?,
)

@Serializable
data class DocumentOpenPayload(
    val materialId: String,
    val page: Int,
)

@Serializable
data class ShareStartPayload(
    val type: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val materialId: String? = null,
)

@Serializable
class EmptyPayload

@Serializable
data class MediaUpdatePayload(
    val playing: Boolean,
    val position: Double,
)

@Serializable
data class DocumentPagePayload(
    val page: Int,
)

@Serializable
data class StrokeAddPayload(
    val id: String,
    val shareId: String,
    val page: Int,
    val tool: String,
    val color: String,
    val points: List<Point>,
)

@Serializable
data class StrokeErasePayload(
    val ids: List<String>,
)

@Serializable
data class ParticipantControlPayload(
    val userId: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val microphone: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val camera: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val annotation: Boolean? = null,
)

@Serializable
data class ParticipantMediaRequest(
    val lessonId: String,
    val userId: String,
    val requestedBy: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val microphone: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val camera: Boolean? = null,
)

@Serializable
data class AssistanceGeometry(
    val width: Int,
    val height: Int,
    val rotation: Int,
    val version: Int,
)

@Serializable
data class AssistanceSession(
    val id: String,
    val teacherId: String,
    val studentId: String,
    val status: String,
    val expiresAt: String?,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val shareId: String? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val geometry: AssistanceGeometry? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val annotation: Boolean? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val control: String? = null,
)

@Serializable
data class AssistancePointer(
    val lessonId: String,
    val sessionId: String,
    val shareId: String,
    val geometryVersion: Int,
    val x: Double,
    val y: Double,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val authorId: String? = null,
)

@Serializable
data class AssistanceInput(
    val lessonId: String,
    val sessionId: String,
    val shareId: String,
    val geometryVersion: Int,
    val action: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val x: Double? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val y: Double? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val time: Int? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val authorId: String? = null,
)

@Serializable
data class AssistanceRequestPayload(
    val studentId: String,
)

@Serializable
data class AssistanceRespondPayload(
    val sessionId: String,
    val approved: Boolean,
)

@Serializable
data class AssistanceStartPayload(
    val sessionId: String,
    val geometry: AssistanceGeometry,
)

@Serializable
data class AssistanceGeometryPayload(
    val sessionId: String,
    val geometry: AssistanceGeometry,
)

@Serializable
data class AssistanceStopPayload(
    val sessionId: String,
)

@Serializable
data class AssistanceControlPayload(
    val sessionId: String,
)

@Serializable
data class AssistanceControlRespondPayload(
    val sessionId: String,
    val approved: Boolean,
)

@Serializable
data class ClassNoteLesson(
    val id: String,
    val title: String,
    val startsAt: String,
    val teacherName: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val subject: TeacherSubject? = null,
)

@Serializable
data class ClassNoteTarget(
    val lesson: ClassNoteLesson?,
)

@Serializable
data class ClassNoteImage(
    val id: String,
    val createdAt: String,
)

@Serializable
data class ClassNoteWorksheet(
    val lesson: ClassNoteLesson,
    val studentName: String,
    val original: ClassNoteImage,
    val correction: ClassNoteImage?,
)

@Serializable
data class ClassNoteCapture(
    val lesson: ClassNoteLesson,
    val image: ClassNoteImage,
    val source: String,
)

typealias StudentAttendanceStatus = String

typealias StudentAttendanceReason = String

@Serializable
data class StudentAttendanceStudent(
    val id: String,
    val name: String,
)

@Serializable
data class StudentAttendanceSummary(
    val rate: Int?,
    val present: Int,
    val late: Int,
    val absent: Int,
)

@Serializable
data class StudentAttendanceRow(
    val lessonId: String,
    val lessonTitle: String,
    val startsAt: String,
    val firstJoinedAt: String?,
    val lastLeftAt: String?,
    val durationSeconds: Int,
    val status: StudentAttendanceStatus,
    val reason: StudentAttendanceReason?,
    val memo: String?,
)

@Serializable
data class StudentAttendanceMonth(
    val student: StudentAttendanceStudent,
    val month: String,
    val summary: StudentAttendanceSummary,
    val rows: List<StudentAttendanceRow>,
)

@Serializable
data class StudentAttendanceInput(
    val status: StudentAttendanceStatus,
    val reason: StudentAttendanceReason? = null,
    val memo: String? = null,
)

@Serializable
data class PrejoinStudent(
    val id: String,
    val name: String,
)

@Serializable
data class PrejoinStatus(
    val status: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val waitingStudents: List<PrejoinStudent>? = null,
)

@Serializable
data class LessonRecordingInput(
    val requestId: String,
    val size: Long,
    val durationMs: Long,
    val width: Int,
    val height: Int,
    val startedAt: String,
)

@Serializable
data class LessonRecording(
    val id: String,
    val lessonId: String,
    val lessonTitle: String,
    val status: String,
    val size: Long,
    val uploadedBytes: Long,
    val chunkSize: Int,
    val durationMs: Long,
    val width: Int,
    val height: Int,
    val startedAt: String,
    val createdAt: String,
    val expiresAt: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val lesson: ClassNoteLesson? = null,
)

typealias LessonRepeatFrequency = String

@Serializable
data class LessonRepeat(
    val frequency: LessonRepeatFrequency,
    val weekdays: List<Int>,
    val until: String,
)

@Serializable
data class LessonSeriesInput(
    val lesson: LessonInput,
    val repeat: LessonRepeat,
)

@Serializable
data class LessonSeries(
    val lessons: List<Lesson>,
)

@Serializable
data class LessonSubjectSwitchInput(
    val subjectId: String,
)

@Serializable
data class PrivateLesson(
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val studentId: String? = null,
    val startedAt: String,
)

@Serializable
data class PrivateLessonSetPayload(
    val studentId: String?,
    val expectedStudentId: String?,
    val expectedShareId: String?,
    val expectedAssistanceId: String?,
)

@Serializable
data class ObservationLesson(
    val lesson: Lesson,
    val children: List<User> = emptyList(),
)

@Serializable
data class ObserveResult(
    val lesson: Lesson,
    val token: String,
    val livekitUrl: String,
)

@Serializable
data class LessonScheduleRepeat(
    val weekdays: List<Int>,
    val until: String,
)

@Serializable
data class LessonScheduleInput(
    val studentId: String,
    val startsAt: String,
    val repeat: LessonScheduleRepeat? = null,
    val skipConflicts: Boolean = false,
)

@Serializable
data class LessonSchedule(
    val lessons: List<Lesson>,
    val skipped: List<String>,
)

typealias LessonRescheduleScope = String

@Serializable
data class LessonRescheduleInput(
    val startsAt: String,
    val scope: LessonRescheduleScope = "ONE",
)

@Serializable
data class LessonReschedule(
    val lessons: List<Lesson>,
)

@Serializable
data class HomeworkTarget(
    val teacherName: String?,
    val subjects: List<TeacherSubject>,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val lesson: ClassNoteLesson? = null,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val lessons: List<ClassNoteLesson>? = null,
)

@Serializable
data class HomeworkPage(
    val id: String,
    val original: ClassNoteImage,
    val correction: ClassNoteImage?,
    val draft: Boolean,
)

@Serializable
data class Homework(
    val id: String,
    val studentId: String,
    val studentName: String,
    val teacherName: String,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val subject: TeacherSubject? = null,
    val submittedAt: String,
    val status: String,
    val pages: List<HomeworkPage>,
)

@Serializable
data class HomeworkStudent(
    val student: User,
    val pending: Int,
    val marked: Int,
)

@Serializable
data class HomeworkStroke(
    val color: String,
    val width: Double,
    val points: List<Double>,
)

@Serializable
data class HomeworkMarking(
    val draft: Boolean,
    val strokes: List<HomeworkStroke>,
)

@Serializable
data class HomeworkSubjectInput(
    val subjectId: String,
)

@Serializable
data class TrialLessonInput(
    val guestName: String,
    val startsAt: String,
    val endsAt: String? = null,
    val subjectId: String? = null,
)

@Serializable
data class TrialLessonLink(
    val lesson: Lesson,
    val sharePath: String,
    val expiresAt: String,
)

@Serializable
data class TrialLessonInfo(
    val lessonId: String,
    val status: String,
    val title: String,
    val guestName: String,
    val teacherName: String,
    val startsAt: String,
    val endsAt: String?,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val subject: TeacherSubject? = null,
)

@Serializable
data class TrialEnterResult(
    val user: User,
    val lesson: Lesson,
)

@Serializable
data class ApkUnlockInput(
    val password: String,
)

@Serializable
data class ApkOkResponse(
    val ok: Boolean,
)

@Serializable
data class ApkFile(
    val name: String,
    val key: String,
    val size: Long,
    val updatedAt: String,
)

@Serializable
data class ApkListResponse(
    val folder: String,
    val files: List<ApkFile>,
)

typealias NotificationKind = String

@Serializable
data class NotificationSettings(
    val beforeLesson: Boolean,
    val lessonStart: Boolean,
    val studentAbsent: Boolean,
    val homeworkSubmitted: Boolean,
)

@Serializable
data class NotificationUpdate(
    val kind: NotificationKind,
    val enabled: Boolean,
)

@Serializable
data class TeacherNotice(
    val id: String,
    val kind: NotificationKind,
    val detail: String,
)

@Serializable
data class TeacherNotifications(
    val settings: NotificationSettings,
    val notices: List<TeacherNotice>,
)

@Serializable
data class AnnotationEmoticon(
    val lessonId: String,
    val shareId: String,
    val kind: String,
)

@Serializable
data class EmoticonAck(
    val ok: Boolean,
    @EncodeDefault(EncodeDefault.Mode.NEVER)
    val error: RealtimeError? = null,
)
