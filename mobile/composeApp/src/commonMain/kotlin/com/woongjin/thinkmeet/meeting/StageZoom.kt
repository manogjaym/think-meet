package com.woongjin.thinkmeet.meeting

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.center
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.toSize
import kotlin.math.roundToInt

internal class StageZoom {
    var scale by mutableFloatStateOf(1f)
        private set
    private var offset by mutableStateOf(Offset.Zero)

    fun resize(value: Float) {
        val next = value.coerceIn(.5f, 4f)
        offset = if (next <= 1f) Offset.Zero else offset * (next / scale)
        scale = next
    }

    private fun bounded(position: Offset, viewport: IntSize, fitted: Size): Offset {
        val x = ((fitted.width * scale - viewport.width) / 2).coerceAtLeast(0f)
        val y = ((fitted.height * scale - viewport.height) / 2).coerceAtLeast(0f)
        return Offset(position.x.coerceIn(-x, x), position.y.coerceIn(-y, y))
    }

    fun transform(viewport: IntSize, fitted: Size, focus: Offset, factor: Float, pan: Offset) {
        val previous = bounded(offset, viewport, fitted)
        val oldScale = scale
        scale = (scale * factor).coerceIn(.5f, 4f)
        // Keep the same content point under the fingers, even at the zoom limits.
        val anchor = focus - viewport.toSize().center
        offset = bounded(anchor + (previous - anchor) * (scale / oldScale) + pan, viewport, fitted)
    }

    fun position(viewport: IntSize, fitted: Size) = bounded(offset, viewport, fitted)
}

// Measure the native media and annotation canvas together so touch coordinates stay local.
internal fun Modifier.stageViewport(zoom: StageZoom, fitted: Size): Modifier =
    clipToBounds().pointerInput(zoom, fitted) {
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            var multi = false
            var dragging = false
            do {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                val pressed = event.changes.count { it.pressed }
                multi = multi || pressed >= 2
                if (multi) {
                    if (event.changes.count { it.pressed && it.previousPressed } >= 2) {
                        zoom.transform(size, fitted, event.calculateCentroid(false), event.calculateZoom(), event.calculatePan())
                    }
                    // Cancel the canvas tool before Main and keep the remaining finger inert.
                    event.changes.forEach { it.consume() }
                } else {
                    val change = awaitPointerEvent().changes.first()
                    if (change.pressed && !change.isConsumed && zoom.scale > 1f) {
                        dragging = dragging || (change.position - down.position).getDistance() > viewConfiguration.touchSlop
                        if (dragging) {
                            zoom.transform(size, fitted, change.previousPosition, 1f, change.position - change.previousPosition)
                            change.consume()
                        }
                    }
                }
            } while (pressed > 0)
        }
    }.layout { measurable, constraints ->
        val viewport = IntSize(constraints.maxWidth, constraints.maxHeight)
        val child = measurable.measure(Constraints.fixed(
            (fitted.width * zoom.scale).roundToInt().coerceAtLeast(1),
            (fitted.height * zoom.scale).roundToInt().coerceAtLeast(1),
        ))
        layout(viewport.width, viewport.height) {
            val offset = zoom.position(viewport, fitted)
            child.place(((viewport.width - child.width) / 2f + offset.x).roundToInt(),
                ((viewport.height - child.height) / 2f + offset.y).roundToInt())
        }
    }

// Wait for a tap, drag or hold before sending a one-finger action to another device.
internal suspend fun AwaitPointerEventScope.awaitStageAction(down: PointerInputChange): PointerInputChange? {
    down.consume()
    var latest: PointerInputChange? = down
    withTimeoutOrNull(150L) {
        do {
            val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id }
            if (change == null || change.isConsumed) {
                latest = null
                return@withTimeoutOrNull
            }
            latest = change
            change.consume()
        } while (change.pressed && (change.position - down.position).getDistance() < viewConfiguration.touchSlop)
    }
    return latest
}
