package com.woongjin.thinkmeet.platform

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalContext
import androidx.core.view.WindowCompat

@Composable
actual fun ConfigureSystemAppearance(dark: Boolean) {
    val activity = LocalContext.current.findMainActivity()
    SideEffect {
        activity?.darkSystemBars = dark
        activity?.window?.let { window ->
            WindowCompat.getInsetsController(window, window.decorView).apply {
                isAppearanceLightStatusBars = !dark
                isAppearanceLightNavigationBars = !dark
            }
        }
    }
}

@Composable
actual fun ScreenOverlayOpen(onDismiss: () -> Unit) {
    val activity = LocalContext.current.findMainActivity() ?: return
    val latest by rememberUpdatedState(onDismiss)
    DisposableEffect(activity) {
        val dismiss = { latest() }
        activity.screenOverlays += dismiss
        onDispose { activity.screenOverlays -= dismiss }
    }
}
