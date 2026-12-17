package com.woongjin.thinkmeet.ui

import com.woongjin.thinkmeet.data.ClassNoteCapture
import com.woongjin.thinkmeet.data.ClassNoteLesson
import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.User
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.toLocalDateTime
import kotlin.math.roundToInt
import kotlin.time.Instant

// Lesson records and attendance views derived from the lesson list (no extra API): each lesson already carries
// who joined and left when (web: lib/lessonRecords.ts). Pure functions on epoch milliseconds, so they are unit tested.

/** A lesson is shown as "late" when the member's first entry is this many minutes after the scheduled start. */
internal const val LateMinutes = 5
private const val DefaultLessonMs = LessonMinutes * 60_000L

private fun millis(value: String): Long? = runCatching { Instant.parse(value).toEpochMilliseconds() }.getOrNull()
private fun seoulTime(time: Long) = Instant.fromEpochMilliseconds(time).toLocalDateTime(Seoul)

/** Asia/Seoul calendar parts of an instant: "2030-01-07", "2030-01", "16:05". */
internal fun seoulDay(time: Long): String = seoulTime(time).date.toString()
internal fun seoulMonth(time: Long): String = seoulDay(time).take(7)
internal fun seoulClock(time: Long): String = seoulTime(time).let { "${it.hour.toString().padStart(2, '0')}:${it.minute.toString().padStart(2, '0')}" }

/** One sitting: a lesson and the lessons a subject change continued it as (classroom.subject-switch), oldest first. */
internal data class Sitting(val id: String, val lessons: List<Lesson>)

internal fun lessonSittings(lessons: List<Lesson>): List<Sitting> {
    val byId = lessons.associateBy { it.id }
    val continued = lessons.mapNotNull { lesson -> lesson.nextLessonId?.takeIf { it in byId } }.toSet()
    return lessons.filter { it.id !in continued }.map { head ->
        val chain = mutableListOf(head)
        while (chain.size < 20) chain += chain.last().nextLessonId?.let(byId::get) ?: break
        Sitting(chain.last().id, chain)
    }
}

/** When the user was connected during the sitting: merged start to end pairs in ms. Open intervals end with the lesson. */
internal fun attendanceIntervals(sitting: Sitting, userId: String, now: Long): List<Pair<Long, Long>> {
    val raw = sitting.lessons.flatMap { lesson ->
        lesson.attendance.filter { it.userId == userId }.mapNotNull { row ->
            val start = millis(row.joinedAt) ?: return@mapNotNull null
            val end = (row.leftAt ?: lesson.endedAt)?.let(::millis) ?: now
            (start to end).takeIf { end > start }
        }
    }.sortedBy { it.first }
    val merged = mutableListOf<Pair<Long, Long>>()
    // Entries a few seconds apart (a subject change, a quick reconnect) count as one stay.
    for ((start, end) in raw) {
        val last = merged.lastOrNull()
        if (last != null && start - last.second <= 5_000) merged[merged.lastIndex] = last.first to maxOf(last.second, end)
        else merged += start to end
    }
    return merged
}

/** Held: the member attended · Absent: ended without the member · Cancelled · NotHeld: the time passed and the teacher never opened it. */
internal enum class RecordState { Held, Absent, Cancelled, NotHeld }

internal data class LessonRecord(
    val sitting: Sitting, val student: User?, val scheduledStart: Long, val scheduledEnd: Long, val state: RecordState,
    val joinedAt: Long? = null, val leftAt: Long? = null,
    /** Times the member came back after dropping out. */
    val rejoins: Int = 0, val minutes: Int = 0, val teacherJoinedAt: Long? = null, val lateMinutes: Int = 0,
)

internal fun totalMinutes(stays: List<Pair<Long, Long>>): Int = (stays.sumOf { it.second - it.first } / 60_000.0).roundToInt()

/** The record of a finished, cancelled or missed sitting; null while it is upcoming or live. */
internal fun lessonRecord(sitting: Sitting, now: Long): LessonRecord? {
    val first = sitting.lessons.first()
    val last = sitting.lessons.last()
    val scheduledStart = millis(first.startsAt) ?: return null
    val scheduledEnd = first.endsAt?.let(::millis) ?: (scheduledStart + DefaultLessonMs)
    val student = first.students.firstOrNull()
    val base = LessonRecord(sitting, student, scheduledStart, scheduledEnd, RecordState.Absent)
    // A lesson cancelled ahead of time (for example by a schedule change) is not a record until its time has passed.
    if (last.status == "CANCELLED") return base.copy(state = RecordState.Cancelled).takeIf { scheduledStart <= now }
    if (last.status == "SCHEDULED") return base.copy(state = RecordState.NotHeld).takeIf { scheduledEnd < now }
    if (last.status != "ENDED") return null
    val teacherJoinedAt = attendanceIntervals(sitting, first.teacher.id, now).firstOrNull()?.first
    val stays = student?.let { attendanceIntervals(sitting, it.id, now) }.orEmpty()
    if (stays.isEmpty()) return base.copy(teacherJoinedAt = teacherJoinedAt)
    return base.copy(state = RecordState.Held, joinedAt = stays.first().first, leftAt = stays.last().second, rejoins = stays.size - 1,
        minutes = totalMinutes(stays), teacherJoinedAt = teacherJoinedAt,
        lateMinutes = maxOf(0L, (stays.first().first - scheduledStart).floorDiv(60_000L)).toInt())
}

/** Records of the teacher's own lessons, newest scheduled start first. */
internal fun teacherRecords(lessons: List<Lesson>, teacherId: String, now: Long): List<LessonRecord> =
    lessonSittings(lessons.filter { it.teacher.id == teacherId }).mapNotNull { lessonRecord(it, now) }.sortedByDescending { it.scheduledStart }

/** One entry in a student's 수업 기록 tab: either a saved screen capture or an attended ended lesson with no captures. */
internal data class StudentRecordEntry(val lesson: ClassNoteLesson, val time: String, val capture: ClassNoteCapture? = null)

/**
 * Student's 수업 기록 entries: saved screen captures plus every attended ended lesson that has no capture yet,
 * so completing a lesson always appears in the student's records and contributes its subject tags (web: studentRecordEntries).
 */
internal fun studentRecordEntries(userId: String, lessons: List<Lesson>, captures: List<ClassNoteCapture>): List<StudentRecordEntry> {
    val capturedLessons = captures.mapTo(HashSet()) { it.lesson.id }
    val completedLessons = lessons
        .filter { lesson -> lesson.status == "ENDED" && lesson.id !in capturedLessons && lesson.attendance.any { it.userId == userId } }
        .map { lesson ->
            StudentRecordEntry(
                lesson = ClassNoteLesson(lesson.id, lesson.title, lesson.startsAt, lesson.teacher.name, lesson.subject),
                time = lesson.endedAt ?: lesson.startsAt,
            )
        }
    return captures.map { StudentRecordEntry(it.lesson, it.image.createdAt, it) } + completedLessons
}

internal data class RecordsSummary(val ended: Int, val averageMinutes: Int?, val late: Int, val notHeld: Int)

internal fun recordsSummary(records: List<LessonRecord>): RecordsSummary {
    val held = records.filter { it.state == RecordState.Held }
    return RecordsSummary(
        ended = records.count { it.state == RecordState.Held || it.state == RecordState.Absent },
        averageMinutes = if (held.isEmpty()) null else (held.sumOf { it.minutes } / held.size.toDouble()).roundToInt(),
        late = held.count { it.lateMinutes >= LateMinutes },
        notHeld = records.count { it.state == RecordState.Cancelled || it.state == RecordState.NotHeld },
    )
}

/** Subjects taught in the sitting, in order, without repeats. */
internal fun sittingSubjects(sitting: Sitting): List<String> = sitting.lessons.mapNotNull { it.subject }.distinctBy { it.id }.map { it.name }

/** A member's weekly schedule. [weekdays] are 1 (Mon) to 7 (Sun); [from] and [until] are Seoul dates of the first and last lesson to come. */
data class MemberSchedule(val seriesId: String, val weekdays: List<Int>, val time: String, val endTime: String, val from: String, val until: String, val count: Int)

/** The member's weekly schedules: lessons of one repeat series that have not started yet. */
internal fun memberSchedules(lessons: List<Lesson>, studentId: String, now: Long): List<MemberSchedule> {
    val series = LinkedHashMap<String, MutableList<Pair<Lesson, Long>>>()
    for (lesson in lessons) {
        val id = lesson.seriesId ?: continue
        val start = millis(lesson.startsAt) ?: continue
        if (lesson.status != "SCHEDULED" || start <= now || lesson.students.none { it.id == studentId }) continue
        series.getOrPut(id) { mutableListOf() } += lesson to start
    }
    return series.map { (seriesId, rows) ->
        rows.sortBy { it.second }
        val starts = rows.map { it.second }
        val end = rows.first().first.endsAt?.let(::millis) ?: (starts.first() + DefaultLessonMs)
        MemberSchedule(seriesId, starts.map { seoulTime(it).date.dayOfWeek.isoDayNumber }.distinct().sorted(), seoulClock(starts.first()), seoulClock(end),
            seoulDay(starts.first()), seoulDay(starts.last()), rows.size)
    }.sortedBy { it.from }
}

private fun MemberSchedule.weekdayNames() = weekdays.joinToString(" · ") { ScheduleWeekdays[it - 1] }
/** "매주 화 · 금 18:00 ~ 18:40" */
internal fun scheduleLabel(schedule: MemberSchedule): String = "매주 ${schedule.weekdayNames()} ${schedule.time} ~ ${schedule.endTime}"
/** "화 · 금 18:00" */
internal fun scheduleChip(schedule: MemberSchedule): String = "${schedule.weekdayNames()} ${schedule.time}"
