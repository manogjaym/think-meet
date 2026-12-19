package com.woongjin.thinkmeet.meeting

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.MeetingSnapshot
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.DesignIcon
import com.woongjin.thinkmeet.design.DesignWeight
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import com.woongjin.thinkmeet.platform.MediaController
import com.woongjin.thinkmeet.platform.MediaState
import com.woongjin.thinkmeet.ui.LessonText
import kotlinx.coroutines.delay
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.Instant

/**
 * Mockup lesson room (web: components/meeting/Room.tsx). True inside a lesson that uses lesson modes:
 * tiles take the room colours and name tags ("나", "나 (선생님)", "○○○ 선생님"), and the teacher keeps
 * tile controls at phone width because there is no call bar.
 */
internal val LocalRoomLayout = staticCompositionLocalOf { false }

private val Pill = RoundedCornerShape(percent = 50)

private fun clock(iso: String): String = runCatching {
    val time = Instant.parse(iso).toLocalDateTime(TimeZone.of("Asia/Seoul"))
    "${time.hour.toString().padStart(2, '0')}:${time.minute.toString().padStart(2, '0')}"
}.getOrDefault("")

/** Lesson time as mm:ss (or h:mm:ss once over an hour), following the server clock. */
@Composable
private fun roomElapsed(startedAt: String?, serverTime: String?): String {
    val receivedAt = remember(serverTime) { Clock.System.now() }
    val serverAt = remember(serverTime) { serverTime?.let { runCatching { Instant.parse(it) }.getOrNull() } }
    val started = remember(startedAt) { startedAt?.let { runCatching { Instant.parse(it) }.getOrNull() } }
    var now by remember(serverTime) { mutableStateOf(receivedAt) }
    LaunchedEffect(startedAt, serverTime) {
        now = receivedAt
        while (true) { delay(1000); now = Clock.System.now() }
    }
    val seconds = if (started != null && serverAt != null) {
        ((serverAt - started) + (now - receivedAt).coerceAtLeast(Duration.ZERO)).inWholeSeconds.coerceAtLeast(0)
    } else 0L
    val hours = seconds / 3600
    val mins = ((seconds % 3600) / 60).toString().padStart(2, '0')
    val secs = (seconds % 60).toString().padStart(2, '0')
    return if (hours > 0) "$hours:$mins:$secs" else "$mins:$secs"
}

/**
 * Room header (light theme for both teacher and student).
 * Teacher: student, subject, timer, then chat, subject and end.
 * Student: leave, lesson name, mic/camera toggles and timer.
 */
@Composable
internal fun RoomTopBar(
    lesson: Lesson, host: Boolean, subject: String?, startedAt: String?, serverTime: String?, showTimer: Boolean, recording: Boolean,
    connected: Boolean, reconnecting: Boolean, unread: Int, chatOpen: Boolean, microphone: Boolean, camera: Boolean, compact: Boolean,
    /** Student's own microphone and camera toggles. */
    onMicrophone: (() -> Unit)?, onCamera: (() -> Unit)?,
    onChat: () -> Unit, onSubject: (() -> Unit)?, subjectEnabled: Boolean, onEnd: () -> Unit, onLeave: () -> Unit,
    /** Active shared material/screen shown compactly inside the title bar instead of a stage banner. */
    shareLabel: String? = null, onStopShare: (() -> Unit)? = null,
) {
    val ink = Palette.Ink
    val shareChip: @Composable (Modifier, Boolean) -> Unit = { chipModifier, inlineTextOnly ->
        if (shareLabel != null) {
            if (inlineTextOnly) {
                Row(chipModifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S4)) {
                    DesignIcon("screen", Modifier.size(12.dp), Palette.Primary)
                    androidx.compose.material3.Text(shareLabel, Modifier.weight(1f, fill = false), color = Palette.Primary,
                        fontSize = 11.sp, lineHeight = 14.sp, fontWeight = DesignWeight.SemiBold, maxLines = 1,
                        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                    if (onStopShare != null) Surface(onClick = onStopShare, shape = Pill, color = Palette.ControlActive) {
                        Box(Modifier.height(22.dp).padding(horizontal = Space.S6), contentAlignment = Alignment.Center) {
                            androidx.compose.material3.Text("공유 중지", color = Palette.PrimaryPressed, fontSize = 10.5.sp, lineHeight = 13.sp, fontWeight = DesignWeight.Bold, maxLines = 1, softWrap = false)
                        }
                    }
                }
            } else {
                Row(chipModifier.background(Palette.ControlActive, Pill).padding(horizontal = Space.S8, vertical = Space.S2),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) {
                    DesignIcon("screen", Modifier.size(13.dp), Palette.PrimaryPressed)
                    androidx.compose.material3.Text(shareLabel, Modifier.weight(1f, fill = false), color = Palette.PrimaryPressed,
                        fontSize = 11.5.sp, lineHeight = 16.sp, fontWeight = DesignWeight.SemiBold, maxLines = 1,
                        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                    if (onStopShare != null) Surface(onClick = onStopShare, shape = Pill, color = Palette.White) {
                        Box(Modifier.height(24.dp).padding(horizontal = Space.S8), contentAlignment = Alignment.Center) {
                            androidx.compose.material3.Text("공유 중지", color = Palette.PrimaryPressed, fontSize = 11.sp, lineHeight = 14.sp, fontWeight = DesignWeight.Bold, maxLines = 1, softWrap = false)
                        }
                    }
                }
            }
        }
    }
    Column(Modifier.fillMaxWidth().background(Palette.White)) {
        Row(Modifier.fillMaxWidth().height(if (!compact) Space.S64 else 60.dp).padding(horizontal = if (compact) Space.S16 else Space.S24),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (compact) Space.S8 else Space.S12)) {
            if (!host) Surface(onClick = onLeave, modifier = Modifier.size(Space.S40), shape = CircleShape, color = Palette.Canvas) {
                Box(contentAlignment = Alignment.Center) { DesignIcon("home", Modifier.size(Space.S20), Palette.Ink, DesignContent.RoomLeaveAction) }
            }
            val title = if (host) lesson.students.joinToString(", ") { it.name }.ifBlank { lesson.title }
                else "${subject ?: DesignContent.RoomOneToOne} · ${DesignContent.RoomTeacherName.replace("{teacher}", lesson.teacher.name)}"
            val name: @Composable (Modifier) -> Unit = { modifier ->
                androidx.compose.material3.Text(title, modifier, color = ink, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                    fontSize = if (compact) Type.Body else Type.Heading, lineHeight = (if (compact) Type.Body else Type.Heading) * 1.4f, fontWeight = DesignWeight.Bold)
            }
            val timer: @Composable () -> Unit = {
                if (showTimer) Row(Modifier.background(Palette.Danger.copy(alpha = .12f), Pill).padding(horizontal = if (compact) Space.S8 else Space.S12, vertical = Space.S2),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) {
                    if (!host) Box(Modifier.size(Space.S8).background(Palette.Danger, CircleShape))
                    androidx.compose.material3.Text(roomElapsed(startedAt, serverTime), color = Palette.Danger,
                        fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f, fontWeight = DesignWeight.Bold, maxLines = 1, softWrap = false)
                }
            }
            val rec: @Composable () -> Unit = {
                if (recording) Row(Modifier.background(Palette.Danger.copy(alpha = .18f), RoundedCornerShape(Corner.R8)).padding(horizontal = Space.S8, vertical = Space.S4)
                    .semantics { contentDescription = DesignContent.RecordingActive }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) {
                    Box(Modifier.size(7.dp).background(Palette.Danger, CircleShape))
                    LessonText("REC", color = ink, fontSize = Type.Caption)
                }
            }
            val status: @Composable () -> Unit = {
                if (!connected) LessonText(if (reconnecting) "재연결 중" else "연결 중", color = Palette.Pending, fontSize = Type.Caption, fontWeight = DesignWeight.SemiBold)
            }
            val chips: @Composable () -> Unit = {
                LessonText(subject ?: DesignContent.RoomSubjectNone,
                    Modifier.background(if (subject != null) Palette.ControlActive else Palette.SubjectPendingSurface, RoundedCornerShape(Corner.R8)).padding(horizontal = if (compact) Space.S8 else Space.S10, vertical = Space.S2),
                    color = if (subject != null) Palette.Primary else Palette.SubjectPendingText, fontSize = Type.Caption, fontWeight = DesignWeight.Bold)
                timer(); rec(); status()
            }
            // The left group takes what the buttons leave. Phone width: the name gets its own line above the chips/share subtitle.
            if (!host && compact) Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) {
                    name(Modifier.weight(1f, fill = false)); status()
                }
                shareChip(Modifier.fillMaxWidth(), true)
            } else if (!host) Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                name(Modifier.weight(1f, fill = false))
                shareChip(Modifier.widthIn(max = 280.dp), false)
                status()
            } else if (compact) Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Space.S2)) {
                name(Modifier)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) { chips() }
            } else Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
                name(Modifier.weight(1f, fill = false)); chips(); shareChip(Modifier.widthIn(max = 300.dp), false)
            }
            if (host) {
                Box {
                    Surface(onClick = onChat, modifier = Modifier.size(if (compact) Space.S40 else Space.S44).semantics { selected = chatOpen }, shape = CircleShape,
                        color = if (chatOpen) Palette.ControlActive else Palette.Canvas) {
                        Box(contentAlignment = Alignment.Center) {
                            DesignIcon("chat", Modifier.size(Space.S22), if (chatOpen) Palette.Primary else Palette.Ink,
                                if (unread > 0) "채팅, 읽지 않은 메시지 ${unread}개" else DesignContent.RoomChat)
                        }
                    }
                    if (unread > 0) LessonText(if (unread > 99) "99+" else "$unread", Modifier.align(Alignment.TopEnd).background(Palette.Danger, Pill).padding(horizontal = Space.S5),
                        color = Palette.White, fontSize = Type.Caption, fontWeight = DesignWeight.Bold)
                }
                if (onSubject != null) Surface(onClick = onSubject, enabled = subjectEnabled,
                    modifier = Modifier.height(if (compact) Space.S40 else Space.S44).widthIn(max = if (compact) 128.dp else 200.dp)
                        .semantics { contentDescription = if (subject != null) "${DesignContent.MeetingMaterialsSubject}: $subject" else DesignContent.MeetingMaterialsSubject },
                    shape = Pill,
                    color = Palette.White.copy(alpha = if (subjectEnabled) 1f else .5f), border = BorderStroke(1.6.dp, Palette.Primary)) {
                    Row(Modifier.padding(horizontal = if (compact) Space.S12 else Space.S20), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) {
                        if (!compact) DesignIcon("book", Modifier.size(Space.S18), Palette.Primary)
                        androidx.compose.material3.Text(DesignContent.MeetingMaterialsSubject, color = Palette.Primary,
                            fontSize = if (compact) Type.Caption else Type.Support, lineHeight = (if (compact) Type.Caption else Type.Support) * 1.5f,
                            fontWeight = DesignWeight.Bold, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                    }
                }
                Surface(onClick = onEnd, modifier = Modifier.height(if (compact) Space.S40 else Space.S44), shape = Pill, color = Palette.Danger) {
                    Box(Modifier.padding(horizontal = if (compact) Space.S12 else Space.S20), contentAlignment = Alignment.Center) {
                        LessonText(DesignContent.RoomEnd, color = Palette.White, fontSize = if (compact) Type.Caption else Type.Support, fontWeight = DesignWeight.Bold)
                    }
                }
            } else {
                RoomDevice(if (microphone) "mic" else "micOff", if (microphone) DesignContent.RoomMicOn else DesignContent.RoomMicOff, microphone, onMicrophone)
                RoomDevice(if (camera) "video" else "videoOff", if (camera) DesignContent.RoomCamOn else DesignContent.RoomCamOff, camera, onCamera)
                rec(); timer()
            }
        }
        if (host && compact && shareLabel != null) {
            Box(Modifier.fillMaxWidth().padding(start = Space.S16, end = Space.S16, bottom = Space.S6)) {
                shareChip(Modifier.fillMaxWidth(), false)
            }
        }
        Box(Modifier.fillMaxWidth().height(Space.S1).background(Palette.Line))
    }
}

@Composable
private fun RoomDevice(icon: String, label: String, on: Boolean, onClick: (() -> Unit)?) {
    val background = if (on) Palette.Canvas else Palette.MicMuted
    val tint = if (on) Palette.Ink else Palette.MeetingMutedInk
    if (onClick != null) Surface(onClick = onClick, modifier = Modifier.size(Space.S40).semantics { selected = !on }, shape = CircleShape, color = background) {
        Box(contentAlignment = Alignment.Center) { DesignIcon(icon, Modifier.size(Space.S20), tint, label) }
    } else Surface(modifier = Modifier.size(Space.S40), shape = CircleShape, color = background) {
        Box(contentAlignment = Alignment.Center) { DesignIcon(icon, Modifier.size(Space.S20), tint, label) }
    }
}

/** Faces side by side (stacked at phone width): greeting before the lesson starts and whenever nothing is shared. */
@Composable
internal fun RoomFaces(
    lesson: Lesson, user: User, snapshot: MeetingSnapshot?, media: MediaController, state: MediaState, compact: Boolean, modifier: Modifier,
    /** The teacher's status line and start button, or the student's hint. */
    footer: @Composable () -> Unit,
) {
    val host = lesson.teacher.id == user.id
    val others = if (host) lesson.students else listOf(lesson.teacher)
    val present = others.filter { person -> snapshot?.participants?.any { it.user.id == person.id && it.online } == true && state.participants.any { it.identity == person.id } }
    val reserveControls = !compact && LocalParticipantControls.current?.visibleFor(user.id, self = true, compact = compact) == true
    val controlsHeight = participantControlsHeight(compact, light = LocalLightStage.current)
    Column(modifier, verticalArrangement = Arrangement.spacedBy(Space.S12)) {
        val tiles: @Composable (Modifier) -> Unit = { cell ->
            if (present.isEmpty()) {
                val waitingBox: @Composable (Modifier) -> Unit = { boxModifier ->
                    Column(boxModifier.background(Palette.RoomStageEmpty, RoundedCornerShape(Corner.R20)).padding(Space.S16)
                        .semantics { liveRegion = LiveRegionMode.Polite }, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S16, Alignment.CenterVertically)) {
                        CircularProgressIndicator(Modifier.size(Space.S56), color = Palette.Primary, trackColor = Palette.AvatarSoft, strokeWidth = Space.S6)
                        LessonText(if (!host) DesignContent.RoomStudentWaitingTeacher else if (others.size == 1) DesignContent.RoomWaitingStudent.replace("{name}", others[0].name) else DesignContent.RoomWaitingStudentAny,
                            color = Palette.RoomWaitingText, fontSize = if (compact) Type.Body else Type.Heading, fontWeight = DesignWeight.Bold, textAlign = TextAlign.Center)
                    }
                }
                if (reserveControls) Column(cell, verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                    waitingBox(Modifier.weight(1f).fillMaxWidth())
                    Spacer(Modifier.height(controlsHeight))
                } else waitingBox(cell)
            } else present.take(2).forEach { person -> ParticipantTile(person, person.id == lesson.teacher.id, false, media, state, cell) }
            ParticipantTile(user, host, false, media, state, cell)
        }
        if (compact) Column(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Space.S12)) { tiles(Modifier.weight(1f).fillMaxWidth()) }
        else Row(Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(Space.S16)) { tiles(Modifier.weight(1f).fillMaxHeight()) }
        footer()
    }
}

/** Teacher's line under the faces: who is here, what happens next, and the one action for this moment. */
@Composable
internal fun RoomGreetBar(lesson: Lesson, snapshot: MeetingSnapshot?, subject: String?, compact: Boolean, enabled: Boolean, onStart: () -> Unit, onSubject: (() -> Unit)?) {
    val student = snapshot?.participants?.firstOrNull { it.online && it.user.id != lesson.teacher.id }
    val joinedAt = student?.let { entry -> (snapshot.lesson.participants + lesson.participants).firstOrNull { it.userId == entry.user.id }?.joinedAt }
    val chip: @Composable () -> Unit = {
        Row(Modifier.background(if (student != null) Palette.LiveSuccessBackground else Palette.NeutralChip, Pill).padding(horizontal = Space.S16, vertical = Space.S8),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S6)) {
            if (student != null) DesignIcon("check", Modifier.size(Space.S16), Palette.LiveSuccessText)
            LessonText(if (student != null) DesignContent.RoomAttended.replace("{name}", student.user.name).replace("{time}", joinedAt?.let(::clock).orEmpty()).replace("  ", " ") else DesignContent.RoomWaitingChip,
                color = if (student != null) Palette.LiveSuccessText else Palette.MutedAlt, fontSize = Type.Support, fontWeight = DesignWeight.Bold)
        }
    }
    val hint: @Composable (Modifier) -> Unit = { modifier ->
        LessonText(if (subject != null) DesignContent.RoomWaitingHint.replace("{subject}", subject) else DesignContent.RoomWaitingHintNoSubject,
            modifier, color = Palette.Muted, fontSize = Type.Support, fontWeight = DesignWeight.SemiBold)
    }
    val action: @Composable () -> Unit = {
        if (student != null) Box(Modifier.background(Palette.Primary.copy(alpha = if (enabled) .18f else 0f), RoundedCornerShape(Corner.R20)).padding(Space.S4)) {
            Surface(onClick = onStart, enabled = enabled, modifier = Modifier.height(if (compact) Space.S48 else Space.S52), shape = RoundedCornerShape(Corner.R16),
                color = Palette.Primary.copy(alpha = if (enabled) 1f else .5f)) {
                Box(Modifier.padding(horizontal = Space.S28), contentAlignment = Alignment.Center) { LessonText(DesignContent.RoomStart, color = Palette.White, fontSize = Type.Body, fontWeight = DesignWeight.Bold) }
            }
        } else if (onSubject != null) Surface(onClick = onSubject, modifier = Modifier.height(if (compact) Space.S48 else Space.S52), shape = RoundedCornerShape(Corner.R16),
            color = Palette.White, border = BorderStroke(Space.S2, Palette.Primary)) {
            Box(Modifier.padding(horizontal = Space.S28), contentAlignment = Alignment.Center) {
                LessonText(if (subject != null) DesignContent.RoomChangeSubject else DesignContent.MeetingMaterialsSubject, color = Palette.Primary, fontSize = Type.Body, fontWeight = DesignWeight.Bold)
            }
        }
    }
    if (compact) Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Space.S8)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) { chip(); Spacer(Modifier.weight(1f)); action() }
        if (student == null) hint(Modifier.fillMaxWidth())
    } else Row(Modifier.fillMaxWidth().heightIn(min = Space.S56), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S16)) {
        chip()
        if (student == null) hint(Modifier.weight(1f)) else Spacer(Modifier.weight(1f))
        action()
    }
}

/** Empty stage after the lesson started: how to put something on screen. */
@Composable
internal fun RoomStageGuide(modifier: Modifier) {
    Column(modifier.background(Palette.RoomStageEmpty, RoundedCornerShape(Corner.R20)).padding(Space.S24).semantics { liveRegion = LiveRegionMode.Polite },
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S12, Alignment.CenterVertically)) {
        Box(Modifier.size(Space.S64).background(Palette.White, CircleShape), contentAlignment = Alignment.Center) { DesignIcon("book", Modifier.size(30.dp), Palette.Primary) }
        LessonText(DesignContent.RoomStageGuideTitle, color = Palette.Ink, fontSize = Type.Heading, fontWeight = DesignWeight.Bold, textAlign = TextAlign.Center)
        LessonText(DesignContent.RoomStageGuideCopy, color = Palette.Muted, fontSize = Type.Support, fontWeight = DesignWeight.Medium, textAlign = TextAlign.Center)
    }
}

internal enum class MirroringState { Idle, Pending, Active }

/** One button under the materials panel: request, cancel the request, or end mirroring. */
@Composable
internal fun MirroringButton(state: MirroringState, enabled: Boolean, modifier: Modifier, onStart: () -> Unit, onStop: () -> Unit) {
    val (label, background, ink) = when (state) {
        MirroringState.Idle -> Triple(DesignContent.RoomMirroring, Palette.Primary, Palette.White)
        MirroringState.Pending -> Triple(DesignContent.RoomMirroringPending, Palette.ControlActive, Palette.Primary)
        MirroringState.Active -> Triple(DesignContent.RoomMirroringStop, Palette.White, Palette.Danger)
    }
    Surface(onClick = if (state == MirroringState.Idle) onStart else onStop, enabled = enabled, modifier = modifier.heightIn(min = Space.S52), shape = RoundedCornerShape(Corner.R16),
        color = background.copy(alpha = if (enabled) 1f else .5f), border = if (state == MirroringState.Active) BorderStroke(1.6.dp, Palette.Danger) else null) {
        Row(Modifier.padding(horizontal = Space.S12), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8, Alignment.CenterHorizontally)) {
            DesignIcon("screen", Modifier.size(Space.S18), ink)
            LessonText(label, color = ink, fontSize = Type.Support, fontWeight = DesignWeight.Bold)
        }
    }
}

/** Phone-width teacher: materials and mirroring under the stage, since there is no rail. */
@Composable
internal fun RoomActions(materialsOpen: Boolean, state: MirroringState, mirroringEnabled: Boolean, onMaterials: () -> Unit, onStart: () -> Unit, onStop: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(horizontal = Space.S16).padding(bottom = Space.S12), horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
        Surface(onClick = onMaterials, modifier = Modifier.weight(1f).heightIn(min = Space.S52).semantics { selected = materialsOpen }, shape = RoundedCornerShape(Corner.R16),
            color = Palette.White, border = BorderStroke(1.5.dp, if (materialsOpen) Palette.Primary else Palette.Line)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8, Alignment.CenterHorizontally)) {
                DesignIcon("folder", Modifier.size(Space.S18), if (materialsOpen) Palette.Primary else Palette.Ink)
                LessonText(DesignContent.RoomMaterials, color = if (materialsOpen) Palette.Primary else Palette.Ink, fontSize = Type.Support, fontWeight = DesignWeight.Bold)
            }
        }
        MirroringButton(state, mirroringEnabled, Modifier.weight(1f), onStart, onStop)
    }
}

/** Shown over the room until the first media connection is up. */
@Composable
internal fun RoomEntering(host: Boolean, teacher: String, compact: Boolean, modifier: Modifier) {
    Column(modifier.background(Palette.RoomCanvas).padding(Space.S24).semantics { liveRegion = LiveRegionMode.Polite },
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(Space.S20, Alignment.CenterVertically)) {
        CircularProgressIndicator(Modifier.size(88.dp), color = Palette.PrimarySoft, trackColor = Palette.White.copy(alpha = .14f), strokeWidth = Space.S7)
        val title = if (compact) Type.Title else Type.Display
        LessonText(DesignContent.EnteringTitle, color = Palette.White, fontSize = title, lineHeight = title * 1.3f, fontWeight = DesignWeight.Bold, textAlign = TextAlign.Center)
        LessonText(if (host) DesignContent.EnteringCopyTeacher else DesignContent.EnteringCopyStudent.replace("{teacher}", teacher),
            color = Palette.RoomSoftText, fontSize = if (compact) Type.Body else Type.Heading, fontWeight = DesignWeight.Medium, textAlign = TextAlign.Center)
        val steps: @Composable () -> Unit = {
            EnteringStep(DesignContent.EnteringStepChecked, Palette.Connected.copy(alpha = .18f), Palette.LiveSuccessBackground, check = true)
            EnteringStep(DesignContent.EnteringStepConnecting, Palette.PrimarySoft.copy(alpha = .3f), Palette.White)
            EnteringStep(if (host) DesignContent.EnteringStepStudent else DesignContent.EnteringStepTeacher, Palette.White.copy(alpha = .08f), Palette.RoomSoftText.copy(alpha = .7f))
        }
        if (compact) Column(Modifier.widthIn(max = 300.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Space.S12), horizontalAlignment = Alignment.CenterHorizontally) { steps() }
        else Row(horizontalArrangement = Arrangement.spacedBy(Space.S12)) { steps() }
    }
}

@Composable
private fun EnteringStep(label: String, background: Color, ink: Color, check: Boolean = false) {
    Row(Modifier.background(background, Pill).padding(horizontal = Space.S16, vertical = Space.S8), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
        if (check) DesignIcon("check", Modifier.size(Space.S16), ink)
        LessonText(label, color = ink, fontSize = Type.Support, fontWeight = DesignWeight.Bold)
    }
}

/** The teacher's light room needs dark system-bar icons; App.kt reads this for ConfigureSystemAppearance. */
internal val roomLightBars = mutableStateOf(false)
