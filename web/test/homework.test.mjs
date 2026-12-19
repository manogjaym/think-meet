import assert from "node:assert/strict"
import test from "node:test"
import { filterHomework, homeworkBadgeLabel, homeworkDefaultLesson, homeworkSubjects, homeworkSubjectsForLesson, homeworkTargetLessons, pendingHomeworkTotal, strokeNear } from "../src/lib/homeworkLogic.ts"

test("the eraser reaches a stroke between its sampled points, and a single dot", () => {
  // A fast stroke has few points: the middle of a long segment must still count.
  const line = { color: "#e5484d", width: 0.005, points: [0.2, 0.5, 0.5, 0.6] }
  assert.equal(strokeNear(line, 0.35, 0.55, 0.02), true)
  assert.equal(strokeNear(line, 0.35, 0.62, 0.02), false)
  assert.equal(strokeNear(line, 0.515, 0.6, 0.02), true)
  assert.equal(strokeNear(line, 0.56, 0.6, 0.02), false)
  const dot = { color: "#e5484d", width: 0.005, points: [0.4, 0.4] }
  assert.equal(strokeNear(dot, 0.41, 0.41, 0.02), true)
  assert.equal(strokeNear(dot, 0.45, 0.4, 0.02), false)
})

test("homework is filtered by subject, with a separate bucket for homework without one", () => {
  const item = (id, subject) => ({ id, ...(subject ? { subject: { id: subject, name: subject.toUpperCase() } } : {}) })
  const items = [item("a", "math"), item("b"), item("c", "korean"), item("d", "math")]
  assert.deepEqual(homeworkSubjects(items), [{ id: "math", name: "MATH" }, { id: "korean", name: "KOREAN" }])
  assert.deepEqual(filterHomework(items, "").map(row => row.id), ["a", "b", "c", "d"])
  assert.deepEqual(filterHomework(items, "math").map(row => row.id), ["a", "d"])
  assert.deepEqual(filterHomework(items, "none").map(row => row.id), ["b"])
})

test("homework target defaults to the last lesson and resolves subjects when switching lessons", () => {
  const math = { id: "math", name: "바로셈" }
  const korean = { id: "korean", name: "국어" }
  const english = { id: "english", name: "영어" }
  const last = { id: "l2", title: "수업 2", startsAt: "2026-12-15T09:00:00Z", teacherName: "윤지아", subject: korean }
  const earlier = { id: "l1", title: "수업 1", startsAt: "2026-12-12T09:00:00Z", teacherName: "윤지아", subject: math }
  const other = { id: "l3", title: "영어 수업", startsAt: "2026-12-10T09:00:00Z", teacherName: "김영희", subject: english }
  const target = { teacherName: "윤지아", subjects: [korean, math], lesson: last, lessons: [last, earlier, other] }
  assert.equal(homeworkDefaultLesson(target)?.id, "l2")
  assert.deepEqual(homeworkTargetLessons(target).map(item => item.id), ["l2", "l1", "l3"])
  assert.deepEqual(homeworkSubjectsForLesson(target, earlier).map(item => item.id), ["math", "korean"])
  assert.deepEqual(homeworkSubjectsForLesson(target, other).map(item => item.id), ["english"])
})

test("pending homework count sums unmarked items across students and formats the nav badge", () => {
  assert.equal(pendingHomeworkTotal([{ pending: 2 }, { pending: 0 }, { pending: 3 }, { pending: -1 }]), 5)
  assert.equal(pendingHomeworkTotal([]), 0)
  assert.equal(homeworkBadgeLabel(0), "")
  assert.equal(homeworkBadgeLabel(-2), "")
  assert.equal(homeworkBadgeLabel(4), "4")
  assert.equal(homeworkBadgeLabel(99), "99")
  assert.equal(homeworkBadgeLabel(100), "99+")
})
