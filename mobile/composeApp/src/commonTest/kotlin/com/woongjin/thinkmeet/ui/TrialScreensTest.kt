package com.woongjin.thinkmeet.ui

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class TrialScreensTest {
    @Test
    fun shareUrlAndFormattingMatchWeb() {
        assertEquals(
            "https://thinkmeet.wjthinkbig.com/t/token123",
            trialShareUrl("https://thinkmeet.wjthinkbig.com/", "/t/token123"),
        )
        assertEquals("11월 28일 (토) 15:00", formatTrialWhen("2026-11-28T06:00:00Z"))
    }

    @Test
    fun smsUriUsesPlatformSeparator() {
        val url = "https://thinkmeet.wjthinkbig.com/t/token123"
        val android = trialSmsUri("이하은", "2026-11-28T06:00:00Z", url, "android")
        val ios = trialSmsUri("이하은", "2026-11-28T06:00:00Z", url, "ios")
        assertTrue(android.startsWith("sms:?body="))
        assertTrue(ios.startsWith("sms:&body="))
    }

    @Test
    fun trialCreateRouteUsesTeacherScheduleShellLayout() {
        assertTrue(Route.TrialCreate.isSchedule())
        val layout = shellLayout(Route.TrialCreate, teacher = true, notesEnabled = true, attendanceEnabled = true)
        assertTrue(layout.rail)
        assertTrue(layout.pageHeader)
    }
}
