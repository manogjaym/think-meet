import assert from "node:assert/strict"
import test from "node:test"
import { attendanceIntervals, lessonRecord, lessonSittings, memberSchedules, recordsSummary, scheduleLabel, seoulClock, sittingSubjects, studentRecordEntries, teacherRecords } from "../src/lib/lessonRecords.ts"

// 2030-01-07 is a Monday; 16:00 Asia/Seoul = 07:00 UTC.
const at = (day, time) => `2030-01-${String(day).padStart(2, "0")}T${time}:00.000Z`
const teacher = { id: "t", name: "선생님", username: "t", role: "teacher" }
const student = { id: "s", name: "박서준", username: "s", role: "student" }
let ids = 0
const lesson = (changes = {}) => ({ id: `l${++ids}`, title: "박서준 화상 수업", teacher, students: [student], status: "ENDED", startsAt: at(7, "07:00"), endsAt: at(7, "07:40"), attendance: [], ...changes })
const stay = (userId, from, to) => ({ userId, joinedAt: at(7, from), leftAt: to ? at(7, to) : null })
const now = Date.parse(at(20, "00:00"))

test("a sitting follows subject changes and adds up the member's stays", () => {
  const second = lesson({ id: "b", startsAt: at(7, "07:20"), endsAt: at(7, "07:40"), endedAt: at(7, "07:41"), subject: { id: "k", name: "국어" },
    attendance: [stay("s", "07:20", "07:25"), stay("s", "07:28", null), stay("t", "07:20", "07:41")] })
  const first = lesson({ id: "a", nextLessonId: "b", endedAt: at(7, "07:20"), subject: { id: "m", name: "바로셈" },
    attendance: [stay("t", "06:58", "07:20"), stay("s", "07:06", "07:20")] })
  const [sitting] = lessonSittings([second, first])
  assert.deepEqual([sitting.id, sitting.lessons.map(item => item.id)], ["b", ["a", "b"]])
  assert.deepEqual(sittingSubjects(sitting), ["바로셈", "국어"])
  // The move to the next lesson is not a re-entry; the drop from 16:25 to 16:28 is. The open stay ends with the lesson.
  assert.deepEqual(attendanceIntervals(sitting, "s", now).map(([from, to]) => [seoulClock(from), seoulClock(to)]), [["16:06", "16:25"], ["16:28", "16:41"]])
  const record = lessonRecord(sitting, now)
  assert.deepEqual([record.state, record.rejoins, record.minutes, record.lateMinutes, seoulClock(record.joinedAt), seoulClock(record.leftAt), seoulClock(record.teacherJoinedAt)],
    ["held", 1, 32, 6, "16:06", "16:41", "15:58"])
})

test("records tell held, absent, cancelled and never-opened lessons apart", () => {
  const held = lesson({ endedAt: at(7, "07:40"), attendance: [stay("t", "07:00", "07:40"), stay("s", "07:01", "07:40")] })
  const absent = lesson({ startsAt: at(8, "07:00"), endsAt: at(8, "07:40"), endedAt: at(8, "07:40"), attendance: [{ userId: "t", joinedAt: at(8, "07:00"), leftAt: at(8, "07:40") }] })
  const cancelled = lesson({ status: "CANCELLED", startsAt: at(9, "07:00"), endsAt: at(9, "07:40") })
  const missed = lesson({ status: "SCHEDULED", startsAt: at(10, "07:00"), endsAt: at(10, "07:40") })
  const upcoming = lesson({ status: "SCHEDULED", startsAt: at(25, "07:00"), endsAt: at(25, "07:40") })
  const live = lesson({ status: "LIVE", startsAt: at(19, "23:50"), endsAt: at(20, "00:30") })
  const cancelledAhead = lesson({ status: "CANCELLED", startsAt: at(26, "07:00"), endsAt: at(26, "07:40") })
  const others = lesson({ teacher: { ...teacher, id: "other" } })
  const records = teacherRecords([held, absent, cancelled, missed, upcoming, live, others, cancelledAhead], "t", now)
  assert.deepEqual(records.map(record => record.state), ["notHeld", "cancelled", "absent", "held"])
  assert.deepEqual(recordsSummary(records), { ended: 2, averageMinutes: 39, late: 0, notHeld: 2 })
  assert.equal(recordsSummary([]).averageMinutes, null)
})

test("a member's weekly schedule is read from the lessons that are still to come", () => {
  const series = (day, time, extra = {}) => lesson({ status: "SCHEDULED", seriesId: "x", startsAt: at(day, time), endsAt: at(day, "09:40"), ...extra })
  const lessons = [series(22, "09:00"), series(25, "09:00"), series(29, "09:00"), series(15, "09:00", { status: "ENDED" }),
    lesson({ status: "SCHEDULED", startsAt: at(23, "07:00") }), series(22, "09:00", { students: [{ ...student, id: "other" }] })]
  const [schedule, ...rest] = memberSchedules(lessons, "s", now)
  assert.equal(rest.length, 0)
  assert.deepEqual(schedule, { seriesId: "x", weekdays: [2, 5], time: "18:00", endTime: "18:40", from: "2030-01-22", until: "2030-01-29", count: 3 })
  assert.equal(scheduleLabel(schedule), "매주 화 · 금 18:00 ~ 18:40")
})

test("student record entries include attended ended lessons even without saved captures", () => {
  const captured = lesson({ id: "cap", startsAt: at(7, "07:00"), endedAt: at(7, "07:20"), subject: { id: "m", name: "바로셈" }, attendance: [stay("s", "07:00", "07:20")] })
  const switchedNoCapture = lesson({ id: "nocap", startsAt: at(7, "07:20"), endedAt: at(7, "07:40"), subject: { id: "k", name: "국어" }, attendance: [stay("s", "07:20", "07:40")] })
  const absent = lesson({ id: "absent", startsAt: at(8, "07:00"), endedAt: at(8, "07:40"), attendance: [{ userId: "t", joinedAt: at(8, "07:00"), leftAt: at(8, "07:40") }] })
  const scheduled = lesson({ id: "sched", status: "SCHEDULED", startsAt: at(9, "07:00") })
  const live = lesson({ id: "live", status: "LIVE", startsAt: at(10, "07:00"), attendance: [{ userId: "s", joinedAt: at(10, "07:00"), leftAt: null }] })
  const cancelled = lesson({ id: "cancel", status: "CANCELLED", startsAt: at(11, "07:00") })
  const capture = {
    lesson: { id: "cap", title: captured.title, startsAt: captured.startsAt, teacherName: teacher.name, subject: captured.subject },
    image: { id: "img1", createdAt: at(7, "07:10") },
    source: "self",
  }
  const entries = studentRecordEntries("s", [captured, switchedNoCapture, absent, scheduled, live, cancelled], [capture])
  assert.deepEqual(entries.map(entry => [entry.lesson.id, entry.lesson.subject?.name, entry.time, entry.capture?.image.id ?? null]), [
    ["cap", "바로셈", at(7, "07:10"), "img1"],
    ["nocap", "국어", at(7, "07:40"), null],
  ])
})
