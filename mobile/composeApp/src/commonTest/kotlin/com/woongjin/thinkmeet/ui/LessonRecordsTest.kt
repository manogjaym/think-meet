package com.woongjin.thinkmeet.ui

import com.woongjin.thinkmeet.data.Attendance
import com.woongjin.thinkmeet.data.ClassNoteCapture
import com.woongjin.thinkmeet.data.ClassNoteImage
import com.woongjin.thinkmeet.data.ClassNoteLesson
import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.TeacherSubject
import com.woongjin.thinkmeet.data.User
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.time.Instant

/** Mirrors web/test/lesson-records.test.mjs: the app and the web read the same records and schedules from the lesson list. */
class LessonRecordsTest {
    // 2030-01-07 is a Monday; 16:00 Asia/Seoul = 07:00 UTC.
    private fun at(day: Int, time: String) = "2030-01-${day.toString().padStart(2, '0')}T$time:00.000Z"
    private val teacher = User("t", "t", "선생님", "teacher")
    private val student = User("s", "s", "박서준", "student")
    private var ids = 0
    private fun lesson(id: String = "l${++ids}", status: String = "ENDED", startsAt: String = at(7, "07:00"), endsAt: String = at(7, "07:40"), endedAt: String? = null,
        nextLessonId: String? = null, subject: TeacherSubject? = null, attendance: List<Attendance> = emptyList(), seriesId: String? = null,
        teacher: User = this.teacher, students: List<User> = listOf(student)) =
        Lesson(id, "박서준 화상 수업", teacher = teacher, subject = subject, students = students, startsAt = startsAt, endsAt = endsAt, status = status, code = id,
            endedAt = endedAt, nextLessonId = nextLessonId, attendance = attendance, seriesId = seriesId)
    private fun stay(userId: String, from: String, to: String?) = Attendance(userId, at(7, from), to?.let { at(7, it) })
    private val now = Instant.parse(at(20, "00:00")).toEpochMilliseconds()

    @Test fun aSittingFollowsSubjectChangesAndAddsUpTheMembersStays() {
        val second = lesson("b", startsAt = at(7, "07:20"), endedAt = at(7, "07:41"), subject = TeacherSubject("k", "국어"),
            attendance = listOf(stay("s", "07:20", "07:25"), stay("s", "07:28", null), stay("t", "07:20", "07:41")))
        val first = lesson("a", nextLessonId = "b", endedAt = at(7, "07:20"), subject = TeacherSubject("m", "바로셈"),
            attendance = listOf(stay("t", "06:58", "07:20"), stay("s", "07:06", "07:20")))
        val sitting = lessonSittings(listOf(second, first)).single()
        assertEquals("b" to listOf("a", "b"), sitting.id to sitting.lessons.map { it.id })
        assertEquals(listOf("바로셈", "국어"), sittingSubjects(sitting))
        // The move to the next lesson is not a re-entry; the drop from 16:25 to 16:28 is. The open stay ends with the lesson.
        assertEquals(listOf("16:06" to "16:25", "16:28" to "16:41"), attendanceIntervals(sitting, "s", now).map { seoulClock(it.first) to seoulClock(it.second) })
        val record = checkNotNull(lessonRecord(sitting, now))
        assertEquals(listOf<Any?>(RecordState.Held, 1, 32, 6, "16:06", "16:41", "15:58"),
            listOf(record.state, record.rejoins, record.minutes, record.lateMinutes, seoulClock(record.joinedAt!!), seoulClock(record.leftAt!!), seoulClock(record.teacherJoinedAt!!)))
    }

    @Test fun recordsTellHeldAbsentCancelledAndNeverOpenedLessonsApart() {
        val held = lesson(endedAt = at(7, "07:40"), attendance = listOf(stay("t", "07:00", "07:40"), stay("s", "07:01", "07:40")))
        val absent = lesson(startsAt = at(8, "07:00"), endsAt = at(8, "07:40"), endedAt = at(8, "07:40"), attendance = listOf(Attendance("t", at(8, "07:00"), at(8, "07:40"))))
        val cancelled = lesson(status = "CANCELLED", startsAt = at(9, "07:00"), endsAt = at(9, "07:40"))
        val missed = lesson(status = "SCHEDULED", startsAt = at(10, "07:00"), endsAt = at(10, "07:40"))
        val upcoming = lesson(status = "SCHEDULED", startsAt = at(25, "07:00"), endsAt = at(25, "07:40"))
        val live = lesson(status = "LIVE", startsAt = at(19, "23:50"), endsAt = at(20, "00:30"))
        val cancelledAhead = lesson(status = "CANCELLED", startsAt = at(26, "07:00"), endsAt = at(26, "07:40"))
        val others = lesson(teacher = teacher.copy(id = "other"))
        val records = teacherRecords(listOf(held, absent, cancelled, missed, upcoming, live, others, cancelledAhead), "t", now)
        assertEquals(listOf(RecordState.NotHeld, RecordState.Cancelled, RecordState.Absent, RecordState.Held), records.map { it.state })
        assertEquals(RecordsSummary(ended = 2, averageMinutes = 39, late = 0, notHeld = 2), recordsSummary(records))
        assertNull(recordsSummary(emptyList()).averageMinutes)
    }

    @Test fun aMembersWeeklyScheduleIsReadFromTheLessonsThatAreStillToCome() {
        fun series(day: Int, status: String = "SCHEDULED", students: List<User> = listOf(student)) =
            lesson(status = status, seriesId = "x", startsAt = at(day, "09:00"), endsAt = at(day, "09:40"), students = students)
        val lessons = listOf(series(22), series(25), series(29), series(15, status = "ENDED"),
            lesson(status = "SCHEDULED", startsAt = at(23, "07:00")), series(22, students = listOf(student.copy(id = "other"))))
        val schedule = memberSchedules(lessons, "s", now).single()
        assertEquals(MemberSchedule("x", listOf(2, 5), "18:00", "18:40", "2030-01-22", "2030-01-29", 3), schedule)
        assertEquals("매주 화 · 금 18:00 ~ 18:40", scheduleLabel(schedule))
    }

    @Test fun studentRecordEntriesIncludeAttendedEndedLessonsEvenWithoutSavedCaptures() {
        val captured = lesson("cap", startsAt = at(7, "07:00"), endedAt = at(7, "07:20"), subject = TeacherSubject("m", "바로셈"), attendance = listOf(stay("s", "07:00", "07:20")))
        val switchedNoCapture = lesson("nocap", startsAt = at(7, "07:20"), endedAt = at(7, "07:40"), subject = TeacherSubject("k", "국어"), attendance = listOf(stay("s", "07:20", "07:40")))
        val absent = lesson("absent", startsAt = at(8, "07:00"), endedAt = at(8, "07:40"), attendance = listOf(Attendance("t", at(8, "07:00"), at(8, "07:40"))))
        val scheduled = lesson("sched", status = "SCHEDULED", startsAt = at(9, "07:00"))
        val live = lesson("live", status = "LIVE", startsAt = at(10, "07:00"), attendance = listOf(Attendance("s", at(10, "07:00"), null)))
        val cancelled = lesson("cancel", status = "CANCELLED", startsAt = at(11, "07:00"))
        val capture = ClassNoteCapture(
            lesson = ClassNoteLesson("cap", captured.title, captured.startsAt, teacher.name, captured.subject),
            image = ClassNoteImage("img1", at(7, "07:10")),
            source = "self",
        )
        val entries = studentRecordEntries("s", listOf(captured, switchedNoCapture, absent, scheduled, live, cancelled), listOf(capture))
        assertEquals(
            listOf(
                listOf<Any?>("cap", "바로셈", at(7, "07:10"), "img1"),
                listOf<Any?>("nocap", "국어", at(7, "07:40"), null),
            ),
            entries.map { listOf(it.lesson.id, it.lesson.subject?.name, it.time, it.capture?.image?.id) },
        )
    }
}
