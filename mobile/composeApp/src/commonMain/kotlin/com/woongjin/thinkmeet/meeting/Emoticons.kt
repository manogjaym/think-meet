package com.woongjin.thinkmeet.meeting

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import com.woongjin.thinkmeet.data.AnnotationEmoticon
import com.woongjin.thinkmeet.design.DesignIcon
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Component
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import com.woongjin.thinkmeet.platform.RemoteAssistanceController
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collectLatest
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.ExperimentalResourceApi
import org.jetbrains.compose.resources.painterResource
import thinkmeetmobile.composeapp.generated.resources.*

private enum class Emoticon(val kind: String, val label: String, val image: DrawableResource) {
    Star("star", DesignContent.EmoticonStar, Res.drawable.emoticon_star),
    Score("score", DesignContent.EmoticonScore, Res.drawable.emoticon_score),
    Clap("clap", DesignContent.EmoticonClap, Res.drawable.emoticon_clap),
    Medal("medal", DesignContent.EmoticonMedal, Res.drawable.emoticon_medal),
}

@Composable
internal fun EmoticonPicker(compact: Boolean, onSend: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        Surface(onClick = { open = !open }, shape = CircleShape, color = Palette.EmoticonButton,
            modifier = Modifier.width(IntrinsicSize.Max).semantics { contentDescription = DesignContent.Emoticon }) {
            Row(if (compact) Modifier.size(Space.S36) else Modifier.height(Space.S44).padding(horizontal = Space.S12),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S4, Alignment.CenterHorizontally)) {
                DesignIcon("smile", Modifier.size(Space.S20), Palette.EmoticonInk)
                if (!compact) Text(DesignContent.Emoticon, color = Palette.EmoticonInk, maxLines = 1,
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold, fontSize = Type.Caption, lineHeight = Type.Caption * 1.5f))
            }
        }
        if (open) {
            val gap = with(LocalDensity.current) { Space.S8.roundToPx() }
            val above = remember(gap) { object : PopupPositionProvider {
                override fun calculatePosition(anchorBounds: IntRect, windowSize: IntSize, layoutDirection: LayoutDirection, popupContentSize: IntSize) =
                    IntOffset((anchorBounds.right - popupContentSize.width).coerceAtLeast(0),
                        (anchorBounds.top - popupContentSize.height - gap).coerceAtLeast(0))
            } }
            Popup(popupPositionProvider = above, onDismissRequest = { open = false }, properties = PopupProperties(focusable = true)) {
                Surface(shape = RoundedCornerShape(Corner.R16), color = Palette.White, shadowElevation = Space.S8) {
                    Row(Modifier.padding(Space.S8), horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
                        val tile = if (compact) Component.EmoticonTileCompact else Component.EmoticonTile
                        Emoticon.entries.forEach { item ->
                            Surface(onClick = { open = false; onSend(item.kind) }, modifier = Modifier.size(tile),
                                shape = RoundedCornerShape(Corner.R12), color = Palette.Canvas) {
                                Image(painterResource(item.image), item.label)
                            }
                        }
                    }
                }
            }
        }
    }
}

internal const val EmoticonDuration = 2000
internal fun emoticonScale(t: Float) = when {
    t < .15f -> .35f + .79f * (t / .15f)
    t < .24f -> 1.14f - .14f * ((t - .15f) / .09f)
    t < .76f -> 1f
    else -> 1f - .2f * ((t - .76f) / .24f)
}
internal fun emoticonAlpha(t: Float) = minOf(1f, t / .15f, (1f - t) / .24f).coerceAtLeast(0f)

/** A new delivery cancels the previous timer, including consecutive taps on the same picture. */
@OptIn(ExperimentalResourceApi::class)
@Composable
internal fun StudentEmoticon(events: Flow<AnnotationEmoticon>, shareId: String, mirror: RemoteAssistanceController?,
                             compact: Boolean, modifier: Modifier = Modifier) {
    var current by remember(shareId) { mutableStateOf<Emoticon?>(null) }
    val progress = remember { Animatable(0f) }
    LaunchedEffect(events, shareId, mirror) {
        events.collectLatest { event ->
            if (event.shareId != shareId) return@collectLatest
            val item = Emoticon.entries.find { it.kind == event.kind } ?: return@collectLatest
            try {
                mirror?.showEmoticon(Res.readBytes("drawable/emoticon_${item.kind}.png"))
                if (mirror?.showsPointerOverOtherApps != true) {
                    current = item
                    if (currentCoroutineContext()[MotionDurationScale]?.scaleFactor == 0f) {
                        progress.snapTo(.5f)
                        delay(EmoticonDuration.toLong())
                    } else {
                        progress.snapTo(0f)
                        progress.animateTo(1f, tween(EmoticonDuration, easing = LinearEasing))
                    }
                } else delay(EmoticonDuration.toLong())
            } finally {
                current = null
                mirror?.showEmoticon(null)
            }
        }
    }
    current?.let { item ->
        Image(painterResource(item.image), item.label, modifier.size(if (compact) Component.EmoticonSizeCompact else Component.EmoticonSize)
            .graphicsLayer {
                scaleX = emoticonScale(progress.value)
                scaleY = scaleX
                alpha = emoticonAlpha(progress.value)
            })
    }
}
