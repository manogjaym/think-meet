package com.woongjin.thinkmeet.ui

import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.plus

/** Same limit as server/src/lesson-series.ts. */
const val MaxSeriesLessons = 100

/**
 * Weekly lesson dates (Asia/Seoul) from [start] through [until] on the ISO [weekdays] (1 = Monday … 7 = Sunday),
 * matching the server rule. Stops after [MaxSeriesLessons] + 1 dates so callers can report the limit.
 */
fun repeatDates(start: LocalDate, until: LocalDate, weekdays: Collection<Int>): List<LocalDate> {
    val result = mutableListOf<LocalDate>()
    var day = start
    while (day <= until && result.size <= MaxSeriesLessons) {
        if (day.dayOfWeek.isoDayNumber in weekdays) result += day
        day = day.plus(1, DateTimeUnit.DAY)
    }
    return result
}
