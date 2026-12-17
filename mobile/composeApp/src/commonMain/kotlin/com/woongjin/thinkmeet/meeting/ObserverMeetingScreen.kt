package com.woongjin.thinkmeet.meeting

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.woongjin.thinkmeet.data.*
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout as LayoutToken
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import com.woongjin.thinkmeet.platform.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** meeting.observer: what a snapshot or media event means for the read-only lesson. */
internal sealed interface ObservationStep {
    /** classroom.subject-switch: the same room continues as [lessonId]; only the snapshot subscription moves. */
    data class Follow(val lessonId: String) : ObservationStep
    /** The observation is over; [notice] is shown on the observation list. */
    data class Exit(val notice: String) : ObservationStep
}

internal fun observationStep(snapshot: MeetingSnapshot?, failure: MediaFailure?, roomError: String? = null): ObservationStep? = when {
    snapshot?.lesson?.status == "ENDED" && snapshot.lesson.nextLessonId != null -> ObservationStep.Follow(snapshot.lesson.nextLessonId!!)
    snapshot?.lesson?.status == "ENDED" || snapshot?.lesson?.status == "CANCELLED" -> ObservationStep.Exit(DesignContent.ObserverEnded)
    failure == MediaFailure.Replaced -> ObservationStep.Exit("다른 기기에서 참관을 시작했어요.")
    failure == MediaFailure.Removed -> ObservationStep.Exit("참관 권한이 없어 연결이 끊어졌어요.")
    roomError != null -> ObservationStep.Exit(roomError)
    else -> null
}

/**
 * The read-only lesson of an admin or parent account (web: Observe.tsx ObserverMeeting). It connects to LiveKit with
 * a hidden subscribe-only token, never publishes or sends commands, and offers sound, people, chat and leave only.
 */
@Composable
fun ObserverMeetingScreen(api: ThinkMeetApi, lesson: Lesson, user: User, onExit: (notice: String?) -> Unit) {
    val scope = rememberCoroutineScope()
    val media = rememberMediaController()
    val mediaState by media.state.collectAsState()
    val realtime = remember(api, lesson.id) { MeetingRealtime(api, scope, lesson.id) }
    val snapshot by realtime.snapshot.collectAsState()
    val socketConnected by realtime.connected.collectAsState()
    val capabilities by api.capabilities.collectAsState()
    val latestExit by rememberUpdatedState(onExit)
    var exited by remember { mutableStateOf(false) }
    var roomError by remember { mutableStateOf<String?>(null) }
    var panel by remember { mutableStateOf<Panel?>(null) }
    val snackbar = remember { SnackbarHostState() }
    val chatDraft = remember { MeetingChatDraft() }
    fun exit(notice: String?) {
        if (exited) return
        exited = true
        scope.launch { withContext(NonCancellable) { runCatching { media.disconnect() } }; realtime.close(); latestExit(notice) }
    }
    LaunchedEffect(realtime) {
        realtime.start()
        try {
            val admission = api.observe(lesson.id)
            media.connect(admission.livekitUrl, admission.token, camera = false, microphone = false)
            realtime.accept(api.snapshot(lesson.id))
        } catch (error: CancellationException) { throw error }
        catch (error: Exception) { exit(error.message ?: "참관을 시작하지 못했어요.") }
    }
    LaunchedEffect(realtime) {
        // Socket snapshots are pushed; polling repairs a missed event (same 12 s as the member meeting).
        while (true) {
            delay(12_000)
            val id = realtime.currentLessonId.value ?: lesson.id
            try { realtime.accept(api.snapshot(id)) } catch (error: CancellationException) { throw error } catch (_: Exception) {}
        }
    }
    LaunchedEffect(realtime) {
        realtime.roomErrors.collect { error -> if (error.code == "ACCOUNT" || error.code == "FORBIDDEN") roomError = error.message }
    }
    LaunchedEffect(realtime) { realtime.errors.collect { snackbar.showSnackbar(it) } }
    LaunchedEffect(snapshot, mediaState.failure, roomError) {
        when (val step = observationStep(snapshot, mediaState.failure, roomError)) {
            is ObservationStep.Follow -> realtime.follow(step.lessonId)
            is ObservationStep.Exit -> exit(step.notice)
            null -> Unit
        }
    }
    DisposableEffect(media, realtime) {
        onDispose { realtime.close(); scope.launch { withContext(NonCancellable) { runCatching { media.disconnect() } } } }
    }
    BackHandler(!exited) { if (panel != null) panel = null else exit(null) }
    val currentLesson = snapshot?.lesson ?: lesson
    // Observers are hidden and never publish; the local participant is left out of every list.
    val remoteMedia = mediaState.copy(participants = mediaState.participants.filter { !it.local })
    val privateLesson = snapshot?.privateLesson
    val people = (snapshot?.participants.orEmpty().map { it.user } + currentLesson.students + currentLesson.teacher).distinctBy { it.id }
    val report: (Throwable) -> Unit = { error -> if (error is CancellationException) throw error; scope.launch { snackbar.showSnackbar(error.message ?: "요청을 처리하지 못했어요.") } }
    BoxWithConstraints(Modifier.fillMaxSize().background(Palette.MeetingCanvas).safeDrawingPadding()) {
        val width = maxWidth
        val compact = width <= LayoutToken.MeetingCompactBreakpoint
        val overlayPanel = width <= LayoutToken.MeetingOverlayBreakpoint
        val sideWidth = if (overlayPanel || width > LayoutToken.MeetingMediumBreakpoint) LayoutToken.MeetingPanelWidth else LayoutToken.MeetingPanelNarrowWidth
        val bodyPadding = if (compact) Space.S10 else if (width <= LayoutToken.MeetingMediumBreakpoint) Space.S16 else Space.S20
        CompositionLocalProvider(LocalMeetingCompact provides compact, LocalMeetingViewportWidth provides width,
            LocalMeetingShort provides (maxHeight <= LayoutToken.MeetingShortHeight && !compact), LocalParticipantControls provides null) {
            Column(Modifier.fillMaxSize()) {
                val activeShare = snapshot?.share
                val shareLabel = activeShare?.let { share ->
                    val ownerName = snapshot?.participants?.firstOrNull { it.user.id == share.ownerId }?.user?.name
                        ?: people.firstOrNull { it.id == share.ownerId }?.name ?: "참여자"
                    if (share.type == "screen") "$ownerName 님의 화면 공유 중" else "${share.material?.name ?: "수업 자료"} 공유 중"
                }
                MeetingHeader(currentLesson, mediaState, socketConnected, snapshot?.serverTime, true, compact, width,
                    instructionPhase = snapshot?.instruction?.phase, instructionStartedAt = snapshot?.instruction?.startedAt,
                    subjectName = currentLesson.subject?.name.takeIf { capabilities.supports(ContractProtocol.FeatureIds.ClassroomSubjects) },
                    showLayout = false, observer = true, shareLabel = shareLabel, onLayout = {})
                if (privateLesson != null) {
                    val name = people.firstOrNull { it.id == privateLesson.studentId }?.name ?: "학생"
                    PrivateLessonStatus(DesignContent.MeetingPrivateActiveTeacher.replace("{name}", name), Modifier.fillMaxWidth().padding(start = Space.S14, end = Space.S14, bottom = Space.S8))
                }
                Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal = bodyPadding).padding(bottom = Space.S12)) {
                    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(Space.S16)) {
                        Box(Modifier.weight(1f).fillMaxHeight()) {
                            val current = snapshot
                            if (current?.share != null) SharedStage(api, current, user, media, realtime, Modifier.fillMaxSize(), report, onStopShare = {})
                            else if (remoteMedia.participants.isNotEmpty()) ParticipantGallery(current, currentLesson, user, media, remoteMedia, true, Modifier.fillMaxSize())
                            else Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S12, Alignment.CenterVertically)) {
                                if (mediaState.connected) DesignIcon("video", Modifier.size(28.dp), Palette.MeetingDim) else CircularProgressIndicator(Modifier.size(28.dp), color = Palette.MeetingDim, strokeWidth = 3.dp)
                                Text(DesignContent.ObserverWaitingVideo, color = Palette.MeetingDim, style = MaterialTheme.typography.bodyMedium.copy(fontSize = Type.Support), textAlign = TextAlign.Center)
                            }
                        }
                        if (!overlayPanel && panel != null) MeetingLightPanel(Modifier.width(sideWidth).fillMaxHeight()) {
                            ObserverPanel(panel!!, api, currentLesson, user, snapshot, realtime, remoteMedia, report, chatDraft) { panel = null }
                        }
                    }
                    if (overlayPanel && panel != null) {
                        Box(Modifier.fillMaxSize().background(Palette.Black.copy(alpha = .33f)).clickable { panel = null })
                        MeetingLightPanel(Modifier.align(Alignment.CenterEnd).width(sideWidth.coerceAtMost(width - Space.S32)).fillMaxHeight(), overlay = true) {
                            ObserverPanel(panel!!, api, currentLesson, user, snapshot, realtime, remoteMedia, report, chatDraft) { panel = null }
                        }
                    }
                }
                ObserverControls(compact, width, mediaState.speaker, snapshot?.participants?.count { it.online } ?: 0, panel, exited,
                    onSpeaker = { scope.launch { try { media.setSpeaker(!mediaState.speaker) } catch (error: Throwable) { report(error) } } },
                    onPanel = { next -> panel = if (panel == next) null else next }, onLeave = { exit(null) })
            }
            SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = Space.S96))
        }
    }
}

@Composable
private fun ObserverPanel(panel: Panel, api: ThinkMeetApi, lesson: Lesson, user: User, snapshot: MeetingSnapshot?, realtime: MeetingRealtime,
    mediaState: MediaState, report: (Throwable) -> Unit, chatDraft: MeetingChatDraft, onClose: () -> Unit) {
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().heightIn(min = LayoutToken.MeetingHeader).padding(horizontal = Space.S24, vertical = Space.S12), verticalAlignment = Alignment.CenterVertically) {
            Text(panel.title, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium.copy(fontSize = Type.Heading, lineHeight = Type.Heading * 1.45f), fontWeight = DesignWeight.Bold, color = Palette.Ink)
            IconButton(onClick = onClose) { DesignIcon("close", Modifier.size(Space.S24), Palette.MeetingSecondary, "패널 닫기") }
        }
        HorizontalDivider(color = Palette.MeetingText)
        if (panel == Panel.Chat) ChatPanel(snapshot, user, realtime, report, chatDraft, readOnly = true)
        else PeoplePanel(api, lesson, user, snapshot, mediaState, realtime, report)
    }
}

@Composable
private fun ObserverControls(compact: Boolean, width: androidx.compose.ui.unit.Dp, speaker: Boolean, count: Int, panel: Panel?, busy: Boolean,
    onSpeaker: () -> Unit, onPanel: (Panel) -> Unit, onLeave: () -> Unit) {
    val itemWidth = if (compact) 64.dp else if (width <= LayoutToken.MeetingOverlayBreakpoint) 62.dp else 74.dp
    Row(Modifier.fillMaxWidth().heightIn(min = if (compact) 84.dp else 92.dp).padding(horizontal = if (compact) Space.S6 else Space.S24, vertical = if (compact) Space.S5 else Space.S8),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (compact) Space.S6 else Space.S16, Alignment.CenterHorizontally)) {
        Row(horizontalArrangement = Arrangement.spacedBy(if (compact) Space.S3 else Space.S8)) {
            val sound = if (speaker) DesignContent.ObserverSoundOff else DesignContent.ObserverSoundOn
            MeetingControl("speaker", sound, sound, compact, itemWidth, muted = !speaker, onClick = onSpeaker)
            MeetingControl("users", DesignContent.MeetingPeopleControl, "${DesignContent.MeetingPeopleControl} ${count}명", compact, itemWidth, selected = panel == Panel.People, badge = count, onClick = { onPanel(Panel.People) })
            MeetingControl("chat", "채팅", "채팅", compact, itemWidth, selected = panel == Panel.Chat, onClick = { onPanel(Panel.Chat) })
        }
        Surface(onClick = onLeave, enabled = !busy, color = Palette.MeetingHangup, contentColor = Palette.White, shape = RoundedCornerShape(Corner.R12),
            modifier = Modifier.padding(start = if (compact) Space.S3 else Space.S16).height(if (compact) Space.S44 else Space.S48).widthIn(min = if (compact) 96.dp else 116.dp)) {
            Row(Modifier.padding(horizontal = if (compact) Space.S12 else Space.S24), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                DesignIcon("phone", Modifier.size(23.dp), Palette.White, DesignContent.ObserverLeave)
                Spacer(Modifier.width(Space.S8)); Text(DesignContent.ObserverLeave, style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}
