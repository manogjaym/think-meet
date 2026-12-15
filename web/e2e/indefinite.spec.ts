import { test, expect } from "@playwright/test"
import { displayLesson, type ApiLesson } from "../src/lib/api"

test("an indefinite lesson retains its missing end time and a useful display label", () => {
  const user = { id: "teacher", username: "teacher1", name: "윤지아", role: "teacher" as const }
  const lesson: ApiLesson = {
    id: "indefinite", title: "무제한 수업", description: "", teacher: user, students: [],
    startsAt: "2026-11-07T01:00:00.000Z", endsAt: null,
    status: "LIVE", code: "unlimited", startedAt: "2026-11-07T01:00:00.000Z", endedAt: null,
  }
  const display = displayLesson(lesson)
  expect(display.endsAt).toBeNull()
  expect(display.endTime).toBe("")
  expect(display.duration).toBe("종료 시간 없음")
  expect(display.startTime).toBe("10:00")
  const finite = displayLesson({ ...lesson, endsAt: "2026-11-07T01:50:00.000Z" })
  expect(finite.duration).toBe("50분")
  expect(finite.endTime).toBe("10:50")
})
