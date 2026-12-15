package com.woongjin.thinkmeet.meeting

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.woongjin.thinkmeet.data.AssistanceSession
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner

@Composable
internal fun RemoteAssistanceControls(
    session: AssistanceSession, user: User, supported: Boolean, busy: Boolean, modifier: Modifier = Modifier,
    onApprove: () -> Unit, onDecline: () -> Unit, onStop: () -> Unit,
    requestCancel: Boolean = false, studentName: String? = null,
    /** False on iOS: the screen is shared without the over-other-apps pointer. */
    pointer: Boolean = true,
) {
    val student = session.studentId == user.id
    val light = LocalLightStage.current
    Surface(modifier, color = if (light) Palette.ControlActive else Palette.MeetingTile, shape = RoundedCornerShape(if (light) Corner.R20 else Corner.R8)) {
        Row(Modifier.padding(horizontal = Space.S12, vertical = Space.S8), verticalAlignment = Alignment.CenterVertically) {
            val status = when {
                student && !supported -> DesignContent.RemoteAssistUnsupported
                // The teacher's wording matches the stage guide ("{name} 학생의 수락을 기다리고 있어요").
                session.status == "pending" && !student -> DesignContent.MeetingMirroringWaiting
                session.status == "pending" -> DesignContent.RemoteAssistWaiting
                session.status == "approved" -> DesignContent.RemoteAssistPreparing
                student -> if (pointer) DesignContent.RemoteAssistActiveStudent else DesignContent.RemoteAssistActiveStudentIos
                else -> DesignContent.RemoteAssistActive
            }
            Text(if (!student && studentName != null) (if (session.status == "pending") "$studentName $status" else "$studentName · $status") else status,
                Modifier.weight(1f), style = MaterialTheme.typography.bodySmall, color = if (light) Palette.PrimaryPressed else Palette.MeetingText)
            TextButton(onClick = onStop, enabled = !busy || student) {
                Text(if (requestCancel) DesignContent.MeetingLessonCancelRequest else DesignContent.RemoteAssistStop, color = if (light) Palette.Primary else Palette.PrimaryOnDark)
            }
        }
    }
    if (student && session.status == "pending") MeetingLightTheme {
        AlertDialog(onDismissRequest = { if (!busy) onDecline() },
            title = { Text(DesignContent.RemoteAssistTitle) },
            text = { Text(if (!supported) DesignContent.RemoteAssistUnsupported else if (pointer) DesignContent.RemoteAssistConsent else DesignContent.RemoteAssistConsentIos) },
            confirmButton = { if (supported) TextButton(onClick = onApprove, enabled = !busy) { Text(DesignContent.RemoteAssistApprove) } },
            dismissButton = { TextButton(onClick = onDecline, enabled = !busy) { Text(DesignContent.RemoteAssistDecline) } })
    }
}
