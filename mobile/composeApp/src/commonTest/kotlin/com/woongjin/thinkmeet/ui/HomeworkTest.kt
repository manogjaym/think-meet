package com.woongjin.thinkmeet.ui

import com.woongjin.thinkmeet.data.ClassNoteImage
import com.woongjin.thinkmeet.data.ClassNoteLesson
import com.woongjin.thinkmeet.data.Homework
import com.woongjin.thinkmeet.data.HomeworkPage
import com.woongjin.thinkmeet.data.HomeworkStroke
import com.woongjin.thinkmeet.data.HomeworkStudent
import com.woongjin.thinkmeet.data.HomeworkTarget
import com.woongjin.thinkmeet.data.TeacherSubject
import com.woongjin.thinkmeet.data.User
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** classroom.homework rules that the web keeps in web/src/lib/homework.ts. */
class HomeworkTest {
    private fun image(id: String) = ClassNoteImage(id, "2026-12-12T01:00:00Z")
    private fun page(id: String, marked: Boolean = false) = HomeworkPage(id, image(id), if (marked) image("$id-marked") else null, draft = false)
    private fun homework(id: String, subject: TeacherSubject?, submittedAt: String = "2026-12-11T15:30:00Z") =
        Homework(id, "student", "김민준", "윤지아", subject, submittedAt, "submitted", listOf(page("$id-1")))
    private val math = TeacherSubject("math", "바로셈")
    private val korean = TeacherSubject("korean", "국어")

    @Test fun subjectChipsAppearFromTwoGroupsAndFilterTheList() {
        val items = listOf(homework("a", math), homework("b", null), homework("c", korean), homework("d", math))
        assertEquals(listOf("", "math", "korean", NoSubjectKey), homeworkSubjectOptions(items).map { it.first })
        assertTrue(homeworkSubjectOptions(listOf(homework("a", math), homework("d", math))).isEmpty())
        assertEquals(listOf("a", "d"), filterHomework(items, "math").map { it.id })
        assertEquals(listOf("b"), filterHomework(items, NoSubjectKey).map { it.id })
        assertEquals(4, filterHomework(items, "").size)
    }

    @Test fun submittedLabelUsesKoreaDate() {
        // 15:30 UTC on the 11th is the 12th in Korea.
        assertEquals("12/12 제출", homework("a", math).submittedLabel())
        assertEquals("2장", pagesLabel(2))
        assertEquals("1장", pageLabel(0))
    }

    @Test fun eraserRemovesOnlyStrokesItTouchesAndLessonMarkingsAreBaked() {
        val stroke = HomeworkStroke("#e5484d", MarkingWidth, listOf(0.2, 0.2, 0.4, 0.2))
        assertTrue(strokeNear(stroke, 0.41, 0.21))
        assertFalse(strokeNear(stroke, 0.6, 0.6))
        // Between two sampled points of a fast stroke.
        assertTrue(strokeNear(HomeworkStroke("#e5484d", 0.005, listOf(0.2, 0.5, 0.5, 0.6)), 0.35, 0.55))
        assertFalse(strokeNear(HomeworkStroke("#e5484d", 0.005, listOf(0.2, 0.5, 0.5, 0.6)), 0.35, 0.62))
        assertTrue(bakedMarking(page("p", marked = true), emptyList()))
        assertFalse(bakedMarking(page("p", marked = true), listOf(stroke)))
        assertFalse(bakedMarking(page("p"), emptyList()))
        assertEquals("p-marked", page("p", marked = true).shownImageId())
    }

    @Test fun homeworkTargetDefaultsToLastLessonAndResolvesSubjectsWhenSwitching() {
        val english = TeacherSubject("english", "영어")
        val last = ClassNoteLesson("l2", "수업 2", "2026-12-15T09:00:00Z", "윤지아", korean)
        val earlier = ClassNoteLesson("l1", "수업 1", "2026-12-12T09:00:00Z", "윤지아", math)
        val other = ClassNoteLesson("l3", "영어 수업", "2026-12-10T09:00:00Z", "김영희", english)
        val target = HomeworkTarget("윤지아", listOf(korean, math), last, listOf(last, earlier, other))
        assertEquals("l2", homeworkDefaultLesson(target)?.id)
        assertEquals(listOf("l2", "l1", "l3"), homeworkTargetLessons(target).map { it.id })
        assertEquals(listOf("math", "korean"), homeworkSubjectsForLesson(target, earlier).map { it.id })
        assertEquals(listOf("english"), homeworkSubjectsForLesson(target, other).map { it.id })
        assertEquals("12월 15일 (화) · 국어 · 윤지아 선생님", homeworkLessonSummary(last))
        assertEquals("12월 15일 (화) 18:00 · 국어 · 윤지아 선생님", homeworkLessonOption(last))
    }

    @Test fun pendingHomeworkCountSumsUnmarkedItemsAndFormatsBadge() {
        val student = User("s1", "student1", "김민준", "student")
        val rows = listOf(
            HomeworkStudent(student, pending = 2, marked = 1),
            HomeworkStudent(student.copy(id = "s2"), pending = 0, marked = 3),
            HomeworkStudent(student.copy(id = "s3"), pending = 3, marked = 0),
            HomeworkStudent(student.copy(id = "s4"), pending = -1, marked = 0),
        )
        assertEquals(5, pendingHomeworkTotal(rows))
        assertEquals(0, pendingHomeworkTotal(emptyList()))
        assertEquals("", homeworkBadgeLabel(0))
        assertEquals("", homeworkBadgeLabel(-2))
        assertEquals("4", homeworkBadgeLabel(4))
        assertEquals("99", homeworkBadgeLabel(99))
        assertEquals("99+", homeworkBadgeLabel(100))
    }
}
