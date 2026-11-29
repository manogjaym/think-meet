package com.woongjin.thinkmeet

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.woongjin.thinkmeet.design.Brand
import com.woongjin.thinkmeet.design.DesignIcon
import com.woongjin.thinkmeet.design.Muted
import com.woongjin.thinkmeet.design.DesignWeight
import com.woongjin.thinkmeet.design.ThinkMeetTheme
import com.woongjin.thinkmeet.ui.LessonText
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type

/**
 * Bookpad build only: a slim bar above every screen whose button closes the app.
 * It takes the background of the screen below (white headers, dark meeting/camera) so the header looks only taller.
 */
@Composable
internal fun BookpadCloseFrame(activity: MainActivity, content: @Composable () -> Unit) {
    val pip = activity.pictureInPictureController?.state?.collectAsState()?.value
    // The system PiP window shows only the lesson video.
    val showBar = !activity.inPictureInPicture && pip?.active != true && pip?.transitioning != true
    val dark = activity.darkSystemBars
    var confirm by rememberSaveable { mutableStateOf(false) }
    val top = WindowInsets.safeDrawing.only(WindowInsetsSides.Top)
    Column(Modifier.fillMaxSize().background(if (dark) Palette.MeetingCanvas else Palette.White)) {
        if (showBar) ThinkMeetTheme {
            Box {
                BookpadCloseBar(dark) {
                    // A lesson or worksheet photo would be interrupted, so confirm first there.
                    if (dark) confirm = true else activity.finishAndRemoveTask()
                }
                // An open in-screen popup must be closed before the app: the first tap only closes the popup.
                // Not dimmed, like the meeting header whose scrim covers only the stage.
                activity.screenOverlays.lastOrNull()?.let { dismiss ->
                    Box(Modifier.matchParentSize().clickable(interactionSource = null, indication = null) { dismiss() })
                }
            }
        }
        Box(Modifier.weight(1f).fillMaxWidth().then(if (showBar) Modifier.consumeWindowInsets(top) else Modifier)) { content() }
    }
    if (confirm && showBar) ThinkMeetTheme {
        // Same look as the other lesson dialogs (RecordingPromptDialog).
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { LessonText("앱을 닫을까요?", fontSize = Type.Dialog, fontWeight = DesignWeight.Bold) },
            text = { LessonText("지금 화면에서 나가고 앱을 닫아요. 진행 중인 수업에는 다시 입장할 수 있어요.", color = Muted, fontSize = Type.Support) },
            confirmButton = {
                TextButton({ confirm = false; activity.finishAndRemoveTask() }, Modifier.heightIn(min = Space.S48)) {
                    LessonText("닫기", color = Brand, fontWeight = DesignWeight.SemiBold)
                }
            },
            dismissButton = { TextButton({ confirm = false }, Modifier.heightIn(min = Space.S48)) { LessonText("취소", color = Muted) } },
            containerColor = Palette.Surface,
        )
    }
}

@Composable
private fun BookpadCloseBar(dark: Boolean, onClose: () -> Unit) {
    val color = if (dark) Palette.MeetingText else Palette.TextSecondary
    Row(
        Modifier.fillMaxWidth()
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
            .height(Space.S44).padding(horizontal = Space.S8),
        horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically,
    ) {
        TextButton(onClose, Modifier.heightIn(min = Space.S44).semantics { contentDescription = "앱 닫기" },
            colors = ButtonDefaults.textButtonColors(contentColor = color), contentPadding = PaddingValues(horizontal = Space.S12)) {
            DesignIcon("close", Modifier.size(Space.S18), color)
            Spacer(Modifier.width(Space.S6))
            Text("닫기", fontSize = Type.Support, lineHeight = Type.Support * 1.5f, fontWeight = DesignWeight.Medium, color = color)
        }
    }
}
