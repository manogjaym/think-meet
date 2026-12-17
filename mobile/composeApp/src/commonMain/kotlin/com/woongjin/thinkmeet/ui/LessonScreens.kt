package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.em
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.woongjin.thinkmeet.ErrorCard
import com.woongjin.thinkmeet.data.*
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
import kotlinx.coroutines.launch
import kotlinx.datetime.*
import kotlin.math.roundToLong
import kotlin.time.Clock
import kotlin.time.Instant

internal val LocalLessonWidth = staticCompositionLocalOf { LayoutToken.PageMaxWidth }

/** Web .page dimensions; the host owns OS safe areas. */
@Composable fun PageColumn(verticalArrangement: Arrangement.Vertical = Arrangement.spacedBy(Space.S24), content: @Composable ColumnScope.() -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        val width = maxWidth
        val gutter = when { width <= LayoutToken.RootNavigationMobile -> Space.S18; width <= LayoutToken.FormWide -> Space.S26; width <= LayoutToken.PageCompactBreakpoint -> Space.S28; else -> Space.S48 }
        val top = when { width <= LayoutToken.RootNavigationMobile -> Space.S26; width <= LayoutToken.FormWide -> Space.S30; width <= LayoutToken.PageCompactBreakpoint -> Space.S32; width >= LayoutToken.PageLargeBreakpoint -> Space.S52; else -> Space.S48 }
        val bottom = when { width <= LayoutToken.RootNavigationMobile -> Space.S26; width <= LayoutToken.FormWide -> Space.S30; width <= LayoutToken.PageCompactBreakpoint -> Space.S40; else -> Space.S64 }
        Column(Modifier.widthIn(max = LayoutToken.PageMaxWidth).fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = gutter).padding(top = top, bottom = bottom), verticalArrangement = verticalArrangement) {
            CompositionLocalProvider(LocalLessonWidth provides width) { content() }
        }
    }
}

@Composable internal fun LessonCard(modifier: Modifier = Modifier, padding: Dp = ComponentToken.CardPadding, content: @Composable ColumnScope.() -> Unit) {
    Surface(modifier, color = Palette.Surface, border = BorderStroke(Space.S1, Palette.Line), shape = RoundedCornerShape(ComponentToken.CardRadius)) {
        Column(Modifier.fillMaxWidth().padding(padding), content = content)
    }
}

@Composable fun LessonDetail(lesson: Lesson, state: AppUiState, controller: AppState, origin: String) {
    var cancelling by remember(lesson.id) { mutableStateOf(false) }
    var copied by remember(lesson.id) { mutableStateOf(false) }
    var trialLink by remember(lesson.id) { mutableStateOf<TrialLessonLink?>(null) }
    val scope = rememberCoroutineScope()
    val owner = lesson.teacher.id == state.user?.id
    val capabilities = controller.capabilities.collectAsState().value
    val notesEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomNotes)
    val trialEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomTrialLesson)
    val link = "$origin/join/${lesson.code}"
    PageColumn {
        val width = LocalLessonWidth.current
        val phone = width <= LayoutToken.RootNavigationMobile
        val main: @Composable (Modifier) -> Unit = { modifier ->
            LessonCard(modifier, if (phone) Space.S20 else ComponentToken.CardPadding) {
                Row(horizontalArrangement = Arrangement.spacedBy(Space.S8), verticalAlignment = Alignment.CenterVertically) { StatusBadge(lesson.status); if (lesson.trial == true) DesignChip(DesignContent.TrialBadge, ChipTone.Accent, size = ChipSize.Small); if (lesson.isOpen) AccessBadge() }
                Spacer(Modifier.height(Space.S12))
                LessonText(lesson.title, fontSize = if (phone) Type.Title else Type.Display, lineHeight = if (phone) Type.Title * 1.3462f else Type.Display * 1.3333f, fontWeight = DesignWeight.Bold)
                Spacer(Modifier.height(Space.S8))
                LessonText(lesson.description.ifBlank { "${lesson.teacher.name} 선생님과 함께하는 화상 수업" }, color = Muted, fontSize = Type.Body, lineHeight = Type.Body * 1.5f)
                Spacer(Modifier.height(Space.S32))
                val info = buildList {
                    add(Triple("calendar", "날짜", lessonDay(lesson.startsAt)))
                    add(Triple("clock", "수업 시간", lessonTimeRange(lesson)))
                    add(Triple("users", "선생님", "${lesson.teacher.name} 선생님"))
                    add(Triple(if (lesson.isOpen) "globe" else "lock", "참여 방식", if (lesson.isOpen) "누구나 참여 가능" else "선택한 학생만 참여"))
                    if (capabilities.supports(ContractProtocol.FeatureIds.ClassroomSubjects)) lesson.subject?.let {
                        add(Triple("file", DesignContent.LessonSubjectLabel, it.name))
                        completedLessonTime(lesson)?.let { time -> add(Triple("clock", DesignContent.LessonSubjectActualTime, time)) }
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(Space.S24)) {
                    info.chunked(if (phone) 1 else 2).forEach { row ->
                        Row(horizontalArrangement = Arrangement.spacedBy(Space.S32)) { row.forEach { (icon, label, value) -> DetailInfo(icon, label, value, Modifier.weight(1f)) } }
                    }
                }
                Spacer(Modifier.height(if (lesson.isOpen) Space.S32 else Space.S40))
                if (lesson.isOpen) {
                    Surface(shape = RoundedCornerShape(Corner.R9), color = Palette.Canvas) {
                        Row(Modifier.fillMaxWidth().padding(Space.S18), horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
                            DesignIcon("globe", Modifier.padding(top = Space.S2).size(Space.S20), tint = Brand)
                            Column(verticalArrangement = Arrangement.spacedBy(Space.S4)) {
                                LessonText("함께하고 싶은 누구나 참여할 수 있어요", fontSize = Type.Support, fontWeight = DesignWeight.SemiBold, color = Palette.TextSecondary)
                                LessonText(if (lesson.canJoin) "로그인 후 수업 목록이나 참여 링크로 입장할 수 있어요." else "누구나 참여할 수 있도록 열린 공개 수업이에요.", color = Muted, fontSize = Type.Caption, lineHeight = Type.Caption * 1.7f)
                            }
                        }
                    }
                    Spacer(Modifier.height(Space.S28))
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    LessonText(if (lesson.isOpen) "참여자" else if (lesson.canJoin) "초대 학생" else "참여 학생", Modifier.weight(1f), fontSize = Type.Heading, fontWeight = DesignWeight.Bold)
                    LessonText("${lesson.students.size}명", color = Muted, fontSize = Type.Support)
                }
                Spacer(Modifier.height(Space.S24))
                if (lesson.students.isEmpty()) {
                    HorizontalDivider(color = Palette.Line)
                    Column(Modifier.fillMaxWidth().padding(vertical = Space.S28), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                        DesignIcon("users", Modifier.size(Space.S24), tint = Palette.LineInput)
                        LessonText(if (lesson.canJoin) "아직 참여한 사람이 없어요." else "참여 기록이 없어요.", color = Palette.TextSecondary, fontSize = Type.Support)
                        if (lesson.canJoin) LessonText("참여 링크를 공유해 함께할 사람을 만나 보세요.", color = Muted, fontSize = Type.Caption, textAlign = TextAlign.Center)
                    }
                }
                lesson.students.forEach { student ->
                    HorizontalDivider(color = Palette.Line)
                    Row(Modifier.fillMaxWidth().padding(vertical = Space.S16), horizontalArrangement = Arrangement.spacedBy(Space.S12), verticalAlignment = Alignment.CenterVertically) {
                        DesignAvatar(student.name, student.id)
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Space.S4)) {
                            LessonText(student.name, fontSize = Type.Body, fontWeight = DesignWeight.SemiBold)
                            LessonText(if (lesson.isOpen) if (student.isTeacher) "선생님" else "학생" else "초등 5학년", fontSize = Type.Support, color = Muted)
                        }
                        val present = lesson.participants.any { it.userId == student.id }
                        SmallBadge(when (lesson.status) { "LIVE" -> if (present) "참여 중" else "아직 입장하지 않음"; "SCHEDULED" -> if (lesson.isOpen) "입장 대기" else "초대됨"; "CANCELLED" -> "취소"; else -> "수업 종료" }, live = lesson.status == "LIVE" && present)
                    }
                }
            }
        }
        val aside: @Composable (Modifier) -> Unit = { modifier ->
            LessonCard(modifier, if (phone) Space.S20 else Space.S24) {
                LessonText(if (lesson.canJoin) "수업 참여" else "수업 기록", color = Brand, fontSize = Type.Caption, fontWeight = DesignWeight.SemiBold)
                Spacer(Modifier.height(Space.S12))
                LessonText(when (lesson.status) { "LIVE" -> "지금 수업이 진행 중이에요"; "SCHEDULED" -> "수업을 미리 준비해 보세요"; "CANCELLED" -> "취소된 수업이에요"; else -> "종료된 수업이에요" }, fontSize = Type.Dialog, lineHeight = Type.Dialog * 1.409f, fontWeight = DesignWeight.Bold)
                Spacer(Modifier.height(Space.S8))
                LessonText(if (lesson.canJoin) "입장 전에 카메라와 마이크를 확인할 수 있어요." else "내 수업에서 다른 일정과 지난 수업을 확인할 수 있어요.", color = Muted, fontSize = Type.Support, lineHeight = Type.Support * 1.5f)
                Spacer(Modifier.height(Space.S24))
                val compactAside = width > LayoutToken.RootNavigationMobile && width <= LayoutToken.FormWide
                val canEdit = owner && lesson.status == "SCHEDULED"
                val primaryAction: @Composable (Modifier) -> Unit = { actionModifier ->
                    DesignButton(if (lesson.canJoin) if (lesson.status == "SCHEDULED") "입장 준비" else "수업 참여" else "홈으로 돌아가기", { if (lesson.canJoin) controller.prejoin(lesson) else controller.home() }, actionModifier, enabled = !state.busy, icon = if (lesson.canJoin) ({ DesignIcon("video", Modifier.size(Space.S20), tint = Palette.White) }) else null)
                }
                if (compactAside) Row(horizontalArrangement = Arrangement.spacedBy(Space.S18)) {
                    primaryAction(Modifier.weight(1f))
                    if (canEdit) DesignButton("일정 수정", { controller.edit(lesson) }, Modifier.weight(1f), enabled = !state.busy, secondary = true) else Spacer(Modifier.weight(1f))
                } else primaryAction(Modifier.fillMaxWidth())
                if (owner && lesson.status == "SCHEDULED") {
                    Spacer(Modifier.height(Space.S8))
                    if (!compactAside) DesignButton("일정 수정", { controller.edit(lesson) }, Modifier.fillMaxWidth(), enabled = !state.busy, secondary = true)
                    Row {
                        TextButton({ cancelling = true }, (if (compactAside) Modifier.weight(1f) else Modifier.fillMaxWidth()).heightIn(min = Space.S48), enabled = !state.busy) { LessonText("예정 수업 취소", color = Palette.DangerText, fontSize = Type.Label, fontWeight = DesignWeight.SemiBold) }
                        if (compactAside) Spacer(Modifier.weight(1f))
                    }
                }
                if (lesson.canJoin) {
                    Spacer(Modifier.height(Space.S24)); HorizontalDivider(color = Palette.Line)
                    if (owner && lesson.trial == true && trialEnabled) {
                        Spacer(Modifier.height(Space.S12))
                        DesignButton(DesignContent.TrialShareButton, {
                            scope.launch { runCatching { controller.api.trialLessonLink(lesson.id) }.onSuccess { trialLink = it } }
                        }, Modifier.fillMaxWidth(), secondary = true, icon = { DesignIcon("share", Modifier.size(Space.S18), tint = Brand) })
                        Spacer(Modifier.height(Space.S6))
                        LessonText(DesignContent.TrialEntryGuideHead, color = Muted, fontSize = Type.Caption, lineHeight = Type.Caption * 1.7f)
                    } else {
                        CopyLinkAction(if (copied) "참여 링크 복사 완료" else "참여 링크 복사", copied, link) { copied = true }
                        if (lesson.isOpen) LessonText("로그인한 누구나 이 링크로 참여할 수 있어요.", color = Muted, fontSize = Type.Caption, lineHeight = Type.Caption * 1.7f)
                    }
                }
            }
        }
        if (width > LayoutToken.FormWide) Row(horizontalArrangement = Arrangement.spacedBy(Space.S24)) { main(Modifier.weight(1f)); aside(Modifier.width(if (width <= LayoutToken.PageCompactBreakpoint) LayoutToken.LessonAsideCompactWidth else LayoutToken.LessonAsideWidth)) }
        else Column(verticalArrangement = Arrangement.spacedBy(Space.S24)) { main(Modifier.fillMaxWidth()); aside(Modifier.fillMaxWidth()) }
        if (owner && notesEnabled) TeacherWorksheets(controller.api, lesson.id)
        if (owner && lesson.startedAt != null && capabilities.supports(ContractProtocol.FeatureIds.ClassroomRecording)) TeacherRecordings(controller, lesson.id)
        state.error?.let { ErrorCard(it) }
    }
    if (cancelling) CancelLessonDialog(onConfirm = { cancelling = false; controller.cancel() }, onDismiss = { cancelling = false })
    trialLink?.let { current ->
        TrialShareDialog(
            link = current,
            origin = origin,
            onRotate = { controller.api.rotateTrialLessonLink(lesson.id) },
            onDismiss = { trialLink = null },
        )
    }
}

/** Confirmation before a scheduled lesson is cancelled; the change screen passes its own copy. */
@Composable internal fun CancelLessonDialog(onConfirm: () -> Unit, onDismiss: () -> Unit, title: String = "이 수업을 취소할까요?",
    body: String = "취소한 수업은 예정된 수업에서 더 이상 참여할 수 없습니다.", confirmText: String = "수업 취소", dismissText: String = "돌아가기") {
    AlertDialog(onDismissRequest = onDismiss, title = { LessonText(title) }, text = { LessonText(body) },
        confirmButton = { TextButton(onConfirm) { LessonText(confirmText, color = Palette.DangerText) } }, dismissButton = { TextButton(onDismiss) { LessonText(dismissText) } })
}

@Composable private fun DetailInfo(icon: String, label: String, value: String, modifier: Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
        DesignIcon(icon, Modifier.size(Space.S20), tint = Muted)
        Column(verticalArrangement = Arrangement.spacedBy(Space.S4)) { LessonText(label, color = Muted, fontSize = Type.Support); LessonText(value, fontSize = Type.Label, fontWeight = DesignWeight.SemiBold, lineHeight = Type.Label * 1.5f, color = Palette.TextSecondary) }
    }
}
@Composable private fun AccessBadge() {
    Surface(color = Palette.Surface, border = BorderStroke(Space.S1, Palette.Line), shape = RoundedCornerShape(Corner.R5)) {
        Row(Modifier.padding(horizontal = Space.S8, vertical = Space.S4), horizontalArrangement = Arrangement.spacedBy(Space.S5), verticalAlignment = Alignment.CenterVertically) { DesignIcon("globe", Modifier.size(Space.S14), tint = Muted); LessonText("공개 수업", fontSize = Type.Caption, color = Muted, fontWeight = DesignWeight.Medium) }
    }
}
@Composable private fun SmallBadge(text: String, selected: Boolean = false, live: Boolean = false) {
    Surface(color = if (live) Palette.LiveSuccessBackground else if (selected) Palette.Selection else Palette.Canvas, shape = RoundedCornerShape(Corner.R5)) {
        LessonText(text, Modifier.padding(horizontal = Space.S8, vertical = Space.S4), color = if (live) Palette.LiveSuccessText else if (selected) Brand else Muted, fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f, fontWeight = DesignWeight.SemiBold)
    }
}
/** Long-press keeps native sharing available without changing the web action layout. */
@Composable private fun CopyLinkAction(text: String, copied: Boolean, link: String, onCopied: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = Space.S48).combinedClickable(onClick = { copyText(link); onCopied() }, onLongClick = { shareLink(link) }, onLongClickLabel = "참여 링크 공유"), horizontalArrangement = Arrangement.spacedBy(Space.S9), verticalAlignment = Alignment.CenterVertically) {
        DesignIcon(if (copied) "check" else "copy", Modifier.size(Space.S20), tint = Brand); LessonText(text, color = Brand, fontSize = Type.Support, fontWeight = DesignWeight.SemiBold)
    }
}

/** Subject cards with each subject's latest completed lesson, for the meeting's subject change. */
@Composable
internal fun LessonSubjectPickerDialog(
    rows: List<TeacherSubject>?, failed: Boolean, onRetry: () -> Unit, selectedId: String?,
    lessons: List<Lesson>, teacherId: String?, wide: Boolean, required: Boolean,
    onClose: () -> Unit,
    /** Replace the default heading, e.g. for the first subject of a lesson. */
    title: String? = null, description: String? = null,
    onSelect: (TeacherSubject?) -> Unit,
) {
    val message = when {
        failed -> DesignContent.LessonSubjectsError
        rows == null -> DesignContent.LessonSubjectsLoading
        rows.isEmpty() -> DesignContent.LessonSubjectsEmpty
        else -> null
    }
    val records = remember(lessons, teacherId) {
        lessons.asSequence().filter { it.teacher.id == teacherId && it.subject != null }
            .mapNotNull { lesson -> completedLessonTime(lesson)?.let { Triple(lesson, it, lesson.endedAt) } }
            .sortedByDescending { it.third }.distinctBy { it.first.subject?.id }
            .associate { it.first.subject?.id to (it.first.title to it.second) }
    }
    NoteDialog(title ?: DesignContent.LessonSubjectPickerTitle, onClose = onClose) {
        if (description != null) LessonText(description, color = Muted, fontSize = Type.Support)
        if (message != null) LessonText(message, color = Muted, fontSize = Type.Support)
        if (failed) DesignButton(DesignContent.LessonSubjectsRetry, onRetry, secondary = true)
        rows.orEmpty().chunked(if (wide) 2 else 1).forEach { row ->
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
                row.forEach { subject ->
                    val isSelected = selectedId == subject.id
                    Surface(onClick = { onSelect(subject) },
                        modifier = Modifier.weight(1f).fillMaxHeight().semantics { this.selected = isSelected },
                        color = if (isSelected) Palette.Selection else Palette.White,
                        shape = RoundedCornerShape(ComponentToken.CardRadius),
                        border = BorderStroke(Space.S1, if (isSelected) Brand else Palette.Line)) {
                        Column(Modifier.padding(Space.S16), verticalArrangement = Arrangement.spacedBy(Space.S12)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                                LessonText(subject.name, Modifier.weight(1f), fontSize = Type.Heading, fontWeight = DesignWeight.Bold)
                                if (isSelected) DesignIcon("check", Modifier.size(Space.S18), tint = Brand)
                            }
                            Column(Modifier.fillMaxWidth().background(Palette.Canvas, RoundedCornerShape(Corner.R8)).padding(Space.S12),
                                verticalArrangement = Arrangement.spacedBy(Space.S4)) {
                                LessonText(DesignContent.LessonSubjectRecord, color = Muted, fontSize = Type.Support)
                                val record = records[subject.id]
                                if (record == null) LessonText(DesignContent.LessonSubjectRecordEmpty, color = Muted, fontSize = Type.Support)
                                else {
                                    LessonText(record.first, fontSize = Type.Support, fontWeight = DesignWeight.Bold)
                                    LessonText(record.second, color = Muted, fontSize = Type.Support)
                                }
                            }
                        }
                    }
                }
                if (wide && row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
        if (rows != null && !required) DesignButton(DesignContent.LessonSubjectNone, { onSelect(null) }, Modifier.align(Alignment.End), secondary = true)
    }

}

@Composable fun PrejoinScreen(lesson: Lesson, user: User, state: AppUiState, controller: AppState) {
    val enabled = controller.capabilities.collectAsState().value.supports(ContractProtocol.FeatureIds.ClassroomPrejoin)
    if (enabled) EnhancedPrejoinScreen(lesson, user, state, controller)
    else LegacyPrejoinScreen(lesson, user, state, controller)
}

@Composable private fun LegacyPrejoinScreen(lesson: Lesson, user: User, state: AppUiState, controller: AppState) {
    val lessonModes = controller.capabilities.collectAsState().value.supports(ContractProtocol.FeatureIds.ClassroomLessonModes)
    val media = rememberMediaController()
    val mediaState by media.state.collectAsState()
    val scope = rememberCoroutineScope()
    var camera by remember { mutableStateOf(readPreference("devices.camera", "true") == "true") }
    var microphone by remember { mutableStateOf(readPreference("devices.microphone", "false") == "true") }
    var flipError by remember { mutableStateOf<String?>(null) }
    var askRecording by remember(lesson.id) { mutableStateOf(false) }
    if (askRecording) RecordingPromptDialog(
        onChoice = { record -> askRecording = false; controller.chooseRecording(record); controller.join() },
        onDismiss = { askRecording = false },
    )
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        val viewportWidth = maxWidth
        val phone = maxWidth <= LayoutToken.PrejoinPhone
        val wide = maxWidth > LayoutToken.PrejoinWide
        val previewHeightLimit = if (!phone && !wide) maxHeight * .3f else Dp.Infinity
        val gutter = if (phone) Space.S24 else if (maxWidth <= LayoutToken.PrejoinCompactBreakpoint && wide) Space.S28 else Space.S40
        Column(Modifier.widthIn(max = if (wide) LayoutToken.PrejoinMaxWidth else LayoutToken.PrejoinSingleMaxWidth).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = gutter).padding(top = if (phone) Space.S16 else if (wide) Space.S32 else Space.S24, bottom = if (phone) Space.S32 else Space.S48)) {
            val preview: @Composable (Modifier) -> Unit = { modifier ->
                Column(modifier) {
                    BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val ratio = if (phone) 4f / 3f else if (wide) 16f / 10f else 16f / 9f
                    Surface(Modifier.fillMaxWidth().height((maxWidth / ratio).coerceAtMost(previewHeightLimit)), color = if (camera) Palette.PrejoinBackground else Palette.PrejoinCameraOff, shape = RoundedCornerShape(if (phone) Corner.R10 else Corner.R14)) {
                        Box(contentAlignment = Alignment.Center) {
                            if (camera) CameraPreview(media, true, Modifier.fillMaxSize())
                            if (!camera) Column(Modifier.padding(bottom = Space.S24), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S12)) { DesignAvatar(user.name, user.id, size = if (phone) Space.S72 else ComponentToken.PrejoinAvatarSize); LessonText("카메라가 꺼져 있습니다", color = Palette.PrejoinHint, fontSize = Type.Support) }
                            LessonText("${user.name} · 나", Modifier.align(Alignment.BottomStart).padding(start = if (phone) Space.S12 else Space.S20, bottom = if (phone) Space.S16 else Space.S20), fontSize = Type.Support, color = Palette.Line, fontWeight = DesignWeight.Medium)
                            Row(Modifier.align(Alignment.BottomCenter).padding(bottom = if (phone) Space.S12 else Space.S16), horizontalArrangement = Arrangement.spacedBy(if (phone) Space.S8 else Space.S12)) {
                                PreviewControl(if (microphone) "mic" else "micOff", if (microphone) "마이크 끄기" else "마이크 켜기", microphone, phone) { microphone = !microphone; writePreference("devices.microphone", microphone.toString()) }
                                PreviewControl(if (camera) "video" else "videoOff", if (camera) "카메라 끄기" else "카메라 켜기", camera, phone) { camera = !camera; writePreference("devices.camera", camera.toString()) }
                            }
                        }
                    }
                    }
                    Spacer(Modifier.height(Space.S12))
                    Row(horizontalArrangement = Arrangement.spacedBy(if (phone) Space.S12 else Space.S24)) {
                        NativeDeviceLine("mic", "기본 마이크", Modifier.weight(1f))
                        NativeDeviceLine("video", "카메라 전환", Modifier.weight(1f), enabled = camera) { scope.launch { try { media.flipCamera(); flipError = null } catch (cancelled: CancellationException) { throw cancelled } catch (error: Exception) { flipError = error.message ?: "카메라를 전환하지 못했어요." } } }
                    }
                    // Retain the web meter's 12px + 5px + 6px rhythm without a fake input level.
                    Spacer(Modifier.height(Space.S12 + Space.S5 + Space.S6)); LessonText("입장 전에 카메라와 마이크를 확인해 주세요.", color = Muted, fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f)
                    (flipError ?: mediaState.error)?.let { Spacer(Modifier.height(Space.S12)); ErrorCard(it) }
                }
            }
            val information: @Composable (Modifier) -> Unit = { modifier ->
                Column(modifier) {
                    StatusBadge(lesson.status); Spacer(Modifier.height(Space.S16))
                    LessonText(lesson.title, fontSize = Type.Title, lineHeight = Type.Title * 1.3462f, fontWeight = DesignWeight.Bold); Spacer(Modifier.height(Space.S8))
                    LessonText("${lesson.teacher.name} 선생님 · ${lessonDay(lesson.startsAt)} ${koreanTime(lesson.startsAt)}", color = Muted, fontSize = Type.Support, lineHeight = Type.Support * 1.5f)
                    if (lesson.isOpen) {
                        Spacer(Modifier.height(Space.S16))
                        Surface(Modifier.fillMaxWidth(), color = Palette.Canvas, border = BorderStroke(Space.S1, Palette.Line), shape = RoundedCornerShape(Corner.R8)) {
                            Row(Modifier.padding(horizontal = Space.S14 + Space.S1, vertical = Space.S12 + Space.S1), horizontalArrangement = Arrangement.spacedBy(Space.S9), verticalAlignment = Alignment.Top) {
                                Box(Modifier.padding(top = Space.S2)) { DesignIcon("globe", Modifier.size(Space.S17), tint = Brand) }
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Space.S2)) {
                                    LessonText("공개 수업", color = Palette.TextSecondary, fontSize = Type.Support, fontWeight = DesignWeight.SemiBold)
                                    LessonText("로그인한 누구나 참여할 수 있어요.", color = Muted, fontSize = Type.Caption)
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(Space.S16))
                    val participants = lesson.onlineOthers(user)
                    Row(horizontalArrangement = Arrangement.spacedBy(Space.S12), verticalAlignment = Alignment.CenterVertically) {
                        if (participants.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(-Space.S5)) { participants.take(3).forEach { DesignAvatar(it.name, it.id, Modifier.border(BorderStroke(Space.S2, Palette.White), CircleShape), size = Space.S30) } }
                        LessonText(if (participants.isNotEmpty()) "${participants.size}명이 먼저 참여하고 있어요" else "아직 참여 중인 사람이 없어요", fontSize = Type.Support, color = Muted, lineHeight = Type.Support * 1.5f)
                    }
                    Spacer(Modifier.height(if (wide) Space.S32 else Space.S24)); HorizontalDivider(color = Palette.Line); Spacer(Modifier.height(if (wide) Space.S24 else Space.S16))
                    Row(horizontalArrangement = Arrangement.spacedBy(Space.S12), verticalAlignment = Alignment.CenterVertically) { DesignAvatar(user.name, user.id); Column(verticalArrangement = Arrangement.spacedBy(Space.S4)) { LessonText("다음 계정으로 참여", fontSize = Type.Caption, color = Muted); LessonText("${user.name} ${if (user.isTeacher) "선생님" else "학생"}", fontSize = Type.Body, fontWeight = DesignWeight.SemiBold, color = Palette.TextSecondary) } }
                    Spacer(Modifier.height(if (wide) Space.S24 else Space.S16))
                    Row(horizontalArrangement = Arrangement.spacedBy(Space.S16)) { DeviceState(if (microphone) "mic" else "micOff", "마이크 ${if (microphone) "켜짐" else "꺼짐"}"); DeviceState(if (camera) "video" else "videoOff", "카메라 ${if (camera) "켜짐" else "꺼짐"}") }
                    Spacer(Modifier.height(if (wide) Space.S32 else Space.S24))
                    state.error?.let { ErrorCard(it); Spacer(Modifier.height(Space.S12)) }
                    DesignButton(if (state.busy) "입장 확인 중…" else if (lesson.teacher.id == user.id && lesson.status == "SCHEDULED") { if (lessonModes) DesignContent.MeetingEnter else "수업 시작하기" } else "지금 참여하기", { controller.devices(camera, microphone); if (controller.asksRecording(lesson)) askRecording = true else controller.join() }, Modifier.fillMaxWidth().heightIn(min = Space.S54), enabled = !state.busy, trailingIcon = { DesignIcon("chevron", Modifier.size(Space.S18), tint = Palette.White) }, textStyle = MaterialTheme.typography.bodyLarge)
                    Spacer(Modifier.height(Space.S8)); LessonText(if (!microphone && !camera) "카메라와 마이크를 끈 상태로 참여합니다." else "준비가 되면 참여해 주세요.", Modifier.fillMaxWidth(), color = Muted, fontSize = Type.Caption, textAlign = TextAlign.Center)
                }
            }
            if (wide) Row(horizontalArrangement = Arrangement.spacedBy(if (viewportWidth <= LayoutToken.PrejoinCompactBreakpoint) Space.S32 else (viewportWidth * .05f).coerceIn(Space.S40, Space.S64)), verticalAlignment = Alignment.Top) { preview(Modifier.weight(if (viewportWidth <= LayoutToken.PrejoinCompactBreakpoint) 1.2f else 1.45f)); information(if (viewportWidth <= LayoutToken.PrejoinCompactBreakpoint) Modifier.width(LayoutToken.PrejoinInfoMinWidth) else Modifier.weight(.9f)) }
            else Column(verticalArrangement = Arrangement.spacedBy(Space.S24), horizontalAlignment = Alignment.CenterHorizontally) { preview(Modifier.fillMaxWidth()); information(Modifier.widthIn(max = LayoutToken.PrejoinInfoMaxWidth).fillMaxWidth()) }
        }
    }
}
/** Asked when the owner starts or rejoins a lesson; the OS asks for screen-capture consent afterwards. */
@Composable internal fun RecordingPromptDialog(onChoice: (record: Boolean) -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { LessonText(DesignContent.RecordingPromptTitle, fontSize = Type.Dialog, fontWeight = DesignWeight.Bold) },
        text = { LessonText(DesignContent.RecordingPromptCopy, color = Muted, fontSize = Type.Support, lineHeight = Type.Support * 1.5f) },
        confirmButton = { TextButton({ onChoice(true) }, Modifier.heightIn(min = Space.S48)) { LessonText(DesignContent.RecordingPromptStart, color = Brand, fontWeight = DesignWeight.SemiBold) } },
        dismissButton = { TextButton({ onChoice(false) }, Modifier.heightIn(min = Space.S48)) { LessonText(DesignContent.RecordingPromptSkip, color = Muted) } },
        containerColor = Palette.Surface,
    )
}
@Composable internal fun PreviewControl(icon: String, label: String, enabled: Boolean, phone: Boolean, onClick: () -> Unit) {
    Surface(onClick = onClick, modifier = Modifier.size(if (phone) Space.S48 else Space.S50), shape = CircleShape, color = if (enabled) Palette.White.copy(alpha = .07f) else Palette.PrejoinControlOff, border = BorderStroke(Space.S1, if (enabled) Palette.PrejoinToggleBorder else Palette.PrejoinControlOff)) {
        Box(contentAlignment = Alignment.Center) { DesignIcon(icon, Modifier.size(ComponentToken.PrejoinControlIconSize), tint = Palette.White, contentDescription = label) }
    }
}
@Composable private fun NativeDeviceLine(icon: String, label: String, modifier: Modifier, enabled: Boolean = true, onClick: (() -> Unit)? = null) {
    Column(modifier) {
        Row(Modifier.fillMaxWidth().heightIn(min = Space.S48).then(if (onClick != null) Modifier.combinedClickable(enabled = enabled, onClick = onClick) else Modifier), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) { DesignIcon(icon, Modifier.size(Space.S19), tint = Muted); LessonText(label, Modifier.weight(1f), fontSize = Type.Support, color = if (enabled) Palette.TextSecondary else Muted, fontWeight = DesignWeight.Medium); if (onClick != null) DesignIcon("chevron", Modifier.size(Space.S16), tint = Muted) }
        HorizontalDivider(color = Palette.Line)
    }
}
@Composable private fun DeviceState(icon: String, label: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(Space.S6), verticalAlignment = Alignment.CenterVertically) { DesignIcon(icon, Modifier.size(Space.S17), tint = Muted); LessonText(label, color = Muted, fontSize = Type.Support, fontWeight = DesignWeight.Medium) }
}

@Composable fun WaitingScreen(lesson: Lesson, user: User, state: AppUiState, controller: AppState) {
    val enhanced = controller.capabilities.collectAsState().value.supports(ContractProtocol.FeatureIds.ClassroomPrejoin)
    // Mockup: dark full screen with a ringed avatar while the teacher has not arrived.
    BoxWithConstraints(Modifier.fillMaxSize().background(Palette.RoomCanvas), contentAlignment = Alignment.Center) {
        val phone = maxWidth <= LayoutToken.RootNavigationMobile
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Space.S24), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(182.dp).border(3.dp, Palette.PrimarySoft.copy(alpha = .45f), CircleShape), contentAlignment = Alignment.Center) {
                Box(Modifier.size(150.dp).background(Palette.RoomTile, CircleShape), contentAlignment = Alignment.Center) { DesignIcon("user", Modifier.size(Space.S64), tint = Palette.RoomSoftText) }
            }
            Spacer(Modifier.height(Space.S32))
            val titleSize = if (phone) Type.Title else Type.Display
            LessonText(DesignContent.WaitingTeacherTitle, color = Palette.White, fontSize = titleSize, lineHeight = titleSize * 1.3f, fontWeight = DesignWeight.Bold, textAlign = TextAlign.Center)
            Spacer(Modifier.height(Space.S12))
            LessonText(DesignContent.WaitingLessonMeta.replace("{time}", koreanTime(lesson.startsAt)), color = Palette.RoomSoftText, fontSize = if (phone) Type.Body else Type.Heading, fontWeight = DesignWeight.Medium, textAlign = TextAlign.Center)
            state.error?.let { Spacer(Modifier.height(Space.S12)); LessonText(it, color = Palette.RoomTimerText, fontSize = Type.Support, textAlign = TextAlign.Center) }
            Spacer(Modifier.height(Space.S40))
            Row(horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
                listOf((if (enhanced) DesignContent.PrejoinRecheck else "카메라·마이크 확인하기") to { controller.prejoin(lesson) }, DesignContent.WaitingLeave to controller::home).forEach { (label, action) ->
                    Surface(onClick = action, enabled = !state.busy, modifier = Modifier.heightIn(min = Space.S44), shape = RoundedCornerShape(percent = 50), color = Palette.White.copy(alpha = .08f)) {
                        Box(Modifier.padding(horizontal = Space.S20), contentAlignment = Alignment.Center) { LessonText(label, color = Palette.RoomSoftText, fontSize = Type.Support, fontWeight = DesignWeight.SemiBold) }
                    }
                }
            }
        }
    }
}

fun attendanceText(lesson: Lesson, userId: String): String {
    val seconds = lesson.attendance.filter { it.userId == userId }.sumOf { runCatching { ((it.leftAt?.let(Instant::parse) ?: lesson.endedAt?.let(Instant::parse) ?: Clock.System.now()) - Instant.parse(it.joinedAt)).inWholeSeconds.coerceAtLeast(0) }.getOrDefault(0) }
    return if (seconds > 0) "${seconds / 60}분 ${seconds % 60}초 참여" else "참여 기록 없음"
}
/** classroom.subject-switch: the lessons one sitting was split into, oldest first, ending with [lesson]. */
private fun lessonChain(lesson: Lesson, lessons: List<Lesson>): List<Lesson> {
    val chain = mutableListOf(lesson)
    while (chain.size < 20) chain.add(0, lessons.firstOrNull { it.nextLessonId == chain[0].id } ?: break)
    return chain
}

@Composable fun EndedScreen(lesson: Lesson, user: User, state: AppUiState, controller: AppState) {
    val ended = lesson.status == "ENDED"
    val cancelled = lesson.status == "CANCELLED"
    val capabilities = controller.capabilities.collectAsState().value
    val subjectsEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomSubjects)
    val notesEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomNotes)
    val host = lesson.teacher.id == user.id
    val chain = remember(lesson, state.lessons) { lessonChain(lesson, state.lessons) }
    val parts = chain.map { it to lessonMinutes(it, user, subjectsEnabled && it.subject != null) }
    val minutes = parts.mapNotNull { it.second }.takeIf { it.isNotEmpty() }?.sum()
    var counts by remember(lesson.id) { mutableStateOf<Map<String, Int>?>(null) }
    LaunchedEffect(chain.map { it.id }, notesEnabled, cancelled) {
        if (!notesEnabled || cancelled) return@LaunchedEffect
        counts = try { controller.api.noteCaptures().filter { it.source == "self" }.let { rows -> chain.associate { item -> item.id to rows.count { it.lesson.id == item.id } } } }
            catch (error: CancellationException) { throw error } catch (_: Exception) { null }
    }
    val saved = counts?.values?.sum()
    val subjects = if (subjectsEnabled) parts.filter { it.first.subject != null } else emptyList()
    val student = lesson.students.singleOrNull()
    val attended = student != null && chain.any { item -> item.attendance.any { it.userId == student.id } }
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val phone = maxWidth <= LayoutToken.RootNavigationMobile
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).safeDrawingPadding().padding(horizontal = if (phone) Space.S18 else Space.S24, vertical = if (phone) Space.S28 else Space.S40), horizontalAlignment = Alignment.CenterHorizontally) {
            Column(Modifier.widthIn(max = 600.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                Surface(Modifier.size(if (phone) Space.S72 else Space.S96), color = Palette.Selection, shape = CircleShape) { Box(contentAlignment = Alignment.Center) { DesignIcon(if (cancelled) "alert" else "check", Modifier.size(Space.S36), tint = Brand) } }
                Spacer(Modifier.height(if (phone) Space.S24 else Space.S32))
                val titleSize = if (phone) Type.Title else Type.Display
                LessonText(if (cancelled) "취소된 수업이에요" else if (ended) DesignContent.EndedTitle else DesignContent.EndedLeftTitle, fontSize = titleSize, lineHeight = titleSize * 1.3462f, fontWeight = DesignWeight.Bold, textAlign = TextAlign.Center)
                val startedAt = chain.first().startedAt
                val endedAt = lesson.endedAt
                if (host && ended && student != null && startedAt != null && endedAt != null) {
                    Spacer(Modifier.height(Space.S8))
                    LessonText(DesignContent.EndedLessonMeta.replace("{name}", student.name).replace("{time}", "${koreanTime(startedAt)} ~ ${koreanTime(endedAt).substringAfter(' ')}"),
                        color = Muted, fontSize = Type.Body, textAlign = TextAlign.Center)
                }
                Spacer(Modifier.height(if (phone) Space.S20 else Space.S24))
                if (!cancelled) Row(if (phone) Modifier.fillMaxWidth() else Modifier, horizontalArrangement = Arrangement.spacedBy(if (phone) Space.S8 else Space.S16, Alignment.CenterHorizontally)) {
                    val stat = if (phone) Modifier.weight(1f) else Modifier.width(180.dp)
                    EndedStat(if (host) DesignContent.EndedJoinTime else DesignContent.EndedDuration, minutes?.let { "${it}분" } ?: "–", phone, stat)
                    if (host && ended && student != null) EndedStat(DesignContent.EndedAttendance, if (attended) DesignContent.EndedPresent else DesignContent.EndedAbsent, phone, stat)
                    if (notesEnabled) EndedStat(DesignContent.EndedSavedScreens, saved?.let { "${it}장" } ?: "–", phone, stat)
                }
                val subjectNames = subjects.mapNotNull { it.first.subject?.name }.distinct()
                if (!host && !cancelled && subjectNames.isNotEmpty()) {
                    Spacer(Modifier.height(Space.S16))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(Space.S8, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(Space.S8), itemVerticalAlignment = Alignment.CenterVertically) {
                        LessonText(DesignContent.EndedSubjects, color = Muted, fontSize = Type.Support, fontWeight = DesignWeight.SemiBold)
                        subjectNames.forEach { LessonText(it, Modifier.background(Palette.ControlActive, RoundedCornerShape(percent = 50)).padding(horizontal = Space.S12, vertical = Space.S2), color = Brand, fontSize = Type.Support, fontWeight = DesignWeight.Bold) }
                    }
                }
                if (host && !cancelled && subjects.isNotEmpty()) {
                    Spacer(Modifier.height(Space.S16))
                    Surface(Modifier.fillMaxWidth(), color = Palette.White, border = BorderStroke(1.5.dp, Palette.Line), shape = RoundedCornerShape(Corner.R20)) {
                        Column(Modifier.padding(horizontal = Space.S20, vertical = Space.S16)) {
                            LessonText(DesignContent.EndedSubjectRecords, fontSize = Type.Body, fontWeight = DesignWeight.Bold)
                            subjects.forEachIndexed { index, (item, itemMinutes) ->
                                if (index > 0) HorizontalDivider(color = Palette.Line)
                                Row(Modifier.fillMaxWidth().padding(vertical = Space.S10), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
                                    LessonText(item.subject?.name.orEmpty(), Modifier.weight(1.4f), fontSize = Type.Support, fontWeight = DesignWeight.Bold)
                                    LessonText(itemMinutes?.let { "${it}분" } ?: "–", Modifier.width(Space.S72), color = Muted, fontSize = Type.Caption, fontWeight = DesignWeight.Medium)
                                    LessonText(counts?.takeIf { notesEnabled }?.let { DesignContent.EndedSubjectScreens.replace("{count}", "${it[item.id] ?: 0}") }.orEmpty(), Modifier.weight(1f), color = Muted, fontSize = Type.Caption, fontWeight = DesignWeight.Medium)
                                }
                            }
                        }
                    }
                }
                if (host && ended) {
                    Spacer(Modifier.height(Space.S16))
                    Row(Modifier.background(Palette.LiveSuccessBackground, RoundedCornerShape(percent = 50)).padding(horizontal = Space.S24, vertical = Space.S12), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                        DesignIcon("check", Modifier.size(Space.S18), tint = Palette.LiveSuccessText)
                        LessonText(DesignContent.EndedSavedNotice, color = Palette.LiveSuccessText, fontSize = Type.Support, fontWeight = DesignWeight.Bold)
                    }
                }
                if (host) EndedRecordingUploads(controller, lesson.id)
                state.error?.let { Spacer(Modifier.height(Space.S12)); ErrorCard(it) }
                Spacer(Modifier.height(Space.S32))
                // Teachers open this lesson's record; students open their saved screens (web: Ended onRecords).
                val records = { if (host) controller.open(lesson) else if (notesEnabled) controller.notes(NotesTab.Records) else controller.detail() }
                val buttonModifier = Modifier.heightIn(min = Space.S56)
                // The teacher's next step is home; the student's is the lesson record.
                val buttons: @Composable (Modifier) -> Unit = { modifier ->
                    if (host) { EndedOutlineButton(DesignContent.EndedViewRecords, records, modifier); DesignButton(DesignContent.EndedHome, controller::home, modifier) }
                    else { DesignButton(DesignContent.EndedViewRecords, records, modifier); EndedOutlineButton(DesignContent.EndedHome, controller::home, modifier) }
                }
                if (phone) Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Space.S12)) { buttons(buttonModifier.fillMaxWidth()) }
                else Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(Space.S16)) { buttons(buttonModifier.weight(1f)) }
                if (!ended && lesson.canJoin) { Spacer(Modifier.height(Space.S12)); TextButton({ controller.prejoin(lesson) }, Modifier.fillMaxWidth().heightIn(min = Space.S48)) { LessonText(DesignContent.EndedRejoin, color = Muted, fontSize = Type.Label, fontWeight = DesignWeight.SemiBold) } }
            }
        }
    }
}
@Composable private fun EndedStat(label: String, value: String, phone: Boolean, modifier: Modifier) {
    Surface(modifier, color = Palette.Surface, border = BorderStroke(Space.S1, Palette.Line), shape = RoundedCornerShape(Corner.R16)) {
        Column(Modifier.padding(horizontal = Space.S16, vertical = Space.S20), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S4)) {
            LessonText(label, color = Muted, fontSize = Type.Support, lineHeight = Type.Support * 1.5f, textAlign = TextAlign.Center)
            val size = if (phone) Type.Title else Type.Display
            LessonText(value, color = Brand, fontSize = size, lineHeight = size * 1.3f, fontWeight = DesignWeight.Bold, textAlign = TextAlign.Center)
        }
    }
}
@Composable private fun EndedOutlineButton(text: String, onClick: () -> Unit, modifier: Modifier) {
    OutlinedButton(onClick, modifier, shape = RoundedCornerShape(Corner.R12), border = BorderStroke(1.5.dp, Brand), colors = ButtonDefaults.outlinedButtonColors(containerColor = Palette.White, contentColor = Brand)) {
        LessonText(text, color = Brand, fontSize = Type.Label, fontWeight = DesignWeight.SemiBold)
    }
}
@Composable private fun CenteredLessonCard(cardWidth: Dp = LayoutToken.StatusCardMaxWidth, waiting: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val phone = maxWidth <= LayoutToken.RootNavigationMobile
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = if (phone) Space.S18 else Space.S24, vertical = if (phone) Space.S28 else Space.S40), horizontalAlignment = Alignment.CenterHorizontally) {
            Surface(Modifier.widthIn(max = cardWidth).fillMaxWidth(), color = Palette.Surface, border = BorderStroke(Space.S1, Palette.Line), shape = RoundedCornerShape(if (waiting) Corner.R14 else ComponentToken.StatusCardRadius)) {
                Column(Modifier.fillMaxWidth().padding(horizontal = if (phone) Space.S26 else Space.S32).padding(top = if (phone) Space.S26 else if (waiting) Space.S32 else Space.S40, bottom = if (phone) Space.S26 else Space.S32), horizontalAlignment = Alignment.CenterHorizontally, content = content)
            }
        }
    }
}
private fun clockText(value: LocalDateTime): String = "${value.hour.toString().padStart(2, '0')}:${value.minute.toString().padStart(2, '0')}"
/** Already-online people other than [me] for the waiting screens, teacher first. */
internal fun Lesson.onlineOthers(me: User): List<User> =
    (listOf(teacher) + students).distinctBy { it.id }.filter { person -> person.id != me.id && participants.any { it.userId == person.id } }
private fun lessonDay(value: String): String = localDateTime(value)?.let { "${it.month.number}월 ${it.day}일" } ?: value
internal fun lessonStartLabel(value: String) = "${lessonDay(value)} ${koreanTime(value)}"
private fun koreanTime(value: String): String = localDateTime(value)?.let { "${if (it.hour >= 12) "오후" else "오전"} ${(it.hour % 12).takeIf { hour -> hour != 0 } ?: 12}:${it.minute.toString().padStart(2, '0')}" } ?: value
private fun lessonDuration(lesson: Lesson): String = lesson.endsAt?.let { end -> runCatching { "${((Instant.parse(end) - Instant.parse(lesson.startsAt)).inWholeSeconds / 60.0).roundToLong()}분" }.getOrNull() } ?: "종료 시간 없음"
private fun lessonTimeRange(lesson: Lesson): String = "${koreanTime(lesson.startsAt)}${lesson.endsAt?.let { " – ${koreanTime(it)}" }.orEmpty()} · ${lessonDuration(lesson)}"
private fun lessonRecordStart(lesson: Lesson): String? =
    if (lesson.instruction != null) lesson.instruction.startedAt else lesson.startedAt
private fun completedLessonTime(lesson: Lesson): String? {
    if (lesson.status != "ENDED") return null
    val start = lessonRecordStart(lesson)?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return null
    val end = lesson.endedAt?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return null
    if (end < start) return null
    val startLocal = start.toLocalDateTime(Seoul)
    val endLocal = end.toLocalDateTime(Seoul)
    val finish = if (startLocal.date == endLocal.date) clockText(endLocal) else "${endLocal.date} ${clockText(endLocal)}"
    return "${startLocal.date} ${clockText(startLocal)} – $finish · ${((end - start).inWholeMilliseconds / 60_000.0).roundToLong()}분"
}
/** Minutes for the end screen: the teacher sees the lesson length, a student their own attendance. */
private fun lessonMinutes(lesson: Lesson, user: User, bySubject: Boolean): Long? {
    val fallbackFinish = lesson.endedAt ?: Clock.System.now().toString()
    val seconds = if (!user.isTeacher) {
        val intervals = lesson.attendance.filter { it.userId == user.id }
        if (intervals.isEmpty()) return null
        intervals.sumOf { runCatching { (Instant.parse(it.leftAt ?: fallbackFinish) - Instant.parse(it.joinedAt)).inWholeSeconds.coerceAtLeast(0) }.getOrDefault(0) }
    } else {
        val start = (if (bySubject) lessonRecordStart(lesson) else lesson.startedAt) ?: return null
        runCatching { (Instant.parse(fallbackFinish) - Instant.parse(start)).inWholeSeconds.coerceAtLeast(0) }.getOrNull() ?: return null
    }
    return (seconds / 60.0).roundToLong()
}

/** CSS line-height scales with the chosen font size rather than the ambient body style. */
@Composable
internal fun LessonText(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = Color.Unspecified,
    fontSize: TextUnit = Type.Body,
    fontWeight: FontWeight? = null,
    textAlign: TextAlign? = null,
    lineHeight: TextUnit = fontSize * 1.5f,
) {
    Text(text, modifier, color = color, fontSize = fontSize, fontWeight = fontWeight,
        textAlign = textAlign, lineHeight = lineHeight,
        letterSpacing = (if (fontWeight == DesignWeight.Bold && (fontSize == Type.Title || fontSize == Type.Display)) -.025f else -.02f).em)
}
