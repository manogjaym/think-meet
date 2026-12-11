package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import com.woongjin.thinkmeet.ErrorCard
import com.woongjin.thinkmeet.data.ApiError
import com.woongjin.thinkmeet.data.ContractProtocol
import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.PrejoinStatus
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Component as ComponentToken
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout as LayoutToken
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import com.woongjin.thinkmeet.platform.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.time.TimeSource

@Composable internal fun EnhancedPrejoinScreen(lesson: Lesson, user: User, state: AppUiState, controller: AppState) {
    val media = rememberMediaController()
    val previewAudio = media as PreviewAudio
    val mediaState by media.state.collectAsState()
    val foreground = prejoinInForeground()
    val scope = rememberCoroutineScope()
    var camera by remember { mutableStateOf(readPreference("devices.camera", "true") == "true") }
    var microphone by remember { mutableStateOf(readPreference("devices.microphone", "false") == "true") }
    var cameraRetry by remember { mutableIntStateOf(0) }
    var microphoneRetry by remember { mutableIntStateOf(0) }
    var probeRetry by remember { mutableIntStateOf(0) }
    var microphoneCheck by remember { mutableStateOf(PreviewDevice.Checking) }
    var level by remember { mutableFloatStateOf(0f) }
    var levelJob by remember { mutableStateOf<Job?>(null) }
    var sound by remember { mutableStateOf(DesignContent.PrejoinSoundReady) }
    var soundJob by remember { mutableStateOf<Job?>(null) }
    var probe by remember(lesson.id) { mutableStateOf<PrejoinStatus?>(null) }
    var latency by remember(lesson.id) { mutableStateOf<Long?>(null) }
    var probeFailed by remember(lesson.id) { mutableStateOf(false) }
    var handoff by remember { mutableStateOf(false) }
    val capture = foreground && !handoff
    val owner = lesson.teacher.id == user.id
    val status = probe?.status ?: lesson.status
    val scheduled = status == "SCHEDULED"

    LaunchedEffect(state.error) { if (state.error != null) handoff = false }
    LaunchedEffect(lesson.id, foreground, probeRetry) {
        if (!foreground) return@LaunchedEffect
        probeFailed = false
        while (true) {
            val start = TimeSource.Monotonic.markNow()
            val result = try { withTimeoutOrNull(4_000) { controller.api.prejoinStatus(lesson.id) } }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (error: ApiError) {
                if (error.status in listOf(403, 404)) {
                    controller.prejoinUnavailable(lesson.id, message = error.message)
                    return@LaunchedEffect
                }
                if (error.status == 401) return@LaunchedEffect
                null
            } catch (_: Exception) { null }
            probe = result
            probeFailed = result == null
            latency = result?.let { start.elapsedNow().inWholeMilliseconds }
            if (result?.status == "ENDED" || result?.status == "CANCELLED") {
                controller.prejoinUnavailable(lesson.id, status = result.status)
                return@LaunchedEffect
            }
            delay(5_000)
        }
    }
    DisposableEffect(previewAudio, capture, microphone, microphoneRetry) {
        level = 0f
        microphoneCheck = PreviewDevice.Checking
        val job = if (capture && microphone) scope.launch {
            try {
                previewAudio.checkPreviewMicrophone {
                    microphoneCheck = PreviewDevice.Connected
                    level = it
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) {
                microphoneCheck = (error as? PreviewDeviceException)?.status ?: PreviewDevice.Failed
                level = 0f
            }
        } else null
        levelJob = job
        onDispose { job?.cancel() }
    }
    LaunchedEffect(capture) {
        if (!capture) {
            soundJob?.cancelAndJoin()
            sound = DesignContent.PrejoinSoundReady
        }
    }
    fun testSound() {
        if (soundJob?.isActive == true) return
        sound = DesignContent.PrejoinSoundPlaying
        soundJob = scope.launch {
            sound = try {
                previewAudio.playPreviewTone()
                DesignContent.PrejoinSoundPlayed
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { DesignContent.PrejoinSoundFailed }
        }
    }
    var askRecording by remember(lesson.id) { mutableStateOf(false) }
    fun join() {
        if (state.busy || handoff) return
        if (controller.asksRecording(lesson) && !askRecording) { askRecording = true; return }
        askRecording = false
        handoff = true
        val microphoneJob = levelJob
        scope.launch {
            microphoneJob?.cancelAndJoin()
            soundJob?.cancelAndJoin()
            controller.devices(camera, microphone)
            controller.join()
        }
    }
    if (askRecording) RecordingPromptDialog(
        onChoice = { record -> controller.chooseRecording(record); join() },
        onDismiss = { askRecording = false },
    )
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        val viewport = maxWidth
        val phone = viewport <= LayoutToken.PrejoinPhone
        val wide = viewport > LayoutToken.PrejoinWide
        val previewHeight = if (wide) (maxHeight - 200.dp).coerceIn(280.dp, 560.dp) else (maxHeight * .38f).coerceIn(200.dp, 300.dp)
        val preview: @Composable (Modifier) -> Unit = { modifier ->
            val previewStatus = mediaState.previewCamera
            val visible = capture && camera && (previewStatus == PreviewDevice.Connected)
            Surface(modifier.height(previewHeight), color = Palette.RoomTile, shape = RoundedCornerShape(if (wide) Corner.R24 else Corner.R20)) {
                Box(contentAlignment = Alignment.Center) {
                    if (capture && camera) key(cameraRetry) { CameraPreview(media, true, Modifier.fillMaxSize()) }
                    if (!visible) {
                        // Mockup silhouette while there is no picture.
                        Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Bottom) {
                            Box(Modifier.fillMaxHeight(.3f).aspectRatio(1f).background(Palette.RoomSilhouette, CircleShape))
                            Spacer(Modifier.fillMaxHeight(.08f))
                            Box(Modifier.fillMaxHeight(.42f).aspectRatio(1.6f).background(Palette.RoomSilhouette, RoundedCornerShape(topStartPercent = 50, topEndPercent = 50)))
                        }
                        LessonText(if (camera) previewLabel(previewStatus) else "카메라가 꺼져 있습니다",
                            Modifier.align(Alignment.BottomStart).padding(Space.S16).background(Palette.Black.copy(alpha = .45f), RoundedCornerShape(percent = 50)).padding(horizontal = Space.S12, vertical = Space.S4),
                            color = Palette.White, fontSize = Type.Caption, fontWeight = DesignWeight.SemiBold)
                    }
                    Row(Modifier.align(Alignment.TopEnd).padding(if (phone) Space.S12 else Space.S20), horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                        PrejoinToggle(if (microphone) "mic" else "micOff", if (microphone) "마이크 끄기" else "마이크 켜기", microphone) {
                            microphone = !microphone
                            writePreference("devices.microphone", microphone.toString())
                        }
                        PrejoinToggle(if (camera) "video" else "videoOff", if (camera) "카메라 끄기" else "카메라 켜기", camera) {
                            camera = !camera
                            writePreference("devices.camera", camera.toString())
                        }
                        if (visible && mediaState.canFlipPreview) PrejoinToggle("cameraFlip", "카메라 전환", true) {
                            scope.launch {
                                try { media.flipCamera() }
                                catch (cancelled: CancellationException) { throw cancelled }
                                catch (_: Exception) { cameraRetry++ }
                            }
                        }
                    }
                }
            }
        }
        fun deviceState(enabled: Boolean, status: PreviewDevice) = when {
            !enabled -> CheckState.Off
            status == PreviewDevice.Connected -> CheckState.Ok
            status in previewErrors -> CheckState.Bad
            else -> CheckState.Checking
        }
        val cards: @Composable (Modifier) -> Unit = { modifier ->
            val list: @Composable ColumnScope.() -> Unit = {
                val cameraStatus = if (camera) previewLabel(mediaState.previewCamera) else DesignContent.PrejoinOff
                val micStatus = if (microphone) previewLabel(microphoneCheck) else DesignContent.PrejoinOff
                PrejoinCard("video", DesignContent.PrejoinCamera, deviceState(camera, mediaState.previewCamera), cameraStatus, wide, onRetry = { cameraRetry++ })
                PrejoinCard("mic", DesignContent.PrejoinMicrophone, deviceState(microphone, microphoneCheck), micStatus, wide, onRetry = { microphoneRetry++ }) {
                    if (microphone && microphoneCheck !in previewErrors) LinearProgressIndicator(progress = { level }, modifier = Modifier.fillMaxWidth().height(Space.S12),
                        color = Palette.Success, trackColor = Palette.Line, strokeCap = androidx.compose.ui.graphics.StrokeCap.Round, drawStopIndicator = {})
                }
                PrejoinCard("speaker", DesignContent.PrejoinSpeaker, when (sound) { DesignContent.PrejoinSoundPlayed -> CheckState.Ok; DesignContent.PrejoinSoundFailed -> CheckState.Bad; else -> CheckState.Checking }, sound, wide) {
                    Surface(onClick = ::testSound, enabled = capture && sound != DesignContent.PrejoinSoundPlaying, modifier = Modifier.fillMaxWidth().heightIn(min = Space.S44),
                        shape = RoundedCornerShape(Corner.R12), color = Palette.White, border = androidx.compose.foundation.BorderStroke(1.6.dp, Brand)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8, Alignment.CenterHorizontally)) {
                            DesignIcon("play", Modifier.size(Space.S16), tint = Brand)
                            LessonText(DesignContent.PrejoinSoundTest, color = Brand, fontSize = Type.Support, fontWeight = DesignWeight.Bold)
                        }
                    }
                }
                PrejoinCard("wifi", DesignContent.PrejoinNetwork, if (latency != null) CheckState.Ok else if (probeFailed) CheckState.Bad else CheckState.Checking,
                    latency?.let { "$it ms" } ?: if (probeFailed) DesignContent.PrejoinFailed else DesignContent.PrejoinChecking, wide, onRetry = { probeRetry++ })
                if (owner && scheduled) {
                    val students = probe?.waitingStudents.orEmpty()
                    Column(Modifier.fillMaxWidth().background(Palette.Selection, RoundedCornerShape(Corner.R14)).padding(horizontal = Space.S16, vertical = Space.S12), verticalArrangement = Arrangement.spacedBy(Space.S2)) {
                        LessonText(DesignContent.PrejoinWaitingStudents + if (students.size > 1) " · ${students.size}명" else "", fontSize = Type.Caption, fontWeight = DesignWeight.Bold)
                        LessonText(when {
                            probeFailed -> DesignContent.PrejoinWaitingFailed
                            probe == null -> DesignContent.PrejoinChecking
                            students.isEmpty() -> DesignContent.PrejoinWaitingEmpty
                            else -> students.joinToString(", ") { it.name }
                        }, color = Muted, fontSize = Type.Caption)
                    }
                }
            }
            if (wide) Surface(modifier, color = Palette.White, shape = RoundedCornerShape(Corner.R24), border = androidx.compose.foundation.BorderStroke(1.5.dp, Palette.Line)) {
                Column(Modifier.padding(Space.S20), verticalArrangement = Arrangement.spacedBy(Space.S12), content = list)
            } else Column(modifier, verticalArrangement = Arrangement.spacedBy(Space.S12), content = list)
        }
        Column(Modifier.widthIn(max = 1180.dp).fillMaxWidth().verticalScroll(rememberScrollState())
            .padding(horizontal = if (wide) Space.S32 else Space.S16).padding(top = if (wide) Space.S24 else Space.S16, bottom = if (wide) Space.S32 else Space.S16),
            verticalArrangement = Arrangement.spacedBy(if (wide) Space.S20 else Space.S12)) {
            if (wide) Row(horizontalArrangement = Arrangement.spacedBy(Space.S24)) {
                preview(Modifier.weight(1.65f))
                cards(Modifier.weight(1f))
            } else {
                preview(Modifier.fillMaxWidth())
                cards(Modifier.fillMaxWidth())
            }
            state.error?.let { ErrorCard(it) }
            DesignButton(if (state.busy || handoff) "입장 확인 중…" else if (owner) DesignContent.PrejoinEnterTeacher else DesignContent.PrejoinEnter,
                ::join, Modifier.fillMaxWidth().heightIn(min = if (wide) Space.S64 else Space.S56), enabled = !state.busy && !handoff,
                textStyle = MaterialTheme.typography.bodyLarge.copy(fontSize = Type.Heading, lineHeight = Type.Heading * 1.4f, fontWeight = DesignWeight.Bold))
        }
    }
}

private enum class CheckState { Ok, Bad, Checking, Off }

@Composable private fun PrejoinToggle(icon: String, label: String, on: Boolean, onClick: () -> Unit) {
    Surface(onClick = onClick, modifier = Modifier.size(Space.S48), shape = CircleShape, color = if (on) Palette.White.copy(alpha = .92f) else Palette.Danger) {
        Box(contentAlignment = Alignment.Center) { DesignIcon(icon, Modifier.size(Space.S22), tint = if (on) Palette.Ink else Palette.White, contentDescription = label) }
    }
}

/** Mockup device card: icon tile, name, result mark; a failed device turns red and offers a retry. */
@Composable private fun PrejoinCard(icon: String, title: String, state: CheckState, status: String, wide: Boolean, onRetry: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit = {}) {
    val bad = state == CheckState.Bad
    val shape = RoundedCornerShape(if (wide) Corner.R20 else Corner.R18)
    Column(Modifier.fillMaxWidth().background(if (bad) Palette.DangerSurface else if (wide) Palette.Canvas else Palette.White, shape)
        .then(if (bad) Modifier.border(1.6.dp, Palette.Danger, shape) else if (!wide) Modifier.border(Space.S1, Palette.Line, shape) else Modifier)
        .padding(horizontal = Space.S16, vertical = if (wide) Space.S16 else Space.S12), verticalArrangement = Arrangement.spacedBy(Space.S12)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
            Box(Modifier.size(if (wide) Space.S48 else Space.S44).background(if (wide || bad) Palette.White else Palette.Selection, RoundedCornerShape(Corner.R14)), contentAlignment = Alignment.Center) {
                DesignIcon(icon, Modifier.size(Space.S22), tint = if (bad) Palette.Danger else Brand)
            }
            LessonText(title, Modifier.weight(1f), fontSize = if (wide) Type.Heading else Type.Body, lineHeight = (if (wide) Type.Heading else Type.Body) * 1.4f, fontWeight = DesignWeight.Bold)
            when (state) {
                CheckState.Ok -> Box(Modifier.size(Space.S36).background(Palette.LiveSuccessBackground, CircleShape).semantics { contentDescription = status }, contentAlignment = Alignment.Center) {
                    DesignIcon("check", Modifier.size(Space.S18), tint = Palette.Success)
                }
                CheckState.Bad -> Box(Modifier.size(Space.S36).background(Palette.Danger, CircleShape), contentAlignment = Alignment.Center) {
                    LessonText("!", color = Palette.White, fontSize = Type.Body, fontWeight = DesignWeight.Bold)
                }
                else -> LessonText(status, color = Muted, fontSize = Type.Caption, fontWeight = DesignWeight.SemiBold)
            }
        }
        if (bad) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
            LessonText(status, Modifier.weight(1f), color = Palette.Danger, fontSize = Type.Support, fontWeight = DesignWeight.Bold)
            if (onRetry != null) Surface(onClick = onRetry, modifier = Modifier.heightIn(min = Space.S40), shape = RoundedCornerShape(Corner.R12), color = Palette.White,
                border = androidx.compose.foundation.BorderStroke(1.4.dp, Palette.Danger)) {
                Box(Modifier.padding(horizontal = Space.S16), contentAlignment = Alignment.Center) { LessonText(DesignContent.PrejoinRetry, color = Palette.Danger, fontSize = Type.Support, fontWeight = DesignWeight.Bold) }
            }
        }
        content()
    }
}

private val previewErrors = setOf(PreviewDevice.Permission, PreviewDevice.Unavailable, PreviewDevice.Failed)

private fun previewLabel(state: PreviewDevice) = when (state) {
    PreviewDevice.Checking -> DesignContent.PrejoinChecking
    PreviewDevice.Connected -> DesignContent.PrejoinConnected
    PreviewDevice.Permission -> DesignContent.PrejoinPermission
    PreviewDevice.Unavailable -> DesignContent.PrejoinUnavailable
    PreviewDevice.Failed -> DesignContent.PrejoinFailed
}
