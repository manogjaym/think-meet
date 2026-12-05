package com.woongjin.thinkmeet.platform

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import com.woongjin.thinkmeet.design.DesignButton
import com.woongjin.thinkmeet.design.DesignWeight
import com.woongjin.thinkmeet.design.ThinkMeetTheme
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.LineHeight
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type

/**
 * meeting.remote-control: the teacher's request shown over other apps on the student's device. Allow stays disabled
 * until the OS accessibility service is on; [restrictedHint] adds the Android 13+ "restricted setting" guidance.
 */
@Composable
fun RemoteControlRequestCard(serviceReady: Boolean, restrictedHint: Boolean, onOpenSettings: () -> Unit, onOpenAppInfo: () -> Unit,
    onDecline: () -> Unit, onAllow: () -> Unit) {
    ThinkMeetTheme {
        Surface(Modifier.padding(Space.S16).widthIn(max = Space.S96 * 4), shape = RoundedCornerShape(Corner.R14), color = Palette.White, shadowElevation = Space.S8) {
            Column(Modifier.padding(Space.S20), verticalArrangement = Arrangement.spacedBy(Space.S12)) {
                Text(DesignContent.RemoteControlConsentTitle, style = MaterialTheme.typography.titleMedium.copy(fontSize = Type.Dialog, lineHeight = LineHeight.Dialog),
                    fontWeight = DesignWeight.Bold, color = Palette.Ink)
                Text(DesignContent.RemoteControlConsent, style = MaterialTheme.typography.bodyMedium, color = Palette.Muted)
                if (!serviceReady) {
                    Surface(shape = RoundedCornerShape(Corner.R8), color = Palette.Selection) {
                        Column(Modifier.padding(Space.S12), verticalArrangement = Arrangement.spacedBy(Space.S8)) {
                            Text(DesignContent.RemoteControlSetup, style = MaterialTheme.typography.bodySmall, color = Palette.Ink)
                            if (restrictedHint) Text(DesignContent.RemoteControlRestricted, style = MaterialTheme.typography.bodySmall, color = Palette.Muted)
                            Row(horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                                DesignButton(DesignContent.RemoteControlOpenSettings, onClick = onOpenSettings, modifier = Modifier.weight(1f))
                                if (restrictedHint) DesignButton(DesignContent.RemoteControlOpenAppInfo, onClick = onOpenAppInfo, secondary = true, modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                    DesignButton(DesignContent.RemoteControlDecline, onClick = onDecline, secondary = true, modifier = Modifier.weight(1f))
                    DesignButton(if (serviceReady) DesignContent.RemoteControlAllow else DesignContent.RemoteControlSetupWaiting, onClick = onAllow,
                        enabled = serviceReady, modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

/** Shown over other apps while the teacher controls the device; the student can always take control back. */
@Composable
fun RemoteControlActiveBar(blocked: Boolean, onStop: () -> Unit) {
    ThinkMeetTheme {
        Surface(Modifier.padding(start = Space.S8, end = Space.S8, top = Space.S6, bottom = Space.S12), shape = RoundedCornerShape(Space.S48),
            color = Palette.White, shadowElevation = Space.S6) {
            Row(Modifier.padding(start = Space.S16, end = Space.S6, top = Space.S6, bottom = Space.S6), horizontalArrangement = Arrangement.spacedBy(Space.S8),
                verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(Space.S8).background(Palette.Danger, CircleShape))
                Text(if (blocked) DesignContent.RemoteControlBlocked else DesignContent.RemoteControlActiveStudent, Modifier.weight(1f, fill = false),
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f),
                    color = if (blocked) Palette.Danger else Palette.Ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
                DesignButton(DesignContent.RemoteControlStop, onClick = onStop, danger = true)
            }
        }
    }
}
