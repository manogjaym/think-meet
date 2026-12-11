import assert from "node:assert/strict"
import test from "node:test"
import { conflictOf, defaultPlan, endTimeOf, freeTimes, instantOf, planConflicts, planDates, planProblem, planUntil, scheduleInput } from "../src/lib/lessonSchedule.ts"

// 2030-01-07 is a Monday.
const lesson = (id, date, time, minutes = 40, status = "SCHEDULED") => {
  const start = instantOf(date, time)
  return { id, status, startsAt: new Date(start).toISOString(), endsAt: minutes === null ? null : new Date(start + minutes * 60_000).toISOString() }
}
const plan = (changes = {}) => ({ date: "2030-01-09", time: "16:00", repeat: false, weekdays: [3], weeks: 4, ...changes })
const now = instantOf("2030-01-01", "09:00")

test("a plan is one date, or the chosen weekdays from the start date through its last week", () => {
  assert.deepEqual(planDates(plan()), ["2030-01-09"])
  const weekly = plan({ repeat: true, weekdays: [2, 5], weeks: 2 })
  assert.equal(planUntil(weekly), "2030-01-22")
  assert.deepEqual(planDates(weekly), ["2030-01-11", "2030-01-15", "2030-01-18", "2030-01-22"])
  assert.deepEqual(planDates({ ...weekly, until: "2030-01-15" }), ["2030-01-11", "2030-01-15"])
  assert.equal(endTimeOf("16:00"), "16:40")
  assert.equal(endTimeOf("23:30"), "00:10")
  assert.deepEqual(scheduleInput(weekly, "student", true), { studentId: "student", startsAt: "2030-01-09T07:00:00.000Z", skipConflicts: true, repeat: { weekdays: [2, 5], until: "2030-01-22" } })
  assert.equal(scheduleInput(plan(), "student", false).repeat, null)
  assert.deepEqual(defaultPlan("2030-01-06"), { date: "2030-01-07", time: "16:00", repeat: false, weekdays: [1], weeks: 4 })
})

test("only scheduled and live lessons that share time are conflicts", () => {
  const slot = { date: "2030-01-09", start: instantOf("2030-01-09", "16:00"), end: instantOf("2030-01-09", "16:40") }
  assert.equal(conflictOf(slot, [lesson("before", "2030-01-09", "15:20"), lesson("after", "2030-01-09", "16:40")]), undefined)
  assert.equal(conflictOf(slot, [lesson("overlap", "2030-01-09", "15:30")]).id, "overlap")
  assert.equal(conflictOf(slot, [lesson("open-ended", "2030-01-09", "15:30", null)]).id, "open-ended")
  assert.equal(conflictOf(slot, [lesson("cancelled", "2030-01-09", "16:00", 40, "CANCELLED"), lesson("ended", "2030-01-09", "16:00", 40, "ENDED")]), undefined)
  assert.equal(conflictOf(slot, [lesson("self", "2030-01-09", "16:00")], ["self"]), undefined)
  const weekly = plan({ repeat: true, weekdays: [2, 5], weeks: 2 })
  assert.deepEqual(planConflicts(weekly, [lesson("a", "2030-01-15", "16:20"), lesson("b", "2030-01-16", "16:00")]).map(item => [item.slot.date, item.lesson.id]), [["2030-01-15", "a"]])
})

test("free times are near the chosen time, free on every date, and not in the past", () => {
  const busy = [lesson("a", "2030-01-09", "16:00"), lesson("b", "2030-01-09", "17:00"), lesson("c", "2030-01-16", "15:30")]
  // Ties in distance go to the earlier time.
  assert.deepEqual(freeTimes(["2030-01-09"], "16:00", busy, { now }), ["14:00", "14:30", "15:00", "18:00"])
  // 15:00 would run into the 15:30 lesson on the second date.
  assert.deepEqual(freeTimes(["2030-01-09", "2030-01-16"], "16:00", busy, { now }), ["13:30", "14:00", "14:30", "18:00"])
  assert.deepEqual(freeTimes(["2030-01-09"], "16:00", [], { now: instantOf("2030-01-09", "20:40"), count: 10 }), ["21:00", "21:30"])
  assert.deepEqual(freeTimes([], "16:00", [], { now }), [])
})

test("a plan that cannot be saved says why", () => {
  assert.equal(planProblem(plan(), now), undefined)
  assert.equal(planProblem(plan(), instantOf("2030-01-09", "16:01")), "past")
  assert.equal(planProblem(plan({ repeat: true, weekdays: [] }), now), "weekdays")
  assert.equal(planProblem(plan({ repeat: true, until: "2030-01-08" }), now), "until")
  assert.equal(planProblem(plan({ repeat: true, weekdays: [1], until: "2030-01-10" }), now), "empty")
  assert.equal(planProblem(plan({ repeat: true, weekdays: [1, 2, 3, 4, 5, 6, 7], until: "2030-04-30" }), now), "limit")
})
