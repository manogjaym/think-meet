package com.woongjin.thinkmeet.ui

import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.LessonScheduleInput
import com.woongjin.thinkmeet.data.LessonScheduleRepeat
import com.woongjin.thinkmeet.data.User
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.time.Duration.Companion.minutes

/** Mirrors web/test/lesson-schedule.test.mjs: the app and the web show the same dates, overlaps and free times. */
class LessonScheduleTest {
    private fun day(value: String) = LocalDate.parse(value)
    private val teacher = User("teacher", "teacher1", "교사", "teacher")
    private fun lesson(id: String, date: String, time: String, minutes: Int? = 40, status: String = "SCHEDULED"): Lesson {
        val start = instantOf(day(date), time)
        return Lesson(id, "수업", teacher = teacher, startsAt = start.toString(), endsAt = minutes?.let { (start + it.minutes).toString() }, status = status, code = id)
    }
    // 2030-01-07 is a Monday.
    private val plan = SchedulePlan(day("2030-01-09"), "16:00", weekdays = setOf(3))
    private val weekly = plan.copy(repeat = true, weekdays = setOf(2, 5), weeks = 2)
    private val now = instantOf(day("2030-01-01"), "09:00")
    private fun dates(plan: SchedulePlan) = planDates(plan).map { it.toString() }

    @Test fun aPlanIsOneDateOrTheChosenWeekdaysFromTheStartDateThroughItsLastWeek() {
        assertEquals(listOf("2030-01-09"), dates(plan))
        assertEquals(day("2030-01-22"), planUntil(weekly))
        assertEquals(listOf("2030-01-11", "2030-01-15", "2030-01-18", "2030-01-22"), dates(weekly))
        assertEquals(listOf("2030-01-11", "2030-01-15"), dates(weekly.copy(until = day("2030-01-15"))))
        assertEquals("16:40", endTimeOf("16:00"))
        assertEquals("00:10", endTimeOf("23:30"))
        assertEquals(LessonScheduleInput("student", "2030-01-09T07:00:00Z", LessonScheduleRepeat(listOf(2, 5), "2030-01-22"), skipConflicts = true),
            scheduleInput(weekly, "student", true))
        assertNull(scheduleInput(plan, "student", false).repeat)
        assertEquals(SchedulePlan(day("2030-01-07"), "16:00", repeat = false, weekdays = setOf(1), weeks = 4), defaultPlan(day("2030-01-06")))
    }

    @Test fun onlyScheduledAndLiveLessonsThatShareTimeAreConflicts() {
        val slot = LessonSlot(day("2030-01-09"), instantOf(day("2030-01-09"), "16:00"), instantOf(day("2030-01-09"), "16:40"))
        assertNull(conflictOf(slot, listOf(lesson("before", "2030-01-09", "15:20"), lesson("after", "2030-01-09", "16:40"))))
        assertEquals("overlap", conflictOf(slot, listOf(lesson("overlap", "2030-01-09", "15:30")))?.id)
        assertEquals("open-ended", conflictOf(slot, listOf(lesson("open-ended", "2030-01-09", "15:30", null)))?.id)
        assertNull(conflictOf(slot, listOf(lesson("cancelled", "2030-01-09", "16:00", status = "CANCELLED"), lesson("ended", "2030-01-09", "16:00", status = "ENDED"))))
        assertNull(conflictOf(slot, listOf(lesson("self", "2030-01-09", "16:00")), listOf("self")))
        assertEquals(listOf("2030-01-15" to "a"),
            planConflicts(weekly, listOf(lesson("a", "2030-01-15", "16:20"), lesson("b", "2030-01-16", "16:00"))).map { it.slot.date.toString() to it.lesson.id })
    }

    @Test fun freeTimesAreNearTheChosenTimeFreeOnEveryDateAndNotInThePast() {
        val busy = listOf(lesson("a", "2030-01-09", "16:00"), lesson("b", "2030-01-09", "17:00"), lesson("c", "2030-01-16", "15:30"))
        // Ties in distance go to the earlier time.
        assertEquals(listOf("14:00", "14:30", "15:00", "18:00"), freeTimes(listOf(day("2030-01-09")), "16:00", busy, now = now))
        // 15:00 would run into the 15:30 lesson on the second date.
        assertEquals(listOf("13:30", "14:00", "14:30", "18:00"), freeTimes(listOf(day("2030-01-09"), day("2030-01-16")), "16:00", busy, now = now))
        assertEquals(listOf("21:00", "21:30"), freeTimes(listOf(day("2030-01-09")), "16:00", emptyList(), count = 10, now = instantOf(day("2030-01-09"), "20:40")))
        assertEquals(emptyList(), freeTimes(emptyList(), "16:00", emptyList(), now = now))
    }

    @Test fun aPlanThatCannotBeSavedSaysWhy() {
        assertNull(planProblem(plan, now))
        assertEquals(PlanProblem.Past, planProblem(plan, instantOf(day("2030-01-09"), "16:01")))
        assertEquals(PlanProblem.Weekdays, planProblem(plan.copy(repeat = true, weekdays = emptySet()), now))
        assertEquals(PlanProblem.Until, planProblem(plan.copy(repeat = true, until = day("2030-01-08")), now))
        assertEquals(PlanProblem.Empty, planProblem(plan.copy(repeat = true, weekdays = setOf(1), until = day("2030-01-10")), now))
        assertEquals(PlanProblem.Limit, planProblem(plan.copy(repeat = true, weekdays = (1..7).toSet(), until = day("2030-04-30")), now))
    }

    /** App only: the web sorts with the browser's Korean collation, the app by code point. */
    @Test fun membersAreGroupedByFirstConsonantWithKoreanNamesFirst() {
        assertEquals(listOf("ㄱ", "ㄱ", "ㅅ", LatinInitial, ""), listOf("김민준", " 까치", "쏭", "amy", "1반").map(::initialOf))
        val names = listOf("Zoe", "최하은", "amy", "김민준", "박지후").map { User(it, it, it, "student") }
        assertEquals(listOf("김민준", "박지후", "최하은", "amy", "Zoe"), names.sortedWith(ByMemberName).map { it.name })
    }
}
