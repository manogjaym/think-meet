import { useId, useLayoutEffect, useRef, useState } from "react"
import { designContent } from "../../generated/design-content"
import type { User } from "../../generated/contracts"
import { friendlyError } from "../../lib/meeting"
import { Icon } from "../ui"

/**
 * meeting.private-lesson: the lesson owner picks the one student to teach. While a private lesson runs the same
 * dialog changes the student or ends it. Starting, changing and ending all close the current share or request.
 */
export function PrivateLessonDialog({ students, currentStudentId, connected, endsShare, onClose, onSet }: {
  students: User[]
  currentStudentId?: string
  connected: boolean
  /** A share or mirroring request is open; the server ends it with the change. */
  endsShare: boolean
  onClose: () => void
  onSet: (studentId: string | null) => Promise<void>
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  const [selectedId, setSelectedId] = useState(currentStudentId)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const selected = students.find(student => student.id === selectedId)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    cancelRef.current?.focus()
    return () => dialog?.close()
  }, [])

  async function submit(studentId: string | null) {
    if (pending || !connected) return
    setPending(true)
    setError("")
    try {
      await onSet(studentId)
      onClose()
    } catch (error) {
      setError(friendlyError(error))
    } finally {
      setPending(false)
    }
  }

  return <dialog ref={dialogRef} className="screen-share-dialog mirroring-student-dialog private-lesson-dialog" aria-labelledby={titleId} aria-describedby={descriptionId}
    onCancel={event => { event.preventDefault(); if (!pending) onClose() }}>
    <div className="share-dialog-heading">
      <div className="confirm-icon"><Icon name="users" size={19} /></div>
      <h2 id={titleId}>{designContent.meetingPrivateTitle}</h2>
    </div>
    <p id={descriptionId}>{designContent.meetingPrivateHelp}</p>
    {endsShare && <p role="status">{designContent.meetingPrivateShareNotice}</p>}
    {students.length === 0 ? <p role="status">{designContent.meetingMirroringNoStudents}</p> :
      <div className="share-targets mirroring-students" role="group" aria-label={designContent.meetingPrivateTitle}>
        {students.map(student => <button key={student.id} type="button" aria-pressed={selected?.id === student.id}
          className={selected?.id === student.id ? "selected" : ""} disabled={pending}
          onClick={() => { setSelectedId(student.id); setError("") }}>
          <div><strong>{student.name}</strong></div>
          <i aria-hidden="true">{selected?.id === student.id && <Icon name="check" size={14} />}</i>
        </button>)}
      </div>}
    {error && <p role="alert">{error}</p>}
    <footer>
      <button ref={cancelRef} type="button" className="secondary" disabled={pending} onClick={onClose}>취소</button>
      {currentStudentId && <button type="button" className="secondary" disabled={pending || !connected} onClick={() => void submit(null)}>{designContent.meetingPrivateEnd}</button>}
      <button type="button" className="primary" disabled={!selected || selected.id === currentStudentId || pending || !connected} onClick={() => void submit(selected?.id ?? null)}>
        {currentStudentId ? designContent.meetingPrivateChange : designContent.meetingPrivateStart}
      </button>
    </footer>
  </dialog>
}

/** Stage shown to every student who is not in the private lesson. */
export function PrivateLessonWaiting() {
  return <div className="private-lesson-waiting" role="status" data-testid="private-lesson-waiting">
    <span className="private-lesson-waiting-icon"><Icon name="users" size={34} /></span>
    <h2>{designContent.meetingPrivateWaitingTitle}</h2>
    <p>{designContent.meetingPrivateWaitingCopy}</p>
  </div>
}

/** One line under the lesson modes for the teacher and the private student. */
export function PrivateLessonStatus({ text, onEnd, disabled }: { text: string; onEnd?: () => void; disabled?: boolean }) {
  return <div className="private-lesson-status" role="status">
    <Icon name="users" size={17} /><span>{text}</span>
    {onEnd && <button type="button" disabled={disabled} onClick={onEnd}>{designContent.meetingPrivateEnd}</button>}
  </div>
}
