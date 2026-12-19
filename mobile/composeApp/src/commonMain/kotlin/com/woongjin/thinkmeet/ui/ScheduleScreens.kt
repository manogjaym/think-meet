package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.woongjin.thinkmeet.ErrorCard
import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout as LayoutToken
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import kotlinx.coroutines.delay
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.atStartOfDayIn
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.number
import kotlinx.datetime.plus
import kotlinx.datetime.toLocalDateTime
import kotlin.math.roundToInt
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

// classroom.schedule: choose a member, make their 1:1 lessons (once or weekly), and change or cancel one lesson
// (web: screens/Schedule.tsx, schedule.css). The screens draw their own page header beside the teacher navigation.
// [viewport] is the window width: two columns above layout.homeWide, phone sizes at layout.rootNavigationMobile.

private const val ScopeOne = "ONE"
private const val ScopeFollowing = "FOLLOWING"

/** The clock shared by "past" checks and free times; a waiting screen notices that a time has passed. */
@Composable
private fun rememberNow(): Instant = produceState(Clock.System.now()) { while (true) { delay(30_000); value = Clock.System.now() } }.value

/** Shown instead of a schedule screen that cannot be used. [inset]: the shell drew no bar above, so keep clear of the status bar. */
@Composable
fun ScheduleUnavailableScreen(message: String, inset: Boolean) {
    Column(Modifier.fillMaxSize().then(if (inset) Modifier.statusBarsPadding() else Modifier)) { PageColumn { ErrorCard(message) } }
}

/** Web .page-head: back arrow, title and an optional chip or trailing action. It stays above the scrolling page. */
@Composable
private fun SchedulePageHead(title: String, phone: Boolean, onBack: () -> Unit, chip: String? = null, trailing: (@Composable () -> Unit)? = null) {
    val size = if (phone) 19.sp else 28.sp
    Surface(color = Palette.Surface) {
        Column(Modifier.statusBarsPadding()) {
            Row(Modifier.fillMaxWidth().heightIn(min = if (phone) 56.dp else 72.dp).padding(horizontal = if (phone) 8.dp else 28.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (phone) 4.dp else 10.dp)) {
                Box(Modifier.size(44.dp).clip(RoundedCornerShape(Corner.R12)).clickable(role = Role.Button, onClick = onBack), contentAlignment = Alignment.Center) {
                    DesignIcon("back", Modifier.size(26.dp), Ink, "이전 화면으로 돌아가기")
                }
                Text(title, Modifier.weight(1f, fill = false).semantics { heading() }, style = designText(size, DesignWeight.Bold, size * 1.3f), color = Ink,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (chip != null && !phone) DesignChip(chip, modifier = Modifier.padding(start = 4.dp), size = ChipSize.Small)
                if (trailing != null) {
                    Spacer(Modifier.weight(1f))
                    trailing()
                }
            }
            HorizontalDivider(color = Palette.Line, thickness = 1.dp)
        }
    }
}

/** Page header above the form: the settings column beside the summary card on tablets, stacked below layout.homeWide. */
@Composable
private fun SchedulePage(title: String, viewport: Dp, onBack: () -> Unit, chip: String? = null, trailing: (@Composable () -> Unit)? = null,
    settings: @Composable ColumnScope.() -> Unit, summary: @Composable ColumnScope.() -> Unit) {
    val phone = viewport <= LayoutToken.RootNavigationMobile
    val side = if (phone) 16.dp else 28.dp
    Column(Modifier.fillMaxSize()) {
        SchedulePageHead(title, phone, onBack, chip, trailing)
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = side, end = side, top = if (phone) 12.dp else 18.dp, bottom = 40.dp)) {
            // Both columns end at the same height, with the submit button at the bottom of the summary card.
            if (viewport > LayoutToken.HomeWide) Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(Modifier.weight(400f), verticalArrangement = Arrangement.spacedBy(12.dp), content = settings)
                PlanCard(phone, Modifier.weight(520f).fillMaxHeight(), content = summary)
            } else Column(verticalArrangement = Arrangement.spacedBy(if (phone) 10.dp else 16.dp)) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp), content = settings)
                PlanCard(phone, Modifier.fillMaxWidth(), content = summary)
            }
        }
    }
}

/** Web .plan-card. */
@Composable
private fun PlanCard(phone: Boolean, modifier: Modifier = Modifier,
    padding: PaddingValues = if (phone) PaddingValues(14.dp) else PaddingValues(horizontal = 22.dp, vertical = 18.dp), content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(if (phone) Corner.R20 else Corner.R24)
    Column(modifier.background(Palette.Surface, shape).border(1.5.dp, Palette.Line, shape).padding(padding), verticalArrangement = Arrangement.spacedBy(10.dp), content = content)
}

/** Card title, with the step number of the change screen. */
@Composable
private fun PlanHeading(text: String, phone: Boolean, step: Int? = null) {
    val size = if (phone) 18.sp else 21.sp
    Row(Modifier.padding(bottom = 2.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (step != null) Box(Modifier.size(26.dp).background(Brand, CircleShape), contentAlignment = Alignment.Center) {
            Text(step.toString(), style = designText(14.sp, DesignWeight.Bold, 14.sp), color = Palette.White)
        }
        Text(text, Modifier.semantics { heading() }, style = designText(size, DesignWeight.Bold, size * 1.3f), color = Ink)
    }
}

/** Web .field-label with its optional tinted note. */
@Composable
private fun FieldLabel(text: String, note: String? = null) {
    Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(text, style = designText(15.sp, DesignWeight.Bold), color = Palette.MutedAlt)
        if (note != null) Text(note, Modifier.background(Palette.Selection, RoundedCornerShape(Corner.R8)).padding(horizontal = 8.dp, vertical = 2.dp),
            style = designText(13.sp, DesignWeight.Bold), color = Brand, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Web .conflict-note line: why the chosen time cannot be used. */
@Composable
private fun ConflictLine(text: String, size: Int = 15) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        DesignIcon("alert", Modifier.padding(top = 2.dp).size(18.dp), Palette.DangerText)
        Text(text, style = designText(size.sp, DesignWeight.Bold), color = Palette.DangerText)
    }
}

/** Web .free-times: start times that are free, as chips that set the time. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FreeTimes(label: String, times: List<String>, onPick: (String) -> Unit) {
    val shape = RoundedCornerShape(Corner.R10)
    FlowRow(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(if (times.isEmpty()) DesignContent.ScheduleFreeTimesNone else label, Modifier.align(Alignment.CenterVertically).padding(end = 2.dp),
            style = designText(13.sp, DesignWeight.Bold), color = Palette.MutedAlt)
        times.forEach { time ->
            Box(Modifier.height(36.dp).clip(shape).background(Palette.Surface).border(1.5.dp, Palette.PrimaryOnDark, shape)
                .clickable(role = Role.Button, onClick = { onPick(time) }).padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                Text(time, style = designText(15.sp, DesignWeight.Bold), color = Brand)
            }
        }
    }
}

/** Web .summary-box: the tinted box at the top of the summary card. */
@Composable
private fun SummaryBox(title: String, phone: Boolean, content: @Composable ColumnScope.() -> Unit) {
    val size = if (phone) 18.sp else 17.sp
    Column(Modifier.fillMaxWidth().background(Canvas, RoundedCornerShape(Corner.R18)).padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title, Modifier.padding(bottom = 2.dp).semantics { heading() }, style = designText(size, DesignWeight.Bold, size * 1.3f), color = Ink)
        content()
    }
}

@Composable
private fun SummaryRow(label: String, value: String, phone: Boolean, count: Boolean = false, struck: Boolean = false) {
    val size = if (phone) 15.sp else 16.sp
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(label, Modifier.alignByBaseline(), style = designText(size, DesignWeight.Bold), color = Palette.MutedAlt, maxLines = 1, softWrap = false)
        Text(value, Modifier.weight(1f).alignByBaseline(), style = designText(if (count) 28.sp else size, DesignWeight.Bold),
            color = if (count) Brand else if (struck) Palette.DangerText else Ink, textAlign = TextAlign.End, textDecoration = if (struck) TextDecoration.LineThrough else null)
    }
}

/** Web .submit-button: the label says what is missing while it is disabled. */
@Composable
private fun SubmitButton(text: String, enabled: Boolean, phone: Boolean, onClick: () -> Unit) {
    Box(Modifier.fillMaxWidth().heightIn(min = if (phone) 56.dp else 62.dp).clip(RoundedCornerShape(Corner.R18)).background(if (enabled) Brand else Palette.DisabledText)
        .clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp), contentAlignment = Alignment.Center) {
        Text(text, style = designText(if (phone) 18.sp else 21.sp, DesignWeight.Bold), color = Palette.White, textAlign = TextAlign.Center)
    }
}

/**
 * Error and actions of the summary card. Beside a taller settings column ([stretch]) they stay at the card's bottom;
 * in the stacked, scrolling layout the height is unbounded, so they take their own height instead of a weight.
 */
@Composable
private fun ColumnScope.SummaryActions(stretch: Boolean, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(if (stretch) modifier.weight(1f) else modifier, verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.Bottom), content = content)
}

private fun utcDate(millis: Long): LocalDate = Instant.fromEpochMilliseconds(millis).toLocalDateTime(TimeZone.UTC).date

/** The device date picker; when [min] is set, days before it cannot be chosen. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DatePickDialog(initial: LocalDate, min: LocalDate?, onPick: (LocalDate) -> Unit, onDismiss: () -> Unit) {
    val start = if (min != null) maxOf(initial, min) else initial
    val picker = rememberDatePickerState(initialSelectedDateMillis = start.atStartOfDayIn(TimeZone.UTC).toEpochMilliseconds(),
        selectableDates = remember(min) {
            object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long): Boolean = min == null || utcDate(utcTimeMillis) >= min
                override fun isSelectableYear(year: Int): Boolean = min == null || year >= min.year
            }
        })
    DatePickerDialog(onDismissRequest = onDismiss,
        confirmButton = { TextButton({ picker.selectedDateMillis?.let { onPick(utcDate(it)) }; onDismiss() }) { LessonText("선택") } },
        dismissButton = { TextButton(onDismiss) { LessonText("취소") } }) { DatePicker(picker) }
}

/** The device time picker (24-hour); [initial] and the result are HH:mm. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TimePickDialog(initial: String, onPick: (String) -> Unit, onDismiss: () -> Unit) {
    val picker = rememberTimePickerState(initial.substringBefore(':').toInt(), initial.substringAfter(':').toInt(), is24Hour = true)
    AlertDialog(onDismissRequest = onDismiss, containerColor = Palette.Surface,
        confirmButton = { TextButton({ onPick("${picker.hour.toString().padStart(2, '0')}:${picker.minute.toString().padStart(2, '0')}"); onDismiss() }) { LessonText("선택") } },
        dismissButton = { TextButton(onDismiss) { LessonText("취소") } },
        text = { TimePicker(picker) })
}

/** Member selection: name search, first-consonant filter and one card per member (web: ScheduleMembers). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ScheduleMembersScreen(students: List<User>, viewport: Dp, onBack: () -> Unit, onPick: (User) -> Unit, onTrial: (() -> Unit)? = null) {
    val phone = viewport <= LayoutToken.RootNavigationMobile
    var search by remember { mutableStateOf("") }
    var initial by remember { mutableStateOf("") }
    val sorted = remember(students) { students.sortedWith(ByMemberName) }
    val present = remember(sorted) { sorted.map { initialOf(it.name) }.toSet() }
    val shown = sorted.filter { it.name.contains(search.trim()) && (initial.isEmpty() || initialOf(it.name) == initial) }
    val side = if (phone) 16.dp else 28.dp
    val gap = if (phone) 8.dp else 12.dp
    // The hint, the filters and the cards are 16dp (phone 12dp) apart; the grid gap covers all but 4dp of it.
    val section = Modifier.padding(bottom = 4.dp)
    Column(Modifier.fillMaxSize()) {
        SchedulePageHead(
            DesignContent.ScheduleMembersTitle, phone, onBack,
            trailing = if (onTrial != null) ({
                Row(
                    Modifier
                        .height(if (phone) 36.dp else 44.dp)
                        .clip(CircleShape)
                        .background(Palette.Surface)
                        .border(1.5.dp, Brand, CircleShape)
                        .clickable(role = Role.Button, onClick = onTrial)
                        .padding(horizontal = if (phone) 12.dp else 18.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(if (phone) 4.dp else 6.dp),
                ) {
                    DesignIcon("plus", Modifier.size(if (phone) 15.dp else 18.dp), Brand)
                    Text(
                        DesignContent.TrialCreateAction,
                        style = designText(if (phone) 13.sp else 15.sp, DesignWeight.Bold),
                        color = Brand,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }) else null,
        )
        LazyVerticalGrid(if (phone) GridCells.Fixed(2) else GridCells.Adaptive(190.dp), Modifier.weight(1f).fillMaxWidth().imePadding(),
            contentPadding = PaddingValues(start = side, end = side, top = if (phone) 12.dp else 16.dp, bottom = 40.dp),
            horizontalArrangement = Arrangement.spacedBy(gap), verticalArrangement = Arrangement.spacedBy(gap)) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Row(section, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    DesignIcon("users", Modifier.size(18.dp), Palette.MutedAlt)
                    Text(DesignContent.ScheduleMembersHint, style = designText(if (phone) 14.sp else 16.sp, DesignWeight.Bold), color = Palette.MutedAlt)
                }
            }
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column(section, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    MemberSearch(search, { search = it }, phone)
                    FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        InitialButton(DesignContent.ScheduleMembersAll, initial.isEmpty(), true, phone) { initial = "" }
                        MemberInitials.forEach { letter -> InitialButton(letter, initial == letter, letter in present, phone) { initial = letter } }
                        InitialButton(DesignContent.ScheduleMembersLatin, initial == LatinInitial, LatinInitial in present, phone) { initial = LatinInitial }
                    }
                }
            }
            if (shown.isEmpty()) item(span = { GridItemSpan(maxLineSpan) }) {
                Text(if (students.isEmpty()) DesignContent.ScheduleMembersEmpty else DesignContent.ScheduleMembersNoMatch, Modifier.fillMaxWidth().padding(vertical = 32.dp),
                    style = designText(18.sp, DesignWeight.Bold), color = Palette.MutedAlt, textAlign = TextAlign.Center)
            } else items(shown, key = { it.id }) { student -> MemberCard(student, phone) { onPick(student) } }
        }
    }
}

@Composable
private fun MemberSearch(value: String, onChange: (String) -> Unit, phone: Boolean) {
    var focused by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(Corner.R14)
    val style = designText(if (phone) 16.sp else 18.sp, DesignWeight.Bold)
    BasicTextField(value, onChange, Modifier.widthIn(max = if (phone) Dp.Infinity else 360.dp).fillMaxWidth().height(if (phone) 48.dp else 52.dp)
        .onFocusChanged { focused = it.isFocused }.semantics { contentDescription = DesignContent.ScheduleMembersSearch }
        .background(Palette.Surface, shape).border(1.5.dp, if (focused) Brand else Palette.Line, shape),
        singleLine = true, textStyle = style.copy(color = Ink), cursorBrush = SolidColor(Brand), keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        decorationBox = { input ->
            Row(Modifier.fillMaxSize().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                DesignIcon("search", Modifier.size(18.dp), Palette.MutedAlt)
                Box(Modifier.weight(1f)) {
                    if (value.isEmpty()) Text(DesignContent.ScheduleMembersSearch, style = style, color = Palette.MutedAlt, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    input()
                }
                if (value.isNotEmpty()) Box(Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = { onChange("") }).padding(4.dp)) {
                    DesignIcon("close", Modifier.size(16.dp), Palette.MutedAlt, "검색어 지우기")
                }
            }
        })
}

/** Web .member-initials button: a filter group; groups without a member are shown faint and cannot be chosen. */
@Composable
private fun InitialButton(text: String, on: Boolean, enabled: Boolean, phone: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(Corner.R10)
    val size = if (phone) 36.dp else 40.dp
    Box(Modifier.height(size).widthIn(min = size).clip(shape).background(if (on) Brand else if (enabled) Palette.Surface else Color.Transparent)
        .border(1.5.dp, if (on) Brand else if (enabled) Palette.Line else Color.Transparent, shape)
        .selectable(selected = on, enabled = enabled, role = Role.RadioButton, onClick = onClick).padding(horizontal = if (phone) 8.dp else 10.dp), contentAlignment = Alignment.Center) {
        Text(text, style = designText(if (phone) 15.sp else 16.sp, DesignWeight.Bold), color = if (on) Palette.White else if (enabled) Ink else Palette.PrimaryOnDark)
    }
}

@Composable
private fun MemberCard(student: User, phone: Boolean, onPick: () -> Unit) {
    val shape = RoundedCornerShape(if (phone) Corner.R14 else Corner.R18)
    Column(Modifier.background(Palette.Surface, shape).border(1.5.dp, Palette.Line, shape)
        .padding(start = if (phone) 12.dp else 16.dp, end = if (phone) 12.dp else 16.dp, top = if (phone) 14.dp else 18.dp, bottom = if (phone) 12.dp else 16.dp),
        verticalArrangement = Arrangement.spacedBy(if (phone) 10.dp else 14.dp)) {
        Text(student.name, style = designText(if (phone) 18.sp else 21.sp, DesignWeight.Bold), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
        PillButton(DesignContent.ScheduleMake, onPick, Modifier.fillMaxWidth(),
            style = if (phone) PillStyle(42.dp, 23.dp, 15.sp, 14.dp) else PillStyle(46.dp, 23.dp, 16.sp, 20.dp), outline = true,
            description = "${student.name} ${DesignContent.ScheduleMake}")
    }
}

private enum class PlanPicker { Date, Time, Until }

/** Everything the form shows about a plan; recomputed only when the plan, the lessons or the clock change. */
private class PlanView(val problem: PlanProblem?, val dates: List<LocalDate>, val conflicts: List<PlanConflict>, val free: List<String>) {
    val conflictDates: Set<LocalDate> = conflicts.map { it.slot.date }.toSet()
    val allConflict: Boolean get() = conflicts.isNotEmpty() && conflicts.size == dates.size
}

private fun planView(plan: SchedulePlan, lessons: List<Lesson>, now: Instant): PlanView {
    val problem = planProblem(plan, now)
    val dates = if (problem == PlanProblem.Weekdays || problem == PlanProblem.Until || problem == PlanProblem.Empty) emptyList() else planDates(plan)
    val conflicts = if (dates.isEmpty()) emptyList() else planConflicts(plan, lessons)
    return PlanView(problem, dates, conflicts, if (conflicts.isEmpty()) emptyList() else freeTimes(dates, plan.time, lessons, now = now))
}

/**
 * One member's schedule: date, time and repeat on the left; summary, calendar and the submit button on the right (web: ScheduleForm).
 * [series] edits the member's existing weekly schedule from the next lesson on, or deletes it (classroom.schedule-edit).
 */
@Composable
fun ScheduleFormScreen(student: User, state: AppUiState, controller: AppState, viewport: Dp, onBack: () -> Unit, series: MemberSchedule? = null) {
    val phone = viewport <= LayoutToken.RootNavigationMobile
    val now = rememberNow()
    val today = koreaDate(now)
    var plan by remember {
        mutableStateOf(series?.let { SchedulePlan(LocalDate.parse(it.from), it.time, repeat = true, weekdays = it.weekdays.toSet(), until = LocalDate.parse(it.until)) } ?: defaultPlan(now))
    }
    var removing by remember { mutableStateOf(false) }
    // The schedule's own upcoming lessons are not conflicts: they are the ones being moved.
    val lessons = remember(state.lessons, series) { if (series == null) state.lessons else state.lessons.filterNot { it.seriesId == series.seriesId && it.status == "SCHEDULED" } }
    // Months away from the start date's month in the calendar.
    var month by remember { mutableIntStateOf(0) }
    var skip by remember { mutableStateOf(false) }
    var picker by remember { mutableStateOf<PlanPicker?>(null) }
    var allScheduleOpen by remember { mutableStateOf(false) }
    fun update(next: SchedulePlan) {
        plan = next
        skip = false
        controller.dismissError()
    }
    fun chooseDate(date: LocalDate) {
        // Until repeat is turned on, the repeat weekday follows the chosen start date.
        update(plan.copy(date = date, weekdays = if (plan.repeat) plan.weekdays else setOf(date.dayOfWeek.isoDayNumber)))
        month = 0
    }
    val view = remember(plan, lessons, now) { planView(plan, lessons, now) }
    val problem = view.problem
    val conflicts = view.conflicts
    // With overlaps skipped, the summary counts only the lessons that will be made.
    val kept = if (skip) view.dates.filter { it !in view.conflictDates } else view.dates
    val blocked = problem != null || (conflicts.isNotEmpty() && !(skip && !view.allConflict))
    val saving = state.busy
    val submitLabel = when {
        saving -> DesignContent.ScheduleSubmitting
        problem == PlanProblem.Past -> DesignContent.ScheduleProblemPast
        problem == PlanProblem.Weekdays -> DesignContent.ScheduleProblemWeekdays
        problem == PlanProblem.Until -> DesignContent.ScheduleProblemUntil
        problem == PlanProblem.Empty -> DesignContent.ScheduleProblemEmpty
        problem == PlanProblem.Limit -> DesignContent.ScheduleProblemLimit
        conflicts.isNotEmpty() && !skip -> if (plan.repeat) DesignContent.ScheduleSubmitResolve else DesignContent.ScheduleSubmitConflict
        series != null -> DesignContent.ScheduleEditSubmit.fill("count" to kept.size)
        plan.repeat -> DesignContent.ScheduleSubmitCount.fill("count" to kept.size)
        else -> DesignContent.ScheduleSubmit
    }
    val until = planUntil(plan)
    val timeRange = "${plan.time} ~ ${endTimeOf(plan.time)}"
    val currentStudent = remember(state.students, student) { state.students.find { it.id == student.id } ?: student }
    val subjectGroups = remember(currentStudent.subjects) { groupSubjectsByKind(currentStudent.subjects) }
    val hasSubjects = subjectGroups.paper.isNotEmpty() || subjectGroups.digital.isNotEmpty()
    val plannedSlots = remember(kept, plan.time) {
        val startMinutes = minutesOfTime(plan.time)
        kept.map { PlannedScheduleSlot(it, plan.time, startMinutes, startMinutes + LessonMinutes) }
    }
    SchedulePage(if (series != null) DesignContent.ScheduleEditTitle.fill("name" to currentStudent.name) else DesignContent.ScheduleFormTitle, viewport, onBack,
        chip = DesignContent.ScheduleEditHint.takeIf { series != null },
        trailing = { AllScheduleButton(phone) { allScheduleOpen = true } }, settings = {
        PlanCard(phone, padding = if (phone) PaddingValues(14.dp) else PaddingValues(horizontal = 20.dp, vertical = 16.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (phone) 10.dp else 14.dp)) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(currentStudent.name, style = designText(if (phone) 19.sp else 21.sp, DesignWeight.Bold), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (hasSubjects) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (subjectGroups.paper.isNotEmpty()) {
                                MemberSubjectRow("${DesignContent.SubjectKindPaper} :", Palette.SubjectPaperLabel, subjectGroups.paper.joinToString(", "), phone)
                            }
                            if (subjectGroups.digital.isNotEmpty()) {
                                MemberSubjectRow("${DesignContent.SubjectKindDigital} :", Palette.SubjectDigitalLabel, subjectGroups.digital.joinToString(", "), phone)
                            }
                        }
                    }
                }
                if (series == null) Box(Modifier.height(38.dp).clip(RoundedCornerShape(Corner.R12)).background(Canvas).clickable(role = Role.Button, onClick = onBack).padding(horizontal = 14.dp),
                    contentAlignment = Alignment.Center) {
                    Text(DesignContent.ScheduleChangeMember, style = designText(14.sp, DesignWeight.Bold), color = Palette.MutedAlt, maxLines = 1, softWrap = false)
                }
            }
        }
        PlanCard(phone) {
            PlanHeading(DesignContent.ScheduleSettings, phone)
            val dateField: @Composable (Modifier) -> Unit = { modifier ->
                Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    FieldLabel(DesignContent.ScheduleStartDate)
                    PickerField(dateLabel(plan.date), "calendar", DesignContent.ScheduleStartDate, { picker = PlanPicker.Date }, Modifier.fillMaxWidth())
                }
            }
            val timeField: @Composable (Modifier) -> Unit = { modifier ->
                Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    FieldLabel(DesignContent.ScheduleStartTime,
                        "${DesignContent.ScheduleMinutes.fill("minutes" to LessonMinutes)} · ${DesignContent.ScheduleEndsAt.fill("time" to endTimeOf(plan.time))}")
                    PickerField(plan.time, "clock", DesignContent.ScheduleStartTime, { picker = PlanPicker.Time }, Modifier.fillMaxWidth(),
                        invalid = conflicts.isNotEmpty() || problem == PlanProblem.Past)
                }
            }
            if (phone) Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { dateField(Modifier.fillMaxWidth()); timeField(Modifier.fillMaxWidth()) }
            else Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(10.dp)) { dateField(Modifier.weight(1f)); timeField(Modifier.weight(1f)) }
            if (conflicts.isNotEmpty() && !plan.repeat) Column {
                ConflictLine(DesignContent.ScheduleConflictOnce.fill("date" to dateLabel(plan.date), "time" to plan.time, "name" to lessonPeople(conflicts.first().lesson)))
                FreeTimes(DesignContent.ScheduleFreeTimes, view.free) { update(plan.copy(time = it)) }
            }
            if (conflicts.isNotEmpty() && plan.repeat) ConflictBox(plan, view, skip, { skip = it }) { update(plan.copy(time = it)) }
            RepeatRow(plan.repeat, enabled = series == null) { update(plan.copy(repeat = it)) }
            if (plan.repeat) {
                FieldLabel(DesignContent.ScheduleWeekdays, DesignContent.ScheduleWeekdaysHint)
                WeekdayRow(plan.weekdays, phone) { update(plan.copy(weekdays = it)) }
                FieldLabel(DesignContent.SchedulePeriod)
                Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val option = Modifier.heightIn(min = 56.dp)
                    val padding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                    val label = designText(17.sp, DesignWeight.Bold)
                    RadioOptionRow(plan.until == null, { update(plan.copy(until = null)) }, option, padding = padding, gap = 10.dp) {
                        NumberStepper(plan.weeks, 1..12, { update(plan.copy(weeks = it, until = null)) }, DesignContent.ScheduleWeeksLess, DesignContent.ScheduleWeeksMore)
                        Text(DesignContent.SchedulePeriodWeeks, style = label, color = Ink, maxLines = 1, softWrap = false)
                        if (plan.until == null) Text("~ ${compactDate(until)}", Modifier.weight(1f), style = designText(13.5.sp, DesignWeight.Bold), color = Brand,
                            textAlign = TextAlign.End, maxLines = 1, softWrap = false)
                    }
                    RadioOptionRow(plan.until != null, { if (plan.until == null) update(plan.copy(until = until)) }, option, padding = padding, gap = 10.dp) {
                        Text(DesignContent.SchedulePeriodUntil, style = label, color = Ink, maxLines = 1, softWrap = false)
                        plan.until?.let {
                            PickerField(dateLabel(it), "calendar", DesignContent.SchedulePeriodUntil, { picker = PlanPicker.Until }, Modifier.weight(1f),
                                invalid = problem == PlanProblem.Until, height = 42.dp)
                        }
                    }
                }
            }
        }
    }, summary = {
        SummaryBox(DesignContent.ScheduleSummary, phone) {
            if (plan.repeat) {
                val weekdayNames = ScheduleWeekdays.filterIndexed { index, _ -> index + 1 in plan.weekdays }.joinToString("·")
                SummaryRow(DesignContent.ScheduleSummaryPeriod, "${compactDate(plan.date)} ~ ${compactDate(until)}${if (plan.until == null) " · ${plan.weeks}주" else ""}", phone)
                SummaryRow(DesignContent.ScheduleSummaryWeekdays,
                    if (weekdayNames.isEmpty()) "—" else "${DesignContent.ScheduleSummaryEvery.fill("days" to weekdayNames)} · $timeRange", phone)
                SummaryRow(DesignContent.ScheduleSummaryCount, DesignContent.ScheduleSummaryCountValue.fill("count" to kept.size), phone, count = true)
                SummaryRow(DesignContent.ScheduleSummaryRange, if (kept.isEmpty()) "—" else "${compactDate(kept.first())} ~ ${compactDate(kept.last())}", phone)
            } else {
                SummaryRow(DesignContent.ScheduleSummaryDate, dateLabel(plan.date), phone)
                SummaryRow(DesignContent.ScheduleSummaryTime, timeRange, phone, struck = conflicts.isNotEmpty())
                SummaryRow(DesignContent.ScheduleSummaryRepeat, DesignContent.ScheduleSummaryOnce, phone)
            }
        }
        PlanCalendar(plan, view.dates, view.conflictDates, month, today, { month = it }, ::chooseDate)
        SummaryActions(viewport > LayoutToken.HomeWide) {
            state.error?.let { ErrorCard(it) }
            if (series != null) {
                val shape = RoundedCornerShape(Corner.R18)
                Box(Modifier.fillMaxWidth().heightIn(min = if (phone) 56.dp else 62.dp).clip(shape).background(Palette.White).border(1.6.dp, Palette.Danger, shape)
                    .clickable(enabled = !saving, role = Role.Button) { removing = true }.padding(horizontal = 20.dp), contentAlignment = Alignment.Center) {
                    Text(DesignContent.ScheduleDelete, style = designText(17.sp, DesignWeight.Bold), color = Palette.Danger)
                }
            }
            SubmitButton(submitLabel, !blocked && !saving, phone) {
                val input = scheduleInput(plan, student.id, skip)
                if (series != null) controller.replaceSchedule(input) else controller.createSchedule(input)
            }
        }
    })
    if (removing && series != null) CancelLessonDialog(onConfirm = { removing = false; controller.cancelSchedule() }, onDismiss = { removing = false },
        title = DesignContent.ScheduleDeleteTitle, body = DesignContent.ScheduleDeleteCopy.fill("count" to series.count), confirmText = DesignContent.ScheduleDelete, dismissText = "취소")
    when (picker) {
        PlanPicker.Date -> DatePickDialog(plan.date, min = null, ::chooseDate) { picker = null }
        PlanPicker.Time -> TimePickDialog(plan.time, { update(plan.copy(time = it)) }) { picker = null }
        PlanPicker.Until -> DatePickDialog(until, plan.date, { update(plan.copy(until = it)) }) { picker = null }
        null -> Unit
    }
    if (allScheduleOpen) AllScheduleDialog(plan.date, lessons, plannedSlots, phone = phone, editing = false) { allScheduleOpen = false }
}

/** Web .all-schedule-button: opens the teacher's weekly timetable modal from the schedule header. */
@Composable
private fun AllScheduleButton(phone: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(if (phone) Corner.R10 else Corner.R14)
    Row(
        Modifier.height(if (phone) 36.dp else 44.dp).clip(shape).background(Palette.Surface)
            .border(1.5.dp, Palette.PrimaryOnDark, shape).clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = if (phone) 10.dp else 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(if (phone) 4.dp else 6.dp),
    ) {
        DesignIcon("calendar", Modifier.size(if (phone) 15.dp else 18.dp), Brand)
        Text(
            DesignContent.ScheduleAllButton,
            style = designText(if (phone) 13.sp else 16.sp, DesignWeight.Bold),
            color = Brand,
            maxLines = 1,
            softWrap = false,
        )
    }
}

private fun Modifier.dashedBorder(color: Color, strokeWidth: Dp, cornerRadius: Dp): Modifier = drawBehind {
    val strokePx = strokeWidth.toPx()
    val half = strokePx / 2f
    val radius = cornerRadius.toPx()
    drawRoundRect(
        color = color,
        topLeft = Offset(half, half),
        size = Size(size.width - strokePx, size.height - strokePx),
        cornerRadius = CornerRadius(radius, radius),
        style = Stroke(width = strokePx, pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 6f), 0f)),
    )
}

private data class BookedWeekEvent(
    val id: String,
    val time: String,
    val label: String,
    val trial: Boolean,
    val occupies: Boolean,
    val startMinutes: Int,
    val endMinutes: Int,
    val overlapsDraft: Boolean,
)

private data class DraftWeekEvent(
    val slot: PlannedScheduleSlot,
    val conflict: Boolean,
)

private data class WeekDayColumn(
    val date: LocalDate,
    val weekend: Boolean,
    val booked: List<BookedWeekEvent>,
    val drafts: List<DraftWeekEvent>,
)

/** Web AllScheduleModal: weekly timetable popup showing booked lessons and dashed planned slots. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AllScheduleDialog(
    anchorDate: LocalDate,
    lessons: List<Lesson>,
    planned: List<PlannedScheduleSlot>,
    phone: Boolean,
    editing: Boolean,
    onClose: () -> Unit,
) {
    var weekOffset by remember(anchorDate) { mutableIntStateOf(0) }
    val days = remember(anchorDate, weekOffset) { weekDates(anchorDate.plus(weekOffset * 7, DateTimeUnit.DAY)) }
    val columns = remember(days, lessons, planned) {
        days.mapIndexed { index, day ->
            val rawBooked = lessonsOn(lessons, day).map { item ->
                val time = clock24(item.startsAt)
                val startMin = minutesOfTime(time)
                val endMin = startMin + lessonDurationMinutes(item)
                BookedWeekEvent(
                    id = item.id,
                    time = time,
                    label = lessonPeople(item),
                    trial = item.trial == true,
                    occupies = item.canJoin,
                    startMinutes = startMin,
                    endMinutes = endMin,
                    overlapsDraft = false,
                )
            }
            val dayDrafts = planned.filter { it.date == day }
            val booked = rawBooked.map { item ->
                item.copy(overlapsDraft = item.occupies && dayDrafts.any { slot -> minuteRangesOverlap(slot.startMinutes, slot.endMinutes, item.startMinutes, item.endMinutes) })
            }
            val drafts = dayDrafts.map { slot ->
                DraftWeekEvent(slot, rawBooked.any { item -> item.occupies && minuteRangesOverlap(slot.startMinutes, slot.endMinutes, item.startMinutes, item.endMinutes) })
            }
            WeekDayColumn(day, index > 4, booked, drafts)
        }
    }
    val (startHour, endHour) = remember(columns) {
        weekScheduleHourRange(columns.flatMap { col -> col.booked.map { it.startMinutes to it.endMinutes } + col.drafts.map { it.slot.startMinutes to it.slot.endMinutes } })
    }
    val hours = remember(startHour, endHour) { (startHour until endHour).toList() }
    val rowHeight = 54.dp
    val gridHeight = rowHeight * hours.size
    val plannedLegend = if (editing) DesignContent.ScheduleAllChanged else DesignContent.ScheduleAllPlanned
    val plannedLabel = if (editing) DesignContent.ScheduleAllChanged else DesignContent.ScheduleAllNewLesson
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        val dialogShape = RoundedCornerShape(if (phone) Corner.R20 else Corner.R24)
        Surface(
            Modifier.padding(16.dp).widthIn(max = 920.dp).fillMaxWidth().heightIn(max = 680.dp),
            shape = dialogShape,
            color = Palette.Surface,
            shadowElevation = 16.dp,
        ) {
            Column(Modifier.padding(if (phone) 16.dp else 22.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                FlowRow(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    itemVerticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(DesignContent.ScheduleAllTitle, Modifier.semantics { heading() }, style = designText(if (phone) 18.sp else 21.sp, DesignWeight.Bold), color = Ink)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        WeekNavButton("back", DesignContent.ScheduleAllPrevWeek) { weekOffset -= 1 }
                        Text(weekRangeLabel(days), style = designText(16.sp, DesignWeight.Bold), color = Ink, maxLines = 1, softWrap = false)
                        WeekNavButton("chevron", DesignContent.ScheduleAllNextWeek) { weekOffset += 1 }
                    }
                    if (!phone) Spacer(Modifier.weight(1f))
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Box(Modifier.size(14.dp).background(Palette.HeroSubtle, RoundedCornerShape(Corner.R4)))
                            Text(DesignContent.ScheduleAllBooked, style = designText(13.sp, DesignWeight.Bold), color = Palette.MutedAlt)
                        }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Box(Modifier.size(14.dp).background(Palette.Surface, RoundedCornerShape(Corner.R4)).dashedBorder(Brand, 1.8.dp, Corner.R4))
                            Text(plannedLegend, style = designText(13.sp, DesignWeight.Bold), color = Palette.MutedAlt)
                        }
                    }
                    Box(
                        Modifier.size(34.dp).clip(CircleShape).background(Canvas).clickable(role = Role.Button, onClick = onClose),
                        contentAlignment = Alignment.Center,
                    ) {
                        DesignIcon("close", Modifier.size(18.dp), Palette.MutedAlt, "닫기")
                    }
                }
                val scrollModifier = Modifier.weight(1f, fill = false).fillMaxWidth().verticalScroll(rememberScrollState())
                Box(if (phone) scrollModifier.horizontalScroll(rememberScrollState()) else scrollModifier) {
                    Row(
                        if (phone) Modifier.width(620.dp) else Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Column(Modifier.width(50.dp)) {
                            Spacer(Modifier.height(30.dp))
                            hours.forEach { hour ->
                                Box(Modifier.height(rowHeight).fillMaxWidth().padding(end = 4.dp), contentAlignment = Alignment.TopEnd) {
                                    Text(
                                        "${hour.toString().padStart(2, '0')}:00",
                                        style = designText(12.sp, DesignWeight.Bold),
                                        color = Palette.MutedAlt,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                            }
                        }
                        columns.forEach { col ->
                            Column(Modifier.weight(1f)) {
                                Box(Modifier.height(30.dp).fillMaxWidth(), contentAlignment = Alignment.Center) {
                                    Text(
                                        buildAnnotatedString {
                                            withStyle(SpanStyle(color = if (col.weekend) Palette.DangerText else Ink)) { append(weekdayLabel(col.date)) }
                                            append(" ")
                                            withStyle(SpanStyle(color = if (col.weekend) Palette.DangerText else Palette.MutedAlt, fontSize = 13.sp)) { append(col.date.day.toString()) }
                                        },
                                        style = designText(14.sp, DesignWeight.Bold),
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                                BoxWithConstraints(
                                    Modifier.fillMaxWidth().height(gridHeight).clip(RoundedCornerShape(Corner.R10)).background(Canvas),
                                ) {
                                    val colWidth = maxWidth
                                    Column(Modifier.fillMaxSize()) {
                                        hours.forEachIndexed { index, _ ->
                                            Box(Modifier.fillMaxWidth().height(rowHeight)) {
                                                if (index > 0) HorizontalDivider(color = Palette.Line, thickness = 1.dp)
                                            }
                                        }
                                    }
                                    fun topDp(minutes: Int): Dp = rowHeight * ((minutes - startHour * 60) / 60f)
                                    fun heightDp(startMin: Int, endMin: Int): Dp {
                                        val clampedEnd = minOf(endMin, endHour * 60)
                                        val raw = rowHeight * ((clampedEnd - startMin) / 60f)
                                        return if (raw < 36.dp) 36.dp else raw
                                    }
                                    val halfWidth = (colWidth - 10.dp) / 2
                                    val fullWidth = colWidth - 6.dp
                                    col.booked.forEach { item ->
                                        val blockWidth = if (item.overlapsDraft) halfWidth else fullWidth
                                        val bg = if (item.trial) Palette.WarningSurface else Palette.HeroSubtle
                                        val timeColor = if (item.trial) Palette.SubjectPendingText else Brand
                                        val textColor = if (item.trial) Palette.WarningText else Palette.TextSecondary
                                        Column(
                                            Modifier.offset(x = 3.dp, y = topDp(item.startMinutes))
                                                .width(blockWidth).height(heightDp(item.startMinutes, item.endMinutes))
                                                .clip(RoundedCornerShape(Corner.R8)).background(bg)
                                                .padding(horizontal = 6.dp, vertical = 3.dp),
                                            verticalArrangement = Arrangement.Center,
                                        ) {
                                            Text(item.time, style = designText(11.sp, DesignWeight.Bold, 13.sp), color = timeColor, maxLines = 1, softWrap = false)
                                            Text(item.label, style = designText(12.sp, DesignWeight.Bold, 15.sp), color = textColor, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                    }
                                    col.drafts.forEach { draft ->
                                        val slot = draft.slot
                                        val xOffset = if (draft.conflict) colWidth / 2 + 2.dp else 3.dp
                                        val blockWidth = if (draft.conflict) halfWidth else fullWidth
                                        val borderColor = if (draft.conflict) Palette.DangerText else Brand
                                        val bg = if (draft.conflict) Palette.DangerSurface else Palette.Surface.copy(alpha = 0.88f)
                                        val timeColor = if (draft.conflict) Palette.DangerText else Brand
                                        val textColor = if (draft.conflict) Palette.ErrorInk else Brand
                                        Column(
                                            Modifier.offset(x = xOffset, y = topDp(slot.startMinutes))
                                                .width(blockWidth).height(heightDp(slot.startMinutes, slot.endMinutes))
                                                .clip(RoundedCornerShape(Corner.R8)).background(bg)
                                                .dashedBorder(borderColor, 2.dp, Corner.R8)
                                                .padding(horizontal = 6.dp, vertical = 3.dp),
                                            verticalArrangement = Arrangement.Center,
                                        ) {
                                            Text(slot.time, style = designText(11.sp, DesignWeight.Bold, 13.sp), color = timeColor, maxLines = 1, softWrap = false)
                                            Text(
                                                if (draft.conflict) DesignContent.ScheduleAllConflict else plannedLabel,
                                                style = designText(12.sp, DesignWeight.Bold, 15.sp),
                                                color = textColor,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WeekNavButton(icon: String, label: String, onClick: () -> Unit) {
    val shape = RoundedCornerShape(Corner.R8)
    Box(
        Modifier.size(30.dp).clip(shape).background(Palette.Surface).border(1.5.dp, Palette.Line, shape)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        DesignIcon(icon, Modifier.size(16.dp), Palette.TextSecondary, label)
    }
}

/** Web .plan-member-subject-row: subject kind label (지면 / 디지털) beside comma-separated enrolled subject names. */
@Composable
private fun MemberSubjectRow(label: String, labelColor: Color, names: String, phone: Boolean) {
    val labelSize = if (phone) 13.sp else 14.sp
    val namesSize = if (phone) 14.sp else 15.sp
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, Modifier.widthIn(min = if (phone) 50.dp else 56.dp).alignByBaseline(),
            style = designText(labelSize, DesignWeight.Bold, labelSize * 1.4f), color = labelColor, maxLines = 1, softWrap = false)
        Text(names, Modifier.weight(1f).alignByBaseline(), style = designText(namesSize, DesignWeight.Bold, namesSize * 1.4f), color = Ink)
    }
}

/** Web .conflict-box: which repeat dates overlap, free times for every date, and the choice to leave the overlapping dates out. */
@Composable
private fun ConflictBox(plan: SchedulePlan, view: PlanView, skip: Boolean, onSkip: (Boolean) -> Unit, onTime: (String) -> Unit) {
    val conflicts = view.conflicts
    val shape = RoundedCornerShape(Corner.R14)
    Column(Modifier.fillMaxWidth().background(Palette.DangerSurface, shape).border(1.5.dp, lerp(Palette.White, Palette.Danger, .45f), shape).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)) {
        ConflictLine(DesignContent.ScheduleConflictMany.fill("count" to conflicts.size), 16)
        Text(conflicts.take(4).joinToString(" · ") { "${compactDate(it.slot.date)} ${plan.time} ${lessonPeople(it.lesson)}" } +
            (if (conflicts.size > 4) " 외 ${conflicts.size - 4}회" else "") + " — ${DesignContent.ScheduleConflictRule}",
            style = designText(13.5.sp, DesignWeight.Bold), color = Palette.TextSecondary)
        FreeTimes(DesignContent.ScheduleFreeTimes, view.free, onTime)
        if (!view.allConflict) Row(Modifier.padding(top = 4.dp).clip(RoundedCornerShape(Corner.R10)).background(Palette.Surface)
            .toggleable(value = skip, role = Role.Checkbox, onValueChange = onSkip).padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val box = RoundedCornerShape(Corner.R4)
            Box(Modifier.size(18.dp).background(if (skip) Brand else Palette.White, box).border(1.5.dp, if (skip) Brand else Palette.LineInput, box), contentAlignment = Alignment.Center) {
                if (skip) DesignIcon("check", Modifier.size(14.dp), Palette.White)
            }
            Text(DesignContent.ScheduleSkipConflicts.fill("count" to conflicts.size), style = designText(14.sp, DesignWeight.Bold), color = Ink)
        }
    }
}

/** Web .repeat-row: once by default; the switch opens the weekday and period choices. */
@Composable
private fun RepeatRow(repeat: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) {
    val shape = RoundedCornerShape(Corner.R16)
    Row(Modifier.padding(top = 6.dp, bottom = 2.dp).fillMaxWidth().background(if (repeat) SelectedTint else Palette.Surface, shape)
        .border(1.5.dp, if (repeat) Palette.PrimaryOnDark else Palette.Line, shape).padding(horizontal = 18.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                DesignIcon("redo", Modifier.size(18.dp), Ink)
                Text(DesignContent.ScheduleRepeat, style = designText(18.sp, DesignWeight.Bold), color = Ink)
            }
            Text(if (repeat) DesignContent.ScheduleRepeatOn else DesignContent.ScheduleRepeatOff, style = designText(14.sp, DesignWeight.Bold), color = Palette.MutedAlt)
        }
        DesignToggle(repeat, onChange, DesignContent.ScheduleRepeat, enabled = enabled)
    }
}

/** Web .weekday-row: Monday to Sunday, several can be on. */
@Composable
private fun WeekdayRow(weekdays: Set<Int>, phone: Boolean, onChange: (Set<Int>) -> Unit) {
    val shape = RoundedCornerShape(Corner.R12)
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        ScheduleWeekdays.forEachIndexed { index, label ->
            val day = index + 1
            val on = day in weekdays
            Box(Modifier.weight(1f).height(44.dp).clip(shape).background(if (on) Brand else Palette.Surface).border(1.5.dp, if (on) Brand else Palette.Line, shape)
                .toggleable(value = on, role = Role.Checkbox, onValueChange = { onChange(if (on) weekdays - day else weekdays + day) })
                .clearAndSetSemantics { contentDescription = "${label}요일" }, contentAlignment = Alignment.Center) {
                Text(label, style = designText(if (phone) 15.sp else 17.sp, DesignWeight.Bold), color = if (on) Palette.White else if (day > 5) Palette.Danger else Ink)
            }
        }
    }
}

/** Month calendar of the plan: lesson days, days that overlap another lesson, and the repeat range. A day becomes the start date on press. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PlanCalendar(plan: SchedulePlan, dates: List<LocalDate>, conflicts: Set<LocalDate>, month: Int, today: LocalDate, onMonth: (Int) -> Unit, onPick: (LocalDate) -> Unit) {
    val grid = monthGrid(plan.date, month)
    val lessonDays = remember(dates) { dates.toSet() }
    val inMonth = dates.count { it.year == grid.year && it.month.number == grid.month }
    val until = if (plan.repeat) planUntil(plan) else plan.date
    val shape = RoundedCornerShape(Corner.R16)
    val dayShape = RoundedCornerShape(Corner.R9)
    Column(Modifier.fillMaxWidth().background(Palette.Surface, shape).border(1.5.dp, Palette.Line, shape).padding(horizontal = 12.dp, vertical = 10.dp)) {
        Row(Modifier.fillMaxWidth().padding(bottom = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            MonthButton("back", DesignContent.MonthPrev) { onMonth(month - 1) }
            Text(buildAnnotatedString {
                append("${grid.year}년 ${grid.month}월 ")
                withStyle(SpanStyle(color = Brand)) { append(DesignContent.ScheduleCalendarCount.fill("count" to inMonth)) }
            }, style = designText(17.sp, DesignWeight.Bold), color = Ink)
            MonthButton("chevron", DesignContent.MonthNext) { onMonth(month + 1) }
        }
        Row(Modifier.padding(top = 3.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            ScheduleWeekdays.forEachIndexed { column, label ->
                Text(label, Modifier.weight(1f).clearAndSetSemantics { }, style = designText(12.5.sp, DesignWeight.Bold), color = if (column > 4) Palette.Danger else Palette.MutedAlt,
                    textAlign = TextAlign.Center)
            }
        }
        grid.weeks.forEach { week ->
            Row(Modifier.padding(top = 3.dp), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                week.forEachIndexed { column, date ->
                    if (date == null) Spacer(Modifier.weight(1f)) else {
                        val conflict = date in conflicts
                        val lesson = date in lessonDays
                        val start = date == plan.date
                        val description = dateLabel(date) + if (conflict) " ${DesignContent.ScheduleLegendConflict}" else if (lesson) " ${DesignContent.ScheduleLegendLesson}" else ""
                        Column(Modifier.weight(1f).height(38.dp).clip(dayShape)
                            .background(when { conflict -> Palette.Pending; lesson -> Brand; plan.repeat && date >= plan.date && date <= until -> lerp(Palette.White, Brand, .06f); else -> Color.Transparent })
                            .then(if (start) Modifier.border(2.dp, Ink, dayShape) else Modifier)
                            .selectable(selected = start, role = Role.Button, onClick = { onPick(date) })
                            .clearAndSetSemantics { contentDescription = description },
                            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                            val color = if (conflict || lesson) Palette.White else if (column > 4) Palette.Danger else Palette.TextSecondary
                            Text(date.day.toString(), style = designText(15.sp, DesignWeight.Bold, 15.sp * 1.05f), color = color)
                            if (conflict || lesson) Text(if (conflict) DesignContent.ScheduleConflictMark else plan.time, Modifier.alpha(.9f),
                                style = designText(9.5.sp, DesignWeight.Bold, 9.5.sp * 1.05f), color = color, maxLines = 1, softWrap = false)
                        }
                    }
                }
            }
        }
        FlowRow(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            LegendMark(Brand, DesignContent.ScheduleLegendLesson)
            if (conflicts.isNotEmpty()) LegendMark(Palette.Pending, DesignContent.ScheduleLegendConflict)
            if (plan.repeat) LegendMark(Palette.Selection, DesignContent.ScheduleLegendRange)
            LegendMark(null, DesignContent.ScheduleCalendarHint)
        }
    }
}

@Composable
private fun MonthButton(icon: String, label: String, onClick: () -> Unit) {
    Box(Modifier.size(32.dp).clip(RoundedCornerShape(Corner.R9)).background(Canvas).clickable(role = Role.Button, onClick = onClick), contentAlignment = Alignment.Center) {
        DesignIcon(icon, Modifier.size(16.dp), Brand, label)
    }
}

@Composable
private fun LegendMark(color: Color?, text: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        if (color != null) Box(Modifier.size(10.dp).background(color, RoundedCornerShape(3.dp)))
        Text(text, style = designText(12.5.sp, DesignWeight.Bold), color = Palette.MutedAlt)
    }
}

/**
 * One scheduled lesson: a new date or start time, which lessons of a repeat schedule move, and the cancel action (web: LessonChange).
 * The caller shows this only for the owner's scheduled lesson and keys it by the lesson.
 */
@Composable
fun LessonChangeScreen(lesson: Lesson, state: AppUiState, controller: AppState, viewport: Dp, onBack: () -> Unit) {
    val lessonStart = remember(lesson.startsAt) { runCatching { Instant.parse(lesson.startsAt) }.getOrNull() }
        ?: return ScheduleUnavailableScreen(DesignContent.ChangeUnavailable, inset = true)
    val phone = viewport <= LayoutToken.RootNavigationMobile
    val now = rememberNow()
    val today = koreaDate(now)
    val lessons = state.lessons
    val lessonDate = koreaDate(lessonStart)
    val startTime = clock24(lesson.startsAt)
    var date by remember { mutableStateOf(lessonDate) }
    var time by remember { mutableStateOf(startTime) }
    var scope by remember { mutableStateOf(ScopeOne) }
    var cancelOpen by remember { mutableStateOf(false) }
    var picker by remember { mutableStateOf<PlanPicker?>(null) }
    var allScheduleOpen by remember { mutableStateOf(false) }
    val length: Duration? = remember(lesson.endsAt, lessonStart) { lesson.endsAt?.let { runCatching { Instant.parse(it) - lessonStart }.getOrNull() } }
    val start = instantOf(date, time)
    val delta = start - lessonStart
    // This lesson and the later scheduled lessons of the same repeat schedule.
    val following = remember(lesson, lessons) {
        if (lesson.seriesId == null) emptyList()
        else lessons.filter { it.seriesId == lesson.seriesId && it.status == "SCHEDULED" && it.startsAt >= lesson.startsAt }.sortedBy { it.startsAt }
    }
    val sameDate = date == lessonDate
    val moving = if (scope == ScopeFollowing && sameDate) following else listOf(lesson)
    val ignore = moving.map { it.id }
    // The first moved lesson that would overlap another lesson, with its new start and that lesson.
    val conflict = remember(moving, delta, lessons, length) {
        val span = length ?: LessonMinutes.minutes
        moving.firstNotNullOfOrNull { item ->
            val from = (runCatching { Instant.parse(item.startsAt) }.getOrNull() ?: return@firstNotNullOfOrNull null) + delta
            conflictOf(LessonSlot(koreaDate(from), from, from + span), lessons, ignore)?.let { from to it }
        }
    }
    val changed = delta != Duration.ZERO
    val free = remember(date, time, lessons, ignore, now) { freeTimes(listOf(date), time, lessons, ignoreIds = ignore, now = now) }
    fun range(from: String) = if (length == null) from else "$from ~ ${endTimeOf(from)}"
    val blocked = !changed || conflict != null
    val saving = state.busy
    val label = when {
        saving -> DesignContent.ChangeSubmitting
        !changed -> DesignContent.ChangeSubmitIdle
        conflict != null -> DesignContent.ChangeSubmitConflict
        else -> DesignContent.ChangeSubmit
    }
    fun chooseDate(next: LocalDate) {
        date = next
        // Lessons that follow can only move by time.
        if (next != lessonDate) scope = ScopeOne
        controller.dismissError()
    }
    fun chooseTime(next: String) { time = next; controller.dismissError() }
    val otherLessons = remember(lessons, ignore) { lessons.filterNot { it.id in ignore } }
    val plannedSlots = remember(moving, delta, time, length) {
        val startMin = minutesOfTime(time)
        val duration = length?.let { maxOf(1, (it.inWholeSeconds / 60.0).roundToInt()) } ?: LessonMinutes
        moving.mapNotNull { item ->
            val from = (runCatching { Instant.parse(item.startsAt) }.getOrNull() ?: return@mapNotNull null) + delta
            PlannedScheduleSlot(koreaDate(from), time, startMin, startMin + duration)
        }
    }
    SchedulePage(DesignContent.ChangeTitle, viewport, onBack, chip = "${lessonPeople(lesson)} · ${dateLabel(lessonDate)} $startTime",
        trailing = { AllScheduleButton(phone) { allScheduleOpen = true } }, settings = {
        PlanCard(phone) {
            PlanHeading(DesignContent.ChangeWhen, phone, step = 1)
            FieldLabel(DesignContent.ChangeDate, DesignContent.ChangeSameDate.takeIf { sameDate })
            PickerField(dateLabel(date), "calendar", DesignContent.ChangeDate, { picker = PlanPicker.Date }, Modifier.fillMaxWidth())
            FieldLabel(DesignContent.ChangeTime, length?.let { DesignContent.ScheduleMinutes.fill("minutes" to (it.inWholeSeconds / 60.0).roundToInt()) })
            PickerField(range(time), "clock", DesignContent.ChangeTime, { picker = PlanPicker.Time }, Modifier.fillMaxWidth(), invalid = conflict != null)
            conflict?.let { (from, hit) ->
                ConflictLine(DesignContent.ChangeConflict.fill("date" to dateLabel(koreaDate(from)), "time" to time, "name" to lessonPeople(hit)))
            }
            FreeTimes(DesignContent.ChangeFreeTimes, free, ::chooseTime)
        }
        if (following.size > 1) PlanCard(phone) {
            PlanHeading(DesignContent.ChangeScope, phone, step = 2)
            Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                ScopeOption(DesignContent.ChangeScopeOne, DesignContent.ChangeScopeOneHint.fill("date" to dateLabel(lessonDate)), scope == ScopeOne) { scope = ScopeOne }
                ScopeOption(DesignContent.ChangeScopeFollowing,
                    if (sameDate) DesignContent.ChangeScopeFollowingHint.fill("count" to following.size) else DesignContent.ChangeScopeFollowingDate,
                    scope == ScopeFollowing, enabled = sameDate) { scope = ScopeFollowing }
            }
        }
    }, summary = {
        SummaryBox(DesignContent.ChangePreview, phone) {
            val before: @Composable (Modifier) -> Unit = { CompareBox(DesignContent.ChangeBefore, dateLabel(lessonDate), range(startTime), false, it) }
            val after: @Composable (Modifier) -> Unit = { CompareBox(DesignContent.ChangeAfter, dateLabel(date), range(time), changed, it) }
            val arrow: @Composable (Modifier) -> Unit = { Text("→", it.clearAndSetSemantics { }, style = designText(20.sp, DesignWeight.Regular), color = Palette.MutedAlt) }
            // Phones stack the boxes with the arrow pointing down.
            if (phone) Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                before(Modifier.fillMaxWidth()); arrow(Modifier.rotate(90f)); after(Modifier.fillMaxWidth())
            } else Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                before(Modifier.weight(1f)); arrow(Modifier); after(Modifier.weight(1f))
            }
        }
        // Web keeps an empty spacer between the preview and the actions, which adds one more gap.
        SummaryActions(viewport > LayoutToken.HomeWide, Modifier.padding(top = 10.dp)) {
            state.error?.let { ErrorCard(it) }
            SubmitButton(label, !blocked && !saving, phone) { controller.reschedule(start.toString(), if (moving.size > 1) ScopeFollowing else ScopeOne) }
            Text(DesignContent.ChangeCancel, Modifier.align(Alignment.CenterHorizontally).clip(RoundedCornerShape(Corner.R8))
                .clickable(enabled = !saving, role = Role.Button) { cancelOpen = true }.padding(8.dp), style = designText(15.sp, DesignWeight.Bold), color = Palette.Danger)
        }
    })
    when (picker) {
        PlanPicker.Date -> DatePickDialog(date, min = null, ::chooseDate) { picker = null }
        PlanPicker.Time -> TimePickDialog(time, ::chooseTime) { picker = null }
        else -> Unit
    }
    if (cancelOpen) CancelLessonDialog(onConfirm = { cancelOpen = false; controller.cancel() }, onDismiss = { cancelOpen = false },
        title = DesignContent.ChangeCancelTitle, body = DesignContent.ChangeCancelBody, confirmText = DesignContent.ChangeCancelConfirm, dismissText = "취소")
    if (allScheduleOpen) AllScheduleDialog(date, otherLessons, plannedSlots, phone = phone, editing = true) { allScheduleOpen = false }
}

@Composable
private fun ScopeOption(title: String, hint: String, selected: Boolean, enabled: Boolean = true, onClick: () -> Unit) {
    RadioOptionRow(selected, onClick, enabled = enabled) {
        Column {
            Text(title, style = designText(16.sp, DesignWeight.Bold), color = Ink)
            Text(hint, style = designText(13.sp, DesignWeight.Bold), color = Palette.MutedAlt)
        }
    }
}

/** Web .change-compare box: the lesson's date and time now, or after the change (tinted once something changed). */
@Composable
private fun CompareBox(label: String, date: String, time: String, on: Boolean, modifier: Modifier) {
    val shape = RoundedCornerShape(Corner.R14)
    Column(modifier.background(if (on) Palette.Selection else Palette.Surface, shape).border(1.5.dp, if (on) Brand else Palette.Line, shape).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(label, style = designText(13.sp, DesignWeight.Bold), color = Palette.MutedAlt)
        Text(date, style = designText(17.sp, DesignWeight.Bold), color = if (on) Brand else Ink)
        Text(time, style = designText(17.sp, DesignWeight.Bold), color = if (on) Brand else Ink)
    }
}
