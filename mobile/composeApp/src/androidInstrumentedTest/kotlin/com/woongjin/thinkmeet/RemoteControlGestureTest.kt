package com.woongjin.thinkmeet

import android.app.UiAutomation
import android.content.ComponentName
import android.content.Intent
import android.graphics.Bitmap
import android.os.Bundle
import android.os.SystemClock
import android.provider.Settings
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Text
import androidx.compose.runtime.MutableState
import androidx.compose.ui.Modifier
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import com.woongjin.thinkmeet.data.AssistanceGeometry
import com.woongjin.thinkmeet.data.AssistanceInput
import com.woongjin.thinkmeet.design.ThinkMeetTheme
import com.woongjin.thinkmeet.design.generated.DesignTokens
import com.woongjin.thinkmeet.platform.AndroidRemoteAssistanceController
import com.woongjin.thinkmeet.platform.RemoteAssistanceState
import com.woongjin.thinkmeet.platform.RemoteControlBridge
import com.woongjin.thinkmeet.platform.RemoteControlDecision
import com.woongjin.thinkmeet.platform.RemoteControlMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/**
 * meeting.remote-control on the real OS: the accessibility service replays taps and drags into another app (separate
 * UID) through the non-touchable pointer overlay, refuses the status bar, and stops when the service is turned off.
 * Geometry is injected; no lesson, server approval or screen capture is involved.
 */
@RunWith(AndroidJUnit4::class)
class RemoteControlGestureTest {
    private val instrumentation get() = InstrumentationRegistry.getInstrumentation()
    private val context get() = instrumentation.targetContext
    // UiAutomation suppresses other accessibility services by default, which would disconnect the service under test.
    private val automation: UiAutomation by lazy {
        Configurator.getInstance().uiAutomationFlags = UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES
        instrumentation.getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES)
    }
    private val device by lazy { automation; UiDevice.getInstance(instrumentation) }

    @Test
    fun teacherTapAndDragReachAnotherAppAndTheStatusBarIsRefused() = withControlService {
        val scenario = ActivityScenario.launch(MainActivity::class.java)
        val controller = AndroidRemoteAssistanceController(context, null)
        try {
            scenario.onActivity { activity ->
                activity.setContent { ThinkMeetTheme { Column(Modifier.fillMaxSize().safeDrawingPadding().padding(DesignTokens.Spacing.S24)) { Text("원격 조작 OS 검증") } } }
                controller.toolbarHost = activity
            }
            context.startActivity(Intent().setComponent(ComponentName(instrumentation.context.packageName, "com.woongjin.thinkmeet.RemoteAssistanceTouchActivity"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            val button = device.wait(Until.findObject(By.text("터치 확인 0")), 15_000) ?: error("Cannot open the separate-UID touch target fixture.")
            val pad = device.findObject(By.desc("드래그 영역")) ?: error("Missing drag pad")
            activate(controller)
            assertNotNull("The control bar is shown over the other app", awaitWindowTitle("ThinkMeetRemoteControlBar"))

            // Tap: down and up 60ms later, as the teacher's client sends them.
            val tap = button.visibleBounds
            send(controller, "down", tap.centerX(), tap.centerY(), 0)
            SystemClock.sleep(60)
            send(controller, "up", tap.centerX(), tap.centerY(), 60)
            assertTrue("A replayed tap clicks the other app's button", device.wait(Until.hasObject(By.textStartsWith("터치 확인 1")), 5_000))

            // Drag: one continued gesture with network-like pacing (one step every 50ms).
            val area = pad.visibleBounds
            val y = area.centerY(); val startX = area.left + area.width() / 6
            send(controller, "down", startX, y, 0)
            for (step in 1..10) { SystemClock.sleep(50); send(controller, "move", startX + step * area.width() / 15, y, step * 50) }
            SystemClock.sleep(50)
            send(controller, "up", startX + 10 * area.width() / 15, y, 550)
            assertTrue("A replayed drag arrives as one gesture with moves", device.wait(Until.hasObject(By.textStartsWith("드래그 1")), 5_000))
            screenshot("android-control-drag-other-app")

            // A held finger with lost input is lifted after the idle timeout instead of staying down.
            send(controller, "down", startX, y, 0)
            send(controller, "move", startX + area.width() / 2, y, 300)
            SystemClock.sleep(1_500)
            assertFalse("Idle gesture is released", player(controller).active)

            // The status bar (system UI) is refused and the student's bar says so.
            send(controller, "down", device.displayWidth / 2, 2, 0)
            assertFalse("A touch on system UI is not replayed", player(controller).active)
            assertTrue("The bar tells the student the screen is protected", blocked(controller).value)
            screenshot("android-control-blocked-status-bar")
            send(controller, "up", device.displayWidth / 2, 2, 50)

            // The student's own stop button cannot be pressed by the teacher.
            val bar = barBounds(controller)
            blocked(controller).value = false
            send(controller, "down", bar.right - bar.height(), bar.centerY(), 0)
            assertTrue("The control bar's own button is refused", blocked(controller).value)
            assertFalse(player(controller).active)

            // Turning the service off in the OS settings ends control from the student side.
            val decisions = mutableListOf<RemoteControlDecision>()
            val collector = Thread { runBlocking { withTimeout(5_000) { decisions += controller.remoteControlDecisions.first() } } }.apply { start() }
            SystemClock.sleep(200)
            restoreServices(originalServices)
            collector.join(6_000)
            assertEquals(listOf(RemoteControlDecision.Stop), decisions)
        } catch (error: Throwable) {
            runCatching { screenshot("failure-remote-control") }
            throw error
        } finally {
            instrumentation.runOnMainSync { controller.close() }
            device.pressBack()
            scenario.close()
        }
    }

    private fun send(controller: AndroidRemoteAssistanceController, action: String, x: Int, y: Int, time: Int) =
        instrumentation.runOnMainSync {
            controller.performRemoteInput(AssistanceInput("fixture-lesson", "fixture-session", "fixture-share", 1, action,
                x.toDouble() / (device.displayWidth - 1), y.toDouble() / (device.displayHeight - 1), time, "fixture-teacher"))
        }

    @Suppress("UNCHECKED_CAST")
    private fun activate(controller: AndroidRemoteAssistanceController) {
        // No production setter or capability bypass is added for a synthetic capture session.
        instrumentation.runOnMainSync {
            val field = controller.javaClass.getDeclaredField("mutable").apply { isAccessible = true }
            (field.get(controller) as MutableStateFlow<RemoteAssistanceState>).value = RemoteAssistanceState(true, true, true,
                AssistanceGeometry(device.displayWidth, device.displayHeight, 0, 1))
            controller.javaClass.getDeclaredField("ownsCapture").apply { isAccessible = true }.setBoolean(controller, true)
            controller.setRemoteControl(RemoteControlMode.Active)
        }
    }

    private fun player(controller: AndroidRemoteAssistanceController): com.woongjin.thinkmeet.platform.RemoteGesturePlayer {
        var value: Any? = null
        instrumentation.runOnMainSync { value = controller.javaClass.getDeclaredField("player").apply { isAccessible = true }.get(controller) }
        return value as com.woongjin.thinkmeet.platform.RemoteGesturePlayer
    }

    private fun barBounds(controller: AndroidRemoteAssistanceController): android.graphics.Rect {
        var bounds: android.graphics.Rect? = null
        instrumentation.runOnMainSync {
            val window = controller.javaClass.getDeclaredField("controlBar").apply { isAccessible = true }.get(controller)!!
            val view = window.javaClass.getDeclaredField("view").apply { isAccessible = true }.get(window) as android.view.View
            bounds = android.graphics.Rect().also { val origin = IntArray(2); view.getLocationOnScreen(origin); it.set(origin[0], origin[1], origin[0] + view.width, origin[1] + view.height) }
        }
        return checkNotNull(bounds).also { assertTrue("The control bar is laid out", it.width() > 0) }
    }

    @Suppress("UNCHECKED_CAST")
    private fun blocked(controller: AndroidRemoteAssistanceController): MutableState<Boolean> =
        controller.javaClass.getDeclaredField("controlBlocked").apply { isAccessible = true }.get(controller) as MutableState<Boolean>

    private fun awaitWindowTitle(title: String): Any? {
        val deadline = SystemClock.uptimeMillis() + 5_000
        while (SystemClock.uptimeMillis() < deadline) {
            if (shell("dumpsys window windows").contains(title)) return title
            SystemClock.sleep(100)
        }
        return null
    }

    private var originalServices: String? = null

    /** Turns the service on through secure settings and restores the device's original values afterwards. */
    private fun withControlService(block: () -> Unit) {
        val component = RemoteControlBridge.component(context).flattenToString()
        val services = shell("settings get secure enabled_accessibility_services").trim().takeUnless { it.isEmpty() || it == "null" }
        val enabled = shell("settings get secure accessibility_enabled").trim()
        val overlay = Regex("(?m)^\\s*SYSTEM_ALERT_WINDOW: (allow|ignore|deny|default|foreground)")
            .find(shell("appops get ${context.packageName} SYSTEM_ALERT_WINDOW"))?.groupValues?.get(1) ?: "default"
        originalServices = services
        try {
            shell("appops set ${context.packageName} SYSTEM_ALERT_WINDOW allow")
            shell("settings put secure enabled_accessibility_services ${listOfNotNull(services, component).joinToString(":")}")
            shell("settings put secure accessibility_enabled 1")
            runBlocking { withTimeout(10_000) { RemoteControlBridge.service.first { it != null } } }
            assertTrue(Settings.canDrawOverlays(context))
            block()
        } finally {
            restoreServices(services)
            shell("settings put secure accessibility_enabled ${enabled.ifEmpty { "0" }}")
            shell("appops set ${context.packageName} SYSTEM_ALERT_WINDOW $overlay")
            instrumentation.sendStatus(0, Bundle().apply { putString("restoredAccessibilityServices", services ?: "null"); putString("restoredOverlayAppOp", overlay) })
        }
    }

    private fun restoreServices(services: String?) {
        if (services == null) shell("settings delete secure enabled_accessibility_services")
        else shell("settings put secure enabled_accessibility_services $services")
    }

    private fun screenshot(name: String) {
        val arguments = InstrumentationRegistry.getArguments()
        val directory = File(arguments.getString("additionalTestOutputDir")
            ?: File(context.getExternalFilesDir(null), "remote-control").absolutePath).apply { mkdirs() }
        val output = File(directory, "$name.png")
        val image = checkNotNull(automation.takeScreenshot())
        try { output.outputStream().use { check(image.compress(Bitmap.CompressFormat.PNG, 100, it)) } }
        finally { image.recycle() }
        instrumentation.sendStatus(0, Bundle().apply { putString("screenshot", output.absolutePath) })
    }

    private fun shell(command: String): String = android.os.ParcelFileDescriptor.AutoCloseInputStream(
        automation.executeShellCommand(command)).bufferedReader().use { it.readText() }
}
