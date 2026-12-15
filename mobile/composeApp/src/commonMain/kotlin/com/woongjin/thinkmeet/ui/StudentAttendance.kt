package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.woongjin.thinkmeet.data.StudentAttendanceInput
import com.woongjin.thinkmeet.data.StudentAttendanceMonth
import com.woongjin.thinkmeet.data.StudentAttendanceReason
import com.woongjin.thinkmeet.data.StudentAttendanceRow
import com.woongjin.thinkmeet.data.StudentAttendanceStatus
import com.woongjin.thinkmeet.data.ThinkMeetApi
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.Brand
import com.woongjin.thinkmeet.design.DesignAvatar
import com.woongjin.thinkmeet.design.DesignButton
import com.woongjin.thinkmeet.design.DesignIcon
import com.woongjin.thinkmeet.design.DesignWeight
import com.woongjin.thinkmeet.design.generated.DesignContent as Copy
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Component
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout
import com.woongjin.thinkmeet.design.generated.DesignTokens.LineHeight as Leading
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.number
import kotlinx.datetime.plus
import kotlinx.datetime.toLocalDateTime
import kotlin.math.roundToInt
import kotlin.time.Clock

private val weekdays = listOf("월", "화", "수", "목", "금", "토", "일")
private val statusLabels = linkedMapOf<StudentAttendanceStatus, String>(
    "PRESENT" to Copy.AttendancePresent, "LATE" to Copy.AttendanceLate, "ABSENT" to Copy.AttendanceAbsent,
)
private val reasonLabels = linkedMapOf<StudentAttendanceReason, String>(
    "DEVICE" to Copy.AttendanceDevice, "NETWORK" to Copy.AttendanceNetwork, "OTHER" to Copy.AttendanceOther,
)

private fun attendanceDate(value: String): String = localDateTime(value)?.date?.let {
    "${it.month.number}월 ${it.day}일 (${weekdays[it.dayOfWeek.ordinal]})"
} ?: "—"

/** [twoStates] offers only 출석 and 결석 (mockup rule: late arrival is read from the times, not a status). */
@Composable
internal fun AttendanceEditor(
    row: StudentAttendanceRow, dismiss: () -> Unit, save: suspend (StudentAttendanceInput) -> StudentAttendanceMonth,
    twoStates: Boolean = false, saved: (StudentAttendanceMonth) -> Unit,
) {
    var status by rememberSaveable { mutableStateOf(if (twoStates && row.status == "LATE") "PRESENT" else row.status) }
    var reason by rememberSaveable { mutableStateOf(row.reason) }
    var memo by rememberSaveable { mutableStateOf(row.memo.orEmpty()) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    Dialog(onDismissRequest = { if (!busy) dismiss() }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        BoxWithConstraints(Modifier.fillMaxWidth().imePadding().padding(Space.S20), contentAlignment = Alignment.Center) {
            val dialogHeight = maxHeight
            Surface(Modifier.widthIn(max = Layout.AttendanceDialogWidth).fillMaxWidth().heightIn(max = dialogHeight),
                color = Palette.White, shape = RoundedCornerShape(Component.StatusCardRadius)) {
                Column(Modifier.verticalScroll(rememberScrollState()).padding(if (maxWidth < Layout.AttendanceDialogWidth) Space.S20 else Space.S28),
                    verticalArrangement = Arrangement.spacedBy(Space.S16)) {
                    Column {
                        Text(Copy.AttendanceEdit, Modifier.semantics { heading() },
                            fontSize = Type.Heading, lineHeight = Leading.Heading, fontWeight = DesignWeight.Bold)
                        Text("${attendanceDate(row.startsAt)} · ${row.lessonTitle}", fontSize = Type.Support, color = Palette.Muted)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                        EditLabel(Copy.AttendanceTitle)
                        Row(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
                            statusLabels.filterKeys { !twoStates || it != "LATE" }.forEach { (value, label) ->
                                val selected = status == value
                                Surface(Modifier.weight(1f), color = if (selected) Brand else Palette.AttendanceCanvas,
                                    shape = RoundedCornerShape(Component.CardRadius)) {
                                    Box(Modifier.heightIn(min = Component.InputHeight).selectable(selected, enabled = !busy,
                                        role = Role.RadioButton, onClick = { status = value }), contentAlignment = Alignment.Center) {
                                        Text(label, color = if (selected) Palette.White else Palette.Ink, fontWeight = DesignWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                        EditLabel(Copy.AttendanceReason)
                        @OptIn(ExperimentalLayoutApi::class)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(Space.S8), verticalArrangement = Arrangement.spacedBy(Space.S4)) {
                            reasonLabels.forEach { (value, label) ->
                                val active = reason == value
                                Surface(onClick = { reason = if (active) null else value }, enabled = !busy,
                                    modifier = Modifier.semantics { selected = active },
                                    color = if (active) Palette.Selection else Palette.White,
                                    border = BorderStroke(Space.S1, if (active) Brand else Palette.Line),
                                    shape = RoundedCornerShape(Component.StatusCardRadius)) {
                                    Text(label, Modifier.padding(horizontal = Space.S12, vertical = Space.S8),
                                        fontSize = Type.Support, color = if (active) Brand else Palette.Ink)
                                }
                            }
                        }
                    }
                    androidx.compose.foundation.text.BasicTextField(
                        value = memo, onValueChange = { if (it.length <= 500) memo = it }, enabled = !busy,
                        modifier = Modifier.fillMaxWidth().semantics { contentDescription = Copy.AttendanceMemo },
                        minLines = 2, maxLines = 4,
                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = Palette.Ink),
                        decorationBox = { field ->
                            Column(verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                                EditLabel(Copy.AttendanceMemo)
                                Surface(color = Palette.AttendanceCanvas, shape = RoundedCornerShape(Component.CardRadius)) {
                                    Box(Modifier.fillMaxWidth().padding(Space.S12)) { field() }
                                }
                            }
                        },
                    )
                    error?.let { Text(it, color = Palette.DangerText) }
                    Row(horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
                        DesignButton(Copy.AttendanceCancel, dismiss, Modifier.weight(1f), enabled = !busy, secondary = true)
                        DesignButton(if (busy) Copy.AttendanceSaving else Copy.AttendanceSave, {
                            if (!busy) {
                                busy = true
                                error = null
                                scope.launch {
                                    try {
                                        saved(save(StudentAttendanceInput(status = status, reason = reason, memo = memo)))
                                    } catch (cancelled: CancellationException) {
                                        throw cancelled
                                    } catch (failure: Exception) {
                                        error = failure.message ?: Copy.AttendanceSaveError
                                    } finally {
                                        busy = false
                                    }
                                }
                            }
                        }, Modifier.weight(1f), enabled = !busy)
                    }
                }
            }
        }
    }
}

@Composable
private fun EditLabel(label: String) {
    Text(label, color = Palette.Muted, fontSize = Type.Support, fontWeight = DesignWeight.SemiBold)
}
