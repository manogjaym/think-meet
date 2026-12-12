import { useLayoutEffect, useRef, useState, type FormEvent } from "react"
import type {
  StudentAttendanceInput, StudentAttendanceMonth, StudentAttendanceReason,
  StudentAttendanceRow, StudentAttendanceStatus,
} from "../generated/contracts"
import { designContent as copy } from "../generated/design-content"
import { call } from "../lib/api"
import "../student-attendance.css"
import { FEATURE_IDS } from "../generated/feature-policy"

export const attendanceFeature = FEATURE_IDS.ClassroomAttendance
const statusLabels: Record<StudentAttendanceStatus, string> = {
  PRESENT: copy.attendancePresent, LATE: copy.attendanceLate, ABSENT: copy.attendanceAbsent,
}
const reasonLabels: Record<StudentAttendanceReason, string> = {
  DEVICE: copy.attendanceDevice, NETWORK: copy.attendanceNetwork, OTHER: copy.attendanceOther,
}
const statuses = Object.keys(statusLabels) as StudentAttendanceStatus[]
const reasons = Object.keys(reasonLabels) as StudentAttendanceReason[]
const day = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short",
})
/** `twoStates` offers only 출석 and 결석 (mockup rule: late arrival is read from the times, not a status). */
export function AttendanceEdit({ row, studentId, onCancel, onSave, twoStates = false }: {
  row: StudentAttendanceRow; studentId: string; onCancel: () => void; onSave: (value: StudentAttendanceMonth) => void; twoStates?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef<AbortController>(null)
  const [status, setStatus] = useState<StudentAttendanceStatus>(twoStates && row.status === "LATE" ? "PRESENT" : row.status)
  const [reason, setReason] = useState(row.reason)
  const [memo, setMemo] = useState(row.memo ?? "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useLayoutEffect(() => {
    const element = dialog.current
    const opener = document.activeElement
    element?.showModal()
    element?.querySelector<HTMLInputElement>("input:checked")?.focus()
    return () => {
      request.current?.abort()
      element?.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError("")
    const body: StudentAttendanceInput = { status, reason, memo }
    try {
      const value = await call("saveStudentAttendance", { params: { studentId, lessonId: row.lessonId }, body, signal: controller.signal })
      if (!controller.signal.aborted) onSave(value)
    } catch (error) {
      if (controller.signal.aborted) return
      setError(error instanceof Error ? error.message : copy.attendanceSaveError)
    } finally {
      if (!controller.signal.aborted) {
        request.current = null
        setBusy(false)
      }
    }
  }

  return <dialog className="attendance-dialog" ref={dialog} aria-labelledby="attendance-edit-title" onCancel={event => {
    event.preventDefault()
    if (!request.current) onCancel()
  }}>
    <form onSubmit={save} aria-busy={busy}>
      <header><h2 id="attendance-edit-title">{copy.attendanceEdit}</h2>
        <p>{day.format(new Date(row.startsAt))} · {row.lessonTitle}</p>
      </header>
      <fieldset className="attendance-status-field" disabled={busy}>
        <legend>{copy.attendanceTitle}</legend>
        <div>{statuses.filter(item => !twoStates || item !== "LATE").map(item => <label key={item}>
          <input type="radio" name="attendance-status" value={item} checked={status === item} onChange={() => setStatus(item)} />
          <span>{statusLabels[item]}</span>
        </label>)}</div>
      </fieldset>
      <fieldset className="attendance-reason-field" disabled={busy}>
        <legend>{copy.attendanceReason}</legend>
        <div>{reasons.map(item => <button type="button" key={item} aria-pressed={reason === item} onClick={() => setReason(reason === item ? null : item)}>
          {reasonLabels[item]}
        </button>)}</div>
      </fieldset>
      <label className="attendance-memo">{copy.attendanceMemo}
        <textarea maxLength={500} rows={2} value={memo} disabled={busy} onChange={event => setMemo(event.target.value)} />
      </label>
      {error && <p className="attendance-save-error" role="alert">{error}</p>}
      <footer>
        <button className="secondary" type="button" disabled={busy} onClick={onCancel}>{copy.attendanceCancel}</button>
        <button className="primary" type="submit" disabled={busy}>{busy ? copy.attendanceSaving : copy.attendanceSave}</button>
      </footer>
    </form>
  </dialog>
}
