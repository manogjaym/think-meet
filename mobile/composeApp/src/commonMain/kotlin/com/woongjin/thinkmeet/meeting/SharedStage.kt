@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.woongjin.thinkmeet.meeting

import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Component
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Canvas as ImageCanvas
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke as DrawStroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import com.woongjin.thinkmeet.data.*
import com.woongjin.thinkmeet.platform.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.time.Clock
import kotlin.time.Instant

private data class DraftStroke(val tool: String, val color: String, val points: List<Point>)
private data class CachedStroke(val tool: String, val color: Color, val path: Path)
// Annotation colors are persisted classroom content, independent of the app brand palette.
private val penColors = listOf("#1f2937", "#ef6461", "#f2b84b", "#4f9d76", "#4386d8", "#8b6bc1")

/** Lets another part of the lesson room read the stage (shared content with its annotations) as a JPEG while it can be captured. */
internal class StageCapture {
    var read by mutableStateOf<(suspend () -> ByteArray)?>(null)
    /** classroom.homework: the homework put on stage and its material id; kept here so closing the panel does not forget it. */
    var homework by mutableStateOf<Pair<com.woongjin.thinkmeet.data.Homework, String>?>(null)
}

@Composable
internal fun SharedStage(
    api: ThinkMeetApi,
    snapshot: MeetingSnapshot,
    user: User,
    media: MediaController,
    realtime: MeetingRealtime,
    modifier: Modifier,
    report: (Throwable) -> Unit,
    onStopShare: (String) -> Unit,
    captureEnabled: Boolean = false,
    onCapture: (String, Int, ByteArray) -> Unit = { _, _, _ -> },
    textbookLayout: Boolean = false,
    dockedParticipants: Boolean = false,
    /** False on iOS: a mirroring student follows the teacher's pointer in the PiP window instead of over other apps. */
    assistancePointer: Boolean = true,
    stageCapture: StageCapture? = null,
) {
    val lightStage = LocalLightStage.current
    val share = snapshot.share ?: return
    val owner = snapshot.lesson.teacher.id == user.id
    // A missing value comes from an older server, which lets everyone annotate. meeting.observer: observers only watch.
    val canAnnotate = !user.isObserver && (owner || snapshot.participants.firstOrNull { it.user.id == user.id }?.annotationAllowed != false)
    val noteFrame = remember(share.id, share.page) { NoteFrameSource() }
    val captureSource = noteFrame.takeIf { captureEnabled && share.assistanceId == null }
    var captureSize by remember(share.id) { mutableStateOf(IntSize.Zero) }
    var readingFrame by remember(share.id) { mutableStateOf(false) }
    val density = LocalDensity.current
    val direction = LocalLayoutDirection.current
    val mediaState by media.state.collectAsState()
    val capabilities by api.capabilities.collectAsState()
    val socketConnected by realtime.connected.collectAsState()
    val assistance = snapshot.assistance?.takeIf { it.status == "active" && it.shareId == share.id && share.type == "screen" && share.assistanceId == it.id }
    val assistanceEnabled = capabilities.supports(ContractProtocol.FeatureIds.MeetingRemoteAssistance)
    // The server marks sessions whose student app draws strokes over its own screen (Android only, never iOS).
    val remoteAnnotationEnabled = capabilities.supports(ContractProtocol.FeatureIds.MeetingRemoteAnnotation)
    val remoteDraw = remoteAnnotationEnabled && owner && assistance?.annotation == true
    // meeting.remote-control: the server marks sessions whose student app can replay touches (Android only).
    val control = assistance?.control?.takeIf { owner && it != "unavailable" && capabilities.supports(ContractProtocol.FeatureIds.MeetingRemoteControl) }
    val scope = rememberCoroutineScope()
    var annotating by remember(share.id) { mutableStateOf(false) }
    // Classroom and mirroring modes keep annotation on; legacy rooms still start and stop it explicitly.
    val alwaysAnnotate = snapshot.instruction?.phase == "classroom" || snapshot.instruction?.phase == "mirroring"
    // Students in lesson modes still need the teacher's annotation permission; the owner always has it.
    val annotationOn = (annotating || alwaysAnnotate) && canAnnotate
    var tool by remember { mutableStateOf("pen") }
    var color by remember { mutableStateOf(penColors[1]) }
    var colorsOpen by remember { mutableStateOf(false) }
    var aspect by remember(share.id) { mutableFloatStateOf(if (share.type == "document") .7071f else 16f / 9f) }
    val zoom = remember(share.id, share.page) { StageZoom() }
    var draft by remember(share.id, share.page) { mutableStateOf<DraftStroke?>(null) }
    var clearConfirm by remember { mutableStateOf(false) }
    var pending by remember { mutableStateOf(false) }
    var optimistic by remember(share.id, share.page) { mutableStateOf<Map<String, DraftStroke>>(emptyMap()) }
    val strokes = remember(snapshot.strokes, share.id, share.page) { snapshot.strokes.filter { it.shareId == share.id && it.page == share.page && !it.deleted } }
    val screenAspect = mediaState.participants.firstOrNull { it.identity == share.ownerId }?.screenAspectRatio
    var guideReady by remember { mutableStateOf(false) }
    var pulse by remember(share.id, assistance?.geometry?.version) { mutableStateOf<AssistancePointer?>(null) }
    LaunchedEffect(assistance?.id, assistance?.geometry?.version, screenAspect, socketConnected, assistanceEnabled) {
        guideReady = false
        pulse = null
        if (assistanceEnabled && socketConnected && owner && assistanceAspectMatches(assistance?.geometry, screenAspect)) {
            delay(500)
            guideReady = true
        }
    }
    LaunchedEffect(assistance?.id) {
        draft = null
        // A mirroring session starts with the pointer; ordinary shares never offer it.
        if (assistance != null) { annotating = false; tool = "pointer" } else if (tool == "pointer") tool = "pen"
    }
    // Allowing control selects the control tool; when control ends the teacher falls back to the pointer.
    LaunchedEffect(control) { if (control == "active") tool = "control" else if (tool == "control") tool = "pointer" }
    // One sender keeps down → move → up in order; each gesture's steps are queued, never dropped.
    val controlInputs = remember(assistance?.id) { Channel<AssistanceInput>(Channel.UNLIMITED) }
    LaunchedEffect(controlInputs) {
        for (input in controlInputs) try { realtime.assistanceInput(input) } catch (error: CancellationException) { throw error } catch (_: Throwable) {}
    }
    LaunchedEffect(canAnnotate) { if (!canAnnotate) { annotating = false; draft = null } }
    LaunchedEffect(pulse) { if (pulse != null) { delay(1_500); pulse = null } }
    LaunchedEffect(share.id, screenAspect) { if (share.type == "screen" && screenAspect != null && screenAspect in .05f..20f) aspect = screenAspect }
    // Remote stroke previews are transient and never treated as persisted annotations.
    var previews by remember(share.id, share.page) { mutableStateOf<Map<String, Pair<StrokePreview, Long>>>(emptyMap()) }
    LaunchedEffect(realtime, share.id, share.page) {
        realtime.previews.collect { preview ->
            if (preview.shareId == share.id && preview.page == share.page && preview.authorId != user.id) {
                val author = preview.authorId ?: "remote"
                previews = if (preview.points.isEmpty()) previews - author else previews + (author to (preview to Clock.System.now().toEpochMilliseconds()))
            }
        }
    }
    LaunchedEffect(share.id, share.page) {
        while (true) { delay(1000); val cutoff = Clock.System.now().toEpochMilliseconds() - 2000; previews = previews.filterValues { it.second > cutoff } }
    }
    LaunchedEffect(snapshot.seq) { optimistic = optimistic.filterKeys { id -> strokes.none { it.id == id } } }
    fun <P> command(command: ContractCommand<P>, payload: P) {
        scope.launch { pending = true; try { realtime.send(command, payload) } catch (error: Throwable) { report(error) } finally { pending = false } }
    }
    fun addStroke(value: DraftStroke) {
        val id = uniqueId()
        val points = if (value.points.size == 1) value.points + value.points[0].copy(x = min(1.0, value.points[0].x + .0001)) else value.points
        val finalStroke = value.copy(points = points)
        optimistic = optimistic + (id to finalStroke)
        scope.launch {
            try {
                realtime.send(ContractProtocol.Commands.StrokeAdd, StrokeAddPayload(id, share.id, share.page, value.tool, value.color, points))
            } catch (error: Throwable) { optimistic = optimistic - id; report(error) }
            finally { runCatching { realtime.preview(share.id, share.page, value.tool, value.color, emptyList()) } }
        }
    }
    val compact = LocalMeetingCompact.current
    /** The shared content with its confirmed annotations as a JPEG. */
    val composeFrame: suspend () -> ByteArray = {
        val read = captureSource?.read ?: error("공유 화면을 불러오는 중이에요.")
        val visibleWidth = captureSize.width
        val frame = read() ?: error("공유 화면을 불러오는 중이에요.")
        withContext(Dispatchers.Default) {
            val image = ImageBitmap(frame.width, frame.height)
            val bounds = Size(frame.width.toFloat(), frame.height.toFloat())
            CanvasDrawScope().draw(density, direction, ImageCanvas(image), bounds) {
                drawRect(Color.White)
                drawImage(frame)
                strokes.forEach { stroke ->
                    val path = annotationPath(stroke.points, size.width, size.height)
                    drawAnnotationPath(stroke.tool, hexColor(stroke.color), path, widthScale = size.width / visibleWidth)
                }
            }
            encodeNoteImage(image) ?: error("공유 화면의 이미지를 만들지 못했어요.")
        }
    }
    val canCapture = captureEnabled && socketConnected && mediaState.connected && captureSource?.read != null && captureSize.width > 0
    // classroom.homework: the materials panel saves the stage as a page's marking through this bridge.
    val currentFrame by rememberUpdatedState(composeFrame)
    DisposableEffect(stageCapture, canCapture) {
        if (canCapture) stageCapture?.read = { currentFrame() }
        onDispose { if (canCapture) stageCapture?.read = null }
    }
    val captureControl: @Composable () -> Unit = {
        if (captureEnabled) Surface(onClick = {
            if (readingFrame || !canCapture) return@Surface
            readingFrame = true
            scope.launch {
                try { onCapture(share.id, share.page, composeFrame()) }
                catch (error: Throwable) { report(error) }
                finally { readingFrame = false }
            }
        }, enabled = !readingFrame && canCapture,
            modifier = Modifier.alpha(if (!readingFrame && canCapture) 1f else .4f),
            color = if (lightStage) Palette.ControlActive else Palette.MeetingShareText, contentColor = if (lightStage) Palette.PrimaryPressed else Palette.MeetingShareInk, shape = if (lightStage) RoundedCornerShape(percent = 50) else RoundedCornerShape(Corner.R6)) {
            Box(Modifier.heightIn(min = Space.S36).padding(horizontal = if (compact) Space.S10 else Space.S12), contentAlignment = Alignment.Center) {
                Text(DesignContent.NotesCapture, style = MaterialTheme.typography.labelMedium.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f), fontWeight = DesignWeight.Bold, maxLines = 1, softWrap = false)
            }
        }
    }
    val documentControls: @Composable (Modifier) -> Unit = { controlsModifier ->
        Surface(controlsModifier, shape = stageBarShape(Corner.R8), color = stageBarColor(), border = stageBarBorder()) {
            // Zoom and page controls wrap as groups, so 이전·쪽·다음 never split across lines (same as web).
            // Phones use short labels and arrow icons so both groups fit one row; 화면 저장 moves to the share bar (web: .doc-narrow).
            val gap = if (compact) Space.S2 else Space.S4
            val labelPadding = if (compact) Space.S2 else Space.S6
            val buttonHeight = if (compact) Space.S36 else Space.S40
            CompositionLocalProvider(LocalMinimumInteractiveComponentSize provides if (compact) Space.S44 else LocalMinimumInteractiveComponentSize.current) {
            FlowRow(Modifier.padding(if (compact) Space.S4 else Space.S5), horizontalArrangement = Arrangement.spacedBy(gap, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(Space.S4)) {
                Row(horizontalArrangement = Arrangement.spacedBy(gap), verticalAlignment = Alignment.CenterVertically) {
                    StageButton(if (compact) "−" else "− 축소", enabled = zoom.scale > .5f, description = "PDF 축소", minHeight = buttonHeight) { zoom.resize(zoom.scale - .25f) }
                    Text("${(zoom.scale * 100).roundToInt()}%", Modifier.padding(horizontal = labelPadding), style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f), color = if (LocalLightStage.current) Palette.Muted else Palette.MeetingMuted)
                    StageButton(if (compact) "＋" else "＋ 확대", enabled = zoom.scale < 4f, description = "PDF 확대", minHeight = buttonHeight) { zoom.resize(zoom.scale + .25f) }
                    StageButton(if (compact) "맞춤" else "화면에 맞추기", description = "화면에 맞추기", minHeight = buttonHeight) { zoom.resize(1f) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(gap), verticalAlignment = Alignment.CenterVertically) {
                    StageButton(if (compact) null else "이전", icon = if (compact) "back" else null, enabled = owner && !pending && share.page > 1, description = "PDF 이전 페이지", minHeight = buttonHeight) { command(ContractProtocol.Commands.DocumentPage, DocumentPagePayload(share.page - 1)) }
                    Text("${share.page} / ${share.material?.pages ?: 1}쪽", Modifier.padding(horizontal = labelPadding), style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f), color = if (LocalLightStage.current) Palette.Muted else Palette.MeetingMuted)
                    StageButton(if (compact) null else "다음", icon = if (compact) "chevron" else null, enabled = owner && !pending && share.page < (share.material?.pages ?: 1), description = "PDF 다음 페이지", minHeight = buttonHeight) { command(ContractProtocol.Commands.DocumentPage, DocumentPagePayload(share.page + 1)) }
                }
                if (captureEnabled) captureControl()
            }
            }
        }
    }
    val canSendEmoticon = owner && capabilities.supports(ContractProtocol.FeatureIds.ClassroomEmoticons)
    val picker: @Composable () -> Unit = {
        EmoticonPicker(compact) { kind ->
            scope.launch {
                try { realtime.sendEmoticon(AnnotationEmoticon(snapshot.lessonId, share.id, kind)) }
                catch (error: Exception) { report(error) }
            }
        }
    }
    val annotationControls: @Composable (Modifier) -> Unit = { controlsModifier ->
        if (if (assistance != null) !remoteDraw else !canAnnotate) Unit
        else if (!annotationOn && assistance == null) Surface(onClick = { annotating = true }, modifier = controlsModifier, color = Palette.Selection,
            contentColor = Palette.PrimaryPressed, shape = RoundedCornerShape(Corner.R8)) {
            Row(Modifier.heightIn(min = Space.S44).padding(horizontal = Space.S12), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S7)) {
                DesignIcon("pen", Modifier.size(Space.S20), Palette.PrimaryPressed)
                Text("판서 시작", style = MaterialTheme.typography.labelMedium.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f))
            }
        } else Surface(controlsModifier, shape = stageBarShape(Corner.R9), color = stageBarColor(), border = stageBarBorder()) {
            // Icon-only tools keep page controls and annotation on one footer row; names stay in content descriptions.
            // Wider screens keep the bar on one line so the footer moves it whole to the next line (web behaviour).
            val tools: @Composable () -> Unit = {
                (if (assistance != null) listOf("pointer" to DesignContent.RemoteAssistPointerTool) else emptyList<Pair<String, String>>()).plus(
                    listOf("pen" to "펜", "highlighter" to "형광펜", "eraser" to "지우개")).forEach { (value, label) ->
                    StageButton(null, icon = value, description = label, selected = tool == value, minHeight = if (compact) Space.S36 else Space.S44) { tool = value }
                }
                val swatches: @Composable (Dp, () -> Unit) -> Unit = { swatch, picked ->
                    penColors.forEach { penColor ->
                        Box(Modifier.size(swatch).clip(CircleShape).background(hexColor(penColor))
                            .border(Space.S2, if (color == penColor) Palette.White else Color.Transparent, CircleShape).clickable { color = penColor; picked() }
                            .semantics { contentDescription = "색상 $penColor" }, contentAlignment = Alignment.Center) {
                            if (color == penColor) DesignIcon("check", Modifier.size(Space.S12), Palette.White)
                        }
                    }
                }
                // Phones fold the palette into one current-colour button so the whole bar fits on one line (web: .color-toggle).
                if (compact) Box {
                    Surface(onClick = { colorsOpen = true }, shape = RoundedCornerShape(Corner.R6), color = if (LocalLightStage.current) Color.Transparent else Palette.MeetingControl,
                        modifier = Modifier.semantics { contentDescription = "판서 색상 선택" }) {
                        Box(Modifier.heightIn(min = Space.S36).padding(horizontal = Space.S8), contentAlignment = Alignment.Center) {
                            Box(Modifier.size(Space.S20).clip(CircleShape).background(hexColor(color)).border(Space.S2, Palette.White, CircleShape))
                        }
                    }
                    if (colorsOpen) {
                        val gap = with(LocalDensity.current) { Space.S8.roundToPx() }
                        // Opens above the button, centred and kept inside the window, so it never covers the participant strip.
                        val above = remember(gap) { object : PopupPositionProvider {
                            override fun calculatePosition(anchorBounds: IntRect, windowSize: IntSize, layoutDirection: LayoutDirection, popupContentSize: IntSize) = IntOffset(
                                (anchorBounds.center.x - popupContentSize.width / 2).coerceIn(0, (windowSize.width - popupContentSize.width).coerceAtLeast(0)),
                                (anchorBounds.top - popupContentSize.height - gap).coerceAtLeast(0))
                        } }
                        Popup(popupPositionProvider = above, onDismissRequest = { colorsOpen = false }, properties = PopupProperties(focusable = true)) {
                            Surface(shape = RoundedCornerShape(Corner.R9), color = stageBarColor(), border = stageBarBorder() ?: BorderStroke(Space.S1, Palette.MeetingBorder), shadowElevation = Space.S8) {
                                Row(Modifier.padding(Space.S8), horizontalArrangement = Arrangement.spacedBy(Space.S8), verticalAlignment = Alignment.CenterVertically) {
                                    swatches(Space.S32) { colorsOpen = false }
                                }
                            }
                        }
                    }
                } else Row(Modifier.heightIn(min = Space.S44), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S4)) {
                    swatches(Space.S28) {}
                }
                StageButton(null, icon = "undo", description = "실행 취소", enabled = !pending, minHeight = if (compact) Space.S36 else Space.S44) { command(ContractProtocol.Commands.AnnotationUndo, EmptyPayload()) }
                StageButton(null, icon = "redo", description = "다시 실행", enabled = !pending, minHeight = if (compact) Space.S36 else Space.S44) { command(ContractProtocol.Commands.AnnotationRedo, EmptyPayload()) }
                StageButton(null, icon = "trash", description = if (owner) "전체 지우기" else "내 판서 지우기", enabled = strokes.any { owner || it.authorId == user.id }, minHeight = if (compact) Space.S36 else Space.S44) { clearConfirm = true }
                if (!alwaysAnnotate && assistance == null) StageButton(if (compact && canSendEmoticon) null else "판서 종료", icon = "close", description = "판서 종료", minHeight = if (compact) Space.S36 else Space.S44) { annotating = false; draft = null }
                if (canSendEmoticon) picker()
            }
            // Keep the phone toolbar together so the footer can move it below the page controls.
            if (compact) {
                val target = when {
                    canSendEmoticon -> Space.S36
                    assistance != null -> Space.S40
                    else -> Space.S44
                }
                CompositionLocalProvider(LocalMinimumInteractiveComponentSize provides target) {
                    Row(Modifier.padding(Space.S4), horizontalArrangement = Arrangement.spacedBy(if (canSendEmoticon) Space.S1 else Space.S2),
                        verticalAlignment = Alignment.CenterVertically) { tools() }
                }
            } else if (canSendEmoticon) {
                // Reserve the entire label on tablets and wrap whole tools on a narrow split screen.
                CompositionLocalProvider(LocalMinimumInteractiveComponentSize provides Space.S44) {
                    FlowRow(Modifier.width(IntrinsicSize.Max).padding(Space.S4),
                        horizontalArrangement = Arrangement.spacedBy(Space.S4, Alignment.End),
                        itemVerticalAlignment = Alignment.CenterVertically) { tools() }
                }
            } else Row(Modifier.padding(Space.S4), horizontalArrangement = Arrangement.spacedBy(Space.S4), verticalAlignment = Alignment.CenterVertically) { tools() }
        }
    }
    val renderContent: @Composable (Modifier) -> Unit = { contentModifier ->
        BoxWithConstraints(contentModifier.clip(RoundedCornerShape(if (LocalLightStage.current) Corner.R20 else Corner.R10)).background(if (LocalLightStage.current) Palette.RoomStageEmpty else Palette.MeetingSharedBackground)) {
            BoxWithConstraints(Modifier.fillMaxSize().padding(start = if (compact) Space.S8 else Space.S12, end = if (compact) Space.S8 else Space.S12,
                top = Space.S8, bottom = Space.S8), contentAlignment = Alignment.Center) {
                val fitWidth = min(maxWidth.value, maxHeight.value * aspect).coerceAtLeast(1f).dp
                val fitHeight = (fitWidth.value / aspect).dp
                // The PDF/video and annotation overlay retain the exact same fitted coordinate bounds.
                val fitted = with(density) { Size(fitWidth.toPx(), fitHeight.toPx()) }
                Box(Modifier.fillMaxSize().stageViewport(zoom, fitted).background(if (share.type == "document") Palette.White else Palette.MeetingSharedBackground)) {
                    if (share.type == "screen") {
                        if (LocalMeetingVideoRendering.current) VideoSurface(media, share.ownerId, screen = true, modifier = Modifier.fillMaxSize(), noteFrame = captureSource)
                    } else MaterialSurface(api, share, snapshot.lessonId, Modifier.fillMaxSize(), noteFrame = captureSource, onAspectRatio = { if (it > .05f && it < 20f) aspect = it })
                var erasedThisGesture by remember { mutableStateOf<Set<String>>(emptySet()) }
                var previewAt by remember { mutableLongStateOf(0L) }
                var surfaceSize by remember { mutableStateOf(IntSize.Zero) }
                // Persisted paths are rebuilt only when their geometry or viewport changes.
                val cachedStrokes = remember(strokes, surfaceSize) {
                    strokes.map { CachedStroke(it.tool, hexColor(it.color), annotationPath(it.points, surfaceSize.width.toFloat(), surfaceSize.height.toFloat())) }
                }
                val currentStrokes by rememberUpdatedState(strokes)
                val guideModifier = if (!guideReady || assistance == null) Modifier else Modifier.pointerInput(assistance.id, assistance.geometry?.version) {
                    awaitEachGesture {
                        val down = awaitFirstDown()
                        val start = awaitStageAction(down) ?: return@awaitEachGesture
                        val geometry = assistance.geometry ?: return@awaitEachGesture
                        val pacer = AssistancePointerPacer()
                        var aimed: AssistancePointer? = null
                        fun aim(position: Offset) {
                            aimed = assistancePointerPosition(position.x, position.y, size.width, size.height)?.let { (x, y) ->
                                AssistancePointer(snapshot.lessonId, assistance.id, share.id, geometry.version, x, y)
                            }
                        }
                        fun send() {
                            val point = aimed ?: return
                            if (!pacer.admit(Clock.System.now().toEpochMilliseconds())) return
                            pulse = point
                            scope.launch { realtime.assistancePointer(point) }
                        }
                        aim(start.position)
                        send()
                        if (!start.pressed) return@awaitEachGesture
                        // A held, stationary finger keeps the student's mark alive like the web teacher.
                        val heartbeat = scope.launch { while (true) { delay(AssistancePointerHeartbeatMs); send() } }
                        try {
                            while (true) {
                                val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                                if (change.isConsumed || !change.pressed) break
                                change.consume()
                                aim(change.position)
                                send()
                            }
                        } finally {
                            heartbeat.cancel()
                        }
                    }
                }
                val controlModifier = if (!guideReady || assistance == null || control != "active") Modifier else Modifier.pointerInput(assistance.id, assistance.geometry?.version) {
                    awaitEachGesture {
                        val down = awaitFirstDown()
                        val start = awaitStageAction(down) ?: return@awaitEachGesture
                        val geometry = assistance.geometry ?: return@awaitEachGesture
                        val startedAt = Clock.System.now().toEpochMilliseconds()
                        var sentAt = 0L
                        var at = remoteControlPosition(down.position.x, down.position.y, size.width, size.height) ?: return@awaitEachGesture
                        var sent = at
                        fun emit(action: String) {
                            val now = Clock.System.now().toEpochMilliseconds()
                            sentAt = now; sent = at
                            controlInputs.trySend(AssistanceInput(snapshot.lessonId, assistance.id, share.id, geometry.version, action, at.first, at.second, (now - startedAt).toInt()))
                            pulse = AssistancePointer(snapshot.lessonId, assistance.id, share.id, geometry.version, at.first, at.second)
                        }
                        emit("down")
                        if (!start.pressed) { emit("up"); return@awaitEachGesture }
                        remoteControlPosition(start.position.x, start.position.y, size.width, size.height)?.let { at = it }
                        // Sends the latest position a move was throttled away from, and keeps a held, stationary finger alive.
                        val heartbeat = scope.launch {
                            while (true) {
                                delay(RemoteControlIntervalMs)
                                val due = if (at != sent) RemoteControlIntervalMs else RemoteControlHeartbeatMs
                                if (Clock.System.now().toEpochMilliseconds() - sentAt >= due) emit("move")
                            }
                        }
                        var ended = false
                        try {
                            while (true) {
                                val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                                if (change.isConsumed) break
                                change.consume()
                                remoteControlPosition(change.position.x, change.position.y, size.width, size.height)?.let { at = it }
                                if (!change.pressed) { emit("up"); ended = true; break }
                                if (Clock.System.now().toEpochMilliseconds() - sentAt >= RemoteControlIntervalMs) emit("move")
                            }
                        } finally {
                            heartbeat.cancel()
                            if (!ended) controlInputs.trySend(AssistanceInput(snapshot.lessonId, assistance.id, share.id, geometry.version, "cancel"))
                        }
                    }
                }
                // Mirroring draws only after the student's screen layout is confirmed, like the pointer.
                val drawEnabled = if (assistance != null) remoteDraw && tool != "pointer" && tool != "control" && guideReady else annotationOn
                val drawModifier = if (!drawEnabled) Modifier else Modifier.pointerInput(share.id, share.page, tool, color) {
                    fun pointAt(offset: Offset): Point = Point((offset.x / size.width).toDouble().coerceIn(0.0, 1.0), (offset.y / size.height).toDouble().coerceIn(0.0, 1.0))
                    fun erase(point: Point) {
                        val ids = currentStrokes.filter { stroke ->
                            (owner || stroke.authorId == user.id) && stroke.id !in erasedThisGesture && hitsStroke(point, stroke.points, size.width.toFloat(), size.height.toFloat())
                        }.map { it.id }
                        if (ids.isNotEmpty()) {
                            erasedThisGesture += ids
                            ids.chunked(500).forEach { batch -> command(ContractProtocol.Commands.StrokeErase, StrokeErasePayload(batch)) }
                        }
                    }
                    awaitEachGesture {
                        val down = awaitFirstDown()
                        down.consume()
                        erasedThisGesture = emptySet()
                        val first = pointAt(down.position)
                        var eraseStarted = false
                        if (tool != "eraser") draft = DraftStroke(tool, color, listOf(first))
                        try {
                            while (true) {
                                val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id }
                                if (change == null || change.isConsumed) {
                                    if ((draft?.points?.size ?: 0) > 1) {
                                        scope.launch { runCatching { realtime.preview(share.id, share.page, tool, color, emptyList()) } }
                                    }
                                    return@awaitEachGesture
                                }
                                change.consume()
                                if (tool == "eraser" && !eraseStarted) {
                                    if (change.pressed && (change.position - down.position).getDistance() < viewConfiguration.touchSlop) continue
                                    erase(first)
                                    eraseStarted = true
                                }
                                if (!change.pressed) break
                                val point = pointAt(change.position)
                                if (tool == "eraser") erase(point)
                                else {
                                    val previous = draft
                                    if (previous != null && previous.points.size < 2048) {
                                        val last = previous.points.last()
                                        if (kotlin.math.abs(last.x - point.x) + kotlin.math.abs(last.y - point.y) > .001) {
                                            val next = previous.copy(points = previous.points + point)
                                            draft = next
                                            val now = Clock.System.now().toEpochMilliseconds()
                                            if (now - previewAt > 100) {
                                                previewAt = now
                                                scope.launch { runCatching { realtime.preview(share.id, share.page, next.tool, next.color, next.points.takeLast(256)) } }
                                            }
                                        }
                                    }
                                }
                            }
                            draft?.let(::addStroke)
                        } finally { draft = null }
                    }
                }
                Canvas(Modifier.fillMaxSize().onSizeChanged { surfaceSize = it; captureSize = it }.then(if (tool == "control" && control == "active") controlModifier else if (assistance != null && (!remoteDraw || tool == "pointer" || tool == "control")) guideModifier else drawModifier).semantics { contentDescription = if (guideReady) DesignContent.RemoteAssistActive else "수업 판서 영역" }) {
                    cachedStrokes.forEach { drawAnnotationPath(it.tool, it.color, it.path) }
                    previews.values.forEach { (preview, _) -> drawAnnotation(preview.tool, preview.color, preview.points) }
                    optimistic.values.forEach { drawAnnotation(it.tool, it.color, it.points) }
                    draft?.let { drawAnnotation(it.tool, it.color, it.points) }
                    if (guideReady) pulse?.let { point ->
                        val center = Offset((point.x * size.width).toFloat(), (point.y * size.height).toFloat())
                        drawCircle(Palette.Danger, (Component.RemotePointerSize - Component.RemotePointerRingWidth).toPx() / 2, center, style = DrawStroke(Component.RemotePointerRingWidth.toPx()))
                        drawCircle(Palette.Danger, Component.RemotePointerCoreSize.toPx() / 2, center)
                    }
                }
                }
            }
            val assistHint = if (assistance == null) null
                else if (guideReady) { if (tool == "control" && control == "active") null else remoteGuideText(remoteDraw, remoteAnnotationEnabled && assistance.annotation == false) }
                else if (owner) DesignContent.RemoteAssistGeometryWaiting else DesignContent.RemoteAssistActiveStudent
            if (assistHint != null) Surface(Modifier.align(Alignment.TopStart).padding(Space.S12), color = Palette.MeetingTile, shape = RoundedCornerShape(Corner.R8)) {
                Text(assistHint, Modifier.padding(Space.S10), style = MaterialTheme.typography.bodySmall, color = Palette.MeetingText)
            }
        }
    }
    Column(modifier) {
        val renderStage: @Composable (Modifier) -> Unit = { stageModifier ->
            // Page or playback controls on the left and annotation tools on the right, always under the shared content (web: .stage-footer).
            Column(stageModifier, verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                // A student sharing their own screen sees a notice instead of an endless reflection of it.
                if (assistance != null && share.ownerId == user.id) SelfMirroringNotice(Modifier.weight(1f).fillMaxWidth(), assistancePointer)
                else renderContent(Modifier.weight(1f).fillMaxWidth())
                FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(Space.S4), verticalArrangement = Arrangement.spacedBy(Space.S4)) {
                    // Without annotation tools (e.g. a student) the page controls take the whole line instead of leaving a gap.
                    if (share.type == "document") documentControls(Modifier.align(Alignment.CenterVertically).then(if (canAnnotate) Modifier else Modifier.weight(1f)))
                    if (share.type == "media") Surface(Modifier.align(Alignment.CenterVertically), shape = stageBarShape(Corner.R8), color = stageBarColor(), border = stageBarBorder()) {
                        MediaTransport(share, snapshot.serverTime, owner, pending) { command(ContractProtocol.Commands.MediaUpdate, it) }
                    }
                    if (share.type != "document" && assistance == null && captureEnabled) Box(Modifier.align(Alignment.CenterVertically)) {
                        captureControl()
                    }
                    // Fills the rest of its line so the tools stay right-aligned even after wrapping (web: margin-inline-start:auto).
                    // Phones give the control bar its own right-aligned line; wider screens keep its natural width so the annotation tools keep theirs.
                    if (control != null && assistance != null) Box((if (compact) Modifier.fillMaxWidth() else Modifier).align(Alignment.CenterVertically), contentAlignment = Alignment.CenterEnd) {
                        RemoteControlBar(control, tool == "control", enabled = !pending && guideReady,
                            onRequest = { command(ContractProtocol.Commands.AssistanceControlRequest, AssistanceControlPayload(assistance.id)) },
                            onStop = { command(ContractProtocol.Commands.AssistanceControlStop, AssistanceControlPayload(assistance.id)) },
                            onSelect = { tool = "control" },
                            onSystem = { action -> assistance.geometry?.let { geometry ->
                                controlInputs.trySend(AssistanceInput(snapshot.lessonId, assistance.id, share.id, geometry.version, action)) } })
                    }
                    if (if (assistance != null) remoteDraw && share.ownerId != user.id else canAnnotate) Box(Modifier.weight(1f).align(Alignment.CenterVertically), contentAlignment = Alignment.CenterEnd) {
                        annotationControls(Modifier)
                    } else if (canSendEmoticon && assistance != null) {
                        // iOS mirroring supports feedback even though the student cannot receive strokes.
                        Box(Modifier.weight(1f).align(Alignment.CenterVertically), contentAlignment = Alignment.CenterEnd) { picker() }
                    }
                }
            }
        }
        if (compact) Column(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Space.S8)) {
            renderStage(Modifier.weight(1f).fillMaxWidth())
            // The strip takes only its content height (tiles, plus the pager when needed) so the shared content gets the rest.
            SharedParticipants(snapshot, user, media, mediaState,
                if (textbookLayout) Modifier.fillMaxWidth().heightIn(max = Space.S96) else Modifier.fillMaxWidth(), horizontal = true)
        } else Row(Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
            renderStage(Modifier.weight(1f).fillMaxHeight())
            if (!dockedParticipants) {
                SharedParticipants(snapshot, user, media, mediaState,
                    Modifier.width(if (LocalMeetingViewportWidth.current <= com.woongjin.thinkmeet.design.generated.DesignTokens.Layout.MeetingMediumBreakpoint) 130.dp else 160.dp).fillMaxHeight(),
                    horizontal = false)
            }
        }
    }
    if (clearConfirm) MeetingLightTheme {
        AlertDialog(onDismissRequest = { clearConfirm = false }, shape = RoundedCornerShape(Corner.R14), containerColor = Palette.White,
            title = { Text(if (owner) "판서를 모두 지울까요?" else "내 판서를 지울까요?", style = MaterialTheme.typography.titleLarge.copy(fontSize = Type.Dialog, lineHeight = Type.Dialog * 1.4091f), fontWeight = DesignWeight.Bold, color = Palette.Ink) },
            text = { Text("현재 페이지의 판서를 삭제합니다. 이 작업은 되돌릴 수 없습니다.", color = Palette.Muted) },
            confirmButton = { DesignButton("지우기", onClick = { clearConfirm = false; command(ContractProtocol.Commands.AnnotationClear, EmptyPayload()) }) },
            dismissButton = { DesignButton("취소", onClick = { clearConfirm = false }, secondary = true) })
    }
}

/** meeting.remote-control on the teacher's stage: request, wait, or control tool with system buttons and end. */
@Composable
private fun RemoteControlBar(control: String, selected: Boolean, enabled: Boolean, onRequest: () -> Unit, onStop: () -> Unit, onSelect: () -> Unit, onSystem: (String) -> Unit) {
    val compact = LocalMeetingCompact.current
    val height = if (compact) Space.S36 else Space.S44
    Surface(shape = stageBarShape(Corner.R9), color = stageBarColor(), border = stageBarBorder()) {
        Row(Modifier.padding(Space.S4), horizontalArrangement = Arrangement.spacedBy(if (compact) Space.S2 else Space.S4), verticalAlignment = Alignment.CenterVertically) {
            when (control) {
                "off" -> StageButton(DesignContent.RemoteControlRequest, icon = "touch", enabled = enabled, minHeight = height, onClick = onRequest)
                "pending" -> {
                    Text(DesignContent.RemoteControlWaiting, Modifier.padding(horizontal = Space.S8), style = MaterialTheme.typography.labelMedium.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f), color = if (LocalLightStage.current) Palette.Muted else Palette.MeetingMuted)
                    StageButton(DesignContent.RemoteControlCancel, minHeight = height, onClick = onStop)
                }
                "active" -> {
                    StageButton(null, icon = "touch", description = DesignContent.RemoteControlTool, selected = selected, enabled = enabled, minHeight = height, onClick = onSelect)
                    StageButton(null, icon = "back", description = DesignContent.RemoteControlBack, enabled = enabled, minHeight = height) { onSystem("back") }
                    StageButton(null, icon = "home", description = DesignContent.RemoteControlHome, enabled = enabled, minHeight = height) { onSystem("home") }
                    StageButton(null, icon = "recents", description = DesignContent.RemoteControlRecents, enabled = enabled, minHeight = height) { onSystem("recents") }
                    StageButton(DesignContent.RemoteControlEnd, icon = "close", minHeight = height, onClick = onStop)
                }
            }
        }
    }
}

@Composable
private fun SelfMirroringNotice(modifier: Modifier, pointer: Boolean) {
    val light = LocalLightStage.current
    Box(modifier.clip(RoundedCornerShape(if (light) Corner.R20 else Corner.R10)).background(if (light) Palette.RoomStageEmpty else Palette.MeetingSharedBackground).padding(Space.S24), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S8)) {
            DesignIcon("screen", Modifier.size(Space.S40), if (light) Palette.Primary else Palette.MeetingShareText)
            Text(DesignContent.RemoteAssistSharingSelf, textAlign = androidx.compose.ui.text.style.TextAlign.Center, color = if (light) Palette.Ink else Palette.MeetingText, fontWeight = DesignWeight.SemiBold,
                style = MaterialTheme.typography.titleMedium.copy(fontSize = Type.Heading, lineHeight = Type.Heading * 1.45f))
            Text(if (pointer) DesignContent.RemoteAssistActiveStudent else DesignContent.RemoteAssistActiveStudentIos, textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                color = if (light) Palette.Muted else Palette.MeetingMuted, style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f))
        }
    }
}

@Composable
private fun StageButton(label: String?, icon: String? = null, description: String? = label, enabled: Boolean = true, selected: Boolean = false, media: Boolean = false, minHeight: androidx.compose.ui.unit.Dp = Space.S40, onClick: () -> Unit) {
    val light = LocalLightStage.current
    val ink = if (light) { if (selected) Palette.White else Palette.Ink } else if (selected) { if (media) Palette.PrimaryOnDark else Palette.PrimaryPressed } else Palette.MeetingText
    Surface(onClick = onClick, enabled = enabled, shape = if (light) RoundedCornerShape(percent = 50) else RoundedCornerShape(Corner.R6),
        color = if (light) { if (selected) Palette.Primary else Color.Transparent } else if (selected) { if (media) Palette.MeetingMediaActive else Palette.Selection } else Palette.MeetingControl,
        modifier = Modifier.alpha(if (enabled) 1f else .4f).semantics { if (description != null) contentDescription = description }) {
        Row(Modifier.heightIn(min = minHeight).padding(horizontal = if (label == null) Space.S8 else Space.S10), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S5)) {
            if (icon != null) DesignIcon(icon, Modifier.size(if (label == null) Space.S20 else Space.S17), ink)
            if (label != null) Text(label, style = MaterialTheme.typography.labelMedium.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f), color = ink)
        }
    }
}

@Composable
internal fun SharedParticipants(snapshot: MeetingSnapshot, user: User, media: MediaController, state: MediaState, modifier: Modifier, horizontal: Boolean, docked: Boolean = false, rail: Boolean = false) {
    val owner = snapshot.lesson.teacher.id == user.id
    // meeting.private-lesson: waiting students' tiles stay out of the private lesson.
    val privateView = privateLessonView(snapshot, user.id, user.isObserver)
    val participants = snapshot.participants.filter { it.online && !privateView.hidden(it.user.id) && if (owner) docked || it.user.id != snapshot.lesson.teacher.id else it.user.id == snapshot.lesson.teacher.id }
    // The textbook dock lists the owner first; the owner rail lists students first, as in the lesson design.
    val people = if (docked && rail) participants.sortedBy { it.user.id == user.id } else if (docked) participants.sortedByDescending { it.user.id == user.id } else participants
    BoxWithConstraints(modifier) {
        val tileHeight = (maxHeight - 92.dp).coerceIn(Space.S56, if (LocalMeetingViewportWidth.current <= com.woongjin.thinkmeet.design.generated.DesignTokens.Layout.MeetingMediumBreakpoint) 115.dp else 132.dp)
        val stripHeight = if (horizontal && LocalMeetingCompact.current && maxHeight <= Space.S96) Space.S64 else 90.dp
        // Phone strip (below the shared content): 4:3 tiles with the owner's controls beside them, centred, as many as fit.
        val strip = horizontal && !docked
        val stripControls = LocalParticipantControls.current?.takeIf { it.viewerId == it.teacherId }
        val stripTileWidth = stripHeight * 4f / 3f
        val stripCellWidth = stripTileWidth + (stripControls?.let { Space.S4 + participantControlsColumnWidth(stripHeight, if (it.lessonModes) 3 else 2) } ?: 0.dp)
        val size = if (docked) 2 else if (strip) kotlin.math.floor((maxWidth + Space.S8) / (stripCellWidth + Space.S8)).toInt().coerceIn(1, 4)
            else if (horizontal) kotlin.math.floor((maxWidth.value + 8) / 120).toInt().coerceIn(1, 4)
            else kotlin.math.floor((maxHeight.value - 40 - 52 + 12) / (tileHeight.value + 12)).toInt().coerceIn(1, 4)
        var page by remember(size) { mutableIntStateOf(0) }
        val pages = ((people.size + size - 1) / size).coerceAtLeast(1)
        val safePage = page.coerceIn(0, pages - 1)
        val visible = people.drop(safePage * size).take(size)
        // Tiles keep their size; a controls row below them adds its own height.
        val controls = LocalParticipantControls.current
        val compact = LocalMeetingCompact.current
        val light = LocalLightStage.current
        fun extra(id: String) = if (controls?.visibleFor(id, id == user.id, compact) == true) participantControlsHeight(compact, light = light) + (if (compact) Space.S4 else Space.S8) else 0.dp
        val stripExtra = visible.maxOfOrNull { extra(it.user.id) } ?: 0.dp
        val dimColor = if (light) Palette.Muted else Palette.MeetingDim
        Column(if ((docked && !rail) || horizontal) Modifier.fillMaxWidth() else Modifier.fillMaxSize()) {
            if (!horizontal && !docked) Row(Modifier.padding(bottom = Space.S12), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) { DesignIcon("users", Modifier.size(Space.S14), dimColor); Text(if (owner) "참여자 ${people.size}명" else "선생님", style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f), color = dimColor) }
            // A horizontal strip shows the empty state as one slim line instead of reserving a tile row.
            if (people.isEmpty() && horizontal && !docked) Row(Modifier.fillMaxWidth().heightIn(min = Space.S40).background(if (light) Palette.RoomStageEmpty else Palette.MeetingTile, RoundedCornerShape(Corner.R8)),
                horizontalArrangement = Arrangement.spacedBy(Space.S6, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
                DesignIcon("users", Modifier.size(Space.S16), dimColor)
                Text("입장 대기 중", color = dimColor, style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f))
            }
            else if (people.isEmpty()) Box(Modifier.fillMaxWidth().height(Space.S96), contentAlignment = Alignment.Center) { Text("입장 대기 중", color = dimColor, style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f)) }
            else if (strip) Row(Modifier.fillMaxWidth().height(stripHeight), horizontalArrangement = Arrangement.spacedBy(Space.S8, Alignment.CenterHorizontally)) {
                visible.forEach { entry -> ParticipantTile(entry.user, entry.user.id == snapshot.lesson.teacher.id, entry.raised, media, state, Modifier.width(stripTileWidth).fillMaxHeight(), small = true, controlsBeside = true) }
            }
            else if (horizontal) Row(Modifier.fillMaxWidth().height(stripHeight + stripExtra), horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                visible.forEach { entry -> ParticipantTile(entry.user, entry.user.id == snapshot.lesson.teacher.id, entry.raised, media, state, Modifier.weight(1f).fillMaxHeight(), small = true) }
            // Rail cells (tile + any controls row) split the given height equally; the tile shrinks first, like the web rail.
            } else if (rail) Column(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                visible.forEach { entry -> ParticipantTile(entry.user, entry.user.id == snapshot.lesson.teacher.id, entry.raised, media, state, Modifier.fillMaxWidth().weight(1f), small = true, cameraStatus = true) }
            } else Column(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Space.S12)) {
                visible.forEach { entry -> ParticipantTile(entry.user, entry.user.id == snapshot.lesson.teacher.id, entry.raised, media, state, Modifier.fillMaxWidth().height(tileHeight + extra(entry.user.id)), small = true) }
            }
            if (pages > 1) MeetingPagination(safePage, pages, safePage * size + 1, kotlin.math.min((safePage + 1) * size, people.size), people.size,
                onPrevious = { page = (safePage - 1).coerceAtLeast(0) }, onNext = { page = (safePage + 1).coerceAtMost(pages - 1) })
        }
    }
}

@Composable
private fun MediaTransport(share: Share, serverTime: String, owner: Boolean, pending: Boolean, update: (MediaUpdatePayload) -> Unit) {
    var now by remember { mutableStateOf(Clock.System.now()) }
    val receivedAt = remember(serverTime) { Clock.System.now() }
    val serverAt = remember(serverTime) { runCatching { Instant.parse(serverTime) }.getOrDefault(receivedAt) }
    val anchor = remember(share.updatedAt) { runCatching { Instant.parse(share.updatedAt) }.getOrDefault(serverAt) }
    LaunchedEffect(share.id) { while (true) { delay(500); now = Clock.System.now() } }
    val elapsed = if (share.playing) ((now - receivedAt) + (serverAt - anchor)).inWholeMilliseconds / 1000.0 else 0.0
    val duration = (share.material?.duration ?: 0.0).toDouble().coerceAtLeast(0.0)
    val position = (share.position.toDouble() + elapsed).coerceIn(0.0, if (duration > 0) duration else Double.MAX_VALUE)
    var seeking by remember { mutableStateOf<Float?>(null) }
    FlowRow(Modifier.padding(Space.S5), horizontalArrangement = Arrangement.spacedBy(Space.S4, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(Space.S4)) {
        StageButton("재생", "play", "영상 재생", enabled = owner && !pending, selected = share.playing, media = true) { update(MediaUpdatePayload(playing = true, position = position)) }
        StageButton("정지", "pause", "영상 정지", enabled = owner && !pending, selected = !share.playing, media = true) { update(MediaUpdatePayload(playing = false, position = position)) }
        Slider(value = seeking ?: position.toFloat(), onValueChange = { seeking = it }, onValueChangeFinished = {
            seeking?.let { target -> update(MediaUpdatePayload(playing = share.playing, position = target.toDouble())) }; seeking = null
        }, valueRange = 0f..duration.toFloat().coerceAtLeast(.1f), enabled = owner && duration > 0 && !pending,
            colors = SliderDefaults.colors(thumbColor = Palette.PrimaryOnDark, activeTrackColor = Palette.PrimaryOnDark, inactiveTrackColor = Palette.MeetingBorder),
            modifier = Modifier.width(130.dp).height(Space.S40).semantics { contentDescription = "영상 재생 위치" })
        Text("${timeLabel(position)} / ${timeLabel(duration)}", Modifier.padding(horizontal = Space.S6, vertical = Space.S10), style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f), color = if (LocalLightStage.current) Palette.Muted else Palette.MeetingMuted)
    }
}

private fun timeLabel(seconds: Double): String { val total = seconds.toLong().coerceAtLeast(0); return "${total / 60}:${(total % 60).toString().padStart(2, '0')}" }
private fun hexColor(value: String): Color = Color((0xff000000L or (value.removePrefix("#").toLongOrNull(16) ?: 0L)).toInt())
// Pen geometry stays local so theme changes never alter shared annotation rendering.
private fun DrawScope.drawAnnotation(tool: String, color: String, points: List<Point>) {
    if (points.isEmpty()) return
    val path = annotationPath(points, size.width, size.height)
    val ink = hexColor(color)
    if (points.size == 1) drawCircle(ink, 2.dp.toPx(), Offset((points[0].x * size.width).toFloat(), (points[0].y * size.height).toFloat()))
    else drawAnnotationPath(tool, ink, path)
}
private fun annotationPath(points: List<Point>, width: Float, height: Float): Path = Path().apply { points.forEachIndexed { index, point -> if (index == 0) moveTo((point.x * width).toFloat(), (point.y * height).toFloat()) else lineTo((point.x * width).toFloat(), (point.y * height).toFloat()) } }
private fun DrawScope.drawAnnotationPath(tool: String, ink: Color, path: Path, widthScale: Float = 1f) = drawPath(path, ink, alpha = if (tool == "highlighter") .38f else 1f, style = DrawStroke((if (tool == "highlighter") 18.dp else 4.dp).toPx() * widthScale, cap = StrokeCap.Round, join = StrokeJoin.Round))
/** Segment distance, rather than only point distance, also erases quickly drawn sparse strokes. */
internal fun hitsStroke(point: Point, points: List<Point>, width: Float, height: Float, tolerance: Double = 14.0): Boolean {
    val px = point.x * width; val py = point.y * height
    if (points.size == 1) { val dx = points[0].x * width - px; val dy = points[0].y * height - py; return dx * dx + dy * dy <= tolerance * tolerance }
    for (index in 1 until points.size) {
        val a = points[index - 1]; val b = points[index]
        val ax = a.x * width; val ay = a.y * height; val dx = (b.x - a.x) * width; val dy = (b.y - a.y) * height
        val denominator = dx * dx + dy * dy
        val t = if (denominator == 0.0) 0.0 else (((px - ax) * dx + (py - ay) * dy) / denominator).coerceIn(0.0, 1.0)
        val ex = px - ax - t * dx; val ey = py - ay - t * dy
        if (ex * ex + ey * ey <= tolerance * tolerance) return true
    }
    return false
}

/** The teacher's mirroring hint: hidden when annotation is available; shown only for pointer-only/iOS sessions. */
internal fun remoteGuideText(remoteDraw: Boolean, annotationUnavailable: Boolean): String? = when {
    remoteDraw -> null
    annotationUnavailable -> DesignContent.RemoteAssistAnnotationUnavailable
    else -> DesignContent.RemoteAssistActive
}

/** Light lesson room (web room.css): light surround, white pill toolbars with ink icons for both teacher and student. */
internal val LocalLightStage = staticCompositionLocalOf { false }
@Composable private fun stageBarColor() = if (LocalLightStage.current) Palette.White else Palette.MeetingTile
@Composable private fun stageBarBorder() = if (LocalLightStage.current) BorderStroke(1.5.dp, Palette.Line) else null
@Composable private fun stageBarShape(dark: androidx.compose.ui.unit.Dp) = if (LocalLightStage.current) RoundedCornerShape(percent = 50) else RoundedCornerShape(dark)
