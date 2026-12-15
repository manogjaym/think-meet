package com.woongjin.thinkmeet.meeting

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.woongjin.thinkmeet.data.MeetingSnapshot
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.DesignAvatar
import com.woongjin.thinkmeet.design.DesignIcon
import com.woongjin.thinkmeet.design.DesignWeight
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/**
 * meeting.private-lesson as seen by one viewer (web: lib/privateLesson.ts). The server hides content from waiting
 * students (they get no `studentId`) and stops their media; [hidden] keeps their tiles out of the private lesson.
 */
internal data class PrivateLessonView(val active: Boolean, val waiting: Boolean, val studentId: String?, private val teacherId: String?, private val observer: Boolean = false) {
    fun hidden(identity: String) = active && !observer && !waiting && identity != teacherId && identity != studentId
}

/** meeting.observer: [observer] viewers watch everyone and never wait. */
internal fun privateLessonView(snapshot: MeetingSnapshot?, userId: String, observer: Boolean = false): PrivateLessonView {
    val privateLesson = snapshot?.privateLesson ?: return PrivateLessonView(false, false, null, null)
    val teacherId = snapshot.lesson.teacher.id
    return PrivateLessonView(true, !observer && userId != teacherId && privateLesson.studentId != userId, privateLesson.studentId, teacherId, observer)
}

/** The owner picks the one student to teach; during a private lesson the same dialog changes the student or ends it. */
@Composable
internal fun PrivateLessonDialog(
    students: List<User>, currentStudentId: String?, connected: Boolean, endsShare: Boolean,
    onClose: () -> Unit, onSet: suspend (String?) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var selectedId by remember { mutableStateOf(currentStudentId) }
    var pending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val selected = students.firstOrNull { it.id == selectedId }
    fun submit(studentId: String?) {
        if (pending || !connected) return
        pending = true
        error = null
        scope.launch {
            try { onSet(studentId); onClose() }
            catch (failure: CancellationException) { throw failure }
            catch (failure: Exception) { error = failure.message ?: "요청을 처리하지 못했어요." }
            finally { pending = false }
        }
    }
    AlertDialog(
        onDismissRequest = { if (!pending) onClose() },
        title = { Text(DesignContent.MeetingPrivateTitle) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(Space.S12)) {
                Text(DesignContent.MeetingPrivateHelp)
                if (endsShare) Text(DesignContent.MeetingPrivateShareNotice)
                if (students.isEmpty()) Text(DesignContent.MeetingMirroringNoStudents)
                else Column(Modifier.heightIn(max = 240.dp).verticalScroll(rememberScrollState()).selectableGroup()) {
                    for (student in students) {
                        val checked = student.id == selected?.id
                        Row(
                            Modifier.fillMaxWidth().heightIn(min = Space.S44)
                                .selectable(checked, enabled = !pending, role = Role.RadioButton) { selectedId = student.id; error = null }
                                .padding(horizontal = Space.S8),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(Space.S8),
                        ) {
                            DesignAvatar(student.name, student.id, size = Space.S32, small = true)
                            Text(student.name, Modifier.weight(1f))
                            RadioButton(checked, onClick = null)
                        }
                    }
                }
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        dismissButton = {
            Row {
                TextButton(enabled = !pending, onClick = onClose) { Text("취소") }
                if (currentStudentId != null) TextButton(enabled = !pending && connected, onClick = { submit(null) }) { Text(DesignContent.MeetingPrivateEnd) }
            }
        },
        confirmButton = {
            Button(enabled = selected != null && selected.id != currentStudentId && connected && !pending, onClick = { submit(selected?.id) }) {
                Text(if (currentStudentId != null) DesignContent.MeetingPrivateChange else DesignContent.MeetingPrivateStart)
            }
        },
    )
}

/** Stage for every student who is not in the private lesson (web: PrivateLessonWaiting). */
@Composable
internal fun PrivateLessonWaiting(modifier: Modifier = Modifier) {
    val light = LocalLightStage.current
    Column(modifier.background(if (light) Palette.RoomStageEmpty else Palette.MeetingTile, RoundedCornerShape(if (light) Corner.R20 else Corner.R12))
        .then(if (light) Modifier else Modifier.border(Space.S1, Palette.MeetingBorder, RoundedCornerShape(Corner.R12)))
        .padding(Space.S24).semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S12, Alignment.CenterVertically)) {
        Box(Modifier.size(88.dp).background(if (light) Palette.ControlActive else Palette.MeetingMediaActive, CircleShape), contentAlignment = Alignment.Center) {
            DesignIcon("users", Modifier.size(34.dp), if (light) Palette.Primary else Palette.PrimaryOnDark)
        }
        Text(DesignContent.MeetingPrivateWaitingTitle, Modifier.padding(top = Space.S8).semantics { heading() }, textAlign = TextAlign.Center, color = if (light) Palette.Ink else Palette.MeetingText,
            style = MaterialTheme.typography.titleLarge.copy(fontSize = Type.Heading, lineHeight = Type.Heading * 1.4f), fontWeight = DesignWeight.Bold)
        Text(DesignContent.MeetingPrivateWaitingCopy, Modifier.widthIn(max = 420.dp), textAlign = TextAlign.Center, color = if (light) Palette.Muted else Palette.MeetingMuted,
            style = MaterialTheme.typography.bodyLarge.copy(fontSize = Type.Body, lineHeight = Type.Body * 1.5f))
    }
}

/** One line under the lesson modes for the teacher and the private student (web: PrivateLessonStatus). */
@Composable
internal fun PrivateLessonStatus(text: String, modifier: Modifier = Modifier, onEnd: (() -> Unit)? = null, enabled: Boolean = true) {
    val light = LocalLightStage.current
    Box(modifier, contentAlignment = Alignment.Center) { Row(Modifier.heightIn(min = Space.S36).background(if (light) Palette.ControlActive else Palette.MeetingShareBackground, RoundedCornerShape(if (light) Corner.R20 else Corner.R8))
        .padding(horizontal = Space.S14, vertical = Space.S4).semantics(mergeDescendants = onEnd == null) { liveRegion = LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8, Alignment.CenterHorizontally)) {
        DesignIcon("users", Modifier.size(17.dp), if (light) Palette.PrimaryPressed else Palette.MeetingShareText)
        Text(text, Modifier.weight(1f, fill = false), color = if (light) Palette.PrimaryPressed else Palette.MeetingShareText,
            style = MaterialTheme.typography.bodyMedium.copy(fontSize = Type.Support, lineHeight = Type.Support * 1.5f), fontWeight = DesignWeight.SemiBold)
        if (onEnd != null) Surface(onClick = onEnd, enabled = enabled, shape = RoundedCornerShape(if (light) Corner.R20 else Corner.R6),
            color = (if (light) Palette.White else Palette.MeetingShareText).copy(alpha = if (enabled) 1f else .55f), contentColor = if (light) Palette.PrimaryPressed else Palette.MeetingShareInk) {
            Box(Modifier.heightIn(min = Space.S28).padding(horizontal = Space.S10), contentAlignment = Alignment.Center) {
                Text(DesignContent.MeetingPrivateEnd, style = MaterialTheme.typography.labelMedium.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f),
                    fontWeight = DesignWeight.SemiBold, maxLines = 1)
            }
        }
    } }
}
