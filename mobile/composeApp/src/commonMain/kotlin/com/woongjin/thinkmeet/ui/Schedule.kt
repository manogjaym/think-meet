package com.woongjin.thinkmeet.ui

import com.woongjin.thinkmeet.data.Lesson
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.minus
import kotlinx.datetime.number
import kotlinx.datetime.plus
import kotlinx.datetime.toLocalDateTime
import kotlin.math.ceil
import kotlin.time.Clock
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

// Schedule helpers for the home screens (web: lib/schedule.ts). Pure functions in Korea time so they can be unit tested.

/** Monday first, matching kotlinx-datetime's DayOfWeek order. */
internal val ScheduleWeekdays = listOf("월", "화", "수", "목", "금", "토", "일")

/** Calendar date in Korea. */
internal fun koreaDate(now: Instant = Clock.System.now()): LocalDate = now.toLocalDateTime(Seoul).date
internal fun weekdayLabel(date: LocalDate): String = ScheduleWeekdays[date.dayOfWeek.ordinal]
/** "12월 11일 (금)" */
internal fun dateLabel(date: LocalDate): String = "${date.month.number}월 ${date.day}일 (${weekdayLabel(date)})"
/** "오후 6:00" */
internal fun clockLabel(hour: Int, minute: Int): String =
    "${if (hour < 12) "오전" else "오후"} ${if (hour % 12 == 0) 12 else hour % 12}:${minute.toString().padStart(2, '0')}"

/** Monday to Sunday of the week that contains [date]. */
internal fun weekDates(date: LocalDate): List<LocalDate> {
    val monday = date.minus(date.dayOfWeek.ordinal, DateTimeUnit.DAY)
    return List(7) { monday.plus(it, DateTimeUnit.DAY) }
}

internal data class MonthGrid(val year: Int, val month: Int, val weeks: List<List<LocalDate?>>)

/** Calendar rows (Monday first) of the month [offset] months from the one that contains [date]; null pads outside the month. */
internal fun monthGrid(date: LocalDate, offset: Int = 0): MonthGrid {
    val first = LocalDate(date.year, date.month, 1).plus(offset, DateTimeUnit.MONTH)
    val days = first.plus(1, DateTimeUnit.MONTH).minus(1, DateTimeUnit.DAY).day
    val cells = List<LocalDate?>(first.dayOfWeek.ordinal) { null } + List(days) { first.plus(it, DateTimeUnit.DAY) }
    val padded = cells + List<LocalDate?>((7 - cells.size % 7) % 7) { null }
    return MonthGrid(first.year, first.month.number, padded.chunked(7))
}

private fun Lesson.start(): Instant? = runCatching { Instant.parse(startsAt) }.getOrNull()
/** The Korea calendar date the lesson starts on. */
internal fun Lesson.koreaDay(): LocalDate? = localDateTime(startsAt)?.date
/** "19:05", the 24-hour start time used in schedule rows. */
internal fun clock24(value: String?): String = value?.let(::localDateTime)?.let {
    "${it.hour.toString().padStart(2, '0')}:${it.minute.toString().padStart(2, '0')}"
}.orEmpty()

/** Lessons on one Korea date, earliest first. Cancelled lessons are not part of a schedule. */
internal fun lessonsOn(lessons: List<Lesson>, date: LocalDate): List<Lesson> =
    lessons.filter { it.status != "CANCELLED" && it.koreaDay() == date }.sortedBy { it.start() }

internal enum class FocusKind { Live, Today, Next, Done }
internal data class StudentFocus(val kind: FocusKind, val lesson: Lesson, val following: Lesson? = null)

private fun Lesson.teacherOnline(): Boolean = participants.any { it.userId == teacher.id }
private fun Lesson.started(): Instant? = startedAt?.let { runCatching { Instant.parse(it) }.getOrNull() }
private fun Lesson.expectedEnd(): Instant? =
    endsAt?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: start()?.let { it + LessonMinutes.minutes }

/**
 * The one lesson a student's home shows:
 * 1) A LIVE lesson where the teacher is currently in the room, regardless of schedule.
 * 2) The nearest upcoming scheduled lesson (preferring today's not-yet-elapsed lesson, then today's finished, then future).
 * Null when there is nothing to show.
 */
internal fun studentFocus(lessons: List<Lesson>, now: Instant = Clock.System.now()): StudentFocus? {
    val today = koreaDate(now)
    lessons.filter { it.status == "LIVE" && it.teacherOnline() }
        .sortedWith(compareByDescending<Lesson> { it.started() ?: Instant.DISTANT_PAST }.thenBy { it.start() ?: Instant.DISTANT_FUTURE })
        .firstOrNull()?.let { return StudentFocus(FocusKind.Live, it) }
    // A scheduled lesson whose day has passed was missed; it is not the next lesson.
    val upcoming = lessons.filter { lesson -> lesson.status == "SCHEDULED" && lesson.koreaDay()?.let { it >= today } == true }.sortedBy { it.start() }
    val todayScheduled = upcoming.filter { it.koreaDay() == today }
    if (todayScheduled.isNotEmpty()) {
        val nearestToday = todayScheduled.firstOrNull { lesson -> lesson.expectedEnd()?.let { it > now } == true } ?: todayScheduled.first()
        return StudentFocus(FocusKind.Today, nearestToday)
    }
    val next = upcoming.firstOrNull()
    val done = lessons.filter { it.status == "ENDED" && it.koreaDay() == today }.sortedBy { it.start() }.lastOrNull()
    if (done != null) return StudentFocus(FocusKind.Done, done, next)
    return next?.let { StudentFocus(FocusKind.Next, it) }
}

/** Whole minutes until the lesson starts; zero or negative once it should have started. */
internal fun minutesUntil(lesson: Lesson, now: Instant = Clock.System.now()): Int =
    lesson.start()?.let { ceil((it - now).inWholeMilliseconds / 60_000.0).toInt() } ?: 0

/** How a child is called by name: 박서준 → 서준아, 김민지 → 민지야. Names that are not Korean are used as they are. */
internal fun callName(name: String): String {
    val full = name.trim()
    if (full.isEmpty() || full.any { it !in '가'..'힣' }) return full
    val given = if (full.length >= 3) full.drop(1) else full
    return given + if ((given.last().code - 0xAC00) % 28 != 0) "아" else "야"
}
