package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.snapshots.SnapshotStateMap
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Canvas as ImageCanvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.woongjin.thinkmeet.data.*
import com.woongjin.thinkmeet.design.Brand
import com.woongjin.thinkmeet.design.DesignButton
import com.woongjin.thinkmeet.design.DesignIcon
import com.woongjin.thinkmeet.design.DesignTextField
import com.woongjin.thinkmeet.design.DesignWeight
import com.woongjin.thinkmeet.design.generated.DesignContent as Copy
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.platform.BackHandler
import com.woongjin.thinkmeet.platform.decodeNoteImage
import com.woongjin.thinkmeet.platform.encodeNoteImage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.number
import kotlinx.datetime.plus
import kotlin.math.roundToInt
import kotlin.uuid.ExperimentalUuidApi
import kotlin.uuid.Uuid

/** classroom.homework screens: the student's archive and detail, the teacher's member homework and pen marking, the lesson-room tab. */
@OptIn(ExperimentalUuidApi::class)
internal fun newRequestId() = Uuid.random().toString()
private fun markingColor(value: String) = Color((0xff000000L or (value.removePrefix("#").toLongOrNull(16) ?: 0L)).toInt())

// ---- Shared pieces ----------------------------------------------------------------------------------------------------

/** A stored note image; shows the neutral tile until it has loaded. */
@Composable
internal fun HomeworkImage(api: ThinkMeetApi, id: String, label: String?, modifier: Modifier, scale: ContentScale = ContentScale.Crop) {
    val bitmap by produceState<ImageBitmap?>(null, id) {
        value = try { api.noteImage(id).let { withContext(Dispatchers.Default) { decodeNoteImage(it) } } }
        catch (error: CancellationException) { throw error } catch (_: Exception) { null }
    }
    Box(modifier.background(Palette.NeutralChip)) { bitmap?.let { Image(it, label, Modifier.fillMaxSize(), contentScale = scale) } }
}

@Composable
internal fun HomeworkSubjectTag(name: String?) {
    Text(name ?: Copy.HomeworkNoSubjectTag, Modifier.background(if (name == null) Palette.NeutralChip else Palette.ControlActive, RoundedCornerShape(Radius.R8)).padding(horizontal = Space.S10, vertical = Space.S2),
        style = MaterialTheme.typography.labelMedium, fontWeight = DesignWeight.Bold, color = if (name == null) Palette.Muted else Brand, maxLines = 1, overflow = TextOverflow.Ellipsis)
}

internal enum class HomeworkChip { Pending, Marked, Draft }
@Composable
internal fun HomeworkStatus(text: String, kind: HomeworkChip) {
    val (background, content) = when (kind) {
        HomeworkChip.Pending -> Palette.SubjectPendingSurface to Palette.SubjectPendingText
        HomeworkChip.Marked -> Palette.LiveSuccessBackground to Palette.LiveSuccessText
        HomeworkChip.Draft -> Palette.NeutralChip to Palette.Muted
    }
    Text(text, Modifier.background(background, PillShape).padding(horizontal = Space.S10, vertical = Space.S2),
        style = MaterialTheme.typography.labelMedium, fontWeight = DesignWeight.Bold, color = content, maxLines = 1)
}

@Composable
private fun Homework.StatusChip(student: Boolean) {
    val marked = status == "marked"
    HomeworkStatus(if (student) (if (marked) Copy.HomeworkMarkedStudent else Copy.HomeworkWaitingStudent) else if (marked) Copy.HomeworkStatusMarked else Copy.HomeworkStatusPending,
        if (marked) HomeworkChip.Marked else HomeworkChip.Pending)
}

/** One homework in a list: first page, subject and date, then the status and actions. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HomeworkRow(api: ThinkMeetApi, item: Homework, photoWord: Boolean, onClick: (() -> Unit)?, card: Boolean, trailing: @Composable FlowRowScope.() -> Unit) {
    val shape = RoundedCornerShape(Radius.R18)
    val content: @Composable () -> Unit = {
        FlowRow(Modifier.fillMaxWidth().padding(horizontal = Space.S16, vertical = Space.S12), horizontalArrangement = Arrangement.spacedBy(Space.S12),
            verticalArrangement = Arrangement.spacedBy(Space.S8), itemVerticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f).widthIn(min = 200.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
                HomeworkImage(api, item.pages.first().shownImageId(), null, Modifier.size(56.dp, 72.dp).clip(RoundedCornerShape(Radius.R8)).border(Space.S1, Palette.Line, RoundedCornerShape(Radius.R8)))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Space.S2)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                        HomeworkSubjectTag(item.subject?.name)
                        Text(dateLabel(item.submittedAt), style = MaterialTheme.typography.bodyLarge, fontWeight = DesignWeight.Bold, color = Palette.Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Text("${item.submittedLabel()} · ${if (photoWord) "사진 " else ""}${pagesLabel(item.pages.size)}", style = MaterialTheme.typography.bodySmall, color = Palette.Muted)
                }
            }
            trailing()
        }
    }
    val color = if (card) Palette.White else Palette.Canvas
    val border = if (card) BorderStroke(1.5.dp, Palette.Line) else null
    if (onClick != null) Surface(onClick = onClick, modifier = Modifier.fillMaxWidth(), shape = shape, color = color, border = border, content = content)
    else Surface(Modifier.fillMaxWidth(), shape = shape, color = color, border = border, content = content)
}

/** Page thumbnails with "N장": a column beside the stage on wide screens, a row above it on phones. */
@Composable
private fun PageStrip(api: ThinkMeetApi, pages: List<HomeworkPage>, index: Int, vertical: Boolean, mark: (HomeworkPage) -> String? = { null }, onIndex: (Int) -> Unit) {
    val items: @Composable () -> Unit = {
        pages.forEachIndexed { position, page ->
            val on = position == index
            Column(Modifier.width(76.dp).clip(RoundedCornerShape(Radius.R10)).then(if (on) Modifier.border(Space.S2, Brand, RoundedCornerShape(Radius.R10)) else Modifier)
                .clickable(role = Role.Tab) { onIndex(position) }.semantics { selected = on }.padding(Space.S4),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S2)) {
                HomeworkImage(api, page.shownImageId(), null, Modifier.fillMaxWidth().aspectRatio(.75f).clip(RoundedCornerShape(Radius.R8)).border(Space.S1, Palette.Line, RoundedCornerShape(Radius.R8)))
                Text(pageLabel(position) + (mark(page)?.let { " · $it" } ?: ""), style = MaterialTheme.typography.labelSmall, fontWeight = if (on) DesignWeight.Bold else DesignWeight.Medium,
                    color = if (on) Brand else Palette.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
    if (vertical) Column(verticalArrangement = Arrangement.spacedBy(Space.S8)) { items() }
    else Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(Space.S8)) { items() }
}

@Composable
private fun MonthSwitcher(month: LocalDate, onChange: (Int) -> Unit) {
    Surface(color = Palette.White, border = BorderStroke(Space.S1, Palette.Line), shape = RoundedCornerShape(Radius.Large)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = Space.S12, vertical = Space.S8), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            RoundButton("back", "이전 달") { onChange(-1) }
            Text("${month.year}년 ${month.month.number}월", style = MaterialTheme.typography.labelLarge, fontWeight = DesignWeight.Bold, color = Palette.Ink)
            RoundButton("chevron", "다음 달", enabled = month.plus(DatePeriod(months = 1)) <= today()) { onChange(1) }
        }
    }
}

// ---- Student: choose the subject, then the camera -----------------------------------------------------------------

internal class HomeworkSubmission(val target: NoteLoad<HomeworkTarget>, val start: () -> Unit, val retry: () -> Unit)

/** Loads where homework goes and shows the lesson/subject dialog; [onCamera] receives the chosen lesson and subject. */
@Composable
internal fun rememberHomeworkSubmission(api: ThinkMeetApi, refreshKey: Any, enabled: Boolean, onCamera: (ClassNoteLesson?, TeacherSubject?) -> Unit): HomeworkSubmission {
    var retry by remember { mutableIntStateOf(0) }
    var open by remember { mutableStateOf(false) }
    val target = loadNote(refreshKey to enabled, retry) { if (enabled) api.homeworkTarget() else HomeworkTarget(null, emptyList()) }
    val value = target.value
    if (open) {
        val selectableLessons = homeworkTargetLessons(value)
        val defaultLesson = homeworkDefaultLesson(value)
        var selectedLessonId by remember(value) { mutableStateOf(defaultLesson?.id) }
        val selectedLesson = selectableLessons.firstOrNull { it.id == selectedLessonId } ?: defaultLesson
        val availableSubjects = homeworkSubjectsForLesson(value, selectedLesson)
        var chosen by remember(value) { mutableStateOf(defaultLesson?.subject ?: availableSubjects.firstOrNull()) }
        var lessonMenuOpen by remember { mutableStateOf(false) }
        val receiverName = selectedLesson?.teacherName ?: value?.teacherName.orEmpty()
        NoteDialog(Copy.HomeworkSubjectTitle, onClose = { open = false }) {
            if (value?.teacherName == null) {
                Text(target.error ?: if (value == null) Copy.HomeworkTargetLoading else Copy.HomeworkNoTarget, color = if (target.error != null) Palette.DangerText else Palette.Muted)
                if (target.error != null) DesignButton("다시 시도", { retry++ }, secondary = true)
            } else {
                if (selectedLesson != null) {
                    Column(verticalArrangement = Arrangement.spacedBy(Space.S6)) {
                        Text("제출할 수업", style = MaterialTheme.typography.labelMedium, fontWeight = DesignWeight.SemiBold, color = Palette.Muted)
                        Box {
                            val shape = RoundedCornerShape(Radius.R12)
                            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(shape).background(Palette.Canvas).border(1.5.dp, Palette.Line, shape)
                                .then(if (selectableLessons.size > 1) Modifier.clickable(role = Role.DropdownList) { lessonMenuOpen = true } else Modifier)
                                .padding(horizontal = Space.S12, vertical = Space.S8),
                                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                                Text(homeworkLessonOption(selectedLesson), Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, fontWeight = DesignWeight.SemiBold, color = Palette.Ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                if (selectableLessons.size > 1) DesignIcon("chevron", Modifier.size(16.dp).rotate(90f), Palette.Muted)
                            }
                            if (selectableLessons.size > 1) DropdownMenu(lessonMenuOpen, { lessonMenuOpen = false }, containerColor = Palette.White) {
                                selectableLessons.forEach { item ->
                                    val on = item.id == selectedLesson.id
                                    DropdownMenuItem(
                                        text = { Text(homeworkLessonOption(item), style = MaterialTheme.typography.bodyMedium, fontWeight = if (on) DesignWeight.Bold else DesignWeight.Medium, color = if (on) Brand else Palette.Ink) },
                                        onClick = {
                                            lessonMenuOpen = false
                                            selectedLessonId = item.id
                                            val nextSubjects = homeworkSubjectsForLesson(value, item)
                                            chosen = item.subject ?: chosen?.takeIf { current -> nextSubjects.any { it.id == current.id } } ?: nextSubjects.firstOrNull()
                                        },
                                    )
                                }
                            }
                        }
                    }
                }
                Text(if (availableSubjects.isEmpty()) Copy.HomeworkTo.replace("{name}", receiverName) else Copy.HomeworkSubjectHint, style = MaterialTheme.typography.bodySmall, color = Palette.Muted)
                Column(verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                    (availableSubjects + listOf(null)).forEach { subject ->
                        val on = chosen?.id == subject?.id
                        Row(Modifier.fillMaxWidth().heightIn(min = Space.S52).clip(RoundedCornerShape(Radius.R12))
                            .then(if (on) Modifier.border(Space.S2, Brand, RoundedCornerShape(Radius.R12)) else Modifier)
                            .clickable(role = Role.RadioButton) { chosen = subject }.semantics { selected = on }.padding(horizontal = Space.S16),
                            verticalAlignment = Alignment.CenterVertically) {
                            Text(subject?.name ?: Copy.HomeworkNoSubject, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge,
                                fontWeight = if (subject == null) DesignWeight.Medium else DesignWeight.SemiBold, color = if (on) Brand else if (subject == null) Palette.Muted else Palette.Ink)
                            if (on) DesignIcon("check", Modifier.size(18.dp), Brand)
                        }
                    }
                }
                DesignButton(Copy.NotesTakePhoto, { open = false; onCamera(selectedLesson, chosen) }, Modifier.fillMaxWidth().heightIn(min = Space.S52),
                    icon = { DesignIcon("camera", Modifier.size(Space.S20), Palette.White) })
            }
        }
    }
    return HomeworkSubmission(target, { open = true }, { retry++ })
}

// ---- Student: archive and detail -----------------------------------------------------------------------------------

@Composable
internal fun ColumnScope.HomeworkArchive(api: ThinkMeetApi, onSubmit: () -> Unit) {
    var month by remember { mutableStateOf(today().let { LocalDate(it.year, it.month, 1) }) }
    var subject by remember { mutableStateOf("") }
    var retry by remember { mutableIntStateOf(0) }
    var openId by remember { mutableStateOf<String?>(null) }
    val list = loadNote(month, retry) { api.homework(month = month.toString().take(7)) }
    val all = list.value.orEmpty()
    val open = all.firstOrNull { it.id == openId }
    if (open != null) { HomeworkDetail(api, open) { openId = null }; return }
    MonthSwitcher(month) { month = month.plus(DatePeriod(months = it)); subject = "" }
    val options = homeworkSubjectOptions(all)
    val selected = subject.takeIf { key -> options.any { it.first == key } } ?: ""
    if (options.isNotEmpty()) NoteChips(selected, options) { subject = it }
    val items = filterHomework(all, selected)
    if (list.value == null) NoteLoadStatus(list.error) { retry++ }
    else if (items.isEmpty()) NotesCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(vertical = Space.S24), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S12)) {
            DesignIcon("camera", Modifier.size(30.dp), Brand)
            Text(if (all.isEmpty()) Copy.HomeworkEmptyLead else Copy.HomeworkEmpty, style = MaterialTheme.typography.bodySmall, color = Palette.TextSecondary, textAlign = TextAlign.Center)
            DesignButton(Copy.HomeworkTakePhoto, onSubmit, icon = { DesignIcon("camera", Modifier.size(18.dp), Palette.White) })
        }
    } else Column(verticalArrangement = Arrangement.spacedBy(Space.S12)) {
        items.forEach { item ->
            key(item.id) {
                HomeworkRow(api, item, photoWord = false, onClick = { openId = item.id }, card = true) {
                    item.StatusChip(student = true)
                    DesignIcon("chevron", Modifier.size(18.dp), Palette.Muted)
                }
            }
        }
    }
}

@Composable
private fun HomeworkDetail(api: ThinkMeetApi, item: Homework, onBack: () -> Unit) {
    var index by remember(item.id) { mutableIntStateOf(0) }
    var original by remember(item.id) { mutableStateOf(false) }
    val page = item.pages[index.coerceIn(0, item.pages.lastIndex)]
    val shown = (if (original) null else page.correction) ?: page.original
    val wide = LocalLessonWidth.current > Layout.RootNavigationMobile
    BackHandler(onBack = onBack)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
        RoundButton("back", "목록으로", onClick = onBack)
        HomeworkSubjectTag(item.subject?.name)
        Text(dateLabel(item.submittedAt), style = MaterialTheme.typography.titleMedium, fontWeight = DesignWeight.Bold, color = Palette.Ink)
        Text(item.submittedLabel(), style = MaterialTheme.typography.bodySmall, color = Palette.Muted)
    }
    val stage: @Composable (Modifier) -> Unit = { modifier ->
        Box(modifier.background(Palette.RoomStageEmpty, RoundedCornerShape(Radius.R20)).padding(Space.S16), contentAlignment = Alignment.Center) {
            key(shown.id) { DetailImage(api, shown.id, "${pageLabel(index)} ${if (page.correction != null && !original) Copy.HomeworkShowMarked else Copy.HomeworkShowOriginal}") }
        }
    }
    val side: @Composable (Modifier) -> Unit = { modifier ->
        Surface(modifier, color = Palette.White, border = BorderStroke(1.5.dp, Palette.Line), shape = RoundedCornerShape(Radius.R20)) {
            Column(Modifier.padding(Space.S16), verticalArrangement = Arrangement.spacedBy(Space.S12)) {
                HomeworkStatus(if (page.correction != null) Copy.HomeworkMarkedStudent else Copy.HomeworkPageUnmarked, if (page.correction != null) HomeworkChip.Marked else HomeworkChip.Pending)
                if (page.correction != null) Row(Modifier.background(Palette.Canvas, RoundedCornerShape(Radius.R10)).padding(3.dp), horizontalArrangement = Arrangement.spacedBy(Space.S2)) {
                    listOf(false to Copy.HomeworkShowMarked, true to Copy.HomeworkShowOriginal).forEach { (value, label) ->
                        val on = original == value
                        Surface(onClick = { original = value }, shape = RoundedCornerShape(Radius.R8), color = if (on) Palette.White else Color.Transparent, shadowElevation = if (on) 1.dp else 0.dp,
                            modifier = Modifier.heightIn(min = Space.S36).semantics { selected = on }) {
                            Box(Modifier.padding(horizontal = Space.S12), contentAlignment = Alignment.Center) {
                                Text(label, style = MaterialTheme.typography.labelMedium, fontWeight = DesignWeight.SemiBold, color = if (on) Brand else Palette.Muted)
                            }
                        }
                    }
                }
                Text(if (page.correction != null) Copy.HomeworkMarkedHint else Copy.HomeworkWaitingStudent, style = MaterialTheme.typography.bodySmall, color = Palette.Muted)
            }
        }
    }
    val strip: @Composable () -> Unit = { PageStrip(api, item.pages, index, vertical = wide, mark = { Copy.HomeworkPageUnmarked.takeIf { _ -> it.correction == null } }) { index = it; original = false } }
    if (wide) Row(horizontalArrangement = Arrangement.spacedBy(Space.S16), verticalAlignment = Alignment.Top) { strip(); stage(Modifier.weight(1f)); side(Modifier.width(220.dp)) }
    else { strip(); stage(Modifier.fillMaxWidth()); side(Modifier.fillMaxWidth()) }
}

/** The page at its own proportions, as wide as the stage allows. */
@Composable
private fun DetailImage(api: ThinkMeetApi, id: String, label: String) {
    var retry by remember(id) { mutableIntStateOf(0) }
    val image = loadNote(id, retry) { api.noteImage(id).let { withContext(Dispatchers.Default) { decodeNoteImage(it) } } }
    val bitmap = image.value
    if (bitmap != null) Image(bitmap, label, Modifier.widthIn(max = 560.dp).fillMaxWidth().aspectRatio(bitmap.width / bitmap.height.toFloat()).clip(RoundedCornerShape(Radius.R8)), contentScale = ContentScale.Fit)
    else Box(Modifier.fillMaxWidth().heightIn(min = 240.dp), contentAlignment = Alignment.Center) { NoteLoadStatus(image.error) { retry++ } }
}

// ---- Teacher: members and their homework ---------------------------------------------------------------------------

/** [fixedStudentId] shows one member's homework without the member list (member detail). */
@Composable
internal fun ColumnScope.TeacherHomework(
    api: ThinkMeetApi,
    fixedStudentId: String? = null,
    onStudentsLoaded: ((List<HomeworkStudent>) -> Unit)? = null,
    onHomeworkChanged: (() -> Unit)? = null,
) {
    var refresh by remember { mutableIntStateOf(0) }
    var studentsRetry by remember { mutableIntStateOf(0) }
    var listRetry by remember { mutableIntStateOf(0) }
    var chosen by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }
    var subject by remember { mutableStateOf("") }
    var marking by remember { mutableStateOf<Homework?>(null) }
    marking?.let { HomeworkMarkingScreen(api, it, onMarked = { onHomeworkChanged?.invoke() }) { marking = null; refresh++ }; return }
    val wide = LocalLessonWidth.current > Layout.RootNavigationMobile
    val students = loadNote(refresh, studentsRetry) { api.homeworkStudents() }
    LaunchedEffect(students.value) { students.value?.let { onStudentsLoaded?.invoke(it) } }
    // Wide screens open the first member who is waiting for marking; phones start on the member list.
    val studentId = fixedStudentId ?: chosen ?: if (wide) (students.value?.firstOrNull { it.pending > 0 } ?: students.value?.firstOrNull())?.student?.id else null
    val current = students.value?.firstOrNull { it.student.id == studentId }
    val list = loadNote(studentId to refresh, listRetry) { studentId?.let { api.homework(studentId = it) } ?: emptyList() }
    if (fixedStudentId == null) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) {
        DesignIcon("alert", Modifier.size(Space.S16), Palette.Muted)
        Text(Copy.HomeworkMembersHint, style = MaterialTheme.typography.bodySmall, color = Palette.Muted)
    }
    val panel: @Composable (Modifier, @Composable ColumnScope.() -> Unit) -> Unit = { modifier, content ->
        Surface(modifier, color = Palette.White, border = BorderStroke(1.5.dp, Palette.Line), shape = RoundedCornerShape(Radius.R20)) {
            Column(Modifier.padding(Space.S16), verticalArrangement = Arrangement.spacedBy(Space.S12), content = content)
        }
    }
    val members: @Composable (Modifier) -> Unit = { modifier ->
        panel(modifier) {
            DesignTextField(search, { search = it }, Modifier.fillMaxWidth(), placeholder = Copy.HomeworkSearch, leadingIcon = { DesignIcon("search", Modifier.size(17.dp), Palette.Muted) })
            val rows = students.value
            if (rows == null) NoteLoadStatus(students.error) { studentsRetry++ }
            else Column(verticalArrangement = Arrangement.spacedBy(Space.S2)) {
                rows.filter { it.student.name.contains(search.trim()) }.forEach { row ->
                    val on = row.student.id == studentId
                    Row(Modifier.fillMaxWidth().heightIn(min = Space.S44).clip(RoundedCornerShape(Radius.R10)).background(if (on) Palette.ControlActive else Color.Transparent)
                        .clickable(role = Role.Button) { chosen = row.student.id; subject = "" }.semantics { selected = on }.padding(horizontal = Space.S12),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                        Text(row.student.name, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, fontWeight = DesignWeight.SemiBold, color = Palette.Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (row.pending > 0) HomeworkStatus(Copy.HomeworkPendingCount.replace("{count}", row.pending.toString()), HomeworkChip.Pending)
                    }
                }
            }
        }
    }
    val homework: @Composable (Modifier) -> Unit = { modifier ->
        panel(modifier) {
            if (current == null) Text(Copy.HomeworkPickMember, color = Palette.Muted)
            else {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                    if (!wide && fixedStudentId == null) RoundButton("back", "회원 목록으로") { chosen = null }
                    Text(current.student.name, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, fontWeight = DesignWeight.Bold, color = Palette.Ink)
                    Text("${Copy.HomeworkPendingCount.replace("{count}", current.pending.toString())} · ${Copy.HomeworkMarkedCount.replace("{count}", current.marked.toString())}",
                        style = MaterialTheme.typography.labelMedium, fontWeight = DesignWeight.SemiBold, color = Palette.Muted)
                }
                val all = list.value.orEmpty()
                val options = homeworkSubjectOptions(all)
                val selected = subject.takeIf { key -> options.any { it.first == key } } ?: ""
                if (options.isNotEmpty()) NoteChips(selected, options) { subject = it }
                val items = filterHomework(all, selected)
                if (list.value == null) NoteLoadStatus(list.error) { listRetry++ }
                else if (items.isEmpty()) Text(Copy.HomeworkMemberEmpty, color = Palette.Muted)
                else items.forEach { item ->
                    key(item.id) {
                        HomeworkRow(api, item, photoWord = true, onClick = null, card = false) {
                            if (item.pages.any { it.draft }) HomeworkStatus(Copy.HomeworkDraftTag, HomeworkChip.Draft)
                            item.StatusChip(student = false)
                            val marked = item.status == "marked"
                            HomeworkAction(if (marked) Copy.HomeworkViewMarking else Copy.HomeworkMark, outline = marked, icon = "pen") { marking = item }
                        }
                    }
                }
            }
        }
    }
    if (fixedStudentId != null) homework(Modifier.fillMaxWidth())
    else if (wide) Row(horizontalArrangement = Arrangement.spacedBy(Space.S16), verticalAlignment = Alignment.Top) { members(Modifier.width(240.dp)); homework(Modifier.weight(1f)) }
    else if (current == null) members(Modifier.fillMaxWidth()) else { BackHandler { chosen = null }; homework(Modifier.fillMaxWidth()) }
}

/** Web .hw-action: filled, outlined or quiet button of the homework screens. */
@Composable
private fun HomeworkAction(text: String, outline: Boolean = false, quiet: Boolean = false, enabled: Boolean = true, icon: String? = null, onClick: () -> Unit) {
    val content = if (quiet) Palette.TextSecondary else if (outline) Brand else Palette.White
    Surface(onClick = onClick, enabled = enabled, modifier = Modifier.heightIn(min = Space.S44).alpha(if (enabled) 1f else .5f), shape = RoundedCornerShape(Radius.R12),
        color = if (quiet) Palette.NeutralChip else if (outline) Palette.White else Brand, border = if (outline) BorderStroke(1.6.dp, Brand) else null) {
        Row(Modifier.padding(horizontal = Space.S16), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) {
            if (icon != null) DesignIcon(icon, Modifier.size(Space.S16), content)
            Text(text, style = MaterialTheme.typography.labelLarge, fontWeight = DesignWeight.Bold, color = content, maxLines = 1)
        }
    }
}

// ---- Teacher: pen marking ------------------------------------------------------------------------------------------

/**
 * One page while marking. [base] is the photo the strokes are drawn over: the original, or — for a marking saved
 * without strokes in a lesson ([baked]) — that marking, which is then saved again without strokes.
 */
private data class PageMarking(val base: ImageBitmap, val baked: Boolean, val strokes: List<HomeworkStroke>, val history: List<List<HomeworkStroke>> = emptyList(), val dirty: Boolean = false)

private fun DrawScope.drawMarking(strokes: List<HomeworkStroke>) {
    strokes.forEach { stroke ->
        val color = markingColor(stroke.color)
        val width = (stroke.width * size.width).toFloat().coerceAtLeast(1f)
        if (stroke.points.size == 2) drawCircle(color, width / 2, Offset((stroke.points[0] * size.width).toFloat(), (stroke.points[1] * size.height).toFloat()))
        else drawPath(Path().apply {
            var index = 0
            while (index + 1 < stroke.points.size) {
                val x = (stroke.points[index] * size.width).toFloat(); val y = (stroke.points[index + 1] * size.height).toFloat()
                if (index == 0) moveTo(x, y) else lineTo(x, y)
                index += 2
            }
        }, color, style = Stroke(width, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/** The page photo with its strokes as the JPEG the student sees; the longer side is at most 2000 px. */
internal fun flattenMarking(photo: ImageBitmap, strokes: List<HomeworkStroke>): ByteArray? {
    val scale = minOf(1f, 2000f / maxOf(photo.width, photo.height))
    val width = (photo.width * scale).roundToInt().coerceAtLeast(1)
    val height = (photo.height * scale).roundToInt().coerceAtLeast(1)
    val image = ImageBitmap(width, height)
    CanvasDrawScope().draw(Density(1f), LayoutDirection.Ltr, ImageCanvas(image), Size(width.toFloat(), height.toFloat())) {
        drawRect(Color.White)
        drawImage(photo, dstSize = IntSize(width, height))
        drawMarking(strokes)
    }
    return encodeNoteImage(image)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColumnScope.HomeworkMarkingScreen(api: ThinkMeetApi, homework: Homework, onMarked: () -> Unit = {}, onClose: () -> Unit) {
    var item by remember { mutableStateOf(homework) }
    var index by remember { mutableIntStateOf(0) }
    val pages: SnapshotStateMap<String, PageMarking> = remember { mutableStateMapOf() }
    var eraser by remember { mutableStateOf(false) }
    var color by remember { mutableStateOf(MarkingColors.first()) }
    var busy by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var leave by remember { mutableStateOf(false) }
    var subjectMenu by remember { mutableStateOf(false) }
    val subjects by produceState(emptyList<TeacherSubject>()) { value = try { api.subjects() } catch (failure: CancellationException) { throw failure } catch (_: Exception) { emptyList() } }
    val scope = rememberCoroutineScope()
    val page = item.pages[index.coerceIn(0, item.pages.lastIndex)]
    val state = pages[page.id]
    val dirty = pages.values.any { it.dirty }
    val wide = LocalLessonWidth.current > Layout.RootNavigationMobile
    suspend fun load(target: HomeworkPage): PageMarking {
        pages[target.id]?.let { return it }
        val strokes = api.homeworkMarking(target.id).strokes
        val baked = bakedMarking(target, strokes)
        val bytes = api.noteImage((if (baked) target.correction!! else target.original).id)
        val base = withContext(Dispatchers.Default) { decodeNoteImage(bytes) } ?: error("사진을 열지 못했어요.")
        return pages.getOrPut(target.id) { PageMarking(base, baked, strokes) }
    }
    LaunchedEffect(page.id) { try { load(page) } catch (failure: Throwable) { error = message(failure) } }
    fun change(next: List<HomeworkStroke>) { pages[page.id]?.let { pages[page.id] = it.copy(strokes = next, history = it.history + listOf(it.strokes), dirty = true) } }
    fun undo() { pages[page.id]?.takeIf { it.history.isNotEmpty() }?.let { pages[page.id] = it.copy(strokes = it.history.last(), history = it.history.dropLast(1), dirty = true) } }
    fun save(draft: Boolean) {
        if (busy) return
        busy = true; error = null; notice = null
        scope.launch {
            try {
                val saved = mutableMapOf<String, ClassNoteImage>()
                for (target in item.pages) {
                    val known = pages[target.id]
                    // Saved pages: the ones touched here, and on a final save also drafts that were not opened in this session.
                    if (!(known?.dirty == true || (!draft && target.draft))) continue
                    val entry = known ?: load(target)
                    if (entry.strokes.isEmpty() && !entry.baked) continue
                    val bytes = withContext(Dispatchers.Default) { flattenMarking(entry.base, entry.strokes) } ?: error("첨삭 이미지를 만들지 못했어요.")
                    saved[target.id] = api.saveHomeworkMarking(target.id, bytes, draft, if (entry.baked) emptyList() else entry.strokes, newRequestId())
                    // A baked page continues from what was just saved.
                    pages[target.id] = if (entry.baked) PageMarking(withContext(Dispatchers.Default) { decodeNoteImage(bytes) } ?: entry.base, true, emptyList()) else entry.copy(dirty = false)
                }
                pages.keys.toList().forEach { id -> pages[id]?.let { if (it.dirty) pages[id] = it.copy(dirty = false) } }
                item = item.copy(status = if (!draft && saved.isNotEmpty()) "marked" else item.status,
                    pages = item.pages.map { entry -> saved[entry.id]?.let { entry.copy(correction = it, draft = draft) } ?: entry })
                if (!draft && saved.isNotEmpty()) onMarked()
                notice = if (draft) Copy.HomeworkDraftSaved else Copy.HomeworkMarkingSaved
            } catch (failure: Throwable) { error = message(failure) }
            finally { busy = false }
        }
    }
    fun close() { if (dirty) leave = true else onClose() }
    BackHandler(onBack = ::close)
    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(Space.S12), verticalArrangement = Arrangement.spacedBy(Space.S8), itemVerticalAlignment = Alignment.CenterVertically) {
        RoundButton("back", "목록으로", onClick = ::close)
        Text(Copy.HomeworkMarkingTitle.replace("{name}", item.studentName), style = MaterialTheme.typography.titleMedium, fontWeight = DesignWeight.Bold, color = Palette.Ink)
        Box {
            Row(Modifier.clip(RoundedCornerShape(Radius.R8)).clickable(enabled = subjects.isNotEmpty(), role = Role.Button) { subjectMenu = true }
                .semantics { contentDescription = Copy.HomeworkSetSubject }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S4)) {
                HomeworkSubjectTag(item.subject?.name)
                if (subjects.isNotEmpty()) DesignIcon("chevron", Modifier.size(Space.S16).rotate(90f), Palette.Muted)
            }
            DropdownMenu(subjectMenu, { subjectMenu = false }) {
                subjects.forEach { subject ->
                    DropdownMenuItem({ Text(subject.name) }, {
                        subjectMenu = false
                        scope.launch { try { item = api.setHomeworkSubject(item.id, subject.id).let { updated -> item.copy(subject = updated.subject) } } catch (failure: Throwable) { error = message(failure) } }
                    })
                }
            }
        }
        Text(item.submittedLabel(), style = MaterialTheme.typography.bodySmall, color = Palette.Muted)
        Spacer(Modifier.weight(1f))
        HomeworkAction(Copy.HomeworkSaveDraft, quiet = true, enabled = !busy && dirty) { save(true) }
        HomeworkAction(if (busy) Copy.HomeworkSaving else Copy.HomeworkSaveMarking, enabled = !busy && (dirty || item.pages.any { it.draft })) { save(false) }
    }
    (error ?: notice)?.let {
        Text(it, Modifier.fillMaxWidth().background(if (error != null) Palette.DangerSurface else Palette.LiveSuccessBackground, RoundedCornerShape(Radius.R10)).padding(horizontal = Space.S16, vertical = Space.S8),
            style = MaterialTheme.typography.bodySmall, fontWeight = DesignWeight.SemiBold, color = if (error != null) Palette.ErrorInk else Palette.LiveSuccessText)
    }
    val strip: @Composable () -> Unit = {
        PageStrip(api, item.pages, index, vertical = wide, mark = { if (it.draft) Copy.HomeworkDraftTag else if (it.correction != null) Copy.HomeworkStatusMarked else null }) { index = it }
    }
    // On phones the tools sit above the photo: the page is taller than the screen and the photo takes the drag gestures.
    val tools: @Composable () -> Unit = {
        Surface(color = Palette.White, border = BorderStroke(1.5.dp, Palette.Line), shape = PillShape) {
            Row(Modifier.padding(Space.S4), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S4)) {
                MarkingTool("pen", Copy.HomeworkPen, on = !eraser) { eraser = false }
                MarkingTool("eraser", Copy.HomeworkEraser, on = eraser) { eraser = true }
                MarkingTool("undo", Copy.HomeworkUndo, on = false, enabled = state?.history?.isNotEmpty() == true, onClick = ::undo)
                MarkingColors.forEachIndexed { position, value ->
                    val on = color == value
                    Box(Modifier.size(Space.S40).clip(CircleShape).then(if (on) Modifier.border(Space.S2, Brand, CircleShape) else Modifier)
                        .clickable(role = Role.RadioButton) { color = value; eraser = false }.semantics { selected = on; contentDescription = if (position == 0) "빨간색" else "파란색" },
                        contentAlignment = Alignment.Center) { Box(Modifier.size(22.dp).background(markingColor(value), CircleShape)) }
                }
            }
        }
    }
    val stage: @Composable (Modifier) -> Unit = { modifier ->
        Column(modifier.background(Palette.RoomStageEmpty, RoundedCornerShape(Radius.R20)).padding(Space.S16), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S12)) {
            if (!wide) tools()
            if (state != null) key(page.id) {
                MarkingCanvas(state.base, state.strokes, eraser, color, "${pageLabel(index)} 숙제 사진", ::change)
            } else Box(Modifier.fillMaxWidth().heightIn(min = 240.dp), contentAlignment = Alignment.Center) { Text("사진을 불러오는 중이에요.", color = Palette.Muted) }
            if (wide) tools()
        }
    }
    if (wide) Row(horizontalArrangement = Arrangement.spacedBy(Space.S16), verticalAlignment = Alignment.Top) { strip(); stage(Modifier.weight(1f)) }
    else { strip(); stage(Modifier.fillMaxWidth()) }
    if (leave) AlertDialog(onDismissRequest = { leave = false }, title = { Text(Copy.HomeworkLeaveMarking) },
        confirmButton = { TextButton(onClick = { leave = false; onClose() }) { Text(Copy.HomeworkLeaveAction) } },
        dismissButton = { TextButton(onClick = { leave = false }) { Text("취소") } })
}

@Composable
private fun MarkingTool(icon: String, label: String, on: Boolean, enabled: Boolean = true, onClick: () -> Unit) {
    Surface(onClick = onClick, enabled = enabled, shape = PillShape, color = if (on) Brand else Color.Transparent,
        modifier = Modifier.heightIn(min = Space.S40).alpha(if (enabled) 1f else .4f).semantics { selected = on }) {
        Row(Modifier.padding(horizontal = Space.S12), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) {
            DesignIcon(icon, Modifier.size(18.dp), if (on) Palette.White else Palette.Ink)
            Text(label, style = MaterialTheme.typography.labelMedium, fontWeight = DesignWeight.Bold, color = if (on) Palette.White else Palette.Ink)
        }
    }
}

/** The page photo with a drawing layer; strokes use 0–1 page coordinates so they fit any size. */
@Composable
private fun MarkingCanvas(photo: ImageBitmap, strokes: List<HomeworkStroke>, eraser: Boolean, color: String, label: String, onChange: (List<HomeworkStroke>) -> Unit) {
    var draft by remember { mutableStateOf<HomeworkStroke?>(null) }
    val latest by rememberUpdatedState(strokes)
    val erasing by rememberUpdatedState(eraser)
    val pen by rememberUpdatedState(color)
    val commit by rememberUpdatedState(onChange)
    Box(Modifier.widthIn(max = 560.dp).fillMaxWidth().aspectRatio(photo.width / photo.height.toFloat()).clip(RoundedCornerShape(Radius.R8)).background(Palette.White)) {
        Image(photo, label, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds)
        Canvas(Modifier.fillMaxSize().testTag("homework-marking").pointerInput(Unit) {
            awaitEachGesture {
                val down = awaitFirstDown()
                down.consume()
                fun x(offset: Offset) = (offset.x / size.width).coerceIn(0f, 1f).toDouble()
                fun y(offset: Offset) = (offset.y / size.height).coerceIn(0f, 1f).toDouble()
                fun erase(offset: Offset) { latest.filterNot { strokeNear(it, x(offset), y(offset)) }.let { if (it.size != latest.size) commit(it) } }
                var current = if (erasing) null else HomeworkStroke(pen, MarkingWidth, listOf(x(down.position), y(down.position)))
                if (current == null) erase(down.position) else draft = current
                while (true) {
                    val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                    if (!change.pressed) break
                    change.consume()
                    val stroke = current
                    if (stroke == null) erase(change.position)
                    else { current = stroke.copy(points = stroke.points + listOf(x(change.position), y(change.position))); draft = current }
                }
                current?.let { commit(latest + it) }
                draft = null
            }
        }) { drawMarking(draft?.let { strokes + it } ?: strokes) }
    }
}

// ---- Lesson room: the 숙제 tab ---------------------------------------------------------------------------------------

/**
 * The student's homework inside the lesson. Pressing a page puts the homework on stage as a document;
 * 첨삭 저장 keeps the stage with the teacher's writing as that page's marking.
 */
@Composable
internal fun RoomHomework(
    api: ThinkMeetApi, studentId: String, studentName: String, sharedMaterialId: String?, sharedPage: Int?, connected: Boolean,
    /** Puts the material's page on stage; false when the teacher kept what was showing. */
    open: suspend (materialId: String, page: Int) -> Boolean,
    /** The stage with its annotations as a JPEG; null while nothing can be captured. */
    capture: (suspend () -> ByteArray)?,
    report: (Throwable) -> Unit,
    /** The homework on stage with its material id; owned by the room so it survives closing the panel. */
    opened: Pair<Homework, String>?, onOpened: (Pair<Homework, String>) -> Unit,
) {
    var refresh by remember { mutableIntStateOf(0) }
    var retry by remember { mutableIntStateOf(0) }
    val list = loadNote(studentId to refresh, retry) { api.homework(studentId = studentId) }
    var busy by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val showing = opened?.takeIf { it.second == sharedMaterialId }
    fun run(action: suspend () -> Unit) {
        if (busy) return
        busy = true; notice = null
        scope.launch { try { action() } catch (failure: Throwable) { report(failure) } finally { busy = false } }
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Space.S12)) {
        if (showing != null) DesignButton(if (busy) Copy.HomeworkSaving else Copy.RoomHomeworkSave, {
            val page = showing.first.pages.getOrNull((sharedPage ?: 1) - 1)
            val read = capture
            if (page != null && read != null) run {
                api.saveHomeworkMarking(page.id, read(), false, emptyList(), newRequestId())
                notice = Copy.RoomHomeworkSaved; refresh++
            }
        }, Modifier.fillMaxWidth(), enabled = !busy && capture != null, icon = { DesignIcon("checkSquare", Modifier.size(18.dp), Palette.White) })
        notice?.let {
            Text(it, Modifier.fillMaxWidth().background(Palette.LiveSuccessBackground, RoundedCornerShape(Radius.R10)).padding(Space.S10), style = MaterialTheme.typography.bodySmall, color = Palette.LiveSuccessText)
        }
        val items = list.value
        if (items == null) NoteLoadStatus(list.error) { retry++ }
        else if (items.isEmpty()) Text(Copy.RoomHomeworkEmpty.replace("{name}", studentName), style = MaterialTheme.typography.bodySmall, color = Palette.Muted)
        else {
            Text(Copy.RoomHomeworkHint, style = MaterialTheme.typography.bodySmall, color = Palette.Muted)
            items.forEach { item ->
                key(item.id) {
                    val active = showing?.first?.id == item.id
                    Column(Modifier.fillMaxWidth().background(Palette.Canvas, RoundedCornerShape(Radius.R14)).then(if (active) Modifier.border(1.6.dp, Brand, RoundedCornerShape(Radius.R14)) else Modifier).padding(Space.S12),
                        verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                            HomeworkSubjectTag(item.subject?.name)
                            Text("${item.submittedLabel()} · 사진 ${pagesLabel(item.pages.size)}", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = Palette.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            item.StatusChip(student = false)
                        }
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                            item.pages.forEachIndexed { position, page ->
                                val on = active && sharedPage == position + 1
                                Column(Modifier.width(64.dp).clip(RoundedCornerShape(Radius.R10)).then(if (on) Modifier.border(Space.S2, Brand, RoundedCornerShape(Radius.R10)) else Modifier)
                                    .clickable(enabled = !busy && connected, role = Role.Button) {
                                        run {
                                            val material = api.openHomeworkMaterial(item.id)
                                            if (open(material.id, position + 1)) onOpened(item to material.id)
                                        }
                                    }.semantics { selected = on; contentDescription = "${item.submittedLabel()} ${pageLabel(position)} 화면에 띄우기" }.padding(Space.S4),
                                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S2)) {
                                    HomeworkImage(api, page.shownImageId(), null, Modifier.fillMaxWidth().aspectRatio(.75f).clip(RoundedCornerShape(Radius.R8)).border(Space.S1, Palette.Line, RoundedCornerShape(Radius.R8)))
                                    Text(pageLabel(position), style = MaterialTheme.typography.labelSmall, color = if (on) Brand else Palette.Muted)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
