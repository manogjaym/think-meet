package com.woongjin.thinkmeet.platform

import androidx.compose.runtime.Composable

/** Platform chrome follows the canonical light pages / dark classroom theme. */
@Composable
expect fun ConfigureSystemAppearance(dark: Boolean)

/**
 * Call while an in-screen popup with its own scrim is open. Platform chrome above the app
 * (the Android bookpad close bar) is dimmed too, and tapping it dismisses the popup first.
 */
@Composable
expect fun ScreenOverlayOpen(onDismiss: () -> Unit)
