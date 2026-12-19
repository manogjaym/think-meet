import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import type { ClassNoteLesson, Homework, HomeworkPage, HomeworkStroke, HomeworkStudent, HomeworkTarget, TeacherSubject } from "../generated/contracts"
import { designContent as copy } from "../generated/design-content"
import { call } from "../lib/api"
import { currentNoteMonth, noteDateLabel, noteImage, notesImageTypes, shiftNoteMonth, validateNoteFile } from "../lib/classNotes"
import {
  filterHomework, flattenMarking, HOMEWORK_PAGE_LIMIT, homeworkDefaultLesson, homeworkList, homeworkMarking, homeworkStudents, homeworkSubjects,
  homeworkSubjectsForLesson, homeworkTarget, homeworkTargetLessons, MARKING_COLORS, MARKING_WIDTH, saveHomeworkMarking, strokeNear, submitHomeworkPage,
} from "../lib/homework"
import { seoulClock } from "../lib/lessonRecords"
import { Confirm, Icon } from "../components/ui"
import { Empty, ListStatus, message, NoteDialog, useNotesList, useObjectUrl } from "./ClassNotes"
import "../homework.css"

const fill = (text: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((result, [key, value]) => result.split(`{${key}}`).join(String(value)), text)
const shortDay = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" })
const submittedOn = (item: Homework) => fill(copy.homeworkSubmittedOn, { date: shortDay.format(new Date(item.submittedAt)).replace(/\.\s*$/, "").replace(". ", "/") })
const pageLabel = (index: number) => fill(copy.homeworkPageLabel, { page: index + 1 })

/** Loads one stored note image; undefined while loading. */
function useNoteBlob(id: string | undefined) {
  const [result, setResult] = useState<{ id: string; blob?: Blob; error?: string }>()
  useEffect(() => {
    if (!id) return
    const request = new AbortController()
    void noteImage(id, request.signal).then(blob => setResult({ id, blob })).catch(error => { if (!request.signal.aborted) setResult({ id, error: message(error) }) })
    return () => request.abort()
  }, [id])
  return result?.id === id ? result : undefined
}

function StoredImage({ id, label, className }: { id: string; label: string; className?: string }) {
  const loaded = useNoteBlob(id)
  const url = useObjectUrl(loaded?.blob)
  return url ? <img className={className} src={url} alt={label} /> : <span className={`hw-image-wait ${className ?? ""}`} role={loaded?.error ? "alert" : "status"}>{loaded?.error ?? ""}</span>
}

function SubjectTag({ item }: { item: Homework }) {
  return <span className={`hw-subject ${item.subject ? "" : "none"}`}>{item.subject?.name ?? copy.homeworkNoSubjectTag}</span>
}

function StatusChip({ item, student = false }: { item: Homework; student?: boolean }) {
  const marked = item.status === "marked"
  return <span className={`hw-status ${marked ? "marked" : ""}`}>{student ? (marked ? copy.homeworkMarkedStudent : copy.homeworkWaitingStudent) : marked ? copy.homeworkStatusMarked : copy.homeworkStatusPending}</span>
}

function SubjectChips({ items, value, onChange }: { items: Homework[]; value: string; onChange: (value: string) => void }) {
  const subjects = homeworkSubjects(items)
  const unnamed = items.some(item => !item.subject)
  if (subjects.length + Number(unnamed) < 2) return null
  return <div className="hw-chips" role="group" aria-label={`${copy.lessonSubjectLabel} 필터`}>
    {[{ id: "", name: copy.homeworkAll }, ...subjects, ...(unnamed ? [{ id: "none", name: copy.homeworkNoSubjectTag }] : [])].map(subject =>
      <button key={subject.id} aria-pressed={value === subject.id} onClick={() => onChange(subject.id)}>{subject.name}</button>)}
  </div>
}

// ---- Student: submit ------------------------------------------------------------------------------------------------

type Photo = { file: File; requestId: string; url: string }

/** Compact label for the student home row: "12월 15일 (화) · 국어 · 윤지아 선생님". */
export function homeworkLessonSummary(lesson: ClassNoteLesson) {
  return [noteDateLabel(lesson.startsAt), lesson.subject?.name, `${lesson.teacherName} 선생님`].filter(Boolean).join(" · ")
}

/** Detailed option label in the lesson switcher: "12월 15일 (화) 18:00 · 국어 · 윤지아 선생님". */
function homeworkLessonOption(lesson: ClassNoteLesson) {
  const day = `${noteDateLabel(lesson.startsAt)} ${seoulClock(Date.parse(lesson.startsAt))}`
  return [day, lesson.subject?.name, `${lesson.teacherName} 선생님`].filter(Boolean).join(" · ")
}

/** Student submission: defaults to the most recently completed lesson (changeable), choose the subject, pick photos, send. */
export function useHomeworkSubmission(onSubmitted: () => void, enabled = true, refreshKey = "") {
  const [target, setTarget] = useState<HomeworkTarget>()
  const [targetError, setTargetError] = useState("")
  const [reload, setReload] = useState(0)
  const [step, setStep] = useState<"subject" | "photos" | null>(null)
  const [lessonId, setLessonId] = useState<string>()
  const [subjectId, setSubjectId] = useState<string>()
  const [photos, setPhotos] = useState<Photo[]>([])
  const [homeworkId, setHomeworkId] = useState("")
  const [sent, setSent] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const upload = useRef<AbortController | null>(null)
  useEffect(() => {
    if (!enabled) return
    const request = new AbortController()
    setTargetError("")
    void homeworkTarget(request.signal).then(setTarget).catch(failure => { if (!request.signal.aborted) setTargetError(message(failure)) })
    return () => request.abort()
  }, [reload, enabled, refreshKey])
  useEffect(() => () => upload.current?.abort(), [])
  const selectableLessons = homeworkTargetLessons(target)
  const defaultLesson = homeworkDefaultLesson(target)
  const selectedLesson = selectableLessons.find(item => item.id === lessonId) ?? defaultLesson
  const availableSubjects = homeworkSubjectsForLesson(target, selectedLesson)
  const clear = (list: Photo[]) => list.forEach(photo => URL.revokeObjectURL(photo.url))
  const close = () => { clear(photos); setPhotos([]); setStep(null); setError(""); setSent(0) }
  const start = () => {
    const initialLesson = homeworkDefaultLesson(target)
    const initialSubjects = homeworkSubjectsForLesson(target, initialLesson)
    setLessonId(initialLesson?.id)
    setSubjectId(initialLesson?.subject?.id ?? initialSubjects[0]?.id)
    setHomeworkId(crypto.randomUUID()); setSent(0); setError(""); setStep("subject")
  }
  const selectLesson = (nextId: string) => {
    const nextLesson = selectableLessons.find(item => item.id === nextId)
    const nextSubjects = homeworkSubjectsForLesson(target, nextLesson)
    setLessonId(nextLesson?.id)
    setSubjectId(current => nextLesson?.subject?.id ?? (current && nextSubjects.some(subject => subject.id === current) ? current : nextSubjects[0]?.id))
  }
  const add = (files: FileList | null) => {
    const chosen = [...(files ?? [])]
    const invalid = chosen.map(validateNoteFile).find(Boolean)
    if (invalid) { setError(invalid); return }
    const room = HOMEWORK_PAGE_LIMIT - photos.length
    setError(chosen.length > room ? copy.homeworkLimit : "")
    setPhotos(current => [...current, ...chosen.slice(0, room).map(file => ({ file, requestId: crypto.randomUUID(), url: URL.createObjectURL(file) }))])
    if (chosen.length) setStep("photos")
  }
  async function submit() {
    if (upload.current || !photos.length) return
    const request = new AbortController()
    upload.current = request
    setBusy(true); setError("")
    try {
      // Pages go up in order; a retry continues after the last page that arrived (request ids make repeats harmless).
      for (let index = sent; index < photos.length; index++) {
        await submitHomeworkPage(homeworkId, index + 1, photos[index].file, photos[index].requestId, subjectId, request.signal, selectedLesson?.id)
        setSent(index + 1)
      }
      close(); onSubmitted()
    } catch (failure) { if (!request.signal.aborted) setError(message(failure)) }
    finally { upload.current = null; if (!request.signal.aborted) setBusy(false) }
  }
  const subjectName = availableSubjects.find(subject => subject.id === subjectId)?.name
  const receiverName = selectedLesson?.teacherName ?? target?.teacherName ?? ""
  const picker = <input ref={input} type="file" hidden multiple accept={notesImageTypes} aria-label={copy.homeworkPickPhotos}
    onChange={event => { add(event.currentTarget.files); event.currentTarget.value = "" }} />
  const dialog = step && <NoteDialog title={step === "subject" ? copy.homeworkSubjectTitle : copy.homeworkUploadPhoto} onClose={close} busy={busy}>
    {picker}
    {!target?.teacherName ? <p role={targetError ? "alert" : "status"}>{targetError || (target ? copy.homeworkNoTarget : copy.homeworkTargetLoading)}</p>
      : step === "subject" ? <>
        {selectedLesson && <div className="hw-lesson-field">
          <label htmlFor="hw-lesson-select">제출할 수업</label>
          {selectableLessons.length > 1 ? (
            <select id="hw-lesson-select" aria-label="제출할 수업" value={selectedLesson.id} onChange={event => selectLesson(event.target.value)}>
              {selectableLessons.map(item => <option key={item.id} value={item.id}>{homeworkLessonOption(item)}</option>)}
            </select>
          ) : (
            <p className="hw-lesson-fixed">{homeworkLessonOption(selectedLesson)}</p>
          )}
        </div>}
        <p className="hw-dialog-hint">{availableSubjects.length ? copy.homeworkSubjectHint : fill(copy.homeworkTo, { name: receiverName })}</p>
        <div className="hw-subject-options" role="radiogroup" aria-label={copy.homeworkSubjectTitle}>
          {availableSubjects.map(subject => <button key={subject.id} role="radio" aria-checked={subjectId === subject.id} onClick={() => setSubjectId(subject.id)}>
            {subject.name}{subjectId === subject.id && <Icon name="check" size={18} />}
          </button>)}
          <button role="radio" className="none" aria-checked={subjectId === undefined} onClick={() => setSubjectId(undefined)}>
            {copy.homeworkNoSubject}{subjectId === undefined && <Icon name="check" size={18} />}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <button className="primary hw-wide" onClick={() => input.current?.click()}><Icon name="camera" size={20} />{copy.homeworkPickPhotos}</button>
      </> : <>
        <p className="hw-dialog-hint">
          <span className={`hw-subject ${subjectName ? "" : "none"}`}>{subjectName ?? copy.homeworkNoSubjectTag}</span>{" "}
          {selectedLesson ? homeworkLessonSummary(selectedLesson) : fill(copy.homeworkTo, { name: receiverName })}
          {!busy && sent === 0 && <button type="button" className="hw-change-target" onClick={() => setStep("subject")}>수업 변경</button>}
        </p>
        <ol className="hw-photo-grid">
          {photos.map((photo, index) => <li key={photo.requestId}>
            <img src={photo.url} alt={`${pageLabel(index)} 사진`} />
            <span>{pageLabel(index)}{index < sent ? " ✓" : ""}</span>
            {!busy && index >= sent && <button aria-label={`${pageLabel(index)} 빼기`} onClick={() => { URL.revokeObjectURL(photo.url); setPhotos(current => current.filter(item => item !== photo)) }}><Icon name="close" size={14} /></button>}
          </li>)}
        </ol>
        {error && <p role="alert">{error}</p>}
        <div className="note-actions">
          <button className="secondary" disabled={busy || photos.length >= HOMEWORK_PAGE_LIMIT} onClick={() => input.current?.click()}>{copy.homeworkAddPhoto}</button>
          <button className="primary" disabled={busy || !photos.length} onClick={() => void submit()}>
            {busy ? fill(copy.homeworkSubmitting, { done: sent, total: photos.length }) : `${fill(copy.homeworkPages, { count: photos.length })} ${copy.homeworkSubmit}`}
          </button>
        </div>
      </>}
  </NoteDialog>
  return { target, targetError, loading: !target && !targetError, start, dialog, retry: () => setReload(value => value + 1) }
}

// ---- Student: archive and detail --------------------------------------------------------------------------------------

export function HomeworkArchive({ refresh, onSubmit }: { refresh: number; onSubmit: () => void }) {
  const [month, setMonth] = useState(currentNoteMonth)
  const [subject, setSubject] = useState("")
  const [openId, setOpenId] = useState<string>()
  const list = useNotesList(signal => homeworkList({ month }, signal), `${month}:${refresh}`)
  const items = filterHomework(list.value ?? [], subject)
  const open = list.value?.find(item => item.id === openId)
  if (open) return <HomeworkDetail item={open} onBack={() => setOpenId(undefined)} />
  const [year, value] = month.split("-")
  return <section className="hw-archive" aria-label={copy.homeworkArchiveTitle}>
    <div className="note-month">
      <button className="note-round" aria-label="이전 달" onClick={() => setMonth(shiftNoteMonth(month, -1))}><Icon name="back" size={18} /></button>
      <strong>{year}년 {Number(value)}월</strong>
      <button className="note-round" aria-label="다음 달" disabled={month >= currentNoteMonth()} onClick={() => setMonth(shiftNoteMonth(month, 1))}><Icon name="chevron" size={18} /></button>
    </div>
    <SubjectChips items={list.value ?? []} value={subject} onChange={setSubject} />
    {!list.value ? <ListStatus error={list.error} retry={list.reload} /> : !items.length ? <div className="hw-empty-card">
      <Icon name="camera" size={30} />
      <p>{list.value.length ? copy.homeworkEmpty : copy.homeworkEmptyLead}</p>
      <button className="primary" onClick={onSubmit}><Icon name="camera" size={18} />{copy.homeworkUploadPhoto}</button>
    </div> : <ul className="hw-cards">
      {items.map(item => <li key={item.id}><button className="hw-card" onClick={() => setOpenId(item.id)}>
        <StoredImage className="hw-thumb" id={(item.pages[0].correction ?? item.pages[0].original).id} label="" />
        <span className="hw-card-body">
          <span className="hw-card-title"><SubjectTag item={item} /><strong>{noteDateLabel(item.submittedAt)}</strong></span>
          <span className="hw-card-meta">{submittedOn(item)} · {fill(copy.homeworkPages, { count: item.pages.length })}</span>
        </span>
        <StatusChip item={item} student />
        <Icon name="chevron" size={18} />
      </button></li>)}
    </ul>}
  </section>
}

function HomeworkDetail({ item, onBack }: { item: Homework; onBack: () => void }) {
  const [index, setIndex] = useState(0)
  const [original, setOriginal] = useState(false)
  const page = item.pages[Math.min(index, item.pages.length - 1)]
  const shown = !original && page.correction ? page.correction : page.original
  return <section className="hw-detail" aria-label={copy.homeworkArchiveTitle}>
    <header className="hw-detail-head">
      <button className="note-round" aria-label="목록으로" onClick={onBack}><Icon name="back" size={18} /></button>
      <SubjectTag item={item} /><strong>{noteDateLabel(item.submittedAt)}</strong><span>{submittedOn(item)}</span>
    </header>
    <div className="hw-detail-body">
      <PageStrip pages={item.pages} index={index} onIndex={value => { setIndex(value); setOriginal(false) }} />
      <div className="hw-detail-stage"><StoredImage key={shown.id} id={shown.id} label={`${pageLabel(index)} ${page.correction && !original ? copy.homeworkShowMarked : copy.homeworkShowOriginal}`} /></div>
      <aside className="hw-detail-side">
        <span className={`hw-status ${page.correction ? "marked" : ""}`}>{page.correction ? copy.homeworkMarkedStudent : copy.homeworkPageUnmarked}</span>
        {page.correction && <div className="hw-toggle" role="group" aria-label="보기">
          <button aria-pressed={!original} onClick={() => setOriginal(false)}>{copy.homeworkShowMarked}</button>
          <button aria-pressed={original} onClick={() => setOriginal(true)}>{copy.homeworkShowOriginal}</button>
        </div>}
        <p>{page.correction ? copy.homeworkMarkedHint : copy.homeworkWaitingStudent}</p>
      </aside>
    </div>
  </section>
}

function PageStrip({ pages, index, onIndex, marks }: { pages: HomeworkPage[]; index: number; onIndex: (index: number) => void; marks?: (page: HomeworkPage) => string | undefined }) {
  return <ol className="hw-strip">
    {pages.map((page, position) => <li key={page.id}><button aria-pressed={position === index} onClick={() => onIndex(position)}>
      <StoredImage className="hw-strip-image" id={(page.correction ?? page.original).id} label="" />
      <span>{pageLabel(position)}{marks?.(page) ? ` · ${marks(page)}` : ""}</span>
    </button></li>)}
  </ol>
}

// ---- Teacher: members and their homework ------------------------------------------------------------------------------

/** `studentId` shows one member's homework without the member list (member detail). */
export function TeacherHomework({ studentId: fixedStudentId, onStudentsLoaded, onHomeworkChanged }: { studentId?: string; onStudentsLoaded?: (rows: readonly Pick<HomeworkStudent, "pending">[]) => void; onHomeworkChanged?: () => Promise<void> | void } = {}) {
  const [refresh, setRefresh] = useState(0)
  const students = useNotesList(signal => homeworkStudents(signal), `students:${refresh}`)
  const [chosen, setChosen] = useState<string>()
  const [search, setSearch] = useState("")
  const [subject, setSubject] = useState("")
  const [marking, setMarking] = useState<Homework>()
  useEffect(() => {
    if (students.value) onStudentsLoaded?.(students.value)
  }, [students.value, onStudentsLoaded])
  // The first member who is waiting for marking opens by default.
  const studentId = fixedStudentId ?? chosen ?? (students.value?.find(row => row.pending) ?? students.value?.[0])?.student.id
  const current = students.value?.find(row => row.student.id === studentId)
  const list = useNotesList(signal => studentId ? homeworkList({ studentId }, signal) : Promise.resolve([] as Homework[]), `${studentId}:${refresh}`)
  if (marking) return <HomeworkMarkingScreen homework={marking} onMarked={() => void onHomeworkChanged?.()} onClose={() => { setMarking(undefined); setRefresh(value => value + 1) }} />
  const items = filterHomework(list.value ?? [], subject)
  return <section className="hw-teacher" aria-label={copy.homeworkMembersTitle}>
    {!fixedStudentId && <p className="hw-teacher-hint"><Icon name="alert" size={16} />{copy.homeworkMembersHint}</p>}
    <div className={fixedStudentId ? "hw-teacher-grid single" : "hw-teacher-grid"}>
      {!fixedStudentId && <aside className="hw-members">
        <label className="hw-search"><Icon name="search" size={17} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder={copy.homeworkSearch} aria-label={copy.homeworkSearch} /></label>
        {!students.value ? <ListStatus error={students.error} retry={students.reload} /> : <ul>
          {students.value.filter(row => row.student.name.includes(search.trim())).map(row => <li key={row.student.id}>
            <button aria-pressed={row.student.id === studentId} onClick={() => { setChosen(row.student.id); setSubject("") }}>
              <strong>{row.student.name}</strong>
              {row.pending > 0 && <span className="hw-status">{fill(copy.homeworkPendingCount, { count: row.pending })}</span>}
            </button>
          </li>)}
        </ul>}
      </aside>}
      <div className="hw-member-homework">
        {!current ? <Empty icon="file">{copy.homeworkPickMember}</Empty> : <>
          <header><h2>{current.student.name}</h2><span>{fill(copy.homeworkPendingCount, { count: current.pending })} · {fill(copy.homeworkMarkedCount, { count: current.marked })}</span></header>
          <SubjectChips items={list.value ?? []} value={subject} onChange={setSubject} />
          {!list.value ? <ListStatus error={list.error} retry={list.reload} /> : !items.length ? <Empty icon="file">{copy.homeworkMemberEmpty}</Empty> : <ul className="hw-rows">
            {items.map(item => {
              const draft = item.pages.some(page => page.draft)
              return <li key={item.id} className="hw-row">
                <StoredImage className="hw-thumb" id={(item.pages[0].correction ?? item.pages[0].original).id} label="" />
                <span className="hw-card-body">
                  <span className="hw-card-title"><SubjectTag item={item} /><strong>{noteDateLabel(item.submittedAt)}</strong></span>
                  <span className="hw-card-meta">{submittedOn(item)} · 사진 {fill(copy.homeworkPages, { count: item.pages.length })}</span>
                </span>
                {draft && <span className="hw-status draft">{copy.homeworkDraftTag}</span>}
                <StatusChip item={item} />
                <button className={item.status === "marked" ? "hw-action outline" : "hw-action"} onClick={() => setMarking(item)}>
                  <Icon name="pen" size={16} />{item.status === "marked" ? copy.homeworkViewMarking : copy.homeworkMark}
                </button>
              </li>
            })}
          </ul>}
        </>}
      </div>
    </div>
  </section>
}

// ---- Teacher: pen marking ---------------------------------------------------------------------------------------------

type PageMarking = {
  /** Photo the strokes are drawn over: the original, or a marking saved without strokes (made in a lesson). */
  base: Blob
  /** A marking without strokes cannot be edited stroke by stroke; new strokes are added on top and saved the same way. */
  baked: boolean
  strokes: HomeworkStroke[]
  history: HomeworkStroke[][]
  dirty: boolean
}

function HomeworkMarkingScreen({ homework, onMarked, onClose }: { homework: Homework; onMarked?: () => void; onClose: () => void }) {
  const [item, setItem] = useState(homework)
  const [index, setIndex] = useState(0)
  const [pages, setPages] = useState<Record<string, PageMarking>>({})
  const [tool, setTool] = useState<"pen" | "eraser">("pen")
  const [color, setColor] = useState<string>(MARKING_COLORS[0])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [leave, setLeave] = useState(false)
  const [subjects, setSubjects] = useState<TeacherSubject[]>([])
  const page = item.pages[index]
  const state = pages[page.id]
  const dirty = Object.values(pages).some(entry => entry.dirty)
  const loading = useRef(new Map<string, Promise<PageMarking>>())
  const load = (target: HomeworkPage) => {
    let pending = loading.current.get(target.id)
    if (!pending) {
      pending = (async () => {
        const marking = await homeworkMarking(target.id)
        const baked = Boolean(target.correction) && !marking.strokes.length
        const base = await noteImage((baked ? target.correction! : target.original).id, new AbortController().signal)
        return { base, baked, strokes: marking.strokes, history: [], dirty: false }
      })()
      loading.current.set(target.id, pending)
      pending.then(loaded => setPages(current => current[target.id] ? current : { ...current, [target.id]: loaded }), () => loading.current.delete(target.id))
    }
    return pending
  }
  useEffect(() => { void load(page).catch(failure => setError(message(failure))) }, [page.id])
  useEffect(() => { void call("listTeacherSubjects").then(setSubjects, () => undefined) }, [])
  const change = (next: HomeworkStroke[]) => setPages(current => {
    const entry = current[page.id]
    return entry ? { ...current, [page.id]: { ...entry, history: [...entry.history, entry.strokes], strokes: next, dirty: true } } : current
  })
  const undo = () => setPages(current => {
    const entry = current[page.id]
    if (!entry?.history.length) return current
    return { ...current, [page.id]: { ...entry, strokes: entry.history[entry.history.length - 1], history: entry.history.slice(0, -1), dirty: true } }
  })
  async function save(draft: boolean) {
    if (busy) return
    setBusy(true); setError(""); setNotice("")
    try {
      const saved = new Map<string, { id: string; createdAt: string }>()
      for (const target of item.pages) {
        const known = pages[target.id]
        // Saved pages: the ones touched here, and on a final save also drafts that were never opened in this session.
        if (!(known?.dirty || (!draft && target.draft))) continue
        const entry = known ?? await load(target)
        if (!entry.strokes.length && !entry.baked) continue
        const image = await flattenMarking(entry.base, entry.strokes)
        saved.set(target.id, await saveHomeworkMarking(target.id, image, draft, entry.baked ? [] : entry.strokes, crypto.randomUUID()))
        // A baked page continues from what was just saved.
        if (entry.baked) setPages(current => ({ ...current, [target.id]: { base: image, baked: true, strokes: [], history: [], dirty: false } }))
      }
      setPages(current => Object.fromEntries(Object.entries(current).map(([id, entry]) => [id, { ...entry, dirty: false }])))
      setItem(current => ({ ...current, status: !draft && saved.size ? "marked" : current.status,
        pages: current.pages.map(entry => saved.has(entry.id) ? { ...entry, correction: saved.get(entry.id)!, draft } : entry) }))
      if (!draft && saved.size) onMarked?.()
      setNotice(draft ? copy.homeworkDraftSaved : copy.homeworkMarkingSaved)
    } catch (failure) { setError(message(failure)) }
    finally { setBusy(false) }
  }
  const setSubject = async (subjectId: string) => {
    try { setItem(await call("setHomeworkSubject", { params: { id: item.id }, body: { subjectId } })) } catch (failure) { setError(message(failure)) }
  }
  return <section className="hw-marking" aria-label={fill(copy.homeworkMarkingTitle, { name: item.studentName })}>
    <header className="hw-marking-head">
      <button className="note-round" aria-label="목록으로" onClick={() => dirty ? setLeave(true) : onClose()}><Icon name="back" size={18} /></button>
      <h2>{fill(copy.homeworkMarkingTitle, { name: item.studentName })}</h2>
      <span className="hw-marking-meta"><SubjectTag item={item} /> {submittedOn(item)}</span>
      {subjects.length > 0 && <select aria-label={copy.homeworkSetSubject} value={item.subject?.id ?? ""} onChange={event => { if (event.target.value) void setSubject(event.target.value) }}>
        {!item.subject && <option value="">{copy.homeworkSetSubject}</option>}
        {subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
      </select>}
      <span className="hw-space" />
      <button className="hw-action ghost" disabled={busy || !dirty} onClick={() => void save(true)}>{copy.homeworkSaveDraft}</button>
      <button className="hw-action" disabled={busy || !(dirty || item.pages.some(entry => entry.draft))} onClick={() => void save(false)}>{busy ? copy.homeworkSaving : copy.homeworkSaveMarking}</button>
    </header>
    {(notice || error) && <p className={error ? "hw-marking-error" : "hw-marking-notice"} role={error ? "alert" : "status"}>{error || notice}</p>}
    <div className="hw-marking-body">
      <PageStrip pages={item.pages} index={index} onIndex={setIndex} marks={entry => entry.draft ? copy.homeworkDraftTag : entry.correction ? copy.homeworkStatusMarked : undefined} />
      <div className="hw-marking-stage">
        {state ? <MarkingCanvas key={page.id} photo={state.base} strokes={state.strokes} tool={tool} color={color} onChange={change} label={`${pageLabel(index)} 숙제 사진`} />
          : <p className="note-empty" role="status">사진을 불러오는 중이에요.</p>}
        <div className="hw-tools" role="toolbar" aria-label="판서 도구">
          <button aria-pressed={tool === "pen"} onClick={() => setTool("pen")}><Icon name="pen" size={18} />{copy.homeworkPen}</button>
          <button aria-pressed={tool === "eraser"} onClick={() => setTool("eraser")}><Icon name="eraser" size={18} />{copy.homeworkEraser}</button>
          <button disabled={!state?.history.length} onClick={undo}><Icon name="undo" size={18} />{copy.homeworkUndo}</button>
          {MARKING_COLORS.map(value => <button key={value} className="hw-color" aria-label={value === MARKING_COLORS[0] ? "빨간색" : "파란색"} aria-pressed={color === value}
            onClick={() => { setColor(value); setTool("pen") }}><i style={{ background: value }} /></button>)}
        </div>
      </div>
    </div>
    {leave && <Confirm title={copy.homeworkLeaveMarking} copy="" cancel={() => setLeave(false)} confirm={onClose} confirmText={copy.homeworkLeaveAction} />}
  </section>
}

/** The page photo with an SVG layer; strokes use 0–1 page coordinates so they fit any size. */
function MarkingCanvas({ photo, strokes, tool, color, onChange, label }: {
  photo: Blob; strokes: HomeworkStroke[]; tool: "pen" | "eraser"; color: string; onChange: (strokes: HomeworkStroke[]) => void; label: string
}) {
  const url = useObjectUrl(photo)
  const [ratio, setRatio] = useState(1.414)
  const [draft, setDraft] = useState<HomeworkStroke>()
  const layer = useRef<SVGSVGElement>(null)
  const drawing = useRef<HomeworkStroke | null>(null)
  const latest = useRef(strokes)
  latest.current = strokes
  const point = (event: ReactPointerEvent) => {
    const box = layer.current!.getBoundingClientRect()
    return [Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)), Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))] as const
  }
  const erase = (x: number, y: number) => {
    const kept = latest.current.filter(stroke => !strokeNear(stroke, x, y, 0.02))
    if (kept.length !== latest.current.length) onChange(kept)
  }
  const down = (event: ReactPointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    const [x, y] = point(event)
    if (tool === "eraser") { drawing.current = null; erase(x, y); return }
    drawing.current = { color, width: MARKING_WIDTH, points: [x, y] }
    setDraft(drawing.current)
  }
  const move = (event: ReactPointerEvent) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const [x, y] = point(event)
    if (tool === "eraser") { erase(x, y); return }
    if (!drawing.current) return
    drawing.current = { ...drawing.current, points: [...drawing.current.points, x, y] }
    setDraft(drawing.current)
  }
  const up = () => {
    if (drawing.current) onChange([...latest.current, drawing.current])
    drawing.current = null
    setDraft(undefined)
  }
  // The layer is 1000 units wide; heights follow the photo.
  const path = (stroke: HomeworkStroke) => stroke.points.reduce((result, value, position) =>
    position % 2 ? `${result}${(value * 1000 * ratio).toFixed(1)} ` : `${result}${position ? "L" : "M"}${(value * 1000).toFixed(1)},`, "") + (stroke.points.length === 2 ? "h0.1" : "")
  const shown = useMemo(() => draft ? [...strokes, draft] : strokes, [strokes, draft])
  return <div className="hw-canvas">
    {url && <img src={url} alt={label} draggable={false} onLoad={event => setRatio(event.currentTarget.naturalHeight / event.currentTarget.naturalWidth)} />}
    <svg ref={layer} viewBox={`0 0 1000 ${1000 * ratio}`} preserveAspectRatio="none" data-tool={tool} aria-label="판서 영역"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {shown.map((stroke, position) => <path key={position} d={path(stroke)} stroke={stroke.color} strokeWidth={stroke.width * 1000} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
    </svg>
  </div>
}

// ---- Lesson room: the 숙제 tab ----------------------------------------------------------------------------------------

/**
 * The student's homework inside the lesson. Pressing a page puts the homework on stage as a document;
 * 첨삭 저장 keeps the stage with the teacher's writing as that page's marking.
 */
export function RoomHomework({ studentId, studentName, sharedMaterialId, sharedPage, connected, open, capture, onError }: {
  studentId: string
  studentName: string
  sharedMaterialId?: string
  sharedPage?: number
  connected: boolean
  /** Puts the material's page on stage; resolves false when the teacher kept what was showing. */
  open: (materialId: string, page: number) => Promise<boolean>
  /** The stage with its annotations as an image; undefined while nothing can be captured. */
  capture?: () => Promise<Blob>
  onError: (message: string) => void
}) {
  const [refresh, setRefresh] = useState(0)
  const list = useNotesList(signal => homeworkList({ studentId }, signal), `${studentId}:${refresh}`)
  const [opened, setOpened] = useState<{ homework: Homework; materialId: string }>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const showing = opened && opened.materialId === sharedMaterialId ? opened : undefined
  const show = async (homework: Homework, page: number) => {
    if (busy) return
    setBusy(true); setNotice("")
    try {
      const material = await call("openHomeworkMaterial", { params: { id: homework.id } })
      if (await open(material.id, page)) setOpened({ homework, materialId: material.id })
    } catch (failure) { onError(message(failure)) }
    finally { setBusy(false) }
  }
  const save = async () => {
    const page = showing?.homework.pages[(sharedPage ?? 1) - 1]
    if (!page || !capture || busy) return
    setBusy(true); setNotice("")
    try {
      await saveHomeworkMarking(page.id, await capture(), false, [], crypto.randomUUID())
      setNotice(copy.roomHomeworkSaved); setRefresh(value => value + 1)
    } catch (failure) { onError(message(failure)) }
    finally { setBusy(false) }
  }
  return <div className="hw-room">
    {showing && <button className="primary hw-wide" disabled={busy || !capture} onClick={() => void save()}><Icon name="checkSquare" size={18} />{busy ? copy.homeworkSaving : copy.roomHomeworkSave}</button>}
    {notice && <p className="panel-notice" role="status">{notice}</p>}
    {!list.value ? <ListStatus error={list.error} retry={list.reload} /> : !list.value.length ? <p className="chat-notice" role="status">{fill(copy.roomHomeworkEmpty, { name: studentName })}</p> : <>
      <p className="hw-room-hint">{copy.roomHomeworkHint}</p>
      {list.value.map(item => <section key={item.id} className={`hw-room-item ${showing?.homework.id === item.id ? "active" : ""}`}>
        <header><SubjectTag item={item} /><span>{submittedOn(item)} · 사진 {fill(copy.homeworkPages, { count: item.pages.length })}</span><StatusChip item={item} /></header>
        <ol>
          {item.pages.map((page, index) => <li key={page.id}><button disabled={busy || !connected} aria-label={`${submittedOn(item)} ${pageLabel(index)} 화면에 띄우기`}
            aria-pressed={showing?.homework.id === item.id && sharedPage === index + 1} onClick={() => void show(item, index + 1)}>
            <StoredImage className="hw-strip-image" id={(page.correction ?? page.original).id} label="" /><span>{pageLabel(index)}</span>
          </button></li>)}
        </ol>
      </section>)}
    </>}
  </div>
}
