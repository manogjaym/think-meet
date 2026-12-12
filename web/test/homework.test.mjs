import assert from "node:assert/strict"
import test from "node:test"
import { filterHomework, homeworkSubjects, strokeNear } from "../src/lib/homeworkLogic.ts"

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
