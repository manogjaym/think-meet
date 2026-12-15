package com.woongjin.thinkmeet.ui

import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

/** Mirrors the weekly cases of server/test/lesson-series.test.ts so the preview count matches what the server books. */
class LessonRepeatTest {
    private val monday = LocalDate(2030, 1, 7)

    @Test fun weeklyDates() {
        assertEquals(listOf("2030-01-08", "2030-01-11", "2030-01-15", "2030-01-18"),
            repeatDates(monday, LocalDate(2030, 1, 18), setOf(2, 5)).map { it.toString() })
        assertEquals(emptyList(), repeatDates(monday, LocalDate(2030, 1, 6), setOf(1)))
    }

    @Test fun stopsOneDatePastTheLimit() {
        val all = (1..7).toSet()
        assertEquals(MaxSeriesLessons, repeatDates(monday, LocalDate(2030, 4, 16), all).size)
        assertEquals(MaxSeriesLessons + 1, repeatDates(monday, LocalDate(2030, 12, 31), all).size)
    }
}
