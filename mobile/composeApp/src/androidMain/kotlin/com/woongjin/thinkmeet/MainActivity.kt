package com.woongjin.thinkmeet

import android.content.Intent
import android.os.Bundle
import android.app.PictureInPictureUiState
import android.content.res.Configuration
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.woongjin.thinkmeet.platform.AndroidPlatform
import com.woongjin.thinkmeet.platform.AppLinks
import com.woongjin.thinkmeet.platform.AndroidPictureInPictureController

class MainActivity : ComponentActivity() {
    // Observable so the bookpad close bar can hide while the system PiP window is shown.
    internal var pictureInPictureController: AndroidPictureInPictureController? by mutableStateOf(null)
        private set
    internal var inPictureInPicture by mutableStateOf(false)
        private set
    /** Dark meeting/camera system bars, set by ConfigureSystemAppearance. */
    internal var darkSystemBars by mutableStateOf(false)
    /** Dismiss actions of open in-screen popups (ScreenOverlayOpen), newest last. */
    internal val screenOverlays = mutableStateListOf<() -> Unit>()
    private var finishOnPipEntry = false
    private var expandOnPipEntry = false
    private var terminalPipGeneration = 0

    internal fun attachPictureInPictureController(controller: AndroidPictureInPictureController) {
        if (pictureInPictureController === controller) return
        pictureInPictureController?.close()
        finishOnPipEntry = false
        expandOnPipEntry = false
        terminalPipGeneration++
        pictureInPictureController = controller
    }
    internal fun detachPictureInPictureController(controller: AndroidPictureInPictureController) {
        if (pictureInPictureController === controller) pictureInPictureController = null
    }
    internal fun expandFromPictureInPicture(entering: Boolean) {
        if (isFinishing || isDestroyed || isChangingConfigurations) return
        finishOnPipEntry = false
        if (isInPictureInPictureMode) {
            expandOnPipEntry = false
            expandToFullScreen()
        } else if (entering) {
            expandOnPipEntry = true
            val generation = ++terminalPipGeneration
            window.decorView.postDelayed({
                if (terminalPipGeneration == generation) expandOnPipEntry = false
            }, 3_000)
        }
    }
    internal fun expandToFullScreen() {
        if (isFinishing || isDestroyed) return
        runCatching {
            startActivity(Intent.makeMainActivity(android.content.ComponentName(this, MainActivity::class.java))
                .addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        }
    }
    internal fun dismissTerminalPictureInPicture(entering: Boolean) {
        if (isFinishing || isDestroyed || isChangingConfigurations) return
        expandOnPipEntry = false
        if (isInPictureInPictureMode) {
            finishOnPipEntry = false
            finishAndRemoveTask()
        } else if (entering) {
            // Auto/manual entry may already be animating. Never finish an ordinary full-screen task.
            finishOnPipEntry = true
            val generation = ++terminalPipGeneration
            window.decorView.postDelayed({
                if (terminalPipGeneration == generation) finishOnPipEntry = false
            }, 3_000)
        }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        AndroidPlatform.context = applicationContext
        intent?.dataString?.let(AppLinks::receive)
        enableEdgeToEdge()
        inPictureInPicture = isInPictureInPictureMode
        setContent { if (BuildConfig.BOOKPAD) BookpadCloseFrame(this) { App() } else App() }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.dataString?.let(AppLinks::receive)
    }
    override fun onResume() {
        super.onResume()
        if (!isInPictureInPictureMode) {
            finishOnPipEntry = false
            expandOnPipEntry = false
            terminalPipGeneration++
        }
        pictureInPictureController?.onResume()
    }
    override fun onStart() {
        super.onStart()
        pictureInPictureController?.onStart()
    }
    override fun onPause() {
        pictureInPictureController?.onPause()
        super.onPause()
    }
    override fun onStop() {
        pictureInPictureController?.onStop()
        super.onStop()
    }
    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        pictureInPictureController?.onUserLeaveHint()
    }
    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        inPictureInPicture = isInPictureInPictureMode
        if (isInPictureInPictureMode && expandOnPipEntry) {
            expandOnPipEntry = false
            expandToFullScreen()
            return
        }
        if (isInPictureInPictureMode && finishOnPipEntry) {
            finishOnPipEntry = false
            if (!isFinishing && !isChangingConfigurations) finishAndRemoveTask()
            return
        }
        pictureInPictureController?.onModeChanged(isInPictureInPictureMode)
    }
    override fun onPictureInPictureUiStateChanged(pipState: PictureInPictureUiState) {
        super.onPictureInPictureUiStateChanged(pipState)
        if (Build.VERSION.SDK_INT >= 35 && pipState.isTransitioningToPip) pictureInPictureController?.onTransitionStarted()
    }
    override fun onDestroy() {
        pictureInPictureController?.onActivityDestroyed(isChangingConfigurations)
        super.onDestroy()
    }
}
