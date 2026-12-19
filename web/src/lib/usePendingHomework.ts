import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { HomeworkStudent } from "../generated/contracts"
import type { User } from "./api"
import { homeworkStudents, pendingHomeworkTotal } from "./homework"

/**
 * Tracks the teacher's total unmarked homework count for the navigation badge.
 * Failures keep the last count for the same account so a transient error never blocks other screens.
 */
export function usePendingHomeworkCount(
  user: User | null,
  enabled: boolean,
  watchChanges: boolean,
) {
  const teacherId = user?.role === "teacher" && !user.guest && enabled ? user.id : undefined
  const activeTeacher = useRef<string | undefined>(undefined)
  const request = useRef<AbortController | null>(null)
  const [state, setState] = useState<{ teacherId: string; count: number } | null>(null)

  useLayoutEffect(() => {
    activeTeacher.current = teacherId
    if (!teacherId) setState(null)
    return () => {
      activeTeacher.current = undefined
      request.current?.abort()
      request.current = null
    }
  }, [teacherId])

  const refresh = useCallback(async () => {
    if (!teacherId || activeTeacher.current !== teacherId) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const rows = await homeworkStudents(controller.signal)
      if (!controller.signal.aborted && activeTeacher.current === teacherId) {
        setState({ teacherId, count: pendingHomeworkTotal(rows) })
      }
    } catch {
      /* Badge refresh is best-effort and never interrupts the active screen. */
    } finally {
      if (request.current === controller) request.current = null
    }
  }, [teacherId])

  const syncFromStudents = useCallback((rows: readonly Pick<HomeworkStudent, "pending">[]) => {
    if (!teacherId || activeTeacher.current !== teacherId) return
    setState({ teacherId, count: pendingHomeworkTotal(rows) })
  }, [teacherId])

  useEffect(() => {
    if (!teacherId || !watchChanges) return
    const update = () => void refresh()
    update()
    const timer = window.setInterval(update, 15_000)
    window.addEventListener("focus", update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("focus", update)
    }
  }, [teacherId, watchChanges, refresh])

  return {
    count: teacherId && state?.teacherId === teacherId ? state.count : 0,
    refresh,
    syncFromStudents,
  }
}
