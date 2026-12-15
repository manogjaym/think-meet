package com.woongjin.thinkmeet.platform

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalMinimumInteractiveComponentSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.woongjin.thinkmeet.design.DesignButton
import com.woongjin.thinkmeet.design.DesignWeight
import com.woongjin.thinkmeet.design.ThinkMeetTheme
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Component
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
        // The host window is sized to the card, but an exact window width overrides widthIn; the Box loosens it.
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        Surface(Modifier.padding(Space.S16).widthIn(max = Component.RemoteControlCardMaxWidth), shape = RoundedCornerShape(Corner.R14), color = Palette.White, shadowElevation = Space.S8) {
            // Short landscape screens scroll inside the card instead of clipping the buttons.
            Column(Modifier.verticalScroll(rememberScrollState()).padding(Space.S20), verticalArrangement = Arrangement.spacedBy(Space.S12)) {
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
}

/** The request card folded to a small bar while the student is in the OS settings, so it does not cover them. */
@Composable
fun RemoteControlRequestChip(onExpand: () -> Unit) {
    ThinkMeetTheme {
        Surface(Modifier.padding(start = Space.S8, end = Space.S8, top = Space.S6, bottom = Space.S12).widthIn(max = Component.RemoteControlCardMaxWidth),
            shape = RoundedCornerShape(Corner.R24), color = Palette.White, shadowElevation = Space.S6) {
            Row(Modifier.padding(start = Space.S14, end = Space.S6, top = Space.S6, bottom = Space.S6), horizontalArrangement = Arrangement.spacedBy(Space.S8),
                verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(Space.S8).background(Palette.Primary, CircleShape))
                // Short enough for the ~320dp first measurement of wrap-content overlay windows.
                Text(DesignContent.RemoteControlRequestPending, Modifier.weight(1f, fill = false),
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f),
                    color = Palette.Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                OverlayPillButton(DesignContent.RemoteControlShowRequest, onClick = onExpand, secondary = true)
            }
        }
    }
}

/** Shown over other apps while the teacher controls the device; the student can always take control back. */
@Composable
fun RemoteControlActiveBar(blocked: Boolean, onStop: () -> Unit) {
    ThinkMeetTheme {
        Surface(Modifier.padding(start = Space.S8, end = Space.S8, top = Space.S6, bottom = Space.S12).widthIn(max = Component.RemoteControlCardMaxWidth),
            shape = RoundedCornerShape(Corner.R24), color = Palette.White, shadowElevation = Space.S6) {
            Row(Modifier.padding(start = Space.S14, end = Space.S6, top = Space.S6, bottom = Space.S6), horizontalArrangement = Arrangement.spacedBy(Space.S8),
                verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(Space.S8).background(Palette.Danger, CircleShape))
                Text(if (blocked) DesignContent.RemoteControlBlocked else DesignContent.RemoteControlActiveStudent, Modifier.weight(1f, fill = false),
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f),
                    color = if (blocked) Palette.Danger else Palette.Ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
                OverlayPillButton(DesignContent.RemoteControlStop, onClick = onStop, danger = true)
            }
        }
    }
}

/** Concentric pill action button sized to stay cleanly inside overlay pill bars without overflowing or wrapping. */
@Composable
private fun OverlayPillButton(text: String, onClick: () -> Unit, secondary: Boolean = false, danger: Boolean = false) {
    val background = when { danger -> Palette.Danger; secondary -> Palette.White; else -> Palette.Primary }
    val foreground = if (secondary) Palette.TextSecondary else Palette.White
    CompositionLocalProvider(LocalMinimumInteractiveComponentSize provides 0.dp) {
        Surface(onClick = onClick, shape = RoundedCornerShape(Corner.R18), color = background,
            border = if (secondary) BorderStroke(1.dp, Palette.Line) else null) {
            Box(Modifier.heightIn(min = Space.S36).padding(horizontal = Space.S12, vertical = Space.S6), contentAlignment = Alignment.Center) {
                Text(text, color = foreground, style = MaterialTheme.typography.labelMedium.copy(fontSize = Type.Caption, lineHeight = Type.Caption * 1.4f),
                    fontWeight = DesignWeight.SemiBold, maxLines = 1, softWrap = false)
            }
        }
    }
}
