package com.woongjin.thinkmeet.ui

import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.LessonParticipant
import com.woongjin.thinkmeet.data.User
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Instant

/** Mirrors web/test/schedule.test.mjs so both home screens pick the same dates and lesson. */
class ScheduleTest {
    private val teacher = User("teacher", "teacher1", "윤지아", "teacher")
    private fun lesson(id: String, startsAt: String, status: String = "SCHEDULED", teacherOnline: Boolean = false, startedAt: String? = null) =
        Lesson(
            id = id, title = id, teacher = teacher, startsAt = startsAt, startedAt = startedAt, status = status, code = id,
            participants = if (teacherOnline) listOf(LessonParticipant(teacher.id, startedAt ?: startsAt)) else emptyList(),
        )

    @Test fun datesFollowKoreaTime() {
        assertEquals(LocalDate(2026, 12, 11), koreaDate(Instant.parse("2026-12-10T15:30:00Z")))
        assertEquals("12월 11일 (금)", dateLabel(LocalDate(2026, 12, 11)))
        assertEquals("오후 6:00", clockLabel(18, 0))
        assertEquals("오전 12:05", clockLabel(0, 5))
    }

    @Test fun weekRunsMondayToSundayAndMonthGridPadsToFullWeeks() {
        assertEquals((7..13).map { LocalDate(2026, 12, it) }, weekDates(LocalDate(2026, 12, 13)))
        val december = monthGrid(LocalDate(2026, 12, 11))
        assertEquals(1, december.weeks[0].indexOf(LocalDate(2026, 12, 1)))
        assertTrue(december.weeks.all { it.size == 7 })
        val january = monthGrid(LocalDate(2026, 12, 11), 1)
        assertEquals(2027 to 1, january.year to january.month)
    }

    @Test fun studentHomeLessonIsTeacherJoinedLiveFirstThenNearestUpcoming() {
        val now = Instant.parse("2026-12-11T03:00:00Z")
        val missed = lesson("missed", "2026-12-01T07:00:00Z")
        val staleLive = lesson("stale-live", "2026-12-08T01:00:00Z", "LIVE", teacherOnline = false)
        val tomorrow = lesson("tomorrow", "2026-12-12T07:00:00Z")
        val today = lesson("today", "2026-12-11T09:00:00Z")
        val done = lesson("done", "2026-12-11T01:00:00Z", "ENDED")
        val live = lesson("live", "2026-12-11T02:30:00Z", "LIVE", teacherOnline = true, startedAt = "2026-12-11T02:30:00Z")
        val earlyFutureLive = lesson("future-live", "2026-12-15T07:00:00Z", "LIVE", teacherOnline = true, startedAt = "2026-12-11T02:55:00Z")
        val endedFuture = lesson("future-ended", "2026-12-15T07:00:00Z", "ENDED")
        assertNull(studentFocus(listOf(missed, staleLive), now))
        assertEquals("tomorrow", studentFocus(listOf(missed, staleLive, tomorrow), now)?.lesson?.id)
        val finished = studentFocus(listOf(tomorrow, done), now)
        assertEquals(FocusKind.Done to "tomorrow", finished?.kind to finished?.following?.id)
        assertEquals(FocusKind.Today, studentFocus(listOf(tomorrow, done, today), now)?.kind)
        assertEquals("live", studentFocus(listOf(tomorrow, done, today, live), now)?.lesson?.id)
        assertEquals("future-live", studentFocus(listOf(tomorrow, today, earlyFutureLive, staleLive), now)?.lesson?.id)
        assertEquals("today", studentFocus(listOf(tomorrow, today, endedFuture, staleLive), now)?.lesson?.id)
        assertEquals(listOf("done", "today"),
            lessonsOn(listOf(today, done, lesson("cancelled", "2026-12-11T05:00:00Z", "CANCELLED")), LocalDate(2026, 12, 11)).map { it.id })
    }

    @Test fun childIsCalledByGivenNameWithTheMatchingParticle() {
        assertEquals("서준아", callName("박서준"))
        assertEquals("민지야", callName("김민지"))
        assertEquals("하은아", callName("하은"))
        assertEquals("Emma Lee", callName("Emma Lee"))
    }
}
