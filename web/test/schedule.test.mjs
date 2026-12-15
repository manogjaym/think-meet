import assert from "node:assert/strict"
import test from "node:test"
import { callName, clockLabel, dateLabel, koreaDate, lessonsOn, monthGrid, studentFocus, weekDates } from "../src/lib/schedule.ts"

const teacher = { id: "teacher-1" }
const lesson = (id, startsAt, status = "SCHEDULED", { teacherOnline = false, startedAt = null } = {}) => {
  const start = new Date(startsAt)
  const korea = new Date(start.getTime() + 9 * 3_600_000).toISOString()
  return {
    id, startsAt: start.toISOString(), endsAt: null, startedAt, status, dateISO: korea.slice(0, 10), startTime: korea.slice(11, 16), endTime: "",
    teacher, participants: teacherOnline ? [{ userId: teacher.id }] : [],
  }
}

test("dates follow Korea time, not the browser's", () => {
  assert.equal(koreaDate(new Date("2026-12-10T15:30:00Z")), "2026-12-11")
  assert.equal(dateLabel("2026-12-11"), "12월 11일 (금)")
  assert.equal(clockLabel("18:00"), "오후 6:00")
  assert.equal(clockLabel("00:05"), "오전 12:05")
})

test("a week runs Monday to Sunday and a month grid pads to full weeks", () => {
  assert.deepEqual(weekDates("2026-12-13"), ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"])
  const december = monthGrid("2026-12-11")
  assert.equal(december.weeks[0].indexOf("2026-12-01"), 1)
  assert.ok(december.weeks.every(week => week.length === 7))
  assert.deepEqual([monthGrid("2026-12-11", 1).year, monthGrid("2026-12-11", 1).month], [2027, 1])
})

test("the student's home lesson: teacher-joined live first regardless of schedule, then nearest upcoming", () => {
  const now = new Date("2026-12-11T03:00:00Z")
  const missed = lesson("missed", "2026-12-01T07:00:00Z")
  const staleLive = lesson("stale-live", "2026-12-08T01:00:00Z", "LIVE", { teacherOnline: false })
  const tomorrow = lesson("tomorrow", "2026-12-12T07:00:00Z")
  const today = lesson("today", "2026-12-11T09:00:00Z")
  const done = lesson("done", "2026-12-11T01:00:00Z", "ENDED")
  const live = lesson("live", "2026-12-11T02:30:00Z", "LIVE", { teacherOnline: true, startedAt: "2026-12-11T02:30:00Z" })
  const earlyFutureLive = lesson("future-live", "2026-12-15T07:00:00Z", "LIVE", { teacherOnline: true, startedAt: "2026-12-11T02:55:00Z" })
  const endedFuture = lesson("future-ended", "2026-12-15T07:00:00Z", "ENDED")
  assert.equal(studentFocus([missed, staleLive], now).kind, "empty")
  assert.equal(studentFocus([missed, staleLive, tomorrow], now).lesson.id, "tomorrow")
  assert.deepEqual([studentFocus([tomorrow, done], now).kind, studentFocus([tomorrow, done], now).following.id], ["done", "tomorrow"])
  assert.equal(studentFocus([tomorrow, done, today], now).kind, "today")
  assert.equal(studentFocus([tomorrow, done, today, live], now).lesson.id, "live")
  // Priority 1: teacher already joined a future lesson early -> shown before today's scheduled lesson.
  assert.equal(studentFocus([tomorrow, today, earlyFutureLive, staleLive], now).lesson.id, "future-live")
  // Once that early future lesson ends, fall back to the nearest upcoming scheduled lesson (never stale LIVE).
  assert.equal(studentFocus([tomorrow, today, endedFuture, staleLive], now).lesson.id, "today")
  assert.deepEqual(lessonsOn([today, done, lesson("cancelled", "2026-12-11T05:00:00Z", "CANCELLED")], "2026-12-11").map(item => item.id), ["done", "today"])
})

test("a child is called by given name with the matching particle", () => {
  assert.equal(callName("박서준"), "서준아")
  assert.equal(callName("김민지"), "민지야")
  assert.equal(callName("하은"), "하은아")
  assert.equal(callName("Emma Lee"), "Emma Lee")
})
