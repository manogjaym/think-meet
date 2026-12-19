package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.woongjin.thinkmeet.data.ClassNoteCapture
import com.woongjin.thinkmeet.data.ContractProtocol
import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.StudentAttendanceMonth
import com.woongjin.thinkmeet.data.StudentAttendanceRow
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent as Copy
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import kotlinx.coroutines.CancellationException
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.number
import kotlinx.datetime.plus
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlin.time.Clock
import kotlin.time.Instant

// Mockup phase 5: lesson records, one record in detail, members and their attendance (web: screens/Records.tsx, records.css).
// Everything except the attendance rows is read from the lesson list the app already holds. Phone layout at layout.rootNavigationMobile.

/** Tab of the member detail (회원 · 출결). */
enum class MemberTab { Records, Attendance, Homework }

private val CardShape = RoundedCornerShape(Radius.R18)
private fun nowMillis() = Clock.System.now().toEpochMilliseconds()
private fun millisOf(value: String): Long? = runCatching { Instant.parse(value).toEpochMilliseconds() }.getOrNull()
/** "12월 12일 (토)" */
private fun dayLabel(time: Long): String = dateLabel(LocalDate.parse(seoulDay(time)))
private fun shiftMonth(month: String, offset: Int): String = (LocalDate.parse("$month-01") + DatePeriod(months = offset)).toString().take(7)
private fun range(record: LessonRecord) = "${seoulClock(record.scheduledStart)} ~ ${seoulClock(record.scheduledEnd)}"
private fun minutesText(value: Int) = Copy.RecordsMinutes.fill("minutes" to value)
private fun countText(value: Int) = Copy.RecordsCount.fill("count" to value)

@Composable
private fun Txt(text: String, size: TextUnit = Type.Support, weight: FontWeight = DesignWeight.Regular, color: Color = Ink, modifier: Modifier = Modifier,
    maxLines: Int = Int.MAX_VALUE, align: TextAlign? = null, lineHeight: TextUnit = size * 1.5f) {
    androidx.compose.material3.Text(text, modifier, style = designText(size, weight, lineHeight), color = color, maxLines = maxLines, overflow = TextOverflow.Ellipsis, textAlign = align)
}

@Composable private fun phone() = LocalLessonWidth.current <= Layout.RootNavigationMobile

/** Web .rec-members-head: the page title with a short accent note at the end. */
@Composable
private fun PageHead(title: String, note: String) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Txt(title, Type.Title, DesignWeight.Bold, modifier = Modifier.weight(1f).semantics { heading() }, lineHeight = Type.Title * 1.3f)
        Txt(note, Type.Support, DesignWeight.SemiBold, Brand, Modifier.padding(bottom = 4.dp))
    }
}

/** Web .rec-back: the round back arrow of a detail head. */
@Composable
private fun BackArrow(label: String, onBack: () -> Unit) {
    Box(Modifier.size(40.dp).clip(CircleShape).clickable(role = Role.Button, onClick = onBack), contentAlignment = Alignment.Center) {
        DesignIcon("back", Modifier.size(22.dp), Ink, label)
    }
}

/** Web .rec-link: a tinted pill action, or a plain accent link when [plain]. */
@Composable
private fun LinkPill(text: String, icon: String? = null, plain: Boolean = false, onClick: () -> Unit) {
    Row(Modifier.heightIn(min = 40.dp).clip(CircleShape).background(if (plain) Color.Transparent else Palette.ControlActive)
        .clickable(role = Role.Button, onClick = onClick).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        if (icon != null) DesignIcon(icon, Modifier.size(15.dp), Brand)
        Txt(text, Type.Caption, DesignWeight.Bold, Brand, maxLines = 1)
    }
}

private class Stat(val label: String, val value: String, val color: Color, val hint: String? = null, val valueSize: TextUnit = Type.Title, val content: (@Composable () -> Unit)? = null)

/** Web .rec-summary: four (or three) cards in a row, two per row on phones with a third card across. */
@Composable
private fun SummaryCards(stats: List<Stat>) {
    val phone = phone()
    val card: @Composable (Stat, Modifier) -> Unit = { stat, modifier ->
        Column(modifier.background(Palette.White, CardShape).border(1.5.dp, Palette.Line, CardShape).padding(16.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Txt(stat.label, Type.Caption, DesignWeight.SemiBold, Muted)
            if (stat.content != null) stat.content.invoke() else Txt(stat.value, stat.valueSize, DesignWeight.Bold, stat.color, lineHeight = stat.valueSize * 1.3f)
            stat.hint?.let { Txt(it, Type.Caption, color = Muted) }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        stats.chunked(if (phone) 2 else stats.size).forEach { line ->
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) { line.forEach { card(it, Modifier.weight(1f).fillMaxHeight()) } }
        }
    }
}

/** Web .rec-month: previous and next month around the month name; the next month stops at this month when [untilNow]. */
@Composable
private fun MonthSwitch(month: String, untilNow: Boolean = true, onMonth: (String) -> Unit) {
    val canNext = !untilNow || month < seoulMonth(nowMillis())
    val button: @Composable (String, String, Boolean, Int) -> Unit = { icon, label, enabled, offset ->
        Box(Modifier.size(36.dp).alpha(if (enabled) 1f else .3f).clip(CircleShape).clickable(enabled = enabled, role = Role.Button) { onMonth(shiftMonth(month, offset)) },
            contentAlignment = Alignment.Center) { DesignIcon(icon, Modifier.size(18.dp), Ink, label) }
    }
    Row(Modifier.height(44.dp).background(Palette.White, CircleShape).border(1.5.dp, Palette.Line, CircleShape).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        button("back", Copy.AttendancePreviousMonth, true, -1)
        Txt("${month.take(4)}년 ${month.drop(5).toInt()}월", Type.Support, DesignWeight.Bold, modifier = Modifier.padding(horizontal = 8.dp), maxLines = 1)
        button("chevron", Copy.AttendanceNextMonth, canNext, 1)
    }
}

/** Web .rec-search. */
@Composable
private fun SearchField(value: String, placeholder: String, modifier: Modifier = Modifier, onChange: (String) -> Unit) {
    val shape = RoundedCornerShape(Radius.R12)
    BasicTextField(value, onChange, modifier.height(44.dp).background(Palette.White, shape).border(1.5.dp, Palette.Line, shape).semantics { contentDescription = placeholder },
        singleLine = true, textStyle = designText(Type.Support).copy(color = Ink), cursorBrush = SolidColor(Brand),
        decorationBox = { input ->
            Row(Modifier.fillMaxSize().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                DesignIcon("search", Modifier.size(17.dp), Muted)
                Box(Modifier.weight(1f)) { if (value.isEmpty()) Txt(placeholder, color = Muted, maxLines = 1); input() }
            }
        })
}

/** Web .rec-filters select: a pill that opens the choices; the first option is "all". */
@Composable
private fun FilterPill(label: String, options: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        Row(Modifier.height(44.dp).clip(CircleShape).background(Palette.White).border(1.5.dp, Palette.Line, CircleShape)
            .clickable(role = Role.DropdownList) { open = true }.semantics { contentDescription = label }.padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Txt(options.firstOrNull { it.first == selected }?.second ?: options.first().second, Type.Support, DesignWeight.SemiBold, maxLines = 1)
            DesignIcon("chevron", Modifier.size(14.dp).rotate(90f), Ink)
        }
        DropdownMenu(open, { open = false }, containerColor = Palette.White) {
            options.forEach { (key, title) -> DropdownMenuItem({ Txt(title, Type.Support, if (key == selected) DesignWeight.Bold else DesignWeight.Medium) }, { open = false; onSelect(key) }) }
        }
    }
}

/** Web .rec-table: the bordered list; rows draw their own dividers. */
@Composable
private fun TableCard(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().clip(CardShape).background(Palette.White).border(1.5.dp, Palette.Line, CardShape), content = content)
}

@Composable
private fun TableHead(vararg columns: Pair<String, Modifier>) {
    Row(Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        columns.forEach { (title, modifier) -> Txt(title, Type.Caption, DesignWeight.SemiBold, Muted, modifier, maxLines = 1) }
    }
}

/** A label before a value, used where the phone layout has no column heads (web: [data-label]). */
@Composable
private fun Labeled(label: String, value: String, modifier: Modifier = Modifier, color: Color = Ink) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
        Txt(label, Type.Caption, color = Muted, maxLines = 1)
        Txt(value, Type.Support, color = color, maxLines = 1)
    }
}

/** What happened in the member's column: entry → exit, or why there is none. */
@Composable
private fun Stay(record: LessonRecord, size: TextUnit = Type.Support) {
    val idle = when (record.state) {
        RecordState.Cancelled -> Copy.RecordsCancelled
        RecordState.NotHeld -> Copy.RecordsNotOpened
        RecordState.Absent -> Copy.RecordsAbsent
        RecordState.Held -> null
    }
    if (idle != null) return Txt(idle, Type.Support, color = Muted)
    val late = record.lateMinutes >= LateMinutes
    Column {
        Txt("${seoulClock(record.joinedAt ?: 0)} → ${seoulClock(record.leftAt ?: 0)}", size, DesignWeight.Bold, if (late) Palette.SubjectPendingText else Ink, lineHeight = size * 1.3f)
        if (late) Txt(Copy.RecordsLateBy.fill("minutes" to record.lateMinutes), Type.Caption, color = Palette.SubjectPendingText)
        if (record.rejoins > 0) Txt(Copy.RecordsRejoined.fill("count" to record.rejoins), Type.Caption, color = Muted)
    }
}

/** Name over the subjects of the sitting (web .rec-member). */
@Composable
private fun TitleWithSubjects(title: String, subjects: List<String>, modifier: Modifier = Modifier, color: Color = Ink) {
    Column(modifier) {
        Txt(title, Type.Support, DesignWeight.Bold, color, maxLines = 1)
        if (subjects.isNotEmpty()) Txt(subjects.joinToString(" · "), Type.Caption, color = Brand, maxLines = 1)
    }
}

// ---- Teacher: 수업 기록 (finished lessons) ----------------------------------------------------------------------------

/** The teacher's root screen 수업 기록. */
@Composable
internal fun TeacherRecordsScreen(state: AppUiState, user: User, onOpen: (Lesson) -> Unit) {
    PageColumn(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        PageHead(Copy.RecordsTitle, Copy.RecordsLead)
        TeacherRecordsList(state.lessons, user, onOpen)
    }
}

/** [studentId] limits the list to one member (the member detail's 수업 기록 tab) and hides the member filters. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColumnScope.TeacherRecordsList(lessons: List<Lesson>, user: User, onOpen: (Lesson) -> Unit, studentId: String? = null) {
    // Records only change when a lesson ends, so the clock of the first composition is enough for one screen visit.
    val now = remember { nowMillis() }
    val phone = phone()
    var month by remember { mutableStateOf(seoulMonth(now)) }
    var search by remember { mutableStateOf("") }
    var member by remember { mutableStateOf("") }
    var subject by remember { mutableStateOf("") }
    val all = remember(lessons, user.id, studentId) { teacherRecords(lessons, user.id, now).filter { studentId == null || it.student?.id == studentId } }
    val inMonth = all.filter { seoulMonth(it.scheduledStart) == month }
    val members = inMonth.mapNotNull { it.student }.distinctBy { it.id }
    val subjects = inMonth.flatMap { sittingSubjects(it.sitting) }.distinct()
    val shown = inMonth.filter { record ->
        (member.isEmpty() || record.student?.id == member) && (subject.isEmpty() || subject in sittingSubjects(record.sitting)) &&
            (search.isBlank() || record.student?.name?.contains(search.trim()) == true)
    }
    val summary = recordsSummary(inMonth)
    SummaryCards(listOf(
        Stat(Copy.RecordsEnded.fill("month" to month.drop(5).toInt()), countText(summary.ended), Brand),
        Stat(Copy.RecordsAverage, summary.averageMinutes?.let(::minutesText) ?: "–", Palette.Success, Copy.RecordsAverageHint),
        Stat(Copy.RecordsLate, countText(summary.late), Palette.SubjectPendingText, Copy.RecordsLateHint),
        Stat(Copy.RecordsNotHeld, countText(summary.notHeld), Muted, Copy.RecordsNotHeldHint),
    ))
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        if (studentId == null) SearchField(search, Copy.RecordsSearch, Modifier.widthIn(max = 320.dp).fillMaxWidth()) { search = it }
        MonthSwitch(month) { month = it; member = ""; subject = "" }
        if (studentId == null) FilterPill(Copy.RecordsColMember, listOf("" to Copy.RecordsAllMembers) + members.map { it.id to it.name }, member) { member = it }
        if (subjects.isNotEmpty()) FilterPill(Copy.LessonSubjectLabel, listOf("" to Copy.RecordsAllSubjects) + subjects.map { it to it }, subject) { subject = it }
    }
    if (shown.isEmpty()) return NotesEmpty("file", Copy.RecordsEmpty)
    val weights = floatArrayOf(1f, 1f, 1.6f)
    TableCard {
        if (!phone) TableHead(Copy.RecordsColTime to Modifier.weight(weights[0]), Copy.RecordsColMember to Modifier.weight(weights[1]), Copy.RecordsColStay to Modifier.weight(weights[2]),
            Copy.RecordsColMinutes to Modifier.width(80.dp), Copy.RecordsColTeacher to Modifier.width(90.dp), "" to Modifier.width(64.dp))
        shown.groupBy { seoulDay(it.scheduledStart) }.values.forEach { rows ->
            HorizontalDivider(color = Palette.Line)
            Row(Modifier.fillMaxWidth().background(Canvas).padding(horizontal = if (phone) 16.dp else 20.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Txt(dayLabel(rows.first().scheduledStart), Type.Caption, DesignWeight.Bold, Brand)
                Txt(countText(rows.size), Type.Caption, DesignWeight.Medium, Muted)
            }
            rows.forEach { record ->
                val idle = record.state == RecordState.Cancelled || record.state == RecordState.NotHeld
                val ink = if (idle) Muted else Ink
                val baseName = record.student?.name ?: "–"
                val name = if (record.sitting.lessons.firstOrNull()?.trial == true) "$baseName · ${Copy.TrialBadge}" else baseName
                val description = "${dayLabel(record.scheduledStart)} ${seoulClock(record.scheduledStart)} $name ${Copy.RecordsView}"
                val time: @Composable (Modifier) -> Unit = { modifier ->
                    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Txt(seoulClock(record.scheduledStart), Type.Body, DesignWeight.Bold, ink, maxLines = 1)
                        Txt("~ ${seoulClock(record.scheduledEnd)}", Type.Support, color = Muted, maxLines = 1)
                    }
                }
                val minutes = if (record.state == RecordState.Held) minutesText(record.minutes) else "—"
                val teacherIn = record.teacherJoinedAt?.let(::seoulClock) ?: "—"
                val view: @Composable () -> Unit = { Txt("${Copy.RecordsView} ›", Type.Support, DesignWeight.SemiBold, Brand, Modifier.clearAndSetSemantics { }, maxLines = 1) }
                HorizontalDivider(color = Palette.Line)
                val open = { onOpen(record.sitting.lessons.last()) }
                val row = Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = description, onClick = open)
                if (phone) Column(row.padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        time(Modifier.weight(1f)); TitleWithSubjects(name, sittingSubjects(record.sitting), Modifier.weight(1f), ink)
                    }
                    Stay(record)
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Labeled(Copy.RecordsColMinutes, minutes, Modifier.weight(1f), ink); Labeled(Copy.RecordsColTeacher, teacherIn, Modifier.weight(1f), ink)
                    }
                    Box(Modifier.heightIn(min = 36.dp), contentAlignment = Alignment.CenterStart) { view() }
                } else Row(row.heightIn(min = 60.dp).padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    time(Modifier.weight(weights[0]))
                    TitleWithSubjects(name, sittingSubjects(record.sitting), Modifier.weight(weights[1]), ink)
                    Box(Modifier.weight(weights[2])) { Stay(record) }
                    Txt(minutes, color = ink, modifier = Modifier.width(80.dp), maxLines = 1)
                    Txt(teacherIn, color = ink, modifier = Modifier.width(90.dp), maxLines = 1)
                    Box(Modifier.width(64.dp), contentAlignment = Alignment.CenterEnd) { view() }
                }
            }
        }
    }
}

// ---- Teacher: one lesson in detail ------------------------------------------------------------------------------------

/** Web .rec-card: a titled white card. */
@Composable
private fun DetailCard(title: String, modifier: Modifier = Modifier, hint: String? = null, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.background(Palette.White, CardShape).border(1.5.dp, Palette.Line, CardShape).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Txt(title, Type.Body, DesignWeight.Bold, modifier = Modifier.semantics { heading() })
            if (hint != null) Txt(hint, Type.Caption, DesignWeight.Medium, Muted, Modifier.weight(1f).padding(bottom = 2.dp))
        }
        content()
    }
}

/** "입장 16:06 · 끊김 16:25 → 재입장 16:28 · 퇴장 16:41" */
private fun trail(stays: List<Pair<Long, Long>>): String = if (stays.isEmpty()) Copy.RecordNoEntry else stays.mapIndexed { index, (start, end) ->
    "${if (index > 0) "재입장" else "입장"} ${seoulClock(start)} · ${if (index + 1 < stays.size) "끊김" else "퇴장"} ${seoulClock(end)}"
}.joinToString(" → ")

/** One finished or cancelled lesson of the teacher: times, the entry/exit timeline, subjects and what was saved (web: RecordDetail). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun RecordDetailScreen(lesson: Lesson, state: AppUiState, controller: AppState, user: User, onBack: () -> Unit, onMember: ((User) -> Unit)?) {
    val now = remember { nowMillis() }
    val lessons = state.lessons
    val sitting = remember(lessons, lesson) { lessonSittings(if (lessons.any { it.id == lesson.id }) lessons else lessons + lesson).first { item -> item.lessons.any { it.id == lesson.id } } }
    val record = lessonRecord(sitting, now)
    val capabilities = controller.capabilities.collectAsState().value
    val notesEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomNotes)
    val ids = sitting.lessons.map { it.id }
    var retry by remember { mutableIntStateOf(0) }
    val captures = loadNote(ids to notesEnabled, retry) { if (notesEnabled) controller.api.noteCaptures().filter { it.lesson.id in ids } else emptyList<ClassNoteCapture>() }
    val screens = captures.value
    val first = sitting.lessons.first()
    val student = first.students.firstOrNull()
    PageColumn(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        val phone = phone()
        if (record == null) return@PageColumn NoteLoadStatus(null, onBack)
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                BackArrow("이전 화면으로 돌아가기", onBack)
                Txt(student?.name ?: first.title, Type.Title, DesignWeight.Bold, modifier = Modifier.weight(1f, fill = false).semantics { heading() }, maxLines = 1, lineHeight = Type.Title * 1.3f)
                if (first.trial == true) DesignChip(Copy.TrialBadge, ChipTone.Accent, size = ChipSize.Small)
                Txt("${dayLabel(record.scheduledStart)} ${seoulClock(record.scheduledStart)}", Type.Caption, DesignWeight.Bold, Brand,
                    Modifier.background(Palette.ControlActive, CircleShape).padding(horizontal = 12.dp, vertical = 3.dp), maxLines = 1)
            }
            if (!phone) Spacer(Modifier.weight(1f))
            if (student != null && student.guest != true && onMember != null) LinkPill(Copy.RecordMemberAll.fill("name" to student.name), "user") { onMember(student) }
        }
        SummaryCards(listOf(
            Stat(Copy.RecordScheduled, minutesText(((record.scheduledEnd - record.scheduledStart) / 60_000.0).roundToInt()), Ink, range(record)),
            Stat(Copy.RecordsColStay, "", Ink, record.teacherJoinedAt?.let { Copy.RecordTeacherJoined.fill("time" to seoulClock(it)) }) { Stay(record, Type.Heading) },
            Stat(Copy.RecordTotal, if (record.state == RecordState.Held) minutesText(record.minutes) else "—", Ink, Copy.RecordsRejoined.fill("count" to record.rejoins).takeIf { record.rejoins > 0 }),
            Stat(Copy.RecordSaved, screens?.let { Copy.RecordSavedCount.fill("count" to it.size) } ?: "–", Ink, Copy.RecordSavedDetail.fill("screens" to (screens?.size ?: 0))),
        ))
        if (record.state == RecordState.Held || record.state == RecordState.Absent) {
            val teacherStays = attendanceIntervals(sitting, first.teacher.id, now)
            val studentStays = student?.let { attendanceIntervals(sitting, it.id, now) }.orEmpty()
            DetailCard(Copy.RecordTimeline, Modifier.fillMaxWidth(), Copy.RecordTimelineHint) {
                Timeline(record, listOfNotNull(TimelineRow(first.teacher.name, Copy.RecordTeacherTag, teacherStays, true),
                    student?.let { TimelineRow(it.name, Copy.RecordStudentTag, studentStays, false) }), phone)
            }
        }
        val subjectsCard: @Composable (Modifier) -> Unit = { modifier ->
            DetailCard(Copy.EndedSubjectRecords, modifier) {
                Column {
                    sitting.lessons.forEachIndexed { index, item ->
                        val length = item.startedAt?.let(::millisOf)?.let { start -> item.endedAt?.let(::millisOf)?.let { end -> maxOf(0, ((end - start) / 60_000.0).roundToInt()) } }
                        if (index > 0) HorizontalDivider(color = Palette.Line)
                        Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Txt(item.subject?.name ?: Copy.RoomSubjectNone, Type.Support, DesignWeight.Bold, modifier = Modifier.weight(1.4f), maxLines = 1)
                            Txt(length?.let(::minutesText) ?: "—", Type.Caption, DesignWeight.Medium, Muted, Modifier.width(72.dp), maxLines = 1)
                            Txt(Copy.EndedSubjectScreens.fill("count" to (screens?.count { it.lesson.id == item.id } ?: 0)), Type.Caption, DesignWeight.Medium, Muted, Modifier.weight(1f), maxLines = 1)
                        }
                    }
                }
            }
        }
        val screensCard: @Composable (Modifier) -> Unit = { modifier ->
            DetailCard(Copy.RecordScreens, modifier) {
                if (screens == null) NoteLoadStatus(captures.error) { retry++ }
                else if (screens.isEmpty()) Txt(Copy.RecordScreensEmpty, color = Muted)
                else FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    screens.forEachIndexed { index, row ->
                        Column(Modifier.width(110.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            val shape = RoundedCornerShape(Radius.R10)
                            HomeworkImage(controller.api, row.image.id, "저장한 화면 ${index + 1}", Modifier.fillMaxWidth().aspectRatio(4f / 3f).clip(shape).border(1.dp, Palette.Line, shape))
                            Txt(row.lesson.subject?.name.orEmpty(), Type.Caption, color = Muted, maxLines = 1)
                        }
                    }
                }
                if (user.id == first.teacher.id && capabilities.supports(ContractProtocol.FeatureIds.ClassroomRecording))
                    sitting.lessons.filter { it.startedAt != null }.forEach { key(it.id) { TeacherRecordings(controller, it.id) } }
            }
        }
        if (phone) { subjectsCard(Modifier.fillMaxWidth()); screensCard(Modifier.fillMaxWidth()) }
        else Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.Top) { subjectsCard(Modifier.weight(1f)); screensCard(Modifier.weight(1f)) }
    }
}

private class TimelineRow(val who: String, val tag: String, val stays: List<Pair<Long, Long>>, val teacher: Boolean)

/** Web .rec-timeline: the scheduled time and each person's connected stays on one time axis. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Timeline(record: LessonRecord, rows: List<TimelineRow>, phone: Boolean) {
    val starts = listOf(record.scheduledStart) + rows.flatMap { row -> row.stays.map { it.first } }
    val ends = listOf(record.scheduledEnd) + rows.flatMap { row -> row.stays.map { it.second } }
    val step = 600_000.0
    val from = (floor((starts.min() - 300_000) / step) * step).toLong()
    val to = (ceil((ends.max() + 300_000) / step) * step).toLong()
    val span = (to - from).toFloat()
    val parts = ((to - from) / step).roundToInt().coerceIn(1, 11)
    val bar: @Composable (TimelineRow, Modifier) -> Unit = { row, modifier ->
        BoxWithConstraints(modifier.height(14.dp).clip(CircleShape).background(Canvas).clearAndSetSemantics { contentDescription = "${row.who} ${trail(row.stays)}" }) {
            val width = maxWidth
            val segment: @Composable (Long, Long, Color) -> Unit = { start, end, color ->
                Box(Modifier.offset(x = width * ((start - from) / span)).width((width * ((end - start) / span)).coerceAtLeast(2.dp)).fillMaxHeight().background(color, CircleShape))
            }
            segment(record.scheduledStart, record.scheduledEnd, Palette.Line.copy(alpha = .7f))
            row.stays.forEach { (start, end) -> segment(start, end, if (row.teacher) Brand else Palette.Success) }
        }
    }
    val name: @Composable (TimelineRow, Modifier) -> Unit = { row, modifier ->
        Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Txt(row.who, Type.Support, DesignWeight.Bold, modifier = Modifier.weight(1f, fill = false), maxLines = 1)
            Txt(row.tag, 11.sp, DesignWeight.Bold, if (row.teacher) Brand else Palette.LiveSuccessText,
                Modifier.background(if (row.teacher) Palette.ControlActive else Palette.LiveSuccessBackground, RoundedCornerShape(6.dp)).padding(horizontal = 6.dp, vertical = 1.dp), maxLines = 1)
        }
    }
    val total: @Composable (TimelineRow, Modifier) -> Unit = { row, modifier ->
        Column(modifier, horizontalAlignment = Alignment.End) {
            Txt(minutesText(totalMinutes(row.stays)), Type.Body, DesignWeight.Bold, maxLines = 1)
            Txt(Copy.RecordTotalLabel, Type.Caption, color = Muted)
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (!phone) BoxWithConstraints(Modifier.fillMaxWidth().padding(start = 120.dp, end = 96.dp).height(18.dp).clearAndSetSemantics { }) {
            val width = maxWidth
            repeat(parts + 1) { index ->
                val tick = from + ((to - from) * index.toLong()) / parts
                Txt(seoulClock(tick), 11.sp, color = Muted, modifier = Modifier.offset(x = width * (index / parts.toFloat()) - 16.dp).width(32.dp), maxLines = 1, align = TextAlign.Center)
            }
        }
        rows.forEach { row ->
            if (phone) Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) { name(row, Modifier.weight(1f)); total(row, Modifier.width(72.dp)) }
                bar(row, Modifier.fillMaxWidth())
                Txt(trail(row.stays), Type.Caption, color = Muted)
            } else Column {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    name(row, Modifier.width(112.dp)); bar(row, Modifier.weight(1f)); total(row, Modifier.width(88.dp))
                }
                Txt(trail(row.stays), Type.Caption, color = Muted, modifier = Modifier.padding(start = 120.dp))
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf(Copy.RecordLegendScheduled to Palette.Line, Copy.RecordLegendTeacher to Brand, Copy.RecordLegendStudent to Palette.Success).forEach { (label, color) ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(10.dp).background(color, CircleShape)); Txt(label, Type.Caption, color = Muted)
                }
            }
        }
    }
}

// ---- Teacher: 회원 · 출결 ---------------------------------------------------------------------------------------------

/** Members by name with their weekly schedules (web: MemberList). [onMakeSchedule] is null without classroom.schedule. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MemberListScreen(state: AppUiState, onOpen: (User) -> Unit, onMakeSchedule: ((User) -> Unit)?) {
    val now = remember { nowMillis() }
    var search by remember { mutableStateOf("") }
    val students = state.students
    val sorted = remember(students) { students.sortedWith(ByMemberName) }
    PageColumn(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        val phone = phone()
        PageHead(Copy.MembersTitle, Copy.MembersCount.fill("count" to students.size))
        SearchField(search, Copy.MembersSearch, Modifier.widthIn(max = 320.dp).fillMaxWidth()) { search = it }
        if (students.isEmpty()) return@PageColumn NotesEmpty("file", Copy.AttendanceEmptyStudents)
        TableCard {
            if (!phone) TableHead(Copy.MembersColName to Modifier.weight(1f), Copy.MembersColSchedule to Modifier.weight(2f))
            sorted.filter { it.name.contains(search.trim()) }.forEachIndexed { index, student ->
                val schedules = memberSchedules(state.lessons, student.id, now)
                if (index > 0 || !phone) HorizontalDivider(color = Palette.Line)
                val name: @Composable (Modifier) -> Unit = { modifier ->
                    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Txt(student.name, Type.Body, DesignWeight.Bold, maxLines = 1)
                        DesignIcon("chevron", Modifier.size(18.dp), Muted)
                    }
                }
                val chips: @Composable (Modifier, Arrangement.Horizontal) -> Unit = { modifier, arrangement ->
                    FlowRow(modifier, horizontalArrangement = arrangement, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (schedules.isEmpty() && onMakeSchedule != null) Box(Modifier.heightIn(min = 36.dp).clip(RoundedCornerShape(Radius.R10)).clickable(role = Role.Button) { onMakeSchedule(student) },
                            contentAlignment = Alignment.Center) { Txt("+ ${Copy.MemberScheduleMake}", Type.Caption, DesignWeight.Bold, Brand, maxLines = 1) }
                        schedules.forEach { schedule ->
                            Row(Modifier.heightIn(min = 36.dp).background(Palette.LiveSuccessBackground, RoundedCornerShape(Radius.R10)).padding(horizontal = 12.dp),
                                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                DesignIcon("calendar", Modifier.size(15.dp), Palette.LiveSuccessText)
                                Txt(scheduleChip(schedule), Type.Caption, DesignWeight.Bold, Palette.LiveSuccessText, maxLines = 1)
                            }
                        }
                    }
                }
                val row = Modifier.fillMaxWidth().clickable(role = Role.Button) { onOpen(student) }
                if (phone) Column(row.padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    name(Modifier); chips(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp))
                } else Row(row.heightIn(min = 60.dp).padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    name(Modifier.weight(1f)); chips(Modifier.weight(2f), Arrangement.spacedBy(8.dp, Alignment.End))
                }
            }
        }
    }
}

/** One member: 수업 기록 | 출결 | 숙제 under the name (web: MemberDetail). The 숙제 tab needs classroom.homework. */
@Composable
internal fun MemberDetailScreen(student: User, tab: MemberTab, state: AppUiState, controller: AppState, user: User, onBack: () -> Unit, onTab: (MemberTab) -> Unit,
    onOpenRecord: (Lesson) -> Unit, onEditSchedule: ((MemberSchedule) -> Unit)?, onMakeSchedule: (() -> Unit)?) {
    val homeworkEnabled = controller.capabilities.collectAsState().value.supports(ContractProtocol.FeatureIds.ClassroomHomework)
    val tabs = listOfNotNull(MemberTab.Records to Copy.MemberTabRecords, MemberTab.Attendance to Copy.MemberTabAttendance, (MemberTab.Homework to Copy.MemberTabHomework).takeIf { homeworkEnabled })
    val current = if (tab == MemberTab.Homework && !homeworkEnabled) MemberTab.Attendance else tab
    PageColumn(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        val head: @Composable () -> Unit = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                BackArrow(Copy.MembersTitle, onBack)
                Txt(student.name, Type.Title, DesignWeight.Bold, modifier = Modifier.semantics { heading() }, maxLines = 1, lineHeight = Type.Title * 1.3f)
            }
        }
        val tabRow: @Composable (Modifier) -> Unit = { modifier ->
            Row(modifier, horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                tabs.forEach { (value, label) ->
                    val on = value == current
                    Column(Modifier.width(IntrinsicSize.Max).heightIn(min = 44.dp).clickable(role = Role.Tab) { onTab(value) }.semantics { selected = on }, verticalArrangement = Arrangement.Bottom) {
                        Txt(label, Type.Body, DesignWeight.SemiBold, if (on) Brand else Muted, Modifier.padding(horizontal = 2.dp, vertical = 8.dp), maxLines = 1)
                        Box(Modifier.fillMaxWidth().height(2.dp).background(if (on) Brand else Color.Transparent))
                    }
                }
            }
        }
        if (phone()) { head(); tabRow(Modifier) } else Row(verticalAlignment = Alignment.CenterVertically) { head(); tabRow(Modifier.padding(start = 28.dp)) }
        when (current) {
            MemberTab.Records -> TeacherRecordsList(state.lessons, user, onOpenRecord, student.id)
            MemberTab.Homework -> TeacherHomework(controller.api, student.id, controller::updatePendingHomework, controller::refreshPendingHomework)
            MemberTab.Attendance -> MemberAttendance(student, state.lessons, controller, user, onEditSchedule, onMakeSchedule)
        }
    }
}

private class AttendanceLine(val lessonId: String, val startsAt: Long, val record: LessonRecord?, val row: StudentAttendanceRow? = null, val excluded: RecordState? = null)

/** The member's weekly schedule, attendance counts and one line per lesson of the month (web: MemberAttendance). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColumnScope.MemberAttendance(student: User, lessons: List<Lesson>, controller: AppState, user: User, onEditSchedule: ((MemberSchedule) -> Unit)?, onMakeSchedule: (() -> Unit)?) {
    val api = controller.api
    val now = remember { nowMillis() }
    val phone = phone()
    val scheduleEdit = controller.capabilities.collectAsState().value.supports(ContractProtocol.FeatureIds.ClassroomScheduleEdit)
    var month by remember { mutableStateOf(seoulMonth(now)) }
    var retry by remember { mutableIntStateOf(0) }
    var report by remember(month, retry) { mutableStateOf<StudentAttendanceMonth?>(null) }
    var error by remember(month, retry) { mutableStateOf<String?>(null) }
    var editing by remember(month) { mutableStateOf<StudentAttendanceRow?>(null) }
    LaunchedEffect(api, student.id, month, retry) {
        try { report = api.studentAttendance(student.id, month) }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (failure: Exception) { error = failure.message ?: Copy.AttendanceLoadError }
    }
    val schedules = memberSchedules(lessons, student.id, now)
    val records = remember(lessons, user.id, student.id) { teacherRecords(lessons, user.id, now).filter { it.student?.id == student.id } }
    val rows = report?.takeIf { it.month == month }?.rows
    // Attendance comes from the server (it holds the teacher's corrections); cancelled and never-opened lessons are added from the lesson list.
    val lines = rows?.let { served ->
        (served.map { row -> AttendanceLine(row.lessonId, millisOf(row.startsAt) ?: 0, records.firstOrNull { record -> record.sitting.lessons.any { it.id == row.lessonId } }, row) } +
            records.filter { (it.state == RecordState.Cancelled || it.state == RecordState.NotHeld) && seoulMonth(it.scheduledStart) == month && it.scheduledStart <= now }
                .map { AttendanceLine(it.sitting.id, it.scheduledStart, it, excluded = it.state) }).sortedByDescending { it.startsAt }
    }
    Row(Modifier.fillMaxWidth().background(Palette.White, CardShape).border(1.5.dp, Palette.Line, CardShape).padding(horizontal = 20.dp, vertical = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        DesignIcon("calendar", Modifier.size(20.dp), Brand)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Txt(Copy.MemberSchedule, Type.Caption, color = Muted)
            if (schedules.isEmpty()) FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.CenterVertically) {
                Txt(Copy.MemberScheduleNone, Type.Caption, color = Muted)
                if (onMakeSchedule != null) LinkPill("+ ${Copy.MemberScheduleMake}", plain = true, onClick = onMakeSchedule)
            }
            schedules.forEach { schedule ->
                FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                    Txt(scheduleLabel(schedule), Type.Body, DesignWeight.Bold)
                    Txt("1:1 · ${Copy.MemberScheduleUntil.fill("date" to dateLabel(LocalDate.parse(schedule.until)))}", Type.Caption, color = Muted)
                    if (!phone) Spacer(Modifier.weight(1f))
                    if (scheduleEdit && onEditSchedule != null) LinkPill(Copy.MemberScheduleEdit, "pen", plain = true) { onEditSchedule(schedule) }
                }
            }
        }
    }
    SummaryCards(listOf(
        Stat(Copy.AttendancePresent, (rows?.count { it.status != "ABSENT" } ?: 0).toString(), Palette.Success),
        Stat(Copy.AttendanceAbsent, (rows?.count { it.status == "ABSENT" } ?: 0).toString(), Palette.Danger),
        Stat(Copy.AttendanceExcluded, (lines?.count { it.excluded != null } ?: 0).toString(), Muted, Copy.AttendanceExcludedHint),
    ))
    MonthSwitch(month, untilNow = false) { month = it }
    if (lines == null) NoteLoadStatus(error) { retry++ }
    else if (lines.isEmpty()) NotesEmpty("file", Copy.AttendanceEmpty)
    else TableCard {
        if (!phone) {
            TableHead(Copy.AttendanceColDate to Modifier.weight(1.1f), Copy.AttendanceColScheduled to Modifier.width(110.dp), Copy.AttendanceColActual to Modifier.weight(1.6f),
                Copy.AttendanceColTotal to Modifier.width(80.dp), Copy.AttendanceTitle to Modifier.width(150.dp))
        }
        lines.forEachIndexed { index, line ->
            val record = line.record
            val row = line.row
            val ink = if (line.excluded != null) Muted else Ink
            val day = dayLabel(line.startsAt)
            val scheduled = record?.let(::range) ?: seoulClock(line.startsAt)
            val total = if (line.excluded != null || row == null) "—" else minutesText((row.durationSeconds / 60.0).roundToInt())
            val actual: @Composable () -> Unit = {
                when {
                    line.excluded != null -> Txt(if (line.excluded == RecordState.Cancelled) Copy.AttendanceCancelledRow else Copy.AttendanceNotOpenedRow, color = Muted)
                    row?.firstJoinedAt != null -> Column {
                        Txt("${millisOf(row.firstJoinedAt)?.let(::seoulClock) ?: "—"} ${Copy.AttendanceJoined} · ${row.lastLeftAt?.let(::millisOf)?.let(::seoulClock) ?: "—"} ${Copy.AttendanceLeft}",
                            Type.Support, DesignWeight.Bold)
                        if (record != null && record.rejoins > 0) Txt(Copy.RecordsRejoined.fill("count" to record.rejoins), Type.Caption, color = Palette.SubjectPendingText)
                    }
                    else -> Txt(Copy.RecordNoEntry, color = Muted)
                }
            }
            val status: @Composable () -> Unit = {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val absent = row?.status == "ABSENT"
                    val (label, background, content) = when {
                        row == null || line.excluded != null -> Triple(Copy.AttendanceExcluded, Palette.NeutralChip, Muted)
                        absent -> Triple(Copy.AttendanceAbsent, Palette.DangerSurface, Palette.Danger)
                        else -> Triple(Copy.AttendancePresent, Palette.LiveSuccessBackground, Palette.LiveSuccessText)
                    }
                    Txt(label, Type.Caption, DesignWeight.Bold, content, Modifier.widthIn(min = 64.dp).background(background, CircleShape).padding(horizontal = 12.dp, vertical = 4.dp), maxLines = 1, align = TextAlign.Center)
                    if (row != null && line.excluded == null) {
                        val shape = RoundedCornerShape(Radius.R10)
                        Box(Modifier.heightIn(min = 36.dp).clip(shape).background(Palette.White).border(1.5.dp, Palette.Line, shape).clickable(role = Role.Button) { editing = row }
                            .semantics { contentDescription = "$day ${Copy.AttendanceEdit}" }.padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                            Txt(Copy.AttendanceEditAction, Type.Caption, DesignWeight.Bold, Brand, Modifier.clearAndSetSemantics { }, maxLines = 1)
                        }
                    }
                }
            }
            val subjects = record?.let { sittingSubjects(it.sitting) }.orEmpty()
            if (index > 0 || !phone) HorizontalDivider(color = Palette.Line)
            if (phone) Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    TitleWithSubjects(day, subjects, Modifier.weight(1f), ink); Labeled(Copy.AttendanceColScheduled, scheduled, color = ink)
                }
                actual()
                Labeled(Copy.AttendanceColTotal, total, color = ink)
                status()
            } else Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TitleWithSubjects(day, subjects, Modifier.weight(1.1f), ink)
                Txt(scheduled, color = ink, modifier = Modifier.width(110.dp), maxLines = 1)
                Box(Modifier.weight(1.6f)) { actual() }
                Txt(total, color = ink, modifier = Modifier.width(80.dp), maxLines = 1)
                Box(Modifier.width(150.dp), contentAlignment = Alignment.CenterEnd) { status() }
            }
        }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        DesignIcon("alert", Modifier.padding(top = 2.dp).size(16.dp), Muted)
        Txt(Copy.AttendanceNote, Type.Caption, color = Muted)
    }
    editing?.let { row ->
        AttendanceEditor(row, twoStates = true, dismiss = { editing = null }, save = { api.saveStudentAttendance(student.id, row.lessonId, it) }) {
            report = it
            editing = null
        }
    }
}
