package com.woongjin.thinkmeet.platform

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Path
import android.graphics.PointF
import android.graphics.Rect
import android.net.Uri
import android.os.Handler
import android.os.SystemClock
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityWindowInfo
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * meeting.remote-control: replays the teacher's touches on this device. The student turns it on once in the OS
 * accessibility settings and then allows each request in the lesson; while no session is active it does nothing.
 * It reads only the package name of the window under a new touch, to refuse protected screens.
 */
class ThinkMeetControlService : AccessibilityService() {
    override fun onServiceConnected() { RemoteControlBridge.connected(this) }
    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit
    override fun onUnbind(intent: Intent?): Boolean { RemoteControlBridge.disconnected(this); return super.onUnbind(intent) }
    override fun onDestroy() { RemoteControlBridge.disconnected(this); super.onDestroy() }
}

/** The running service, in this process only. Null while the student has not turned it on. */
internal object RemoteControlBridge {
    private val current = MutableStateFlow<ThinkMeetControlService?>(null)
    val service: StateFlow<ThinkMeetControlService?> = current.asStateFlow()
    fun connected(service: ThinkMeetControlService) { current.value = service }
    fun disconnected(service: ThinkMeetControlService) { current.compareAndSet(service, null) }

    fun component(context: Context) = ComponentName(context, ThinkMeetControlService::class.java)

    /** Opens this service's own page where the OS supports it, otherwise the accessibility list. */
    fun openSettings(context: Context) {
        val details = Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS")
            .putExtra(Intent.EXTRA_COMPONENT_NAME, component(context).flattenToString()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val list = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { context.startActivity(details) } catch (_: RuntimeException) { runCatching { context.startActivity(list) } }
    }

    /** App info holds the "allow restricted settings" menu for apps installed outside an app store (Android 13+). */
    fun openAppInfo(context: Context) {
        runCatching { context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }
}

/**
 * Screens the teacher may not touch: this app (consent, PiP and its buttons), system UI (status bar, notification shade,
 * navigation bar), settings, permission and install dialogs, app stores and Google account/payment sheets.
 */
internal fun remoteControlBlockedPackage(packageName: String, ownPackage: String): Boolean =
    packageName == ownPackage || packageName in ThinkMeetAppIds || packageName in RemoteControlBlockedPackages ||
        packageName.endsWith(".permissioncontroller") || packageName.endsWith(".packageinstaller")

/** Both Android builds (Play Store and Bookpad) can be installed side by side. */
private val ThinkMeetAppIds = setOf("com.woongjin.thinkmeet", "com.woongjin.thinkmeet.bookpad")

private val RemoteControlBlockedPackages = setOf(
    "com.android.systemui", "com.android.settings", "com.android.settings.intelligence", "com.samsung.android.app.settings.bixby",
    "com.android.vending", "com.google.android.gms", "com.sec.android.app.samsungapps", "com.skt.skaf.A000Z00040",
    "com.samsung.android.spay", "com.samsung.android.samsungpass",
)

/** Window titles of this app's overlays that never take touches, so they never hide the app underneath. */
internal val RemoteControlPassThroughTitles = setOf("ThinkMeetAssistanceOverlay")

/**
 * Turns the teacher's down/move/up into one continued accessibility gesture, keeping the teacher's timing between
 * steps. A held finger is lifted after [RemoteControlIdleMillis] without input, and a real touch by the student
 * cancels the replayed gesture (the OS does this), after which the rest of that gesture is ignored.
 */
internal class RemoteGesturePlayer(
    private val handler: Handler,
    private val service: () -> AccessibilityService?,
    private val blocked: (AccessibilityService, Float, Float) -> Boolean,
    private val onBlocked: () -> Unit,
) {
    private var stroke: GestureDescription.StrokeDescription? = null
    private var last = PointF()
    private var lastTime = 0L
    private var receivedAt = 0L
    private var generation = 0
    private val idle = Runnable { release() }

    val active: Boolean get() = stroke != null

    fun down(x: Float, y: Float) {
        release()
        val target = service() ?: return
        if (blocked(target, x, y)) { onBlocked(); return }
        val token = ++generation
        val next = GestureDescription.StrokeDescription(Path().apply { moveTo(x, y) }, 0, 1, true)
        if (!dispatch(target, next, token)) return
        stroke = next; last = PointF(x, y); lastTime = 0; receivedAt = SystemClock.uptimeMillis()
        armIdle()
    }

    /** [time] is the teacher's milliseconds since down; null falls back to the arrival interval on this device. */
    fun move(x: Float, y: Float, time: Long?, end: Boolean = false) {
        val previous = stroke ?: return
        val target = service() ?: run { forget(); return }
        val now = SystemClock.uptimeMillis()
        val elapsed = time ?: (lastTime + (now - receivedAt))
        val duration = (elapsed - lastTime).coerceIn(1, 250)
        val path = Path().apply { moveTo(last.x, last.y); if (x != last.x || y != last.y) lineTo(x, y) }
        val next = try { previous.continueStroke(path, 0, duration, !end) } catch (_: RuntimeException) { forget(); return }
        if (!dispatch(target, next, generation)) { forget(); return }
        last = PointF(x, y); lastTime = maxOf(elapsed, lastTime); receivedAt = now
        if (end) forget() else { stroke = next; armIdle() }
    }

    fun up(x: Float, y: Float, time: Long?) = move(x, y, time, end = true)

    /** Lifts a held finger where it is, like a real finger leaving the screen. */
    fun release() { if (stroke != null) move(last.x, last.y, null, end = true) }

    fun global(action: Int) {
        release()
        service()?.performGlobalAction(action)
    }

    private fun forget() { stroke = null; handler.removeCallbacks(idle) }

    private fun armIdle() { handler.removeCallbacks(idle); handler.postDelayed(idle, RemoteControlIdleMillis) }

    private fun dispatch(target: AccessibilityService, value: GestureDescription.StrokeDescription, token: Int): Boolean {
        val result = try {
            target.dispatchGesture(GestureDescription.Builder().addStroke(value).build(), object : AccessibilityService.GestureResultCallback() {
                // The OS cancels a replayed gesture when the student touches the screen; the student's touch wins.
                override fun onCancelled(gestureDescription: GestureDescription?) { if (token == generation) forget() }
            }, handler)
        } catch (_: RuntimeException) { false }
        return result
    }
}

/** The teacher's client repeats a held position every 250ms; a longer silence means the connection dropped. */
internal const val RemoteControlIdleMillis = 1_000L

/** A view's area on screen in display pixels. */
internal fun android.view.View.screenBounds(): Rect? {
    if (!isAttachedToWindow) return null
    val origin = IntArray(2).also(::getLocationOnScreen)
    return Rect(origin[0], origin[1], origin[0] + width, origin[1] + height)
}

/**
 * Whether the touch at (x, y) in display pixels lands on a screen the teacher may not control. The OS window list
 * does not always report this app's small overlay windows, so the caller also checks their bounds itself.
 */
internal fun remoteControlBlockedAt(service: AccessibilityService, ownPackage: String, x: Float, y: Float): Boolean {
    val windows = try { service.windows } catch (_: RuntimeException) { return false }
    val bounds = Rect()
    val target = windows.filter { window ->
        window.getBoundsInScreen(bounds)
        bounds.contains(x.toInt(), y.toInt()) && window.title?.toString() !in RemoteControlPassThroughTitles
    }.maxByOrNull { it.layer } ?: return false
    val root = try { target.root } catch (_: RuntimeException) { null }
    val packageName = root?.packageName?.toString()
    if (packageName != null) return remoteControlBlockedPackage(packageName, ownPackage)
    // Without content (for example during a transition), refuse only system windows such as the status bar.
    return target.type == AccessibilityWindowInfo.TYPE_SYSTEM
}
