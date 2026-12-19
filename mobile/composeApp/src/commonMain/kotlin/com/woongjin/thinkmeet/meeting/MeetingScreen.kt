@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.woongjin.thinkmeet.meeting


import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout as LayoutToken

import androidx.compose.foundation.background
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import com.woongjin.thinkmeet.design.generated.DesignTokens.FontSize as FontSize
import com.woongjin.thinkmeet.data.*
import com.woongjin.thinkmeet.platform.*
import com.woongjin.thinkmeet.ui.NoteDialog
import com.woongjin.thinkmeet.ui.NotePreview
import com.woongjin.thinkmeet.ui.LessonSubjectPickerDialog
import com.woongjin.thinkmeet.ui.RecordingPromptDialog
import kotlinx.datetime.toLocalDateTime
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*


internal enum class Panel(val title: String) { Chat(DesignContent.MeetingChatPanel), People(DesignContent.MeetingPeoplePanel), Materials("콘텐츠 공유"), Settings("설정"), More("더보기"), Invite("참여 링크 공유") }

@Stable
internal class MeetingChatDraft {
    var text by mutableStateOf("")
    var pendingId by mutableStateOf<String?>(null)
}

/** Uses the same authenticated HTTP and Socket.IO session as the existing web client. */
@Composable
fun MeetingScreen(
    api: ThinkMeetApi,
    lesson: Lesson,
    user: User,
    admission: JoinResult,
    camera: Boolean,
    microphone: Boolean,
    onExit: (ended: Boolean) -> Unit,
    record: Boolean = false,
    /** A finished recording file and the lesson it belongs to (recordings split when the subject changes). */
    onRecorded: (lessonId: String, RecordedFile) -> Unit = { _, _ -> },
    /**
     * classroom.subject-switch: the meeting continued in place as [Lesson] (same media room); updates the route.
     * [lesson] stays the admitted lesson and keys this screen.
     */
    onContinued: (Lesson) -> Unit = {},
    /** classroom.subject-switch fallback when continuing in place failed: admit again to [nextLessonId]. */
    onFollow: ((nextLessonId: String, askRecording: Boolean, camera: Boolean, microphone: Boolean) -> Unit)? = null,
    /** This admission continues a lesson whose subject the teacher just changed. */
    switched: Boolean = false,
) {
    val scope = rememberCoroutineScope()
    val media = rememberMediaController()
    val mediaState by media.state.collectAsState()
    val pip = rememberPictureInPictureController(media)
    val pipState by pip.state.collectAsState()
    val remote = rememberRemoteAssistanceController(media)
    val remoteState by remote.state.collectAsState()
    val capabilities by api.capabilities.collectAsState()
    val realtime = remember(api, lesson.id) { MeetingRealtime(api, scope, lesson.id) }
    val liveSnapshot by realtime.snapshot.collectAsState()
    val activeLessonId = realtime.currentLessonId.collectAsState().value ?: lesson.id
    val socketConnected by realtime.connected.collectAsState()
    val subscribed by realtime.subscribed.collectAsState()
    val snapshot = liveSnapshot
    val currentLesson = snapshot?.lesson ?: lesson
    val owner = currentLesson.teacher.id == user.id
    val assistance = snapshot?.assistance
    // The student's screen is on stage: the share bar alone carries the stop action and the guidance stays on the stage.
    val mirroredOnStage = assistance?.takeIf { it.status == "active" && snapshot?.share?.id == it.shareId && snapshot?.share?.assistanceId == it.id }
    // Until the first snapshot the admitted lesson says whether this is a lesson-mode room.
    val phase = (if (snapshot != null) snapshot.instruction else lesson.instruction)?.phase
    val lessonModes = capabilities.supports(ContractProtocol.FeatureIds.ClassroomLessonModes)
    // Mockup lesson room: every lesson that uses lesson modes. Rooms without them keep the earlier call layout.
    val roomLayout = lessonModes && phase != null
    val started = phase == "classroom" || phase == "mirroring"
    val canShare = snapshot != null && (phase == null || (owner && phase == "classroom"))
    val showMaterials = owner && (canShare || (roomLayout && snapshot != null))
    val textbookEnabled = showMaterials && capabilities.supports(ContractProtocol.FeatureIds.ClassroomTextbookPicker)
    val textbookLayout = textbookEnabled && snapshot?.share?.type == "document"
    val modeReady = subscribed && mediaState.connected &&
        snapshot?.participants?.any { it.user.id == user.id && it.online } == true
    var showMirroringStudents by remember { mutableStateOf(false) }
    // meeting.private-lesson: the server hides content from waiting students; the client hides their tiles.
    val privateSupported = capabilities.supports(ContractProtocol.FeatureIds.MeetingPrivateLesson)
    val privateView = privateLessonView(snapshot, user.id)
    val waitingPrivate = privateView.waiting
    var showPrivateLesson by remember { mutableStateOf(false) }
    var privateEndConfirm by remember { mutableStateOf(false) }
    var privateBusy by remember { mutableStateOf(false) }
    val visibleMedia = if (privateView.active) mediaState.copy(participants = mediaState.participants.filter { !privateView.hidden(it.identity) }) else mediaState
    val notesEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomNotes) && (owner || user.role == "student")
    val capture = remember(api, activeLessonId) { NoteCaptureController(api, activeLessonId, scope) }
    val assistanceEnabled = capabilities.supports(ContractProtocol.FeatureIds.MeetingRemoteAssistance)
    val snackbar = remember { SnackbarHostState() }
    var panel by remember { mutableStateOf<Panel?>(null) }
    var confirmLeave by remember { mutableStateOf(false) }
    var grid by remember { mutableStateOf(true) }
    val chat = remember(user.id) { ChatUnreadTracker(user.id) }
    val unread = chat.unread
    val notification = chat.notification
    var miniPreference by remember(lesson.id) { mutableStateOf<Boolean?>(null) }
    val miniPosition = remember(lesson.id) { MiniVideoPosition() }
    val chatDraft = remember(lesson.id) { MeetingChatDraft() }
    val pipTarget = remember(visibleMedia.participants, currentLesson.teacher.id, snapshot?.share, assistance, remote) {
        if (assistance?.let { it.studentId == user.id && it.status == "active" } == true)
            assistancePipTarget(remote, user.id, currentLesson.teacher.id, assistance.geometry)
        else selectPipTarget(visibleMedia.participants, user.id, currentLesson.teacher.id,
            sharedScreenOwner = snapshot?.share?.takeIf { it.type == "screen" }?.ownerId)
    }
    val miniTarget = remember(visibleMedia.participants, currentLesson.teacher.id) {
        selectMiniVideoTarget(visibleMedia.participants, user.id, currentLesson.teacher.id)
    }
    val miniVisible = miniPreference ?: false
    val people = (snapshot?.participants.orEmpty().map { it.user } + currentLesson.students + currentLesson.teacher + user).distinctBy { it.id }
    fun videoName(target: PipVideoTarget?): String = people.firstOrNull { it.id == target?.identity }?.name
        ?: mediaState.participants.firstOrNull { it.identity == target?.identity }?.name?.takeIf { it.isNotBlank() }
        ?: "수업 영상"
    val latestExit by rememberUpdatedState(onExit)
    val latestFollow by rememberUpdatedState(onFollow)
    // Read after media is released, so keep the last connected microphone/camera state and the recording at the switch.
    val followMedia = remember { mutableStateOf(camera to microphone) }
    val followRecording = remember { mutableStateOf(false) }
    // Assigned below, once the recorder exists; the session calls it after continuing in the next lesson.
    val continued = remember { arrayOf<(Lesson) -> Unit>({}) }
    LaunchedEffect(mediaState.connected, mediaState.camera, mediaState.microphone) {
        if (mediaState.connected) followMedia.value = mediaState.camera to mediaState.microphone
    }
    val showMessage: (String) -> Unit = { message -> scope.launch { snackbar.showSnackbar(message) } }
    val report: (Throwable) -> Unit = { error ->
        if (error is CancellationException) throw error
        showMessage(error.message ?: "요청을 처리하지 못했어요.")
    }
    val latestReport by rememberUpdatedState(report)
    val session = remember(realtime, media, pip, remote) {
        MeetingSession(ApiMeetingSessionTransport(api, realtime, lesson.id), media, pip, remote,
            onExit = { ended ->
                val next = realtime.snapshot.value?.lesson?.nextLessonId
                val follow = latestFollow
                if (ended && next != null && follow != null) follow(next, followRecording.value, followMedia.value.first, followMedia.value.second)
                else latestExit(ended)
            }, report = showMessage,
            onContinued = if (onFollow != null) { next -> continued[0](next) } else null)
    }
    val sessionState by session.state.collectAsState()
    val (busy, exited, fatalError) = sessionState
    // The owner's screen recording starts once media is connected and ends with this screen's media.
    val recorder = media as? LessonRecorder
    val recordingState = recorder?.recording?.collectAsState()?.value ?: RecordingState()
    val latestRecorded by rememberUpdatedState(onRecorded)
    var recordingRequested by remember(admission) { mutableStateOf(false) }
    var recordingResuming by remember(admission) { mutableStateOf(false) }
    var recordAgain by remember(admission) { mutableStateOf(false) }
    fun beginRecording(recorder: LessonRecorder) {
        val lessonId = realtime.currentLessonId.value ?: lesson.id
        // Not tied to an effect: a reconnect must not cancel the pending OS consent dialog.
        scope.launch {
            try { recorder.startRecording { file -> if (file != null) latestRecorded(lessonId, file) } }
            catch (error: CancellationException) { throw error }
            catch (error: Exception) { showMessage(error.message ?: "화면 녹화를 시작하지 못했어요.") }
        }
    }
    LaunchedEffect(record, owner, mediaState.connected, recorder) {
        if (!record || !owner || recorder == null || !mediaState.connected || recordingRequested) return@LaunchedEffect
        recordingRequested = true
        beginRecording(recorder)
    }
    val latestContinued by rememberUpdatedState(onContinued)
    continued[0] = { next ->
        // The recording continues as the next lesson's file; if the capture cannot continue, ask again.
        val active = recorder?.takeIf { it.recording.value.active }
        if (active != null) scope.launch {
            try { active.splitRecording { file -> if (file != null) latestRecorded(next.id, file) } }
            catch (error: CancellationException) { throw error }
            catch (_: Exception) { active.stopRecording(); recordAgain = true }
        }
        latestContinued(next)
        next.subject?.let { showMessage((if (next.teacher.id == user.id) DesignContent.MeetingSubjectSwitched else DesignContent.RoomSubjectChangedStudent).replace("{subject}", it.name)) }
    }
    DisposableEffect(recorder) { onDispose { recorder?.stopRecording() } }
    val screenShare = remember(api, realtime, media, user.id) {
        ScreenShareSession(media, RealtimeScreenShareTransport(api, realtime), user.id, scope) { latestReport(it) }
    }
    val ownScreen = snapshot?.share?.takeIf { it.type == "screen" && it.ownerId == user.id && it.assistanceId == null }
    val compactSystemPip = platformName() == "Android" && (pipState.active || pipState.transitioning) && !exited && fatalError == null
    val assistanceSession = remember(api, realtime, remote, pip, user.id) {
        RemoteAssistanceSession(api, realtime, remote, pip, user.id, scope) { latestReport(it) }
    }
    val assistanceBusy by assistanceSession.busy.collectAsState()
    val pipEnabled = capabilities.supports(ContractProtocol.FeatureIds.MeetingPip) && pipState.supported &&
        mediaState.connected && !exited && !busy && fatalError == null && currentLesson.canJoin && pipTarget != null &&
        (!assistanceBusy || assistance?.status == "active")
    DisposableEffect(assistanceSession) { onDispose { assistanceSession.close() } }
    fun execute(block: suspend () -> Unit) { scope.launch { try { block() } catch (e: Throwable) { report(e) } } }

    // ---- Lesson room: no mode buttons. Materials enter classroom mode, the mirroring button enters mirroring.
    var roomBusy by remember { mutableStateOf(false) }
    val modeBusy = roomBusy
    var roomConfirm by remember { mutableStateOf<Pair<String, kotlinx.coroutines.CompletableDeferred<Boolean>>?>(null) }
    suspend fun askRoom(kind: String): Boolean {
        val answer = kotlinx.coroutines.CompletableDeferred<Boolean>()
        roomConfirm = kind to answer
        return try { answer.await() } finally { roomConfirm = null }
    }
    val onlineStudents = snapshot?.participants.orEmpty().filter { it.online && it.user.role == "student" && it.user.id != user.id && !privateView.hidden(it.user.id) }.map { it.user }
    var subjectPicker by remember { mutableStateOf(false) }
    fun startLesson() {
        if (!modeReady || roomBusy || phase != "preparing") return
        roomBusy = true
        scope.launch {
            try { realtime.send(ContractProtocol.Commands.LessonStart, EmptyPayload()) }
            catch (error: Throwable) { report(error) } finally { roomBusy = false }
        }
    }
    val stageCapture = remember { StageCapture() }
    /** Before a textbook, file or screen goes on stage: leave mirroring mode, asking first when the student's screen is in use. */
    suspend fun ensureClassroom(): Boolean {
        if (phase != "mirroring") return phase == "classroom"
        if ((assistance != null || snapshot?.share != null) && !askRoom("classroom")) return false
        val current = realtime.snapshot.value
        roomBusy = true
        return try {
            realtime.send(ContractProtocol.Commands.LessonModeSet, LessonModeSetPayload("classroom", "mirroring", current?.share?.id, current?.assistance?.id)).instruction?.phase == "classroom"
        } catch (error: CancellationException) { throw error } catch (error: Exception) { report(error); false } finally { roomBusy = false }
    }
    fun startMirroring() {
        if (!modeReady || roomBusy || !started) return
        if (onlineStudents.isEmpty()) { showMessage(DesignContent.RoomMirroringNoStudent); return }
        scope.launch {
            try {
                if (snapshot?.share != null && !askRoom("mirroring")) return@launch
                roomBusy = true
                val current = realtime.snapshot.value
                if (current?.instruction?.phase != "mirroring") {
                    val updated = realtime.send(ContractProtocol.Commands.LessonModeSet, LessonModeSetPayload("mirroring", "classroom", current?.share?.id, null))
                    if (updated.instruction?.phase != "mirroring") return@launch
                } else current.share?.let { screenShare.stop(it.id) }
                if (onlineStudents.size == 1) realtime.send(ContractProtocol.Commands.AssistanceRequest, AssistanceRequestPayload(onlineStudents[0].id))
                else showMirroringStudents = true
            } catch (error: Throwable) { report(error) } finally { roomBusy = false }
        }
    }
    val mirroringState = when { mirroredOnStage != null -> MirroringState.Active; assistance != null -> MirroringState.Pending; else -> MirroringState.Idle }
    // After something was shared, an empty stage is the closing greeting.
    var hadShare by remember(lesson.id) { mutableStateOf(false) }
    var everConnected by remember(lesson.id) { mutableStateOf(false) }
    SideEffect { if (snapshot?.share != null) hadShare = true; if (mediaState.connected) everConnected = true }

    val privateEndsShare = snapshot?.share != null || assistance != null
    suspend fun setPrivateLesson(studentId: String?) {
        privateBusy = true
        try {
            realtime.send(ContractProtocol.Commands.LessonPrivateSet, PrivateLessonSetPayload(studentId, privateView.studentId, snapshot?.share?.id, assistance?.id))
        } finally { privateBusy = false }
    }
    fun endPrivateLesson() {
        if (privateEndsShare) privateEndConfirm = true else execute { setPrivateLesson(null) }
    }
    LaunchedEffect(waitingPrivate, panel) { if (waitingPrivate && panel == Panel.Chat) panel = null }
    var wasWaitingPrivate by remember(lesson.id) { mutableStateOf(waitingPrivate) }
    LaunchedEffect(waitingPrivate, privateView.active) {
        if (wasWaitingPrivate && !waitingPrivate && !privateView.active) showMessage(DesignContent.MeetingPrivateEnded)
        wasWaitingPrivate = waitingPrivate
    }

    val subjectSwitch = onFollow != null && owner && capabilities.supports(ContractProtocol.FeatureIds.ClassroomSubjectSwitch) &&
        capabilities.supports(ContractProtocol.FeatureIds.ClassroomSubjects)
    // Phone width (opened from the more menu) shows the subject cards in one column, as in the lesson form.
    var subjectPickerCompact by remember { mutableStateOf(false) }
    var subjectTarget by remember { mutableStateOf<TeacherSubject?>(null) }
    var subjectBusy by remember { mutableStateOf(false) }
    var subjects by remember { mutableStateOf<List<TeacherSubject>?>(null) }
    var subjectsFailed by remember { mutableStateOf(false) }
    var subjectRetry by remember { mutableIntStateOf(0) }
    var subjectLessons by remember { mutableStateOf<List<Lesson>>(emptyList()) }
    val subjectStudentId = currentLesson.students.singleOrNull()?.id
    LaunchedEffect(subjectPicker, subjectRetry, subjectStudentId) {
        if (!subjectPicker) return@LaunchedEffect
        subjectsFailed = false
        try { subjects = api.subjects(subjectStudentId) }
        catch (error: CancellationException) { throw error }
        catch (_: Exception) { subjectsFailed = true }
        // Only for each subject's latest completed lesson on the cards.
        try { subjectLessons = api.lessons() }
        catch (error: CancellationException) { throw error }
        catch (_: Exception) { }
    }
    fun switchSubject(target: TeacherSubject) {
        if (subjectBusy) return
        subjectBusy = true
        scope.launch {
            try {
                followRecording.value = recorder?.recording?.value?.active == true
                val next = api.switchSubject(currentLesson.id, target.id)
                subjectTarget = null
                subjectPicker = false
                // The first subject names this same lesson; only a change moves on to a new one.
                showMessage(if (next.id == currentLesson.id) DesignContent.RoomSubjectReady.replace("{subject}", target.name) else DesignContent.MeetingSubjectSwitching)
                // The ENDED snapshot with nextLessonId moves this session to the new lesson.
                realtime.accept(api.snapshot(currentLesson.id))
            } catch (error: CancellationException) { throw error }
            catch (error: Exception) { subjectTarget = null; showMessage(error.message ?: "과목을 바꾸지 못했어요.") }
            finally { subjectBusy = false }
        }
    }
    LaunchedEffect(Unit) {
        if (switched) currentLesson.subject?.let { showMessage((if (owner) DesignContent.MeetingSubjectSwitched else DesignContent.RoomSubjectChangedStudent).replace("{subject}", it.name)) }
    }
    // The teacher names the lesson before the student arrives (classroom.schedule lessons have no subject yet).
    var firstSubjectAsked by remember(lesson.id) { mutableStateOf(false) }
    LaunchedEffect(roomLayout, subjectSwitch, subscribed, currentLesson.status, currentLesson.subject?.id) {
        if (firstSubjectAsked || !roomLayout || !subjectSwitch || !subscribed || snapshot == null || currentLesson.status != "LIVE" || currentLesson.subject != null) return@LaunchedEffect
        firstSubjectAsked = true
        subjectPicker = true
    }

    LaunchedEffect(showMaterials, panel) {
        if (!showMaterials && panel == Panel.Materials) panel = null
    }
    LaunchedEffect(phase) {
        if (phase != "mirroring") showMirroringStudents = false
    }

    DisposableEffect(session) {
        session.start(admission, camera, microphone)
        onDispose { session.close() }
    }
    DisposableEffect(screenShare) {
        screenShare.observe()
        onDispose { screenShare.close() }
    }

    SideEffect {
        // The native close event is sticky until consumed; do not clear it during disconnection.
        if (!pipState.closedByUser) pip.update(pipEnabled, pipTarget.takeIf { pipEnabled })
    }
    LaunchedEffect(pipState.error) { pipState.error?.let { snackbar.showSnackbar(it) } }

    // A mirroring student gets lesson actions in the system PiP menu (and an Android text button bar); the OS supplies expand/close.
    val ownMirror = snapshot?.share?.takeIf { share ->
        assistance?.let { it.studentId == user.id && it.status == "active" && share.assistanceId == it.id } == true &&
            share.type == "screen" && share.ownerId == user.id
    }
    val pipActions = if (ownMirror == null) emptyList() else listOfNotNull(
        PipAction.CaptureScreen.takeIf { notesEnabled && admission.admissionId != null }, PipAction.StopMirroring)
    SideEffect { pip.setActions(pipActions) }
    val latestMirror by rememberUpdatedState(ownMirror)
    val latestCompactPip by rememberUpdatedState(compactSystemPip)
    var mirrorCaptureBusy by remember { mutableStateOf(false) }
    LaunchedEffect(pip) {
        // The app's own UI is hidden in PiP, so results there use a system notice.
        fun notice(message: String) { if (latestCompactPip) pip.showNotice(message) else showMessage(message) }
        pip.actions.collect { action ->
            val share = latestMirror ?: return@collect
            when (action) {
                PipAction.StopMirroring -> {
                    // Sharing ends with the student back in the full-screen classroom, not in a leftover PiP.
                    pip.restore()
                    share.assistanceId?.let { id -> execute { assistanceSession.stop(id) } }
                }
                PipAction.CaptureScreen -> if (!mirrorCaptureBusy) {
                    mirrorCaptureBusy = true
                    scope.launch {
                        try {
                            val admissionId = admission.admissionId ?: error(DesignContent.MirroringCaptureFailed)
                            val image = remote.captureScreenFrame() ?: error(DesignContent.MirroringCaptureFailed)
                            api.saveNoteCapture(activeLessonId, image, uniqueId(), share.id, share.page, admissionId)
                            notice(DesignContent.NotesCaptureSaved)
                        } catch (error: CancellationException) { throw error }
                        catch (error: Throwable) { notice(error.message ?: DesignContent.MirroringCaptureFailed) }
                        finally { mirrorCaptureBusy = false }
                    }
                }
            }
        }
    }

    BackHandler { confirmLeave = true }
    // Registered after the leave handler so system Back closes an open panel (chat, participants, more) first.
    BackHandler(enabled = panel != null) { panel = null }
    LaunchedEffect(realtime) {
        realtime.errors.collectLatest { snackbar.showSnackbar(it) }
    }
    // Teacher requests reach only this student's socket; the server has already checked the teacher.
    LaunchedEffect(realtime, user.id) {
        realtime.mediaRequests.collect { request ->
            if (request.userId != user.id) return@collect
            val notices = mutableListOf<String>()
            request.microphone?.let { notices += if (it) DesignContent.ParticipantNoticeMicOn else DesignContent.ParticipantNoticeMicOff }
            request.camera?.let { notices += if (it) DesignContent.ParticipantNoticeCameraOn else DesignContent.ParticipantNoticeCameraOff }
            showMessage(notices.joinToString(" "))
            execute {
                request.microphone?.let { media.setMicrophone(it) }
                request.camera?.let { media.setCamera(it) }
            }
        }
    }
    val ownAnnotation = snapshot?.participants?.firstOrNull { it.user.id == user.id }?.annotationAllowed
    var previousAnnotation by remember(lesson.id) { mutableStateOf(ownAnnotation) }
    LaunchedEffect(ownAnnotation) {
        val previous = previousAnnotation
        previousAnnotation = ownAnnotation
        if (!owner && phase != null && previous != null && ownAnnotation != null && previous != ownAnnotation) {
            showMessage(if (ownAnnotation) DesignContent.ParticipantAnnotationAllowed else DesignContent.ParticipantAnnotationRevoked)
        }
    }
    val participantControls = if (capabilities.supports(ContractProtocol.FeatureIds.MeetingParticipantControls) && snapshot != null) {
        ParticipantControlState(user.id, currentLesson.teacher.id, phase != null, snapshot.participants,
            control = { payload -> realtime.send(ContractProtocol.Commands.ParticipantControl, payload) },
            setMicrophone = { media.setMicrophone(it) }, setCamera = { media.setCamera(it) }, report = report, room = roomLayout)
    } else null
    LaunchedEffect(snapshot?.messages?.lastOrNull()?.id, panel) { chat.update(snapshot?.messages, panel == Panel.Chat) }
    LaunchedEffect(notification?.id) {
        val id = notification?.id ?: return@LaunchedEffect
        delay(8_000)
        chat.dismiss(id)
    }

    // One panel body for both the docked column and the narrow-screen overlay.
    val shareScreen: () -> Unit = {
        if (ownScreen != null) screenShare.stop(ownScreen.id)
        else if (mediaState.screenCaptureId != 0L) screenShare.stopCapture()
        else scope.launch { try { if (ensureClassroom()) screenShare.startCapture() } catch (error: Throwable) { report(error) } }
    }
    val panelContent: @Composable (shown: Panel?, closeAfterTextbook: Boolean) -> Unit = { shown, closeAfterTextbook ->
        shown?.let { current ->
            MeetingPanel(current, api, currentLesson, user, snapshot, realtime, onClose = { panel = null }, report = report,
                chatDraft = chatDraft, media = media, mediaState = mediaState, onPanel = { panel = it }, unread = unread,
                miniVisible = miniVisible, onMini = { miniPreference = !miniVisible }, pipState = pipState, pipEnabled = pipEnabled,
                textbookEnabled = textbookEnabled, textbookConnected = modeReady, closeAfterTextbook = closeAfterTextbook,
                onSubject = if (subjectSwitch) ({ panel = null; subjectPicker = true }) else null,
                roomMode = roomLayout, ensureClassroom = if (roomLayout) ({ ensureClassroom() }) else null, stageCapture = stageCapture,
                onShareScreen = shareScreen.takeIf { roomLayout && owner }, screenSharing = ownScreen != null || mediaState.screenCaptureId != 0L,
                onPip = { execute { api.requireFeature(ContractProtocol.FeatureIds.MeetingPip); try { pip.enter() } catch (error: Throwable) { if (error is CancellationException || pip.state.value.error == null) throw error } } })
        }
    }

    MeetingStageTheme {
    val canvas = if (!roomLayout) Palette.MeetingCanvas else Palette.Canvas
    // The entering overlay is dark; after it the lesson room is light for both teacher and student.
    val lightBars = roomLayout && everConnected
    DisposableEffect(lightBars) { roomLightBars.value = lightBars; onDispose { roomLightBars.value = false } }
    BoxWithConstraints(Modifier.fillMaxSize().background(canvas)) {
        var retainedSize by remember { mutableStateOf<DpSize?>(null) }
        val currentSize = DpSize(maxWidth, maxHeight)
        SideEffect { if (!compactSystemPip) retainedSize = currentSize }
        val frozenSize = retainedSize.takeIf { compactSystemPip }
        val mainSize = if (frozenSize != null) Modifier.requiredSize(frozenSize.width, frozenSize.height) else Modifier.fillMaxSize()
        // Preserve document/annotation/chat state while only the compact native renderer is visible.
        val presentation = if (compactSystemPip) Modifier.alpha(0f).clearAndSetSemantics {} else Modifier
        CompositionLocalProvider(LocalMeetingVideoRendering provides !compactSystemPip) {
        BoxWithConstraints(mainSize.then(presentation).background(canvas).safeDrawingPadding()) {
            val windowWidth = maxWidth
            val compact = windowWidth <= LayoutToken.MeetingCompactBreakpoint
            SideEffect { subjectPickerCompact = compact }
            val overlayPanel = maxWidth <= LayoutToken.MeetingOverlayBreakpoint
            val dockedTextbook = !overlayPanel && textbookLayout && panel == Panel.Materials
            // Wide owner screens keep participant videos and the materials card in a right rail; a panel replaces the card.
            val teacherRail = owner && roomLayout && started && !overlayPanel && !compactSystemPip
            val sideWidth = if (overlayPanel) LayoutToken.MeetingPanelWidth else if (maxWidth <= LayoutToken.MeetingMediumBreakpoint) LayoutToken.MeetingPanelNarrowWidth else LayoutToken.MeetingPanelWidth
            val bodyPadding = if (compact) Space.S10 else if (maxWidth <= LayoutToken.MeetingMediumBreakpoint) Space.S16 else Space.S20
            CompositionLocalProvider(LocalMeetingCompact provides compact, LocalMeetingViewportWidth provides maxWidth, LocalMeetingShort provides (maxHeight <= LayoutToken.MeetingShortHeight && !compact),
                LocalParticipantControls provides participantControls, LocalRoomLayout provides roomLayout, LocalLightStage provides roomLayout) {
            Column(Modifier.fillMaxSize()) {
                val activeShare = snapshot?.share
                val shareLabel = activeShare?.let { share ->
                    val ownerName = snapshot.participants.firstOrNull { it.user.id == share.ownerId }?.user?.name
                        ?: people.firstOrNull { it.id == share.ownerId }?.name ?: "참여자"
                    if (share.type == "screen") "$ownerName 님의 화면 공유 중" else "${share.material?.name ?: "수업 자료"} 공유 중"
                }
                val stopCurrentShare: (() -> Unit)? = activeShare?.takeIf { owner || it.ownerId == user.id }?.let { share ->
                    {
                        val currentAssistance = mirroredOnStage
                        if (currentAssistance != null && currentAssistance.shareId == share.id) execute { assistanceSession.stop(currentAssistance.id) }
                        else screenShare.stop(share.id)
                    }
                }
                if (roomLayout) RoomTopBar(currentLesson, owner, currentLesson.subject?.name.takeIf { capabilities.supports(ContractProtocol.FeatureIds.ClassroomSubjects) },
                    if (started) ((if (snapshot != null) snapshot.instruction else currentLesson.instruction)?.startedAt ?: currentLesson.startedAt) else null,
                    snapshot?.serverTime, showTimer = snapshot != null, recording = recordingState.active,
                    connected = mediaState.connected && socketConnected, reconnecting = mediaState.reconnecting, unread = unread, chatOpen = panel == Panel.Chat,
                    microphone = mediaState.microphone, camera = mediaState.camera, compact = compact,
                    onMicrophone = { execute { media.setMicrophone(!mediaState.microphone) } },
                    onCamera = { execute { media.setCamera(!mediaState.camera) } },
                    onChat = { panel = if (panel == Panel.Chat) null else Panel.Chat }, onSubject = if (subjectSwitch) ({ subjectPicker = true }) else null,
                    subjectEnabled = socketConnected && !busy && !subjectBusy && currentLesson.status == "LIVE", onEnd = { confirmLeave = true }, onLeave = { confirmLeave = true },
                    shareLabel = shareLabel, onStopShare = stopCurrentShare)
                else MeetingHeader(currentLesson, mediaState, socketConnected, snapshot?.serverTime, grid, compact, windowWidth,
                    instructionPhase = phase, instructionStartedAt = snapshot?.instruction?.startedAt,
                    subjectName = currentLesson.subject?.name.takeIf { capabilities.supports(ContractProtocol.FeatureIds.ClassroomSubjects) },
                    showLayout = !teacherRail && snapshot?.share == null && !waitingPrivate, recording = recordingState.active,
                    shareLabel = shareLabel, onStopShare = stopCurrentShare, onLayout = { grid = !grid })
                if (recordingState.active && recordingState.interrupted && recorder != null && !compactSystemPip) {
                    RecordingInterrupted(Modifier.fillMaxWidth().padding(horizontal = bodyPadding, vertical = Space.S4), enabled = !recordingResuming && !mediaState.screenSharing) {
                        recordingResuming = true
                        scope.launch {
                            try { recorder.resumeRecording() }
                            catch (error: CancellationException) { throw error }
                            catch (error: Exception) { showMessage(error.message ?: "화면 녹화를 이어가지 못했어요.") }
                            finally { recordingResuming = false }
                        }
                    }
                }
                if (privateView.active && !waitingPrivate && !compactSystemPip) {
                    val studentName = people.firstOrNull { it.id == privateView.studentId }?.name ?: "학생"
                    PrivateLessonStatus(if (owner) DesignContent.MeetingPrivateActiveTeacher.replace("{name}", studentName) else DesignContent.MeetingPrivateActiveStudent,
                        Modifier.fillMaxWidth().padding(start = Space.S14, end = Space.S14, bottom = Space.S8),
                        onEnd = if (owner && privateSupported) ::endPrivateLesson else null, enabled = modeReady && !privateBusy && !busy)
                }
                // The owner rail's stage guide shows a pending/preparing request and its cancel button itself.
                if (assistanceEnabled && assistance != null && (owner || assistance.studentId == user.id) && !(owner && roomLayout && snapshot?.share == null) && mirroredOnStage == null) {
                    RemoteAssistanceControls(assistance, user, remoteState.supported && (pipState.supported || !remote.showsPointerOverOtherApps), assistanceBusy,
                        Modifier.fillMaxWidth().padding(horizontal = bodyPadding, vertical = Space.S4),
                        onApprove = { assistanceSession.approve(assistance.id) },
                        onDecline = { execute { realtime.send(ContractProtocol.Commands.AssistanceRespond, AssistanceRespondPayload(assistance.id, false)) } },
                        onStop = { execute { assistanceSession.stop(assistance.id) } },
                        requestCancel = owner && phase != null && assistance.status == "pending",
                        studentName = people.firstOrNull { it.id == assistance.studentId }?.name, pointer = remote.showsPointerOverOtherApps)
                }
                if (!socketConnected && snapshot != null) {
                    Text("실시간 상태를 다시 연결하고 있어요. 연결 후 자동으로 복원됩니다.",
                        Modifier.fillMaxWidth().padding(horizontal = bodyPadding).background(Palette.WarningSurface, RoundedCornerShape(Corner.R8)).padding(Space.S10),
                        style = MaterialTheme.typography.bodySmall, color = Palette.Ink)
                }
                Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal = bodyPadding).padding(top = if (roomLayout) Space.S12 else 0.dp, bottom = Space.S12)) {
                    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(Space.S16)) {
                        Box(Modifier.weight(1f).fillMaxHeight()) {
                            val current = snapshot
                            if (waitingPrivate) PrivateLessonWaiting(Modifier.fillMaxSize())
                            else if (current?.share != null) SharedStage(api, current, user, media, realtime, Modifier.fillMaxSize(), report,
                                onStopShare = { id -> val session = mirroredOnStage; if (session != null && session.shareId == id) execute { assistanceSession.stop(session.id) } else screenShare.stop(id) },
                                assistancePointer = remote.showsPointerOverOtherApps,
                                captureEnabled = notesEnabled && admission.admissionId != null && !compactSystemPip,
                                onCapture = capture::capture, stageCapture = stageCapture,
                                textbookLayout = textbookLayout, dockedParticipants = dockedTextbook || teacherRail)
                            else if (roomLayout && owner && assistance != null) TeacherStageGuide(current, enabled = false, onShare = {}, onPickStudent = {},
                                onCancelRequest = { execute { assistanceSession.stop(assistance.id) } }, cancelEnabled = !assistanceBusy,
                                modifier = Modifier.fillMaxSize(), light = true)
                            else if (teacherRail) RoomStageGuide(Modifier.fillMaxSize())
                            else if (roomLayout) RoomFaces(currentLesson, user, current, media, visibleMedia, compact, Modifier.fillMaxSize()) {
                                if (owner) { if (!started) RoomGreetBar(currentLesson, current, currentLesson.subject?.name, compact, enabled = modeReady && !modeBusy && !busy,
                                    onStart = { if (subjectSwitch && currentLesson.subject == null) subjectPicker = true else startLesson() },
                                    onSubject = if (subjectSwitch) ({ subjectPicker = true }) else null) }
                                else com.woongjin.thinkmeet.ui.LessonText(if (hadShare) DesignContent.RoomStudentBye else DesignContent.RoomStudentGreet, Modifier.fillMaxWidth().padding(vertical = Space.S4),
                                    color = Palette.Muted, fontSize = Type.Support, fontWeight = DesignWeight.SemiBold, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                            }
                            else ParticipantGallery(current, currentLesson, user, media, visibleMedia, grid, Modifier.fillMaxSize())
                            if (miniVisible && miniTarget != null && !pipState.active && !pipState.transitioning && fatalError == null && !exited && !busy) {
                                FloatingMiniVideo(media, visibleMedia, miniTarget, videoName(miniTarget), !compact, miniPosition,
                                    onClose = { miniPreference = false }, modifier = Modifier.fillMaxSize())
                            }
                        }
                        if (teacherRail || (!overlayPanel && panel != null)) {
                            BoxWithConstraints(Modifier.width(sideWidth).fillMaxHeight()) {
                            // The room rail keeps about 370dp for the materials panel (tabs, add button, book and its pages) plus the
                            // mirroring button; the videos take what is left (two tiles up to 200dp) and page when both do not fit.
                            val railVideos = (maxHeight - if (teacherRail) 440.dp else 300.dp).coerceIn(184.dp, 408.dp)
                            Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(if (teacherRail) Space.S10 else Space.S8)) {
                                val current = snapshot
                                // Room rail: student and own tiles, then the materials panel (chat takes its place), then mirroring.
                                if (current != null && teacherRail) {
                                    SharedParticipants(current, user, media, visibleMedia, Modifier.fillMaxWidth().height(railVideos), horizontal = false, docked = true, rail = true)
                                } else if (current != null && dockedTextbook) {
                                    SharedParticipants(current, user, media, visibleMedia, Modifier.fillMaxWidth(), horizontal = true, docked = true)
                                }
                                MeetingLightPanel(Modifier.weight(1f).fillMaxWidth(), room = teacherRail) {
                                    panelContent(panel ?: Panel.Materials.takeIf { teacherRail }, false)
                                }
                                if (teacherRail) MirroringButton(mirroringState, modeReady && !modeBusy && !busy && assistanceEnabled && !assistanceBusy, Modifier.fillMaxWidth(),
                                    onStart = ::startMirroring, onStop = { assistance?.let { session -> execute { assistanceSession.stop(session.id) } } })
                            }
                            }
                        }
                    }
                    if (!compactSystemPip && overlayPanel && panel != null) {
                        ScreenOverlayOpen { panel = null }
                        // Match the web's side overlay; no separate native dialog covers system PiP.
                        Box(Modifier.fillMaxSize().background(Palette.Black.copy(alpha = .33f)).clickable { panel = null })
                        MeetingLightPanel(Modifier.align(Alignment.CenterEnd).width(sideWidth.coerceAtMost(windowWidth - Space.S32)).fillMaxHeight(), overlay = true) {
                            panelContent(panel, true)
                        }
                    }
                }
                if (roomLayout) {
                    if (owner && started && !teacherRail && !compactSystemPip) RoomActions(panel == Panel.Materials, mirroringState, modeReady && !modeBusy && !busy && assistanceEnabled && !assistanceBusy,
                        onMaterials = { panel = if (panel == Panel.Materials) null else Panel.Materials }, onStart = ::startMirroring,
                        onStop = { assistance?.let { session -> execute { assistanceSession.stop(session.id) } } })
                } else
                MeetingControls(
                    compact = compact, owner = owner, microphone = mediaState.microphone, camera = mediaState.camera,
                    sharing = ownScreen != null || mediaState.screenCaptureId != 0L || (assistance?.studentId == user.id && mediaState.screenSharing),
                    raised = snapshot?.participants?.find { it.user.id == user.id }?.raised == true,
                    count = mediaState.participants.size.coerceAtLeast(1), panel = panel, unread = unread, busy = busy,
                    showShare = phase == null && (canShare || ownScreen != null || mediaState.screenCaptureId != 0L ||
                        (assistance?.studentId == user.id && mediaState.screenSharing)), showMaterials = showMaterials && !teacherRail,
                    onMicrophone = { execute { media.setMicrophone(!mediaState.microphone) } },
                    onCamera = { execute { media.setCamera(!mediaState.camera) } },
                    onHand = { execute { realtime.send(ContractProtocol.Commands.HandSet, HandSetPayload(snapshot?.participants?.find { it.user.id == user.id }?.raised != true)) } },
                    onPanel = { next -> panel = if (panel == next) null else next },
                    onShare = {
                        if (assistance?.studentId == user.id) execute {
                            if (mediaState.screenSharing) assistanceSession.stop(assistance.id)
                            else error(DesignContent.RemoteAssistUseApproval)
                        } else if (ownScreen != null) screenShare.stop(ownScreen.id)
                        else if (mediaState.screenCaptureId != 0L) screenShare.stopCapture()
                        else screenShare.startCapture()
                    },
                    onExit = { confirmLeave = true },
                    showChat = !waitingPrivate,
                )
            }
            if (!compactSystemPip && notification != null && panel != Panel.Chat && !waitingPrivate) {
                MeetingChatNotification(notification, onOpen = { panel = Panel.Chat }, onDismiss = { chat.dismiss() },
                    modifier = Modifier.align(Alignment.BottomEnd).padding(horizontal = if (compact) Space.S12 else Space.S24).padding(bottom = if (compact) 100.dp else 112.dp).widthIn(max = 360.dp).fillMaxWidth())
            }
            SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = Space.S96))
            if (lessonModes && !everConnected && fatalError == null && (roomLayout || snapshot == null) && !compactSystemPip)
                RoomEntering(owner, currentLesson.teacher.name, compact, Modifier.fillMaxSize())
            }
        }
        }
        if (user.role == "student" && !waitingPrivate && subscribed && snapshot?.share != null &&
            capabilities.supports(ContractProtocol.FeatureIds.ClassroomEmoticons)) {
            StudentEmoticon(realtime.emoticons, snapshot.share.id, remote.takeIf { mirroredOnStage?.studentId == user.id },
                maxWidth <= LayoutToken.MeetingCompactBreakpoint, Modifier.align(Alignment.Center))
        }
        if (compactSystemPip) CompactVideo(media, mediaState, pipTarget, videoName(pipTarget), Modifier.fillMaxSize())
    }
    }
    if (notesEnabled && !compactSystemPip) capture.preview?.let { preview ->
        val share = snapshot?.share
        val changed = share == null || share.id != preview.shareId || share.page != preview.page || share.assistanceId != null
        MeetingLightTheme {
            NoteDialog(DesignContent.NotesCapture, capture.busy, onClose = capture::close) {
                NotePreview(preview.draft.bytes, "저장할 수업 화면")
                if (owner) Text(if (privateView.active) DesignContent.NotesPrivateNotice else DesignContent.NotesShareNotice)
                (if (changed) DesignContent.NotesShareChanged else capture.error)?.let { Text(it, color = Palette.DangerText) }
                DesignButton(if (capture.busy) "저장 중…" else "저장하기", {
                    val id = admission.admissionId ?: return@DesignButton
                    if (!changed) capture.save(id) { showMessage(DesignContent.NotesCaptureSaved) }
                }, enabled = !changed && !capture.busy && socketConnected && mediaState.connected)
            }
        }
    }
    roomConfirm?.takeUnless { compactSystemPip }?.let { (kind, answer) ->
        MeetingLightTheme {
            AlertDialog(onDismissRequest = { answer.complete(false) },
                title = { Text(if (kind == "classroom") DesignContent.RoomTextbookEndsMirroringTitle else DesignContent.RoomMirroringEndsShareTitle) },
                text = { Text(if (kind == "classroom") DesignContent.RoomTextbookEndsMirroring else DesignContent.RoomMirroringEndsShare) },
                confirmButton = { TextButton(enabled = modeReady, onClick = { answer.complete(true) }) { Text(DesignContent.MeetingLessonSwitchAction) } },
                dismissButton = { TextButton(onClick = { answer.complete(false) }) { Text("취소") } })
        }
    }
    if (showMirroringStudents && owner && phase == "mirroring" && !compactSystemPip) {
        MeetingLightTheme {
            MirroringStudentDialog(
                students = onlineStudents,
                connected = modeReady,
                blocked = when {
                    assistance != null -> DesignContent.MeetingMirroringRequestInProgress
                    snapshot?.share != null -> DesignContent.RemoteAssistStopShareFirst
                    else -> null
                },
                onClose = { showMirroringStudents = false },
                onRequest = { studentId ->
                    realtime.send(ContractProtocol.Commands.AssistanceRequest, AssistanceRequestPayload(studentId))
                },
            )
        }
    }
    if (showPrivateLesson && owner && privateSupported && snapshot != null && !compactSystemPip) {
        MeetingLightTheme {
            PrivateLessonDialog(
                students = snapshot.participants.filter { it.online && it.user.role == "student" && it.user.id != user.id }.map { it.user },
                currentStudentId = privateView.studentId, connected = modeReady, endsShare = privateEndsShare,
                onClose = { showPrivateLesson = false }, onSet = { setPrivateLesson(it) },
            )
        }
    }
    if (privateEndConfirm && !compactSystemPip) MeetingLightTheme {
        AlertDialog(onDismissRequest = { privateEndConfirm = false },
            title = { Text(DesignContent.MeetingPrivateEnd) },
            text = { Text(DesignContent.MeetingPrivateShareNotice) },
            confirmButton = { TextButton(enabled = modeReady && !privateBusy, onClick = { privateEndConfirm = false; execute { setPrivateLesson(null) } }) { Text(DesignContent.MeetingPrivateEnd) } },
            dismissButton = { TextButton(onClick = { privateEndConfirm = false }) { Text("취소") } })
    }
    if (subjectSwitch && subjectPicker && subjectTarget == null && !compactSystemPip) MeetingLightTheme {
        // A lesson made without a subject takes its first one in place: nothing ends, so there is nothing to confirm.
        val first = currentLesson.subject == null
        LessonSubjectPickerDialog(subjects, subjectsFailed, { subjectRetry++ }, currentLesson.subject?.id, subjectLessons, currentLesson.teacher.id,
            wide = !subjectPickerCompact, required = true, onClose = { subjectPicker = false },
            title = DesignContent.RoomFirstSubjectTitle.takeIf { first }, description = DesignContent.RoomFirstSubjectCopy.takeIf { first }) { selected ->
            if (selected == null || selected.id == currentLesson.subject?.id) return@LessonSubjectPickerDialog
            if (first) switchSubject(selected) else subjectTarget = selected
        }
    }
    subjectTarget?.takeUnless { compactSystemPip }?.let { target ->
        MeetingLightTheme {
            AlertDialog(onDismissRequest = { if (!subjectBusy) subjectTarget = null },
                title = { Text(DesignContent.MeetingSubjectSwitchTitle.replace("{subject}", target.name)) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                        Text(DesignContent.MeetingSubjectSwitchCopy.replace("{subject}", target.name))
                        if (snapshot?.share != null || assistance != null) Text(DesignContent.MeetingSubjectSwitchShareCopy, color = Palette.Muted)
                        if (recordingState.active) Text(DesignContent.MeetingSubjectSwitchRecordingCopy, color = Palette.Muted)
                    }
                },
                confirmButton = { TextButton(enabled = !subjectBusy && socketConnected, onClick = { switchSubject(target) }) { Text(if (subjectBusy) "바꾸는 중…" else DesignContent.MeetingSubjectSwitchAction) } },
                dismissButton = { TextButton(enabled = !subjectBusy, onClick = { subjectTarget = null }) { Text("취소") } })
        }
    }
    if (recordAgain && recorder != null && !compactSystemPip) MeetingLightTheme {
        RecordingPromptDialog(onChoice = { record -> recordAgain = false; if (record) beginRecording(recorder) }, onDismiss = { recordAgain = false })
    }
    if (confirmLeave && !compactSystemPip && roomLayout) MeetingLightTheme {
        AlertDialog(onDismissRequest = { if (!busy) confirmLeave = false },
            title = { Text(if (owner) DesignContent.RoomEndTitle else DesignContent.RoomLeaveTitle) },
            text = { Text(if (owner) DesignContent.RoomEndCopy else DesignContent.RoomLeaveCopy) },
            confirmButton = { TextButton(enabled = !busy, onClick = { session.leave(owner) }) { Text(if (owner) DesignContent.RoomEnd else DesignContent.RoomLeaveAction, color = Palette.Danger) } },
            dismissButton = { TextButton(enabled = !busy, onClick = { confirmLeave = false }) { Text("취소") } })
    }
    else if (confirmLeave && !compactSystemPip) AlertDialog(
        onDismissRequest = { if (!busy) confirmLeave = false },
        title = { Text(if (owner) "수업에서 나갈까요?" else "수업을 나갈까요?") },
        text = { Text(if (owner) "혼자 나가면 수업이 계속됩니다. 모두 종료하면 참여자의 연결이 종료됩니다." else "수업이 진행 중이면 다시 입장할 수 있어요.") },
        confirmButton = {
            if (owner) TextButton(enabled = !busy, onClick = { session.leave(true) }) { Text("모두 종료", color = MaterialTheme.colorScheme.error) }
            else TextButton(enabled = !busy, onClick = { session.leave(false) }) { Text("나가기") }
        },
        dismissButton = {
            Row {
                TextButton(enabled = !busy, onClick = { confirmLeave = false }) { Text("취소") }
                if (owner) TextButton(enabled = !busy, onClick = { session.leave(false) }) { Text("나만 나가기") }
            }
        },
    )
    if (fatalError != null && !compactSystemPip) AlertDialog(
        onDismissRequest = {}, title = { Text("수업 연결을 확인해 주세요") }, text = { Text(fatalError) },
        confirmButton = { TextButton(onClick = session::returnToLessons) { Text("수업으로 돌아가기") } },
    )
}

/** Shown when the OS ended screen capture (for example a new screen share); sound keeps recording meanwhile. */
@Composable
private fun RecordingInterrupted(modifier: Modifier, enabled: Boolean, onResume: () -> Unit) {
    Row(modifier.background(Palette.WarningSurface, RoundedCornerShape(Corner.R8)).padding(horizontal = Space.S12, vertical = Space.S8),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S10)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Space.S2)) {
            Text(DesignContent.RecordingResumeTitle, style = MaterialTheme.typography.bodyMedium.copy(fontSize = Type.Support, lineHeight = Type.Support * 1.5f), color = Palette.Ink)
            Text(DesignContent.RecordingResumeCopy, style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f), color = Palette.WarningText)
        }
        TextButton(onResume, enabled = enabled, modifier = Modifier.heightIn(min = Space.S44)) {
            Text(DesignContent.RecordingResumeAction, style = MaterialTheme.typography.bodyMedium.copy(fontSize = Type.Support), color = Palette.Ink)
        }
    }
}
