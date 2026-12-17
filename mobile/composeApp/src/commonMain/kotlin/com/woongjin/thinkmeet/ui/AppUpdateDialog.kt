package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogProperties
import com.woongjin.thinkmeet.data.AppUpdatePrompt
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner

/** Update prompt shown on app entry when the installed build is older than the server release. */
@Composable
internal fun AppUpdateDialog(
    prompt: AppUpdatePrompt,
    downloadUrl: String?,
    onDownload: (String) -> Unit,
    onRetry: () -> Unit,
    onDismiss: () -> Unit,
) {
    val body = (if (prompt.forceUpdate) DesignContent.AppUpdateForcedCopy else DesignContent.AppUpdateOptionalCopy)
        .replace("{version}", prompt.latestVersion)
    AlertDialog(
        onDismissRequest = { if (!prompt.forceUpdate) onDismiss() },
        properties = DialogProperties(
            dismissOnBackPress = !prompt.forceUpdate,
            dismissOnClickOutside = !prompt.forceUpdate,
        ),
        containerColor = Palette.Surface,
        shape = RoundedCornerShape(Corner.R20),
        title = { Text(DesignContent.AppUpdateTitle, style = designText(20.sp, DesignWeight.Bold), color = Ink) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(body, style = designText(15.sp, DesignWeight.Medium, 22.sp), color = Palette.TextSecondary)
                Surface(color = Canvas, shape = RoundedCornerShape(Corner.R10)) {
                    Text(
                        "현재 v${prompt.currentVersion} → 최신 v${prompt.latestVersion}",
                        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                        style = designText(13.sp, DesignWeight.SemiBold),
                        color = Palette.MutedAlt,
                    )
                }
                if (downloadUrl == null) {
                    Text(DesignContent.AppUpdateManualNote, style = designText(13.5.sp, lineHeight = 20.sp), color = Palette.MutedAlt)
                }
            }
        },
        confirmButton = {
            if (downloadUrl != null) {
                Button(
                    onClick = { onDownload(downloadUrl) },
                    shape = RoundedCornerShape(Corner.R12),
                    colors = ButtonDefaults.buttonColors(containerColor = Brand, contentColor = Palette.White),
                ) {
                    Text(DesignContent.AppUpdateDownload, style = designText(15.sp, DesignWeight.Bold))
                }
            } else if (!prompt.forceUpdate) {
                Button(
                    onClick = onDismiss,
                    shape = RoundedCornerShape(Corner.R12),
                    colors = ButtonDefaults.buttonColors(containerColor = Brand, contentColor = Palette.White),
                ) {
                    Text(DesignContent.AppUpdateConfirm, style = designText(15.sp, DesignWeight.Bold))
                }
            } else {
                Button(
                    onClick = onRetry,
                    shape = RoundedCornerShape(Corner.R12),
                    colors = ButtonDefaults.buttonColors(containerColor = Brand, contentColor = Palette.White),
                ) {
                    Text(DesignContent.AppUpdateRetry, style = designText(15.sp, DesignWeight.Bold))
                }
            }
        },
        dismissButton = {
            when {
                !prompt.forceUpdate && downloadUrl != null -> TextButton(onClick = onDismiss) {
                    Text(DesignContent.AppUpdateLater, style = designText(15.sp, DesignWeight.SemiBold), color = Palette.MutedAlt)
                }
                prompt.forceUpdate && downloadUrl != null -> TextButton(onClick = onRetry) {
                    Text(DesignContent.AppUpdateRetry, style = designText(15.sp, DesignWeight.SemiBold), color = Palette.MutedAlt)
                }
            }
        },
    )
}
