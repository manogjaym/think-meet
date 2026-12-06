package com.woongjin.thinkmeet

import android.app.UiAutomation
import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.Configurator
import androidx.test.uiautomator.UiDevice
import com.woongjin.thinkmeet.data.AssistanceGeometry
import com.woongjin.thinkmeet.design.ThinkMeetTheme
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens
import com.woongjin.thinkmeet.platform.AndroidRemoteAssistanceController
import com.woongjin.thinkmeet.platform.RemoteAssistanceState
import com.woongjin.thinkmeet.platform.RemoteControlBridge
import com.woongjin.thinkmeet.platform.RemoteControlMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * meeting.remote-control request card on the real OS: it is only as wide as the card (also after rotation), it folds to a
 * small bar when the student opens the accessibility settings from it, and it unfolds with Allow once the service is on.
 * Run on a tablet in landscape and portrait. Geometry is injected; no lesson or screen capture is involved.
 */
@RunWith(AndroidJUnit4::class)
class RemoteControlRequestCardTest {
    private val instrumentation get() = InstrumentationRegistry.getInstrumentation()
    private val context get() = instrumentation.targetContext
    private val automation: UiAutomation by lazy {
        Configurator.getInstance().uiAutomationFlags = UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES
        instrumentation.getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES)
    }
    private val device by lazy { automation; UiDevice.getInstance(instrumentation) }

    @Test
    fun cardKeepsItsWidthFoldsForSettingsAndReturnsWithAllow() = withDeviceState {
        val scenario = ActivityScenario.launch(MainActivity::class.java)
        val controller = AndroidRemoteAssistanceController(context, null)
        try {
            scenario.onActivity { activity ->
                activity.setContent { ThinkMeetTheme { Column(Modifier.fillMaxSize().safeDrawingPadding().padding(DesignTokens.Spacing.S24)) { Text("원격 조작 요청 카드 검증") } } }
                controller.toolbarHost = activity
            }
            rotate(landscape = true)
            request(controller)
            assertCardWidth(controller, "landscape")
            screenshot("tablet-landscape-request-card")

            // The settings button folds the card to a bar so the settings page stays visible.
            tap(window(controller, "controlCard")!!, DesignContent.RemoteControlOpenSettings)
            awaitTrue("The card folds to a bar") { window(controller, "controlCard") == null && window(controller, "controlChip") != null }
            awaitTrue("The OS settings opened in front") { shell("dumpsys activity activities").lines().any { "topResumedActivity" in it && "com.android.settings" in it } }
            SystemClock.sleep(1_000)
            val chip = window(controller, "controlChip")!!.screenRect()
            assertTrue("The bar stays small: $chip", chip.width() < device.displayWidth / 2 && chip.top < device.displayHeight / 4)
            screenshot("tablet-landscape-settings-with-request-bar")

            // Turning the service on (as the student does in the settings) unfolds the card with Allow.
            shell("settings put secure enabled_accessibility_services ${RemoteControlBridge.component(context).flattenToString()}")
            shell("settings put secure accessibility_enabled 1")
            runBlocking { withTimeout(10_000) { RemoteControlBridge.service.first { it != null } } }
            awaitTrue("The card unfolds after the service connects") { window(controller, "controlCard") != null && window(controller, "controlChip") == null }
            assertNotNull("Allow is offered", node(window(controller, "controlCard")!!, DesignContent.RemoteControlAllow))
            device.pressBack()
            SystemClock.sleep(1_000)
            screenshot("tablet-landscape-request-card-ready")

            // Rotation keeps the card at its width instead of stretching or overflowing.
            rotate(landscape = false)
            awaitTrue("The card follows the new width") { cardWidthMatches(controller) }
            assertCardWidth(controller, "portrait")
            screenshot("tablet-portrait-request-card-ready")

            // The bar's own button unfolds the card again.
            instrumentation.runOnMainSync { controller.javaClass.getDeclaredMethod("collapseControlCard").apply { isAccessible = true }.invoke(controller) }
            awaitTrue("Folded again") { window(controller, "controlChip") != null }
            SystemClock.sleep(800)
            screenshot("tablet-portrait-request-bar")
            tap(window(controller, "controlChip")!!, DesignContent.RemoteControlShowRequest)
            awaitTrue("The bar's button unfolds the card") { window(controller, "controlCard") != null && window(controller, "controlChip") == null }

            instrumentation.runOnMainSync { controller.setRemoteControl(RemoteControlMode.Off) }
            awaitTrue("Off removes every request window") { window(controller, "controlCard") == null && window(controller, "controlChip") == null }
        } catch (error: Throwable) {
            runCatching { screenshot("failure-request-card") }
            throw error
        } finally {
            instrumentation.runOnMainSync { controller.close() }
            scenario.close()
        }
    }

    @Suppress("UNCHECKED_CAST")
    private fun request(controller: AndroidRemoteAssistanceController) {
        instrumentation.runOnMainSync {
            val field = controller.javaClass.getDeclaredField("mutable").apply { isAccessible = true }
            (field.get(controller) as MutableStateFlow<RemoteAssistanceState>).value = RemoteAssistanceState(true, true, true,
                AssistanceGeometry(device.displayWidth, device.displayHeight, 0, 1))
            controller.javaClass.getDeclaredField("ownsCapture").apply { isAccessible = true }.setBoolean(controller, true)
            controller.setRemoteControl(RemoteControlMode.Requested)
        }
        awaitTrue("The request card is shown") { window(controller, "controlCard")?.isLaidOut == true }
        SystemClock.sleep(800)
    }

    /** Expected window width: the card's maximum plus its 16dp margin on each side, never wider than the screen. */
    private fun expectedWidth(): Int {
        val density = context.resources.displayMetrics.density
        return min(((DesignTokens.Component.RemoteControlCardMaxWidth.value + DesignTokens.Spacing.S16.value * 2) * density).roundToInt(), device.displayWidth)
    }

    private fun cardWidthMatches(controller: AndroidRemoteAssistanceController): Boolean =
        window(controller, "controlCard")?.let { abs(it.width - expectedWidth()) <= 2 } == true

    private fun assertCardWidth(controller: AndroidRemoteAssistanceController, label: String) {
        val card = window(controller, "controlCard")!!.screenRect()
        assertTrue("$label card window ${card.width()} != ${expectedWidth()}", abs(card.width() - expectedWidth()) <= 2)
        assertTrue("$label card is centred: $card", abs(card.centerX() - device.displayWidth / 2) <= 4)
        val surface = card.height()
        assertTrue("$label card fits the screen height: $surface", surface <= device.displayHeight)
        instrumentation.sendStatus(0, Bundle().apply { putString("card-$label", "$card display=${device.displayWidth}x${device.displayHeight}") })
    }

    private fun window(controller: AndroidRemoteAssistanceController, name: String): View? {
        var view: View? = null
        instrumentation.runOnMainSync {
            val window = controller.javaClass.getDeclaredField(name).apply { isAccessible = true }.get(controller)
            view = window?.let { it.javaClass.getDeclaredField("view").apply { isAccessible = true }.get(it) as View }
        }
        return view
    }

    private fun View.screenRect(): Rect {
        var rect = Rect()
        instrumentation.runOnMainSync { val origin = IntArray(2); getLocationOnScreen(origin); rect = Rect(origin[0], origin[1], origin[0] + width, origin[1] + height) }
        return rect
    }

    /** Overlay windows are invisible to UiAutomator, so the Compose semantics give the button's real screen position. */
    private fun node(view: View, text: String): Rect? {
        var found: Rect? = null
        instrumentation.runOnMainSync {
            val root = (view as ViewGroup).getChildAt(0) as ViewRootForTest
            val origin = IntArray(2).also(view::getLocationOnScreen)
            root.semanticsOwner.getAllSemanticsNodes(mergingEnabled = true).firstOrNull { node ->
                node.config.getOrNull(SemanticsProperties.Text)?.any { it.text == text } == true
            }?.boundsInRoot?.let { bounds ->
                found = Rect(origin[0] + bounds.left.roundToInt(), origin[1] + bounds.top.roundToInt(), origin[0] + bounds.right.roundToInt(), origin[1] + bounds.bottom.roundToInt())
            }
        }
        return found
    }

    private fun tap(view: View, text: String) {
        val bounds = node(view, text) ?: error("Missing button '$text'")
        assertTrue(device.click(bounds.centerX(), bounds.centerY()))
    }

    private fun rotate(landscape: Boolean) {
        // Natural orientation differs between phones and tablets; pick the rotation that gives the wanted shape.
        for (rotation in 0..3) {
            shell("settings put system user_rotation $rotation")
            SystemClock.sleep(1_500)
            if ((device.displayWidth > device.displayHeight) == landscape) return
        }
        error("Cannot reach ${if (landscape) "landscape" else "portrait"}")
    }

    private fun awaitTrue(message: String, condition: () -> Boolean) {
        val deadline = SystemClock.uptimeMillis() + 10_000
        while (SystemClock.uptimeMillis() < deadline) { if (condition()) return; SystemClock.sleep(100) }
        assertTrue(message, condition())
    }

    /** No accessibility service and fixed rotation for the test; every value is restored afterwards. */
    private fun withDeviceState(block: () -> Unit) {
        val services = shell("settings get secure enabled_accessibility_services").trim().takeUnless { it.isEmpty() || it == "null" }
        val enabled = shell("settings get secure accessibility_enabled").trim()
        val autoRotate = shell("settings get system accelerometer_rotation").trim()
        val userRotation = shell("settings get system user_rotation").trim()
        val overlay = Regex("(?m)^\\s*SYSTEM_ALERT_WINDOW: (allow|ignore|deny|default|foreground)")
            .find(shell("appops get ${context.packageName} SYSTEM_ALERT_WINDOW"))?.groupValues?.get(1) ?: "default"
        try {
            shell("appops set ${context.packageName} SYSTEM_ALERT_WINDOW allow")
            shell("settings delete secure enabled_accessibility_services")
            runBlocking { withTimeout(10_000) { RemoteControlBridge.service.first { it == null } } }
            shell("settings put system accelerometer_rotation 0")
            block()
        } finally {
            if (services == null) shell("settings delete secure enabled_accessibility_services") else shell("settings put secure enabled_accessibility_services $services")
            shell("settings put secure accessibility_enabled ${enabled.ifEmpty { "0" }}")
            shell("settings put system user_rotation ${userRotation.takeUnless { it == "null" || it.isEmpty() } ?: "0"}")
            shell("settings put system accelerometer_rotation ${autoRotate.takeUnless { it == "null" || it.isEmpty() } ?: "0"}")
            shell("appops set ${context.packageName} SYSTEM_ALERT_WINDOW $overlay")
            instrumentation.sendStatus(0, Bundle().apply { putString("restored", "services=${services ?: "null"} rotation=$autoRotate/$userRotation overlay=$overlay") })
        }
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
