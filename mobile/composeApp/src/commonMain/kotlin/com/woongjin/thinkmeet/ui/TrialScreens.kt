package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.woongjin.thinkmeet.ErrorCard
import com.woongjin.thinkmeet.data.TeacherSubject
import com.woongjin.thinkmeet.data.TrialLessonInput
import com.woongjin.thinkmeet.data.TrialLessonLink
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout as LayoutToken
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.platform.clientPlatformId
import com.woongjin.thinkmeet.platform.copyText
import io.ktor.http.encodeURLParameter
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.atStartOfDayIn
import kotlinx.datetime.number
import kotlinx.datetime.toLocalDateTime
import kotlin.time.Clock
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

internal const val TrialLessonMinutes = 30

/** Builds an absolute trial share URL from the server origin and `/t/<token>` path. */
internal fun trialShareUrl(origin: String, sharePath: String): String {
    val cleanOrigin = origin.trimEnd('/')
    val cleanPath = if (sharePath.startsWith('/')) sharePath else "/$sharePath"
    return "$cleanOrigin$cleanPath"
}

/** Formats an ISO lesson time in Korea time, e.g. "11월 28일 (토) 15:00". */
internal fun formatTrialWhen(startsAt: String): String {
    val instant = runCatching { Instant.parse(startsAt) }.getOrNull() ?: return ""
    val local = instant.toLocalDateTime(Seoul)
    val hh = local.hour.toString().padStart(2, '0')
    val mm = local.minute.toString().padStart(2, '0')
    return "${local.month.number}월 ${local.day}일 (${weekdayLabel(local.date)}) $hh:$mm"
}

/** Standard share message for SMS and OS share sheet (no server SMS cost). */
internal fun trialShareMessage(guestName: String, startsAt: String, url: String): String {
    val whenText = formatTrialWhen(startsAt)
    return "[ThinkMeet 무료체험 수업]\n$guestName 학생 · $whenText\n아래 링크를 눌러 바로 입장해 주세요.\n$url"
}

/** Platform-appropriate `sms:` URI (`&body=` on iOS, `?body=` on Android). */
internal fun trialSmsUri(guestName: String, startsAt: String, url: String, platformId: String = clientPlatformId()): String {
    val body = trialShareMessage(guestName, startsAt, url).encodeURLParameter(spaceToPlus = false)
    val sep = if (platformId == "ios") "&" else "?"
    return "sms:${sep}body=$body"
}

private fun addTrialMinutes(time: String, minutes: Int): String {
    val total = (time.substringBefore(':').toInt() * 60 + time.substringAfter(':').toInt() + minutes) % 1440
    return "${(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}"
}

private fun utcLocalDate(millis: Long): LocalDate = Instant.fromEpochMilliseconds(millis).toLocalDateTime(TimeZone.UTC).date

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TrialShareDialog(
    link: TrialLessonLink,
    origin: String,
    created: Boolean = false,
    onRotate: suspend () -> TrialLessonLink,
    onDismiss: () -> Unit,
) {
    var current by remember(link) { mutableStateOf(link) }
    var notice by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var confirmRotate by remember { mutableStateOf(false) }
    var rotating by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    val url = trialShareUrl(origin, current.sharePath)
    val guestName = current.lesson.students.firstOrNull()?.name ?: current.lesson.title.removeSuffix(" 무료체험 수업")
    val whenText = formatTrialWhen(current.lesson.startsAt)
    val subtitle = (if (created) DesignContent.TrialShareSubtitle else DesignContent.TrialShareExistingSubtitle)
        .fill("name" to guestName, "when" to whenText)

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Palette.Surface,
        shape = RoundedCornerShape(Corner.R24),
        title = {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(DesignContent.TrialShareTitle, style = designText(22.sp, DesignWeight.Bold), color = Ink)
                Text(subtitle, style = designText(14.sp, DesignWeight.Bold), color = Palette.MutedAlt)
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    Modifier.fillMaxWidth().background(Canvas, RoundedCornerShape(Corner.R16)).padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        DesignContent.TrialShareUrlLabel,
                        Modifier.background(Brand, RoundedCornerShape(Corner.R8)).padding(horizontal = 9.dp, vertical = 4.dp),
                        style = designText(12.sp, DesignWeight.Bold),
                        color = Palette.White,
                    )
                    Text(url, Modifier.weight(1f), style = designText(14.sp, DesignWeight.Bold), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Box(
                        Modifier.height(36.dp).clip(RoundedCornerShape(Corner.R12)).background(Palette.Surface)
                            .border(1.5.dp, Brand, RoundedCornerShape(Corner.R12))
                            .clickable(role = Role.Button) {
                                copyText(url)
                                notice = DesignContent.TrialCopied
                                error = null
                            }
                            .padding(horizontal = 14.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(DesignContent.TrialCopyUrl, style = designText(14.sp, DesignWeight.Bold), color = Brand)
                    }
                }

                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Column(
                        Modifier.weight(1f).heightIn(min = 104.dp).clip(RoundedCornerShape(Corner.R18))
                            .background(Palette.Selection)
                            .clickable(role = Role.Button) {
                                error = null
                                notice = DesignContent.TrialShareSmsComingSoon
                            }
                            .padding(horizontal = 10.dp, vertical = 14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterVertically),
                    ) {
                        DesignIcon("chat", Modifier.size(24.dp), Brand)
                        Text(DesignContent.TrialShareSms, style = designText(15.sp, DesignWeight.Bold), color = Brand, textAlign = TextAlign.Center, maxLines = 1)
                        Text(DesignContent.TrialShareSmsHint, style = designText(12.sp, DesignWeight.Bold), color = Palette.PrimarySoft, textAlign = TextAlign.Center, maxLines = 1)
                    }
                    Column(
                        Modifier.weight(1f).heightIn(min = 104.dp).clip(RoundedCornerShape(Corner.R18))
                            .background(Color(0xFFFEE500))
                            .clickable(role = Role.Button) {
                                error = null
                                notice = DesignContent.TrialShareKakaoComingSoon
                            }
                            .padding(horizontal = 10.dp, vertical = 14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterVertically),
                    ) {
                        Box(Modifier.size(26.dp).background(Color(0xFF191919), CircleShape))
                        Text(DesignContent.TrialShareSystem, style = designText(15.sp, DesignWeight.Bold), color = Color(0xFF191919), textAlign = TextAlign.Center, maxLines = 1)
                        Text(DesignContent.TrialShareSystemHint, style = designText(12.sp, DesignWeight.Bold), color = Color(0xFF3C1E1E), textAlign = TextAlign.Center, maxLines = 1)
                    }
                }

                notice?.let { Text(it, style = designText(13.sp, DesignWeight.SemiBold), color = Brand) }
                error?.let { ErrorCard(it) }

                Box(
                    Modifier.fillMaxWidth().height(48.dp).clip(CircleShape).background(Canvas)
                        .clickable(role = Role.Button, onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(DesignContent.TrialShareLater, style = designText(15.sp, DesignWeight.Bold), color = Ink)
                }

                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    TextButton(enabled = !rotating, onClick = { confirmRotate = true }) {
                        Text(DesignContent.TrialRotateAction, style = designText(13.sp, DesignWeight.Bold), color = Palette.MutedAlt)
                    }
                }
            }
        },
        confirmButton = {},
    )

    if (confirmRotate) {
        AlertDialog(
            onDismissRequest = { if (!rotating) confirmRotate = false },
            containerColor = Palette.Surface,
            title = { Text(DesignContent.TrialRotateConfirmTitle, style = designText(18.sp, DesignWeight.Bold), color = Ink) },
            text = { Text(DesignContent.TrialRotateConfirmCopy, style = designText(14.sp), color = Palette.MutedAlt) },
            dismissButton = { TextButton(enabled = !rotating, onClick = { confirmRotate = false }) { LessonText("취소") } },
            confirmButton = {
                TextButton(enabled = !rotating, onClick = {
                    rotating = true
                    error = null
                    scope.launch {
                        runCatching { onRotate() }
                            .onSuccess { next ->
                                current = next
                                confirmRotate = false
                                notice = DesignContent.TrialRotateDone
                            }
                            .onFailure { err ->
                                confirmRotate = false
                                error = err.message ?: "링크를 새로 만들지 못했어요."
                            }
                        rotating = false
                    }
                }) { Text(if (rotating) "만드는 중…" else DesignContent.TrialRotateAction, color = Brand, fontWeight = DesignWeight.Bold) }
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun TrialLessonCreateScreen(
    state: AppUiState,
    controller: AppState,
    viewport: Dp,
    onBack: () -> Unit,
    onDone: (String) -> Unit,
) {
    val phone = viewport <= LayoutToken.RootNavigationMobile
    val side = if (phone) 16.dp else 28.dp
    val now = Clock.System.now()
    val initial = remember { defaultPlan(now) }
    var guestName by remember { mutableStateOf("") }
    var date by remember { mutableStateOf(initial.date) }
    var time by remember { mutableStateOf(initial.time) }
    var subjects by remember { mutableStateOf<List<TeacherSubject>>(emptyList()) }
    var selectedSubjectId by remember { mutableStateOf<String?>(null) }
    var subjectMenuOpen by remember { mutableStateOf(false) }
    var pickingDate by remember { mutableStateOf(false) }
    var pickingTime by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var createdLink by remember { mutableStateOf<TrialLessonLink?>(null) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(state.user?.id) {
        subjects = runCatching { controller.api.subjects() }.getOrDefault(emptyList())
    }

    val startsAt = instantOf(date, time)
    val endsAt = startsAt + TrialLessonMinutes.minutes
    val isPast = startsAt <= Clock.System.now()
    val conflict = conflictOf(LessonSlot(date, startsAt, endsAt), state.lessons)
    val free = remember(conflict, date, time, state.lessons) {
        if (conflict != null) freeTimes(listOf(date), time, state.lessons) else emptyList()
    }
    val chosenSubject = subjects.firstOrNull { it.id == selectedSubjectId }
    val blocked = guestName.trim().isEmpty() || isPast || conflict != null || saving

    fun submit() {
        if (blocked) return
        saving = true
        error = null
        scope.launch {
            runCatching {
                controller.api.createTrialLesson(
                    TrialLessonInput(
                        guestName = guestName.trim(),
                        startsAt = startsAt.toString(),
                        endsAt = endsAt.toString(),
                        subjectId = selectedSubjectId,
                    ),
                )
            }
                .onSuccess { link -> createdLink = link }
                .onFailure { err -> error = err.message ?: "무료체험 수업을 만들지 못했어요." }
            saving = false
        }
    }

    Column(Modifier.fillMaxSize()) {
        val headerSize = if (phone) 19.sp else 28.sp
        Surface(color = Palette.Surface) {
            Column(Modifier.statusBarsPadding()) {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = if (phone) 56.dp else 72.dp).padding(horizontal = if (phone) 8.dp else 28.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(if (phone) 4.dp else 10.dp),
                ) {
                    Box(Modifier.size(44.dp).clip(RoundedCornerShape(Corner.R12)).clickable(role = Role.Button, onClick = onBack), contentAlignment = Alignment.Center) {
                        DesignIcon("back", Modifier.size(26.dp), Ink, "이전 화면으로 돌아가기")
                    }
                    Text(DesignContent.TrialCreateTitle, Modifier.weight(1f).semantics { heading() }, style = designText(headerSize, DesignWeight.Bold, headerSize * 1.3f), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                HorizontalDivider(color = Palette.Line, thickness = 1.dp)
            }
        }

        val cardShape = RoundedCornerShape(if (phone) Corner.R20 else Corner.R24)
        val cardPad = if (phone) PaddingValues(14.dp) else PaddingValues(horizontal = 22.dp, vertical = 18.dp)
        val settings: @Composable ColumnScope.() -> Unit = {
            Column(Modifier.fillMaxWidth().background(Palette.Surface, cardShape).border(1.5.dp, Palette.Line, cardShape).padding(cardPad), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(DesignContent.TrialCustomerSection, style = designText(if (phone) 18.sp else 21.sp, DesignWeight.Bold), color = Ink)

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(DesignContent.TrialGuestNameLabel, style = designText(15.sp, DesignWeight.Bold), color = Palette.MutedAlt)
                    val fieldShape = RoundedCornerShape(Corner.R14)
                    BasicTextField(
                        value = guestName,
                        onValueChange = { if (it.length <= 60) { guestName = it; error = null } },
                        singleLine = true,
                        textStyle = designText(16.sp, DesignWeight.SemiBold).copy(color = Ink),
                        cursorBrush = SolidColor(Brand),
                        modifier = Modifier.fillMaxWidth().height(50.dp).background(Palette.Surface, fieldShape).border(1.5.dp, Palette.Line, fieldShape)
                            .semantics { contentDescription = DesignContent.TrialGuestNameLabel },
                        decorationBox = { inner ->
                            Box(Modifier.fillMaxSize().padding(horizontal = 16.dp), contentAlignment = Alignment.CenterStart) {
                                if (guestName.isEmpty()) Text(DesignContent.TrialGuestNamePlaceholder, style = designText(15.sp), color = Palette.MutedAlt)
                                inner()
                            }
                        },
                    )
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(DesignContent.TrialScheduleLabel, style = designText(15.sp, DesignWeight.Bold), color = Palette.MutedAlt)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Column(Modifier.weight(1f).background(Palette.Selection, RoundedCornerShape(Corner.R14)).border(1.5.dp, Brand, RoundedCornerShape(Corner.R14)).padding(12.dp)) {
                            Text(DesignContent.TrialScheduleOnce, style = designText(15.sp, DesignWeight.Bold), color = Brand)
                            Text(DesignContent.TrialScheduleOnceHint, style = designText(12.sp), color = Palette.MutedAlt)
                        }
                        Column(Modifier.weight(1f).alpha(0.5f).background(Palette.Surface, RoundedCornerShape(Corner.R14)).border(1.5.dp, Palette.Line, RoundedCornerShape(Corner.R14)).padding(12.dp)) {
                            Text(DesignContent.TrialScheduleRepeatDisabled, style = designText(15.sp, DesignWeight.Bold), color = Ink)
                            Text(DesignContent.TrialScheduleRepeatHint, style = designText(12.sp), color = Palette.MutedAlt)
                        }
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("${DesignContent.ScheduleStartDate} · ${DesignContent.ScheduleStartTime}", style = designText(15.sp, DesignWeight.Bold), color = Palette.MutedAlt)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(
                            Modifier.weight(1f).height(50.dp).clip(RoundedCornerShape(Corner.R14)).background(Palette.Surface)
                                .border(1.5.dp, if (isPast) Palette.DangerText else Palette.Line, RoundedCornerShape(Corner.R14))
                                .clickable(role = Role.Button) { pickingDate = true }.padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            DesignIcon("calendar", Modifier.size(18.dp), Brand)
                            Text(dateLabel(date), style = designText(15.sp, DesignWeight.SemiBold), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Row(
                            Modifier.weight(1f).height(50.dp).clip(RoundedCornerShape(Corner.R14)).background(Palette.Surface)
                                .border(1.5.dp, if (conflict != null || isPast) Palette.DangerText else Palette.Line, RoundedCornerShape(Corner.R14))
                                .clickable(role = Role.Button) { pickingTime = true }.padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            DesignIcon("clock", Modifier.size(18.dp), Brand)
                            Text("$time ~ ${addTrialMinutes(time, TrialLessonMinutes)}", style = designText(15.sp, DesignWeight.SemiBold), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    if (isPast) Text(DesignContent.ScheduleProblemPast, style = designText(14.sp, DesignWeight.Bold), color = Palette.DangerText)
                    if (conflict != null) {
                        Text("${lessonPeople(conflict)} 수업(${clock24(conflict.startsAt)})과 시간이 겹쳐요.", style = designText(14.sp, DesignWeight.Bold), color = Palette.DangerText)
                        if (free.isNotEmpty()) {
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(DesignContent.ScheduleFreeTimes, Modifier.align(Alignment.CenterVertically), style = designText(13.sp, DesignWeight.Bold), color = Palette.MutedAlt)
                                free.forEach { slot ->
                                    Box(Modifier.height(34.dp).clip(RoundedCornerShape(Corner.R10)).background(Palette.Surface).border(1.5.dp, Palette.PrimaryOnDark, RoundedCornerShape(Corner.R10))
                                        .clickable(role = Role.Button) { time = slot }.padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                                        Text(slot, style = designText(14.sp, DesignWeight.Bold), color = Brand)
                                    }
                                }
                            }
                        }
                    }
                }

                if (subjects.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(DesignContent.TrialSubjectLabel, style = designText(15.sp, DesignWeight.Bold), color = Palette.MutedAlt)
                        Box {
                            Row(
                                Modifier.fillMaxWidth().height(50.dp).clip(RoundedCornerShape(Corner.R14)).background(Palette.Surface)
                                    .border(1.5.dp, Palette.Line, RoundedCornerShape(Corner.R14))
                                    .clickable(role = Role.DropdownList) { subjectMenuOpen = true }.padding(horizontal = 16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(chosenSubject?.name ?: DesignContent.TrialSubjectAuto, style = designText(15.sp, DesignWeight.SemiBold), color = Ink)
                                DesignIcon("chevron", Modifier.size(16.dp), Palette.MutedAlt)
                            }
                            DropdownMenu(expanded = subjectMenuOpen, onDismissRequest = { subjectMenuOpen = false }, containerColor = Palette.Surface) {
                                DropdownMenuItem(
                                    text = { Text(DesignContent.TrialSubjectAuto, style = designText(15.sp, if (selectedSubjectId == null) DesignWeight.Bold else DesignWeight.Medium), color = Ink) },
                                    onClick = { selectedSubjectId = null; subjectMenuOpen = false },
                                )
                                subjects.forEach { item ->
                                    DropdownMenuItem(
                                        text = { Text(item.name, style = designText(15.sp, if (selectedSubjectId == item.id) DesignWeight.Bold else DesignWeight.Medium), color = Ink) },
                                        onClick = { selectedSubjectId = item.id; subjectMenuOpen = false },
                                    )
                                }
                            }
                        }
                        Text(DesignContent.TrialSubjectHint, style = designText(12.sp), color = Palette.MutedAlt)
                    }
                }
            }
        }

        val summary: @Composable ColumnScope.() -> Unit = {
            Column(Modifier.fillMaxWidth().background(Palette.Surface, cardShape).border(1.5.dp, Palette.Line, cardShape).padding(cardPad), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text(DesignContent.TrialEntryGuideTitle, style = designText(if (phone) 18.sp else 21.sp, DesignWeight.Bold), color = Ink)
                Column(Modifier.fillMaxWidth().background(Palette.Selection, RoundedCornerShape(Corner.R16)).padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(DesignContent.TrialEntryGuideHead, style = designText(16.sp, DesignWeight.Bold), color = Brand)
                    Text(DesignContent.TrialEntryGuideBody, style = designText(14.sp), color = Palette.TextSecondary)
                }
                Column(Modifier.fillMaxWidth().background(Canvas, RoundedCornerShape(Corner.R16)).border(1.5.dp, Palette.Line, RoundedCornerShape(Corner.R16)).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(DesignContent.TrialPreviewLabel, style = designText(13.sp, DesignWeight.SemiBold), color = Palette.MutedAlt)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                        Text(time, style = designText(17.sp, DesignWeight.Bold), color = Brand)
                        Text(guestName.trim().ifEmpty { "체험 학생" }, style = designText(16.sp, DesignWeight.Bold), color = Ink)
                        DesignChip(DesignContent.TrialBadge, ChipTone.Accent, size = ChipSize.Small)
                        chosenSubject?.let { DesignChip(it.name, size = ChipSize.Small) }
                    }
                    Text("${dateLabel(date)} · ${TrialLessonMinutes}분", style = designText(13.sp), color = Palette.MutedAlt)
                }
                error?.let { ErrorCard(it) }
                Box(
                    Modifier.fillMaxWidth().heightIn(min = if (phone) 56.dp else 62.dp).clip(RoundedCornerShape(Corner.R18))
                        .background(if (blocked) Palette.DisabledText else Brand)
                        .clickable(enabled = !blocked, role = Role.Button, onClick = ::submit).padding(horizontal = 16.dp, vertical = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(if (saving) DesignContent.ScheduleSubmitting else DesignContent.TrialSubmitAction, style = designText(if (phone) 18.sp else 20.sp, DesignWeight.Bold), color = Palette.White, textAlign = TextAlign.Center)
                }
            }
        }

        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(start = side, end = side, top = if (phone) 12.dp else 18.dp, bottom = 40.dp)) {
            if (viewport > LayoutToken.HomeWide) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(Modifier.weight(440f), content = settings)
                Column(Modifier.weight(480f), content = summary)
            } else Column(verticalArrangement = Arrangement.spacedBy(if (phone) 12.dp else 16.dp)) {
                settings()
                summary()
            }
        }
    }

    if (pickingDate) {
        val minDate = koreaDate(Clock.System.now())
        val picker = rememberDatePickerState(
            initialSelectedDateMillis = maxOf(date, minDate).atStartOfDayIn(TimeZone.UTC).toEpochMilliseconds(),
            selectableDates = remember(minDate) {
                object : SelectableDates {
                    override fun isSelectableDate(utcTimeMillis: Long): Boolean = utcLocalDate(utcTimeMillis) >= minDate
                    override fun isSelectableYear(year: Int): Boolean = year >= minDate.year
                }
            },
        )
        DatePickerDialog(
            onDismissRequest = { pickingDate = false },
            confirmButton = { TextButton({ picker.selectedDateMillis?.let { date = utcLocalDate(it); error = null }; pickingDate = false }) { LessonText("선택") } },
            dismissButton = { TextButton({ pickingDate = false }) { LessonText("취소") } },
        ) { DatePicker(picker) }
    }

    if (pickingTime) {
        val picker = rememberTimePickerState(time.substringBefore(':').toInt(), time.substringAfter(':').toInt(), is24Hour = true)
        AlertDialog(
            onDismissRequest = { pickingTime = false },
            containerColor = Palette.Surface,
            confirmButton = {
                TextButton({
                    time = "${picker.hour.toString().padStart(2, '0')}:${picker.minute.toString().padStart(2, '0')}"
                    error = null
                    pickingTime = false
                }) { LessonText("선택") }
            },
            dismissButton = { TextButton({ pickingTime = false }) { LessonText("취소") } },
            text = { TimePicker(picker) },
        )
    }

    createdLink?.let { link ->
        TrialShareDialog(
            link = link,
            origin = controller.api.origin,
            created = true,
            onRotate = { controller.api.rotateTrialLessonLink(link.lesson.id) },
            onDismiss = {
                createdLink = null
                onDone("무료체험 수업을 만들었어요")
            },
        )
    }
}
