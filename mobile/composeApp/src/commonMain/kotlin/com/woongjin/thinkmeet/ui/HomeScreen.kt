package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.sp
import com.woongjin.thinkmeet.data.ClassNoteLesson
import com.woongjin.thinkmeet.data.TeacherSubject
import com.woongjin.thinkmeet.data.TrialLessonLink
import com.woongjin.thinkmeet.data.ContractProtocol
import kotlinx.coroutines.launch
import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.platform.prejoinInForeground
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout as LayoutToken
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import kotlinx.coroutines.delay
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.number
import kotlinx.datetime.plus
import kotlin.math.roundToInt
import kotlin.time.Clock
import kotlin.time.Instant

// Home screens (web: screens/Home.tsx, home.css). Student: greeting, lesson card and homework card.
// Teacher: greeting and the today / week / month schedule.

internal fun String.fill(vararg values: Pair<String, Any>): String = values.fold(this) { text, (key, value) -> text.replace("{$key}", value.toString()) }
private fun oneToOne(lesson: Lesson) = !lesson.isOpen && lesson.students.size == 1
private fun lessonDuration(lesson: Lesson): String = lesson.endsAt?.let { end ->
    runCatching { "${((Instant.parse(end) - Instant.parse(lesson.startsAt)).inWholeSeconds / 60f).roundToInt()}분" }.getOrNull()
} ?: "종료 시간 없음"
private fun clockLabel(value: String): String = localDateTime(value)?.let { clockLabel(it.hour, it.minute) }.orEmpty()

/**
 * [viewport] is the window width: the web breakpoints follow the viewport, not the column beside the navigation rail.
 * Pull-to-refresh and the 30-second clock ("n분 후 시작", today → tomorrow) are shared by both roles.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(state: AppUiState, controller: AppState, viewport: Dp, onWorksheetCamera: (ClassNoteLesson) -> Unit, onHomeworkCamera: (ClassNoteLesson?, TeacherSubject?) -> Unit = { _, _ -> }) {
    val user = state.user ?: return
    val now by produceState(Clock.System.now()) { while (true) { delay(30_000); value = Clock.System.now() } }
    val foreground = prejoinInForeground()
    var wasForeground by remember { mutableStateOf(foreground) }
    LaunchedEffect(foreground) {
        if (foreground && !wasForeground) runCatching { controller.refresh() }
        wasForeground = foreground
    }
    var refreshing by remember { mutableStateOf(false) }
    LaunchedEffect(state.busy) { if (!state.busy) refreshing = false }
    PullToRefreshBox(isRefreshing = refreshing && state.busy, onRefresh = { if (!state.busy) { refreshing = true; controller.reload() } }, modifier = Modifier.fillMaxSize()) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val height = maxHeight
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) {
                if (user.isTeacher) TeacherHome(state, controller, user, now, viewport, height) else StudentHome(state, controller, user, now, viewport, height, onWorksheetCamera, onHomeworkCamera)
            }
        }
    }
}

/** Web .home-card: the outlined card of the homework section and the schedule. */
@Composable
internal fun HomeCard(modifier: Modifier, phone: Boolean, padding: PaddingValues, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(if (phone) Corner.R20 else Corner.R24)
    Column(modifier.background(Palette.Surface, shape).border(1.5.dp, Palette.Line, shape).padding(padding), content = content)
}

@Composable
private fun StudentHome(state: AppUiState, controller: AppState, user: User, now: Instant, viewport: Dp, height: Dp, onWorksheetCamera: (ClassNoteLesson) -> Unit,
    onHomeworkCamera: (ClassNoteLesson?, TeacherSubject?) -> Unit) {
    val capabilities = controller.capabilities.collectAsState().value
    val notesEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomNotes)
    val subjectsEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomSubjects)
    val phone = viewport <= LayoutToken.RootNavigationMobile
    val wide = viewport > LayoutToken.HomeWide
    val focus = studentFocus(state.lessons, now)
    val greeting = when (focus?.kind) {
        FocusKind.Live -> DesignContent.HomeGreetingLive
        FocusKind.Today -> DesignContent.HomeGreetingToday
        FocusKind.Done -> DesignContent.HomeGreetingDone
        FocusKind.Next -> DesignContent.HomeGreetingNone
        null -> DesignContent.HomeGreetingEmpty
    }
    val noteLessons = remember(state.lessons) { state.lessons.map { Triple(it.id, it.status, it.startsAt) } }
    Column(Modifier.widthIn(max = 1180.dp).fillMaxWidth().padding(
        start = if (phone) 16.dp else if (wide) 40.dp else 24.dp, end = if (phone) 16.dp else if (wide) 40.dp else 24.dp,
        top = if (phone) 14.dp else if (wide) 22.dp else 18.dp, bottom = if (phone) 24.dp else if (wide) 40.dp else 32.dp)) {
        Text(greeting.fill("name" to callName(user.name)), Modifier.semantics { heading() },
            style = designText(if (phone) 22.sp else 34.sp, DesignWeight.Bold, (if (phone) 22.sp else 34.sp) * 1.35f), color = Ink)
        Spacer(Modifier.height(if (phone) 16.dp else if (wide) 28.dp else 20.dp))
        val hero: @Composable (Modifier) -> Unit = { modifier ->
            LessonHero(focus, now, phone, subjectsEnabled, !state.busy, modifier, controller::prejoin,
                onRecords = ({ controller.notes(NotesTab.Records) }).takeIf { notesEnabled })
        }
        val homework: @Composable (Modifier) -> Unit = { modifier ->
            ClassNotesHome(controller.api, noteLessons, phone, modifier, controller::notes, onWorksheetCamera, onHomeworkCamera)
        }
        // Tablet: both cards share one row and at least the height left under the greeting.
        val gridMin = min(600.dp, height - 240.dp).coerceAtLeast(0.dp)
        if (wide && notesEnabled) Row(Modifier.fillMaxWidth().heightIn(min = gridMin).height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
            hero(Modifier.weight(620f).fillMaxHeight())
            homework(Modifier.weight(456f).fillMaxHeight())
        } else Column(verticalArrangement = Arrangement.spacedBy(if (phone) 10.dp else 16.dp)) {
            hero(Modifier.fillMaxWidth().then(if (wide) Modifier.heightIn(min = gridMin) else Modifier))
            if (notesEnabled) homework(Modifier.fillMaxWidth())
        }
    }
}

/** Web .hero-cta sizes; the phone values come from the layout.rootNavigationMobile media query. */
private fun heroCta(phone: Boolean, filled: Boolean = false) =
    if (phone) PillStyle(54.dp, Corner.R14, 20.sp, 16.dp, icon = if (filled) 24.dp else 26.dp)
    else PillStyle(76.dp, Corner.R20, 28.sp, 16.dp, icon = if (filled) 24.dp else 26.dp)

/** The student's lesson card: filled while a lesson is on or due today, outlined otherwise. */
@Composable
private fun LessonHero(focus: StudentFocus?, now: Instant, phone: Boolean, subjectsEnabled: Boolean, enabled: Boolean, modifier: Modifier,
    onJoin: (Lesson) -> Unit, onRecords: (() -> Unit)?) {
    val kind = focus?.kind
    val active = kind == FocusKind.Live || kind == FocusKind.Today
    val radius = if (phone) Corner.R24 else Corner.R28
    val shape = RoundedCornerShape(radius)
    val surface = when {
        active -> Modifier.background(Brush.linearGradient(listOf(Palette.BrandGradientStart, Palette.BrandGradientEnd)), shape)
        kind == FocusKind.Done -> Modifier.background(Palette.Surface, shape).border(2.dp, lerp(Palette.White, Palette.Connected, .28f), shape)
        kind == null -> Modifier.background(Palette.Surface, shape).drawBehind {
            val width = 1.5.dp.toPx()
            drawRoundRect(Palette.Line, topLeft = Offset(width / 2, width / 2), size = Size(size.width - width, size.height - width),
                cornerRadius = CornerRadius(radius.toPx()), style = Stroke(width, pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 4.dp.toPx()))))
        }
        else -> Modifier.background(Palette.Surface, shape).border(1.5.dp, Palette.Line, shape)
    }
    val today = koreaDate(now)
    val lessonDay = focus?.lesson?.koreaDay()
    val title = when {
        focus == null -> DesignContent.HeroSchedule
        kind == FocusKind.Live && lessonDay != null && lessonDay != today -> dateLabel(lessonDay)
        active || kind == FocusKind.Done -> DesignContent.HeroToday
        else -> DesignContent.HeroNext
    }
    Column(modifier.heightIn(min = if (phone) 226.dp else 330.dp).clip(shape).then(surface)
        .padding(start = if (phone) 20.dp else 36.dp, end = if (phone) 20.dp else 36.dp, top = if (phone) 18.dp else 30.dp, bottom = if (phone) 16.dp else 30.dp)) {
        if (focus != null) HeroLesson(focus, title, now, phone, subjectsEnabled, enabled, onJoin, onRecords)
        else {
            val timeSize = if (phone) 34.sp else 56.sp
            DesignChip(title, size = if (phone) ChipSize.Phone else ChipSize.Regular)
            HeroGap(phone)
            Text(DesignContent.HeroEmptyTitle, style = designText(timeSize, DesignWeight.Bold, timeSize * 1.15f), color = Palette.PrimaryOnDark)
            HeroGap(phone)
            Text(DesignContent.HeroEmptyBody, style = designText(if (phone) 18.sp else 28.sp, DesignWeight.Medium, (if (phone) 18.sp else 28.sp) * 1.4f), color = Ink)
            HeroGap(phone)
            Spacer(Modifier.weight(1f))
            HeroNote(DesignContent.HeroEmptyAction, phone)
        }
    }
}

/** Explicit gaps: the weighted spacer above the action must not add a second gap when the card has no spare height. */
@Composable
private fun HeroGap(phone: Boolean) = Spacer(Modifier.height(if (phone) 8.dp else 10.dp))

@Composable
private fun ColumnScope.HeroLesson(focus: StudentFocus, title: String, now: Instant, phone: Boolean, subjectsEnabled: Boolean, enabled: Boolean,
    onJoin: (Lesson) -> Unit, onRecords: (() -> Unit)?) {
    val kind = focus.kind
    val lesson = focus.lesson
    val active = kind == FocusKind.Live || kind == FocusKind.Today
    val chipSize = if (phone) ChipSize.Phone else ChipSize.Regular
    val timeSize = if (phone) 48.sp else 76.sp
    val subjectSize = if (phone) 18.sp else 28.sp
    val today = koreaDate(now)
    val day = lesson.koreaDay()
    val minutes = minutesUntil(lesson, now)
    val badge = when (kind) {
        FocusKind.Live -> DesignContent.HeroLive
        FocusKind.Today -> if (minutes in 1..60) DesignContent.HeroStartsIn.fill("minutes" to minutes) else if (minutes <= 0) DesignContent.HeroStartsSoon else ""
        FocusKind.Next -> day?.let { if (it == today.plus(1, DateTimeUnit.DAY)) "${DesignContent.HeroTomorrow} (${weekdayLabel(it)})" else dateLabel(it) }.orEmpty()
        FocusKind.Done -> ""
    }
    val end = lesson.endsAt?.takeIf { kind == FocusKind.Done }
    val time = if (end != null) "${clockLabel(lesson.startsAt)} – ${clockLabel(end).substringAfter(' ')}" else clockLabel(lesson.startsAt)
    val subject = when {
        kind == FocusKind.Done -> listOfNotNull(lessonDuration(lesson), lesson.subject?.name.takeIf { subjectsEnabled }).joinToString(" · ")
        oneToOne(lesson) -> DesignContent.HeroLessonOneToOne
        else -> DesignContent.HeroLesson
    }
    val content = if (active) Palette.White else Ink
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        val tone = if (active) ChipTone.OnBrand else ChipTone.Brand
        DesignChip(title, tone, size = chipSize)
        if (oneToOne(lesson)) DesignChip(DesignContent.HeroOneToOne, tone, size = chipSize)
        if (kind == FocusKind.Done) DesignChip(DesignContent.HeroDone, ChipTone.Success, size = chipSize, icon = "check")
        else if (badge.isNotEmpty()) { Spacer(Modifier.weight(1f)); DesignChip(badge, if (active) ChipTone.Accent else ChipTone.Neutral, size = chipSize) }
    }
    HeroGap(phone)
    Text(time, style = designText(timeSize, DesignWeight.Bold, timeSize * 1.15f), color = if (active) Palette.White else if (kind == FocusKind.Done) Ink else Brand, maxLines = 1, softWrap = false)
    HeroGap(phone)
    Text(subject, style = designText(subjectSize, DesignWeight.Medium, subjectSize * 1.4f),
        color = if (active) Palette.HeroSubtle else if (kind == FocusKind.Done) Palette.MutedAlt else Ink)
    HeroGap(phone)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (phone) 8.dp else 12.dp)) {
        Box(Modifier.size(if (phone) 30.dp else 44.dp).background(if (active) Palette.White.copy(alpha = .25f) else Palette.Selection, CircleShape), contentAlignment = Alignment.Center) {
            DesignIcon("user", Modifier.size(if (phone) 18.dp else 24.dp), if (active) Palette.White else Brand)
        }
        Text(DesignContent.HeroTeacher.fill("name" to lesson.teacher.name), style = designText(if (phone) 16.sp else 20.sp, DesignWeight.Bold), color = content, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    val following = focus.following
    val followingDay = following?.koreaDay()
    if (following != null && followingDay != null) {
        HeroGap(phone)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            DesignIcon("calendar", Modifier.size(16.dp), Palette.MutedAlt)
            Text("${DesignContent.HeroNext} · ${dateLabel(followingDay)} ${clockLabel(following.startsAt)}", style = designText(if (phone) 14.sp else 16.sp, DesignWeight.Medium), color = Palette.MutedAlt)
        }
    }
    HeroGap(phone)
    Spacer(Modifier.weight(1f))
    when {
        active -> PillButton(DesignContent.HeroEnter, { onJoin(lesson) }, Modifier.fillMaxWidth(), heroCta(phone), enabled = enabled, trailingIcon = "chevron",
            container = Palette.Surface, content = Brand)
        kind == FocusKind.Done -> if (onRecords != null) PillButton(DesignContent.HeroRecords, onRecords, Modifier.fillMaxWidth(), heroCta(phone, filled = true), trailingIcon = "chevron")
        else -> HeroNote(DesignContent.HeroEnterLater, phone)
    }
}

/** Web .hero-cta.is-disabled: explains why the lesson cannot be entered yet; it is not a button. */
@Composable
private fun HeroNote(text: String, phone: Boolean) {
    val style = heroCta(phone)
    Box(Modifier.fillMaxWidth().heightIn(min = style.height).background(Palette.DisabledSurface, RoundedCornerShape(style.radius)).padding(horizontal = style.padding), contentAlignment = Alignment.Center) {
        Text(text, style = designText(if (phone) 16.sp else 22.sp, DesignWeight.Bold), color = Palette.DisabledText, textAlign = TextAlign.Center)
    }
}

private enum class ScheduleView(val tab: String, val title: String) {
    Today(DesignContent.ViewToday, DesignContent.ScheduleToday), Week(DesignContent.ViewWeek, DesignContent.ScheduleWeek), Month(DesignContent.ViewMonth, DesignContent.ScheduleMonth)
}

@Composable
private fun TeacherHome(state: AppUiState, controller: AppState, user: User, now: Instant, viewport: Dp, height: Dp) {
    val attendanceEnabled = controller.capabilities.collectAsState().value.supports(ContractProtocol.FeatureIds.ClassroomAttendance)
    val phone = viewport <= LayoutToken.RootNavigationMobile
    var view by rememberSaveable { mutableStateOf(ScheduleView.Today) }
    // Months away from the current month in the monthly view.
    var monthOffset by rememberSaveable { mutableIntStateOf(0) }
    var dayDialog by remember { mutableStateOf<LocalDate?>(null) }
    val lessons = state.lessons
    val today = koreaDate(now)
    val todays = remember(lessons, today) { lessonsOn(lessons, today) }
    val done = todays.count { it.status == "ENDED" }
    val scheduled = remember(lessons) { lessons.filter { it.canJoin }.flatMap { lesson -> lesson.students.filter { it.guest != true }.map { it.id } }.toSet().size }
    val summary = when {
        todays.isEmpty() -> DesignContent.TeacherTodayNone
        done > 0 -> DesignContent.TeacherTodayDone.fill("count" to todays.size, "done" to done)
        else -> DesignContent.TeacherTodayCount.fill("count" to todays.size)
    }
    val week = weekDates(today)
    val grid = monthGrid(today, monthOffset)
    val hasSchedule = lessons.any { it.status != "CANCELLED" }
    val range = when (view) {
        ScheduleView.Today -> DesignContent.ScheduleCount.fill("count" to todays.size)
        ScheduleView.Week -> "${week.first().month.number}월 ${week.first().day}일 – ${week.last().day}일"
        ScheduleView.Month -> "${grid.year}년 ${grid.month}월"
    }
    val openLesson = { lesson: Lesson -> when (lesson.status) { "LIVE" -> controller.prejoin(lesson); else -> controller.open(lesson) } }
    val capabilities = controller.capabilities.collectAsState().value
    val trialEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomTrialLesson)
    val scope = rememberCoroutineScope()
    var trialShareLink by remember { mutableStateOf<TrialLessonLink?>(null) }
    val openTrialShare: ((Lesson) -> Unit)? = if (trialEnabled) ({ lesson ->
        scope.launch { runCatching { controller.api.trialLessonLink(lesson.id) }.onSuccess { trialShareLink = it } }
    }) else null
    Column(Modifier.fillMaxWidth().padding(start = if (phone) 16.dp else 28.dp, end = if (phone) 16.dp else 28.dp, top = if (phone) 14.dp else 20.dp, bottom = if (phone) 24.dp else 40.dp)) {
        val greeting: @Composable (Modifier) -> Unit = { modifier ->
            Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(DesignContent.TeacherGreeting.fill("name" to user.name), Modifier.semantics { heading() },
                    style = designText(if (phone) 22.sp else 28.sp, DesignWeight.Bold, (if (phone) 22.sp else 28.sp) * 1.3f), color = Ink)
                Text("${dateLabel(today)} · $summary", style = designText(if (phone) 14.sp else 17.sp, DesignWeight.Bold), color = Palette.MutedAlt)
            }
        }
        val coverage: @Composable () -> Unit = {
            Text(buildAnnotatedString {
                append("화상 스케줄 등록 ")
                withStyle(SpanStyle(color = Brand)) { append("${scheduled}명") }
                append(" / 담당 회원 ${state.students.size}명 ›")
            }, Modifier.clip(CircleShape).background(Palette.Surface).border(1.5.dp, Palette.Line, CircleShape)
                .clickable(enabled = attendanceEnabled, role = Role.Button, onClick = controller::attendanceStudents)
                .padding(horizontal = if (phone) 14.dp else 18.dp, vertical = if (phone) 8.dp else 10.dp),
                style = designText(if (phone) 13.sp else 15.sp, DesignWeight.Bold), color = Palette.MutedAlt, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (phone) Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { greeting(Modifier); coverage() }
        else Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(16.dp)) { greeting(Modifier.weight(1f)); coverage() }
        Spacer(Modifier.height(if (phone) 14.dp else 18.dp))

        val empty = !hasSchedule || (view == ScheduleView.Today && todays.isEmpty())
        // Tablet: the card keeps the height left under the greeting; the week board and the empty states fill it.
        val cardMin = if (phone) 0.dp else min(590.dp, height - 150.dp).coerceAtLeast(0.dp)
        val fills = !phone && (empty || view == ScheduleView.Week)
        HomeCard(Modifier.fillMaxWidth().heightIn(min = cardMin).then(if (fills) Modifier.height(IntrinsicSize.Min) else Modifier), phone,
            if (phone) PaddingValues(horizontal = 14.dp, vertical = 16.dp) else PaddingValues(horizontal = 24.dp, vertical = 22.dp)) {
            ScheduleHead(view, range, phone, onView = { view = it; monthOffset = 0 }, onMonth = { monthOffset += it })
            Spacer(Modifier.height(if (phone) 16.dp else 18.dp))
            val fill = if (fills) Modifier.weight(1f) else Modifier
            when {
                !hasSchedule -> ScheduleEmpty(DesignContent.ScheduleEmptyTitle, DesignContent.ScheduleEmptyBody, phone, fill, controller::form)
                view == ScheduleView.Today -> if (todays.isEmpty()) ScheduleEmpty(DesignContent.ScheduleTodayNoneTitle, DesignContent.ScheduleTodayNoneBody, phone, fill)
                    else TodayList(todays, phone, !state.busy, controller::open, controller::edit, controller::prejoin, openTrialShare)
                view == ScheduleView.Week -> WeekBoard(week, lessons, today, viewport, fill, openLesson)
                else -> MonthBoard(grid, lessons, today, viewport, openLesson) { dayDialog = it }
            }
        }
    }
    dayDialog?.let { date ->
        val dayItems = lessonsOn(lessons, date)
        AlertDialog(
            onDismissRequest = { dayDialog = null },
            containerColor = Palette.Surface,
            title = { Text(dateLabel(date), style = designText(19.sp, DesignWeight.Bold), color = Ink) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    TodayList(dayItems, phone = true, enabled = !state.busy,
                        onOpen = { dayDialog = null; controller.open(it) },
                        onEdit = { dayDialog = null; controller.edit(it) },
                        onJoin = { dayDialog = null; controller.prejoin(it) },
                        onShareTrial = openTrialShare?.let { share -> { dayDialog = null; share(it) } })
                }
            },
            confirmButton = { TextButton({ dayDialog = null }) { LessonText("닫기", color = Brand, fontWeight = DesignWeight.SemiBold) } },
        )
    }
    trialShareLink?.let { link ->
        TrialShareDialog(
            link = link,
            origin = controller.api.origin,
            onRotate = { controller.api.rotateTrialLessonLink(link.lesson.id) },
            onDismiss = { trialShareLink = null },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ScheduleHead(view: ScheduleView, range: String, phone: Boolean, onView: (ScheduleView) -> Unit, onMonth: (Int) -> Unit) {
    val title: @Composable () -> Unit = {
        Row(Modifier.heightIn(min = 38.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(view.title, Modifier.semantics { heading() }, style = designText(if (phone) 19.sp else 24.sp, DesignWeight.Bold, (if (phone) 19.sp else 24.sp) * 1.3f), color = Ink)
            DesignChip(range, size = ChipSize.Small)
        }
    }
    val pager: @Composable () -> Unit = {
        if (view == ScheduleView.Month) Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf(Triple("back", DesignContent.MonthPrev, -1), Triple("chevron", DesignContent.MonthNext, 1)).forEach { (icon, label, step) ->
                Box(Modifier.size(38.dp).clip(RoundedCornerShape(Corner.R10)).background(Canvas).clickable(role = Role.Button) { onMonth(step) }, contentAlignment = Alignment.Center) {
                    DesignIcon(icon, Modifier.size(18.dp), Palette.MutedAlt, label)
                }
            }
        }
    }
    val options = ScheduleView.entries.map { it to it.tab }
    if (phone) Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        title()
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            pager()
            SegmentedTabs(options, view, onView, Modifier.weight(1f), fill = true)
        }
    } else FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        title()
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) { pager(); SegmentedTabs(options, view, onView) }
    }
}

@Composable
private fun ScheduleEmpty(title: String, body: String, phone: Boolean, modifier: Modifier, onCreate: (() -> Unit)? = null) {
    Column(modifier.fillMaxWidth().heightIn(min = 320.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically)) {
        Box(Modifier.size(if (phone) 72.dp else 96.dp).background(Palette.Selection, CircleShape), contentAlignment = Alignment.Center) { DesignIcon("calendar", Modifier.size(44.dp), Brand) }
        Text(title, style = designText(if (phone) 19.sp else 26.sp, DesignWeight.Bold), color = Ink, textAlign = TextAlign.Center)
        Text(body, style = designText(if (phone) 15.sp else 18.sp, DesignWeight.Bold), color = Palette.MutedAlt, textAlign = TextAlign.Center)
        if (onCreate != null) PillButton(DesignContent.NavCreate, onCreate, Modifier.padding(top = 18.dp), PillStyle(54.dp, Corner.R16, 18.sp, 26.dp, icon = 22.dp, gap = 8.dp), icon = "plus")
    }
}

/** Web .row-button / .row-edit; phone values come from the layout.rootNavigationMobile media query. */
private fun rowButton(phone: Boolean, wide: Boolean = false) =
    if (phone) PillStyle(44.dp, Corner.R12, 16.sp, if (wide) 22.dp else 0.dp) else PillStyle(56.dp, Corner.R16, if (wide) 18.sp else 20.sp, if (wide) 22.dp else 0.dp)
private val RowEditStyle = PillStyle(44.dp, Corner.R14, 15.sp, 14.dp, icon = 18.dp, gap = 5.dp)

/** Today's lessons in time order. The lesson to enter now is highlighted; finished lessons stay in place, greyed. */
@Composable
private fun TodayList(lessons: List<Lesson>, phone: Boolean, enabled: Boolean, onOpen: (Lesson) -> Unit, onEdit: (Lesson) -> Unit, onJoin: (Lesson) -> Unit, onShareTrial: ((Lesson) -> Unit)? = null) {
    val current = lessons.firstOrNull { it.status == "LIVE" } ?: lessons.firstOrNull { it.status == "SCHEDULED" }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        lessons.forEach { lesson ->
            key(lesson.id) {
                val ended = lesson.status == "ENDED"
                val live = lesson.status == "LIVE"
                val isCurrent = lesson.id == current?.id
                val people = lessonPeople(lesson)
                val shape = RoundedCornerShape(if (phone) Corner.R14 else Corner.R18)
                val ink = if (isCurrent) Brand else if (ended) Palette.RowDoneText else Ink
                val time: @Composable (Modifier) -> Unit = { modifier ->
                    val end = clock24(lesson.endsAt)
                    val startSize = if (phone) 22.sp else 30.sp
                    val start = @Composable { Text(clock24(lesson.startsAt), style = designText(startSize, DesignWeight.Bold, startSize * 1.2f), color = ink, maxLines = 1, softWrap = false) }
                    val until = @Composable { if (end.isNotEmpty()) Text("~ $end", style = designText(if (phone) 13.sp else 14.sp, DesignWeight.Bold), color = if (isCurrent) Brand else Palette.MutedAlt, maxLines = 1, softWrap = false) }
                    if (phone) Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) { start(); until() }
                    else Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) { start(); until() }
                }
                val who: @Composable (Modifier) -> Unit = { modifier ->
                    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(people, Modifier.weight(1f, fill = false), style = designText(if (phone) 19.sp else 24.sp, DesignWeight.Bold), color = if (ended) Palette.RowDoneText else Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            if (lesson.trial == true) {
                                Text(
                                    DesignContent.TrialBadge,
                                    Modifier.background(Palette.SubjectPendingSurface, RoundedCornerShape(Corner.R8)).padding(horizontal = 8.dp, vertical = 3.dp),
                                    style = designText(13.sp, DesignWeight.Bold),
                                    color = Palette.SubjectPendingText,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                            if (live) DesignChip(DesignContent.RowLive, ChipTone.Accent, size = ChipSize.Small)
                            if (ended) DesignChip(DesignContent.RowDone, ChipTone.Success, size = ChipSize.Small, icon = "check")
                        }
                        if (lesson.trial == true) {
                            Text(DesignContent.TrialRowSummary, style = designText(if (phone) 12.sp else 13.5.sp, DesignWeight.Bold), color = Palette.MutedAlt, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
                val actions: @Composable () -> Unit = {
                    if (ended) PillButton(DesignContent.RowCheck, { onOpen(lesson) }, style = rowButton(phone, wide = true), outline = true, enabled = enabled)
                    else {
                        if (lesson.trial == true && onShareTrial != null) PillButton(DesignContent.TrialShareButton, { onShareTrial(lesson) },
                            style = PillStyle(44.dp, Corner.R14, 15.sp, 16.dp),
                            description = "$people ${DesignContent.TrialShareButton}",
                            container = Palette.Surface, content = Ink, border = BorderStroke(1.5.dp, Palette.Line))
                        if (!live) PillButton(DesignContent.RowChange, { onEdit(lesson) }, style = RowEditStyle, icon = "pen", description = "$people ${DesignContent.RowChange}",
                            container = Palette.Surface, content = Palette.TextSecondary, border = BorderStroke(1.5.dp, Palette.Line))
                        PillButton(DesignContent.RowEnter, { onJoin(lesson) }, Modifier.width(if (phone) 96.dp else 140.dp), rowButton(phone), outline = !isCurrent, enabled = enabled,
                            description = "$people ${DesignContent.RowEnter}")
                    }
                }
                val row = Modifier.fillMaxWidth().background(if (isCurrent) Palette.Selection else if (ended) Palette.RowDone else Canvas, shape)
                    .then(if (isCurrent) Modifier.border(2.dp, Brand, shape) else Modifier)
                if (phone) Column(row.padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    time(Modifier)
                    who(Modifier.fillMaxWidth())
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.End), verticalAlignment = Alignment.CenterVertically) { actions() }
                } else Row(row.heightIn(min = 84.dp).padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                    time(Modifier.width(90.dp))
                    who(Modifier.weight(1f))
                    actions()
                }
            }
        }
    }
}

/** Left accent bar of a lesson inside the week and month boards. */
private fun Modifier.lessonMark(radius: Dp, bar: Dp): Modifier = clip(RoundedCornerShape(radius)).background(Palette.Surface)
    .drawBehind { drawRect(Brand, size = Size(bar.toPx(), size.height)) }

/** Seven day columns on tablets (four per row at layout.homeWide and below) and one row per day on phones. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WeekBoard(week: List<LocalDate>, lessons: List<Lesson>, today: LocalDate, viewport: Dp, modifier: Modifier, onLesson: (Lesson) -> Unit) {
    val phone = viewport <= LayoutToken.RootNavigationMobile
    val day: @Composable (LocalDate, Modifier) -> Unit = { date, dayModifier ->
        val items = lessonsOn(lessons, date)
        val isToday = date == today
        val shape = RoundedCornerShape(Corner.R14)
        val container = dayModifier.background(if (isToday) Palette.Selection else Canvas, shape).then(if (isToday) Modifier.border(2.dp, Brand, shape) else Modifier)
        val label = @Composable { labelModifier: Modifier, align: TextAlign ->
            Text("${weekdayLabel(date)} ${date.day}", labelModifier, style = designText(17.sp, DesignWeight.Bold), color = if (isToday) Brand else Palette.MutedAlt, textAlign = align, maxLines = 1, softWrap = false)
        }
        val none = @Composable { noneModifier: Modifier ->
            Text(DesignContent.WeekNoLesson, noneModifier, style = designText(13.sp, DesignWeight.Bold), color = Palette.PrimaryOnDark, textAlign = TextAlign.Center)
        }
        val lesson = @Composable { item: Lesson, lessonModifier: Modifier ->
            Column(lessonModifier.lessonMark(Corner.R10, 4.dp).clickable(role = Role.Button) { onLesson(item) }.padding(start = 12.dp, end = 8.dp, top = 8.dp, bottom = 8.dp)) {
                Text(clock24(item.startsAt), style = designText(16.sp, DesignWeight.Bold, 16.sp * 1.35f), color = Ink, maxLines = 1, softWrap = false)
                Text(lessonPeople(item), style = designText(13.sp, DesignWeight.Bold, 13.sp * 1.35f), color = Palette.MutedAlt, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        if (phone) FlowRow(container.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            label(Modifier.width(52.dp).align(Alignment.CenterVertically), TextAlign.Start)
            items.forEach { item -> key(item.id) { lesson(item, Modifier.widthIn(min = 96.dp)) } }
            if (items.isEmpty()) none(Modifier.align(Alignment.CenterVertically))
        } else Column(container.padding(horizontal = 8.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            label(Modifier.fillMaxWidth().padding(bottom = 2.dp), TextAlign.Center)
            items.forEach { item -> key(item.id) { lesson(item, Modifier.fillMaxWidth()) } }
            if (items.isEmpty()) none(Modifier.fillMaxWidth().padding(top = 24.dp))
        }
    }
    when {
        phone -> Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) { week.forEach { date -> day(date, Modifier) } }
        viewport <= LayoutToken.HomeWide -> Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            week.chunked(4).forEach { row ->
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    row.forEach { date -> day(date, Modifier.weight(1f).fillMaxHeight().heightIn(min = 160.dp)) }
                    repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
        else -> Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            week.forEach { date -> day(date, Modifier.weight(1f).fillMaxHeight().heightIn(min = 300.dp)) }
        }
    }
}

@Composable
private fun MonthBoard(grid: MonthGrid, lessons: List<Lesson>, today: LocalDate, viewport: Dp, onLesson: (Lesson) -> Unit, onMore: (LocalDate) -> Unit) {
    val phone = viewport <= LayoutToken.RootNavigationMobile
    val gap = if (phone) 3.dp else 6.dp
    val cellMin = if (phone) 64.dp else if (viewport <= LayoutToken.HomeWide) 84.dp else 104.dp
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(gap)) {
        Row(horizontalArrangement = Arrangement.spacedBy(gap)) {
            ScheduleWeekdays.forEach { Text(it, Modifier.weight(1f).padding(vertical = 4.dp), style = designText(14.sp, DesignWeight.Bold), color = Palette.MutedAlt, textAlign = TextAlign.Center) }
        }
        grid.weeks.forEach { week ->
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(gap)) {
                week.forEachIndexed { column, date ->
                    val cell = Modifier.weight(1f).fillMaxHeight().heightIn(min = cellMin)
                    if (date == null) Spacer(cell) else MonthCell(date, column, lessonsOn(lessons, date), today, phone, cell, onLesson, { onMore(date) })
                }
            }
        }
    }
}

@Composable
private fun MonthCell(date: LocalDate, column: Int, items: List<Lesson>, today: LocalDate, phone: Boolean, cell: Modifier, onLesson: (Lesson) -> Unit, onMore: () -> Unit) {
    val shape = RoundedCornerShape(Corner.R12)
    val isToday = date == today
    Column(cell.alpha(if (date < today) .55f else 1f).background(if (isToday) Palette.Selection else Canvas, shape)
        .then(if (isToday) Modifier.border(2.dp, Brand, shape) else Modifier)
        .padding(horizontal = if (phone) 3.dp else 6.dp, vertical = if (phone) 4.dp else 6.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(date.day.toString(), Modifier.padding(start = 2.dp, end = 2.dp, bottom = 2.dp), style = designText(if (phone) 12.sp else 14.sp, DesignWeight.Bold),
            color = if (column > 4) Palette.DangerText else if (isToday) Brand else Ink)
        items.take(3).forEach { item ->
            Text(buildAnnotatedString {
                withStyle(SpanStyle(color = Brand, fontSize = if (phone) 10.sp else 11.sp)) { append(clock24(item.startsAt)) }
                append(" ${lessonPeople(item)}")
            }, Modifier.fillMaxWidth().lessonMark(5.dp, if (phone) 2.dp else 3.dp).clickable(role = Role.Button) { onLesson(item) }
                .padding(start = if (phone) 5.dp else 8.dp, end = if (phone) 3.dp else 5.dp, top = if (phone) 1.dp else 2.dp, bottom = if (phone) 1.dp else 2.dp),
                style = designText(if (phone) 10.sp else 12.sp, DesignWeight.Bold), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (items.size > 3) Text(DesignContent.MonthMore.fill("count" to items.size - 3),
            Modifier.clip(RoundedCornerShape(4.dp)).clickable(role = Role.Button, onClick = onMore).padding(start = if (phone) 0.dp else 4.dp, top = 1.dp, bottom = 1.dp),
            style = designText(if (phone) 10.sp else 12.sp, DesignWeight.Bold), color = Palette.MutedAlt, maxLines = 1, softWrap = false)
    }
}

/** The same status tones as web .badge/.badge-live. Public for detail and prejoin screens. */
@Composable
fun StatusBadge(status: String) {
    val background = when (status) { "LIVE" -> Palette.LiveSuccessBackground; "SCHEDULED" -> Palette.Selection; else -> Canvas }
    val color = when (status) { "LIVE" -> Palette.LiveSuccessText; "SCHEDULED" -> Palette.PrimaryPressed; else -> Muted }
    Surface(color = background, shape = RoundedCornerShape(Corner.R5)) {
        Row(Modifier.padding(horizontal = Space.S9, vertical = Space.S5), horizontalArrangement = Arrangement.spacedBy(Space.S6), verticalAlignment = Alignment.CenterVertically) {
            Text(statusText(status), style = designText(Type.Caption, DesignWeight.SemiBold), color = color)
        }
    }
}
