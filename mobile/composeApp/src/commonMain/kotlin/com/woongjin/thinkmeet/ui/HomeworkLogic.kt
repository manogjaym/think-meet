package com.woongjin.thinkmeet.ui

import com.woongjin.thinkmeet.data.ClassNoteLesson
import com.woongjin.thinkmeet.data.Homework
import com.woongjin.thinkmeet.data.HomeworkPage
import com.woongjin.thinkmeet.data.HomeworkStroke
import com.woongjin.thinkmeet.data.HomeworkStudent
import com.woongjin.thinkmeet.data.HomeworkTarget
import com.woongjin.thinkmeet.data.TeacherSubject
import com.woongjin.thinkmeet.design.generated.DesignContent as Copy
import kotlin.math.hypot
import kotlinx.datetime.number

/** classroom.homework: rules shared by the archive, the member list, the marking screen and the lesson-room tab. */
internal const val HomeworkPageLimit = 10
internal val MarkingColors = listOf("#e5484d", "#2f6bff")
/** Pen width as a fraction of the page width. */
internal const val MarkingWidth = 0.005
/** How close (fraction of the page width) the eraser must pass to remove a stroke. */
internal const val EraserReach = 0.02
internal const val NoSubjectKey = "none"

/** All, the subjects in first-seen order, then "no subject"; empty below two groups so the chips stay hidden. */
internal fun homeworkSubjectOptions(items: List<Homework>): List<Pair<String, String>> {
    val groups = items.mapNotNull { it.subject }.distinctBy { it.id }.map { it.id to it.name } +
        listOfNotNull((NoSubjectKey to Copy.HomeworkNoSubjectTag).takeIf { items.any { it.subject == null } })
    return if (groups.size < 2) emptyList() else listOf("" to Copy.HomeworkAll) + groups
}

internal fun filterHomework(items: List<Homework>, key: String): List<Homework> =
    if (key.isEmpty()) items else items.filter { if (key == NoSubjectKey) it.subject == null else it.subject?.id == key }

/** True when the point is within `reach` (page fraction) of any segment of the stroke, so a fast stroke with few points is still hit. */
internal fun strokeNear(stroke: HomeworkStroke, x: Double, y: Double, reach: Double = EraserReach): Boolean {
    val points = stroke.points
    var index = 0
    while (index + 1 < points.size) {
        val ax = points[index]; val ay = points[index + 1]
        // The last point (or a single dot) is checked as a zero-length segment.
        val bx = points.getOrElse(index + 2) { ax }; val by = points.getOrElse(index + 3) { ay }
        val length = (bx - ax) * (bx - ax) + (by - ay) * (by - ay)
        val along = if (length > 0) (((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length).coerceIn(0.0, 1.0) else 0.0
        if (hypot(ax + along * (bx - ax) - x, ay + along * (by - ay) - y) <= reach) return true
        index += 2
    }
    return false
}

/** A marking saved without strokes (made in a lesson) is edited by drawing on top of it, never stroke by stroke. */
internal fun bakedMarking(page: HomeworkPage, strokes: List<HomeworkStroke>) = page.correction != null && strokes.isEmpty()

/** The image a list or strip shows for a page: the marking the viewer may see, otherwise the photo. */
internal fun HomeworkPage.shownImageId() = (correction ?: original).id

/** "12/12 제출" in Korean time. */
internal fun Homework.submittedLabel(): String = date(submittedAt).let { Copy.HomeworkSubmittedOn.replace("{date}", "${it.month.number}/${it.day}") }
internal fun pagesLabel(count: Int) = Copy.HomeworkPages.replace("{count}", count.toString())
internal fun pageLabel(index: Int) = Copy.HomeworkPageLabel.replace("{page}", (index + 1).toString())

/** Selectable lessons from a homework target, default (most recently completed) lesson first (web: homeworkTargetLessons). */
internal fun homeworkTargetLessons(target: HomeworkTarget?): List<ClassNoteLesson> =
    if (target == null) emptyList() else target.lessons?.takeIf { it.isNotEmpty() } ?: listOfNotNull(target.lesson)

/** Default target lesson for homework submission (most recently completed lesson first). */
internal fun homeworkDefaultLesson(target: HomeworkTarget?): ClassNoteLesson? =
    target?.lesson ?: target?.lessons?.firstOrNull()

/** Subjects available when submitting for [selectedLesson], with that lesson's subject first. */
internal fun homeworkSubjectsForLesson(target: HomeworkTarget?, selectedLesson: ClassNoteLesson?): List<TeacherSubject> {
    if (target == null) return emptyList()
    val subjects = LinkedHashMap<String, TeacherSubject>()
    selectedLesson?.subject?.let { subjects[it.id] = it }
    val sameTeacher = selectedLesson == null || target.lesson == null || selectedLesson.teacherName == target.lesson.teacherName
    val pool = if (sameTeacher) target.subjects
        else homeworkTargetLessons(target).filter { it.teacherName == selectedLesson.teacherName }.mapNotNull { it.subject }
    pool.forEach { if (it.id !in subjects) subjects[it.id] = it }
    return subjects.values.toList()
}

/** Compact label for the student home row: "12월 15일 (화) · 국어 · 윤지아 선생님". */
internal fun homeworkLessonSummary(lesson: ClassNoteLesson): String =
    listOfNotNull(dateLabel(lesson.startsAt), lesson.subject?.name, "${lesson.teacherName} 선생님").joinToString(" · ")

/** Total count of unmarked homework items across the teacher's roster (web: pendingHomeworkTotal). */
internal fun pendingHomeworkTotal(rows: List<HomeworkStudent>): Int =
    rows.sumOf { it.pending.coerceAtLeast(0) }

/** Display label for the teacher navigation badge; empty when nothing waits for marking (web: homeworkBadgeLabel). */
internal fun homeworkBadgeLabel(count: Int): String = when {
    count <= 0 -> ""
    count > 99 -> "99+"
    else -> count.toString()
}

/** Detailed option label in the lesson switcher: "12월 15일 (화) 18:00 · 국어 · 윤지아 선생님". */
internal fun homeworkLessonOption(lesson: ClassNoteLesson): String {
    val time = clock24(lesson.startsAt)
    val day = if (time.isNotEmpty()) "${dateLabel(lesson.startsAt)} $time" else dateLabel(lesson.startsAt)
    return listOfNotNull(day, lesson.subject?.name, "${lesson.teacherName} 선생님").joinToString(" · ")
}
