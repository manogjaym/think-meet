package com.woongjin.thinkmeet.ui

import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.LessonScheduleInput
import com.woongjin.thinkmeet.data.LessonScheduleRepeat
import com.woongjin.thinkmeet.data.TeacherSubject
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.generated.DesignContent
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.datetime.atTime
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.number
import kotlinx.datetime.plus
import kotlinx.datetime.toInstant
import kotlinx.datetime.toLocalDateTime
import kotlin.math.abs
import kotlin.time.Clock
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

// classroom.schedule: lesson times, overlaps and free times of a member schedule, in Korea time (web: lib/lessonSchedule.ts).
// The screens use this for guidance; the server (server/src/lesson-schedule.ts) decides with the same rules.

const val LessonMinutes = 40
private val LessonLength = LessonMinutes.minutes
/** Suggested start times: every 30 minutes from 09:00 to 21:30. */
private val SuggestionTimes = List(26) { clockOf((9 + it / 2) * 60 + it % 2 * 30) }

internal data class SchedulePlan(
    /** First date and start time (HH:mm), Asia/Seoul. */
    val date: LocalDate,
    val time: String,
    val repeat: Boolean = false,
    /** ISO weekdays, 1 = Monday … 7 = Sunday. */
    val weekdays: Set<Int> = emptySet(),
    /** Repeat length in weeks; ignored when [until] is set. */
    val weeks: Int = 4,
    /** Explicit last date (inclusive). */
    val until: LocalDate? = null,
)
internal data class LessonSlot(val date: LocalDate, val start: Instant, val end: Instant)
internal data class PlanConflict(val slot: LessonSlot, val lesson: Lesson)
/** Why a plan cannot be saved as it is, before looking at overlaps. */
internal enum class PlanProblem { Past, Weekdays, Until, Empty, Limit }

private fun clockOf(minutes: Int): String = "${(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}"
private fun minutesOf(time: String): Int = time.substringBefore(':').toInt() * 60 + time.substringAfter(':').toInt()
private fun instant(value: String): Instant? = runCatching { Instant.parse(value) }.getOrNull()

internal fun instantOf(date: LocalDate, time: String): Instant = date.atTime(LocalTime.parse(time)).toInstant(Seoul)
private fun slotOf(date: LocalDate, time: String): LessonSlot = instantOf(date, time).let { LessonSlot(date, it, it + LessonLength) }
/** "16:40" for a lesson that starts at "16:00". */
internal fun endTimeOf(time: String): String = clockOf((minutesOf(time) + LessonMinutes) % 1440)
/** "12/9(수)" */
internal fun compactDate(date: LocalDate): String = "${date.month.number}/${date.day}(${weekdayLabel(date)})"

/** Last lesson date of a repeat: the chosen end date, or `weeks` full weeks from the start date. */
internal fun planUntil(plan: SchedulePlan): LocalDate = plan.until ?: plan.date.plus(plan.weeks * 7 - 1, DateTimeUnit.DAY)
/** Lesson dates of the plan. A repeat keeps at most [MaxSeriesLessons] + 1 dates so callers can report the limit. */
internal fun planDates(plan: SchedulePlan): List<LocalDate> =
    if (plan.repeat) repeatDates(plan.date, planUntil(plan), plan.weekdays) else listOf(plan.date)

/** Time a scheduled or live lesson occupies; each lesson is parsed once per check. Lessons without an end count as 40 minutes. */
private class BusyTime(val lesson: Lesson, val start: Instant, val end: Instant)
private fun busyTimes(lessons: List<Lesson>, ignoreIds: Collection<String>): List<BusyTime> = lessons.mapNotNull { lesson ->
    if (!lesson.canJoin || lesson.id in ignoreIds) return@mapNotNull null
    val start = instant(lesson.startsAt) ?: return@mapNotNull null
    BusyTime(lesson, start, lesson.endsAt?.let(::instant) ?: (start + LessonLength))
}
/** Touching ends do not overlap. */
private fun List<BusyTime>.at(slot: LessonSlot): Lesson? = firstOrNull { it.start < slot.end && it.end > slot.start }?.lesson

/** The scheduled or live lesson that shares any time with the slot. */
internal fun conflictOf(slot: LessonSlot, lessons: List<Lesson>, ignoreIds: Collection<String> = emptyList()): Lesson? = busyTimes(lessons, ignoreIds).at(slot)
/** Slots of the plan that overlap another lesson, with that lesson. */
internal fun planConflicts(plan: SchedulePlan, lessons: List<Lesson>, ignoreIds: Collection<String> = emptyList()): List<PlanConflict> {
    val busy = busyTimes(lessons, ignoreIds)
    return planDates(plan).mapNotNull { date -> slotOf(date, plan.time).let { slot -> busy.at(slot)?.let { PlanConflict(slot, it) } } }
}

/** Current time in Korea, as HH:mm (24-hour). */
internal fun koreaTime(now: Instant = Clock.System.now()): String = now.toLocalDateTime(Seoul).let {
    "${it.hour.toString().padStart(2, '0')}:${it.minute.toString().padStart(2, '0')}"
}

/**
 * Up to [count] start times at which every date is free, nearest to [around] first (ties go to the earlier time)
 * and shown in time order.
 */
internal fun freeTimes(dates: List<LocalDate>, around: String, lessons: List<Lesson>, ignoreIds: Collection<String> = emptyList(),
    count: Int = 4, now: Instant = Clock.System.now()): List<String> {
    val target = minutesOf(around)
    val busy = busyTimes(lessons, ignoreIds)
    return SuggestionTimes
        .filter { time -> time != around && dates.isNotEmpty() && dates.all { date -> busy.at(slotOf(date, time)) == null } }
        .sortedWith(compareBy({ abs(minutesOf(it) - target) }, { minutesOf(it) }))
        .take(count)
        .sorted()
}

internal fun planProblem(plan: SchedulePlan, now: Instant = Clock.System.now()): PlanProblem? {
    if (!plan.repeat) return null
    if (plan.weekdays.isEmpty()) return PlanProblem.Weekdays
    if (planUntil(plan) < plan.date) return PlanProblem.Until
    val dates = planDates(plan)
    if (dates.isEmpty()) return PlanProblem.Empty
    if (dates.size > MaxSeriesLessons) return PlanProblem.Limit
    return null
}

/** A plan for a new schedule: today at the current Korea time, repeating on that weekday for four weeks once repeat is turned on. */
internal fun defaultPlan(now: Instant = Clock.System.now()): SchedulePlan {
    val date = koreaDate(now)
    return SchedulePlan(date, koreaTime(now), weekdays = setOf(date.dayOfWeek.isoDayNumber))
}

/** Request body of createLessonSchedule. */
internal fun scheduleInput(plan: SchedulePlan, studentId: String, skipConflicts: Boolean) = LessonScheduleInput(
    studentId = studentId, startsAt = instantOf(plan.date, plan.time).toString(), skipConflicts = skipConflicts,
    repeat = if (plan.repeat) LessonScheduleRepeat(plan.weekdays.sorted(), planUntil(plan).toString()) else null,
)

/** Web displayLesson().people: who the lesson is with, as shown in schedule rows and notices. */
internal fun lessonPeople(lesson: Lesson): String = when {
    lesson.isOpen -> "누구나 참여 가능"
    lesson.students.size > 1 -> DesignContent.RowOthers.replace("{name}", lesson.students.first().name).replace("{count}", (lesson.students.size - 1).toString())
    else -> lesson.students.firstOrNull()?.name ?: "초대 학생 없음"
}

private const val Choseong = "ㄱㄱㄴㄷㄷㄹㅁㅂㅂㅅㅅㅇㅈㅈㅊㅋㅌㅍㅎ"
/** Filter groups of the member list, in display order. */
internal val MemberInitials: List<String> = "ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ".map { it.toString() }
internal const val LatinInitial = "latin"
/** Filter group of a name: its first consonant (tense consonants fold into the plain one) or Latin letters. */
internal fun initialOf(name: String): String {
    val first = name.trim().firstOrNull() ?: return ""
    if (first in '가'..'힣') return Choseong[(first.code - 0xAC00) / 588].toString()
    return if (first in 'a'..'z' || first in 'A'..'Z') LatinInitial else ""
}
/** Korean names first, then Latin, each in dictionary order. */
internal val ByMemberName: Comparator<User> = compareBy<User> { initialOf(it.name) == LatinInitial }
    .thenBy(String.CASE_INSENSITIVE_ORDER) { it.name }.thenBy { it.name }

internal data class GroupedSubjects(val paper: List<String>, val digital: List<String>)

/** Splits a student's enrolled subjects into 지면(paper) and 디지털(digital) name lists (web: groupSubjectsByKind). */
internal fun groupSubjectsByKind(subjects: List<TeacherSubject>?): GroupedSubjects {
    val paper = mutableListOf<String>()
    val digital = mutableListOf<String>()
    for (subject in subjects.orEmpty()) {
        val name = subject.name.trim()
        if (name.isEmpty()) continue
        if (subject.kind == "digital") digital.add(name) else paper.add(name)
    }
    return GroupedSubjects(paper, digital)
}

internal const val WeekScheduleDefaultStartHour = 14
internal const val WeekScheduleDefaultEndHour = 22

internal data class PlannedScheduleSlot(
    val date: LocalDate,
    val time: String,
    val startMinutes: Int,
    val endMinutes: Int,
)

/** Converts HH:mm to minutes since midnight (0..1439). */
internal fun minutesOfTime(time: String): Int = minutesOf(time)

/** Formats Monday..Sunday dates as "12월 7일 ~ 13일" or "12월 28일 ~ 1월 3일" (web: weekRangeLabel). */
internal fun weekRangeLabel(days: List<LocalDate>): String {
    if (days.isEmpty()) return ""
    val first = days.first()
    val last = days.last()
    return if (first.month == last.month) "${first.month.number}월 ${first.day}일 ~ ${last.day}일"
    else "${first.month.number}월 ${first.day}일 ~ ${last.month.number}월 ${last.day}일"
}

/** True when two minute intervals overlap; touching ends do not overlap. */
internal fun minuteRangesOverlap(startA: Int, endA: Int, startB: Int, endB: Int): Boolean =
    startA < endB && startB < endA

/** Visible hour bounds of the weekly schedule modal (default 14..22), expanding to fit every block in the week. */
internal fun weekScheduleHourRange(blocks: List<Pair<Int, Int>>): Pair<Int, Int> {
    var startHour = WeekScheduleDefaultStartHour
    var endHour = WeekScheduleDefaultEndHour
    for ((startMinutes, endMinutes) in blocks) {
        startHour = minOf(startHour, maxOf(0, startMinutes / 60))
        endHour = maxOf(endHour, minOf(24, (endMinutes + 59) / 60))
    }
    return startHour to endHour
}

/** Duration in minutes of a lesson; open-ended or invalid lengths fall back to 40 minutes. */
internal fun lessonDurationMinutes(lesson: Lesson): Int {
    val start = instant(lesson.startsAt) ?: return LessonMinutes
    val end = lesson.endsAt?.let(::instant) ?: return LessonMinutes
    val diff = ((end - start).inWholeSeconds / 60.0).toInt()
    return if (diff > 0) diff else LessonMinutes
}
