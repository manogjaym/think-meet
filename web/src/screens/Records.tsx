import { useCallback, useEffect, useMemo, useState } from "react"
import type { HomeworkStudent, Lesson, StudentAttendanceRow, User } from "../generated/contracts"
import { designContent as copy } from "../generated/design-content"
import { call } from "../lib/api"
import { noteCaptures } from "../lib/classNotes"
import { homeworkFeature } from "../lib/homework"
import {
  attendanceIntervals, LATE_MINUTES, lessonRecord, lessonSittings, memberSchedules, recordsSummary, scheduleChip, scheduleLabel,
  seoulClock, seoulDay, seoulMonth, sittingSubjects, teacherRecords, type LessonRecord, type MemberSchedule,
} from "../lib/lessonRecords"
import { useFeature } from "../lib/useFeature"
import { FEATURE_IDS } from "../generated/feature-policy"
import { Icon } from "../components/ui"
import { LessonRecordings } from "../components/LessonRecordings"
import { Empty, ListStatus, StoredNoteImage, useNotesList } from "./ClassNotes"
import { TeacherHomework } from "./Homework"
import { AttendanceEdit } from "./StudentAttendance"
import "../records.css"

const fill = (text: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((result, [key, value]) => result.split(`{${key}}`).join(String(value)), text)
const dayLabel = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short" })
const shiftMonth = (month: string, offset: number) => { const [year, value] = month.split("-").map(Number); return new Date(Date.UTC(year, value - 1 + offset, 1)).toISOString().slice(0, 7) }
const range = (record: LessonRecord) => `${seoulClock(record.scheduledStart)} ~ ${seoulClock(record.scheduledEnd)}`
const minutes = (value: number) => fill(copy.recordsMinutes, { minutes: value })

function useNow() {
  // Records only change when a lesson ends, so the clock of the first render is enough for one screen visit.
  return useMemo(() => Date.now(), [])
}

function MonthSwitch({ month, onMonth }: { month: string; onMonth: (month: string) => void }) {
  const [year, value] = month.split("-")
  return <div className="rec-month">
    <button aria-label="이전 달" onClick={() => onMonth(shiftMonth(month, -1))}><Icon name="back" size={18} /></button>
    <strong>{year}년 {Number(value)}월</strong>
    <button aria-label="다음 달" disabled={month >= seoulMonth(Date.now())} onClick={() => onMonth(shiftMonth(month, 1))}><Icon name="chevron" size={18} /></button>
  </div>
}

/** What happened in the member's column: entry → exit, or why there is none. */
function Stay({ record }: { record: LessonRecord }) {
  if (record.state === "cancelled") return <span className="rec-muted">{copy.recordsCancelled}</span>
  if (record.state === "notHeld") return <span className="rec-muted">{copy.recordsNotOpened}</span>
  if (record.state === "absent") return <span className="rec-muted">{copy.recordsAbsent}</span>
  const late = record.lateMinutes >= LATE_MINUTES
  return <span className="rec-stay">
    <b className={late ? "late" : ""}>{seoulClock(record.joinedAt!)} → {seoulClock(record.leftAt!)}</b>
    {late && <small className="late">{fill(copy.recordsLateBy, { minutes: record.lateMinutes })}</small>}
    {record.rejoins > 0 && <small>{fill(copy.recordsRejoined, { count: record.rejoins })}</small>}
  </span>
}

// ---- Teacher: 수업 기록 (finished lessons) ----------------------------------------------------------------------------

/** `studentId` limits the list to one member (the member detail's 수업 기록 tab) and hides the member filters. */
export function TeacherRecords({ lessons, user, onOpen, studentId }: { lessons: Lesson[]; user: User; onOpen: (lessonId: string) => void; studentId?: string }) {
  const now = useNow()
  const [month, setMonth] = useState(() => seoulMonth(now))
  const [search, setSearch] = useState("")
  const [member, setMember] = useState("")
  const [subject, setSubject] = useState("")
  const all = useMemo(() => teacherRecords(lessons, user.id, now).filter(record => !studentId || record.student?.id === studentId), [lessons, user.id, now, studentId])
  const inMonth = all.filter(record => seoulMonth(record.scheduledStart) === month)
  const members = [...new Map(inMonth.flatMap(record => record.student ? [[record.student.id, record.student.name] as const] : []))]
  const subjects = [...new Set(inMonth.flatMap(record => sittingSubjects(record.sitting)))]
  const shown = inMonth.filter(record => (!member || record.student?.id === member) && (!subject || sittingSubjects(record.sitting).includes(subject))
    && (!search.trim() || record.student?.name.includes(search.trim())))
  const summary = recordsSummary(inMonth)
  const days = [...new Map(shown.map(record => [seoulDay(record.scheduledStart), shown.filter(item => seoulDay(item.scheduledStart) === seoulDay(record.scheduledStart))]))]
  return <section className="rec-list" aria-label={copy.recordsTitle}>
    <dl className="rec-summary">
      <div><dt>{fill(copy.recordsEnded, { month: Number(month.slice(5)) })}</dt><dd className="accent">{fill(copy.recordsCount, { count: summary.ended })}</dd></div>
      <div><dt>{copy.recordsAverage}</dt><dd className="good">{summary.averageMinutes === null ? "–" : minutes(summary.averageMinutes)}</dd><small>{copy.recordsAverageHint}</small></div>
      <div><dt>{copy.recordsLate}</dt><dd className="warn">{fill(copy.recordsCount, { count: summary.late })}</dd><small>{copy.recordsLateHint}</small></div>
      <div><dt>{copy.recordsNotHeld}</dt><dd className="muted">{fill(copy.recordsCount, { count: summary.notHeld })}</dd><small>{copy.recordsNotHeldHint}</small></div>
    </dl>
    <div className="rec-filters">
      {!studentId && <label className="rec-search"><Icon name="search" size={17} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder={copy.recordsSearch} aria-label={copy.recordsSearch} /></label>}
      <MonthSwitch month={month} onMonth={value => { setMonth(value); setMember(""); setSubject("") }} />
      {!studentId && <select aria-label={copy.recordsColMember} value={member} onChange={event => setMember(event.target.value)}>
        <option value="">{copy.recordsAllMembers}</option>{members.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>}
      {subjects.length > 0 && <select aria-label={copy.lessonSubjectLabel} value={subject} onChange={event => setSubject(event.target.value)}>
        <option value="">{copy.recordsAllSubjects}</option>{subjects.map(name => <option key={name} value={name}>{name}</option>)}
      </select>}
    </div>
    {!shown.length ? <Empty icon="file">{copy.recordsEmpty}</Empty> : <div className="rec-table" role="table">
      <div className="rec-row rec-head" role="row">
        <span role="columnheader">{copy.recordsColTime}</span><span role="columnheader">{copy.recordsColMember}</span><span role="columnheader">{copy.recordsColStay}</span>
        <span role="columnheader">{copy.recordsColMinutes}</span><span role="columnheader">{copy.recordsColTeacher}</span><span />
      </div>
      {days.map(([day, rows]) => <div key={day} role="rowgroup">
        <p className="rec-day">{dayLabel.format(rows[0].scheduledStart)} <small>{fill(copy.recordsCount, { count: rows.length })}</small></p>
        {rows.map(record => <div key={record.sitting.id} className={`rec-row rec-open ${record.state}`} role="row" onClick={() => onOpen(record.sitting.id)}>
          <span role="cell" className="rec-time"><b>{seoulClock(record.scheduledStart)}</b> ~ {seoulClock(record.scheduledEnd)}</span>
          <span role="cell" className="rec-member"><b>{record.student?.name ?? "–"}{record.sitting.lessons[0]?.trial ? ` · ${copy.trialBadge}` : ""}</b>{sittingSubjects(record.sitting).length > 0 && <small>{sittingSubjects(record.sitting).join(" · ")}</small>}</span>
          <span role="cell"><Stay record={record} /></span>
          <span role="cell" data-label={copy.recordsColMinutes}>{record.state === "held" ? minutes(record.minutes) : "—"}</span>
          <span role="cell" data-label={copy.recordsColTeacher}>{record.teacherJoinedAt ? seoulClock(record.teacherJoinedAt) : "—"}</span>
          <span role="cell" className="rec-view"><button onClick={event => { event.stopPropagation(); onOpen(record.sitting.id) }}
            aria-label={`${dayLabel.format(record.scheduledStart)} ${seoulClock(record.scheduledStart)} ${record.student?.name ?? ""} ${copy.recordsView}`}>{copy.recordsView} ›</button></span>
        </div>)}
      </div>)}
    </div>}
  </section>
}

// ---- Teacher: one lesson in detail ------------------------------------------------------------------------------------

export function RecordDetail({ lesson, lessons, user, onBack, onMember }: { lesson: Lesson; lessons: Lesson[]; user: User; onBack: () => void; onMember?: (studentId: string) => void }) {
  const now = useNow()
  const sitting = useMemo(() => lessonSittings(lessons.some(item => item.id === lesson.id) ? lessons : [...lessons, lesson]).find(item => item.lessons.some(row => row.id === lesson.id))!, [lessons, lesson])
  const record = lessonRecord(sitting, now)
  const ids = sitting.lessons.map(item => item.id).join(",")
  const captures = useNotesList(signal => noteCaptures(signal), "captures")
  const screens = captures.value?.filter(row => ids.split(",").includes(row.lesson.id)) ?? []
  const first = sitting.lessons[0]
  const student = first.students[0]
  if (!record) return <ListStatus retry={onBack} />
  const teacherStays = attendanceIntervals(sitting, first.teacher.id, now)
  const studentStays = student ? attendanceIntervals(sitting, student.id, now) : []
  const starts = [record.scheduledStart, ...teacherStays.map(stay => stay[0]), ...studentStays.map(stay => stay[0])]
  const ends = [record.scheduledEnd, ...teacherStays.map(stay => stay[1]), ...studentStays.map(stay => stay[1])]
  const from = Math.floor((Math.min(...starts) - 5 * 60_000) / 600_000) * 600_000, to = Math.ceil((Math.max(...ends) + 5 * 60_000) / 600_000) * 600_000
  const at = (time: number) => `${((time - from) / (to - from)) * 100}%`
  const ticks = Array.from({ length: Math.min(12, Math.round((to - from) / 600_000) + 1) }, (_, index) => from + index * (to - from) / Math.max(1, Math.min(11, Math.round((to - from) / 600_000))))
  const total = (stays: [number, number][]) => Math.round(stays.reduce((sum, [start, end]) => sum + end - start, 0) / 60_000)
  const trail = (stays: [number, number][]) => stays.length ? stays.map(([start, end], index) => `${index ? "재입장" : "입장"} ${seoulClock(start)} · ${index + 1 < stays.length ? "끊김" : "퇴장"} ${seoulClock(end)}`).join(" → ") : copy.recordNoEntry
  return <section className="rec-detail" aria-label={copy.recordsTitle}>
    <header className="rec-detail-head">
      <button className="rec-back" aria-label="이전 화면으로 돌아가기" onClick={onBack}><Icon name="back" size={22} /></button>
      <h1>{student?.name ?? first.title}</h1>
      {first.trial && <span className="rec-chip">{copy.trialBadge}</span>}
      <span className="rec-chip">{dayLabel.format(record.scheduledStart)} {seoulClock(record.scheduledStart)}</span>
      {student && !student.guest && onMember && <button className="rec-link" onClick={() => onMember(student.id)}><Icon name="user" size={16} />{fill(copy.recordMemberAll, { name: student.name })}</button>}
    </header>
    <dl className="rec-summary">
      <div><dt>{copy.recordScheduled}</dt><dd>{minutes(Math.round((record.scheduledEnd - record.scheduledStart) / 60_000))}</dd><small>{range(record)}</small></div>
      <div><dt>{copy.recordsColStay}</dt><dd className="stay"><Stay record={record} /></dd>{record.teacherJoinedAt && <small>{fill(copy.recordTeacherJoined, { time: seoulClock(record.teacherJoinedAt) })}</small>}</div>
      <div><dt>{copy.recordTotal}</dt><dd>{record.state === "held" ? minutes(record.minutes) : "—"}</dd>{record.rejoins > 0 && <small>{fill(copy.recordsRejoined, { count: record.rejoins })}</small>}</div>
      <div><dt>{copy.recordSaved}</dt><dd>{captures.value ? fill(copy.recordSavedCount, { count: screens.length }) : "–"}</dd><small>{fill(copy.recordSavedDetail, { screens: screens.length })}</small></div>
    </dl>
    {(record.state === "held" || record.state === "absent") && <section className="rec-card" aria-label={copy.recordTimeline}>
      <h2>{copy.recordTimeline} <small>{copy.recordTimelineHint}</small></h2>
      <div className="rec-timeline">
        <div className="rec-ticks" aria-hidden="true">{ticks.map(tick => <span key={tick} style={{ left: at(tick) }}>{seoulClock(tick)}</span>)}</div>
        {[{ who: first.teacher.name, tag: copy.recordTeacherTag, stays: teacherStays, kind: "teacher" }, ...(student ? [{ who: student.name, tag: copy.recordStudentTag, stays: studentStays, kind: "student" }] : [])].map(row =>
          <div key={row.kind} className="rec-track">
            <span className="rec-track-name"><b>{row.who}</b><em className={row.kind}>{row.tag}</em></span>
            <div className="rec-track-bar" role="img" aria-label={`${row.who} ${trail(row.stays)}`}>
              <i className="scheduled" style={{ left: at(record.scheduledStart), width: `calc(${at(record.scheduledEnd)} - ${at(record.scheduledStart)})` }} />
              {row.stays.map(([start, end]) => <i key={start} className={row.kind} style={{ left: at(start), width: `calc(${at(end)} - ${at(start)})` }} />)}
            </div>
            <span className="rec-track-total"><b>{minutes(total(row.stays))}</b><small>{copy.recordTotalLabel}</small></span>
            <small className="rec-track-trail">{trail(row.stays)}</small>
          </div>)}
        <p className="rec-legend"><span className="scheduled">{copy.recordLegendScheduled}</span><span className="teacher">{copy.recordLegendTeacher}</span><span className="student">{copy.recordLegendStudent}</span></p>
      </div>
    </section>}
    <div className="rec-detail-grid">
      <section className="rec-card" aria-label={copy.endedSubjectRecords}>
        <h2>{copy.endedSubjectRecords}</h2>
        <ul className="rec-subjects">
          {sitting.lessons.map(item => {
            const length = item.startedAt && item.endedAt ? Math.max(0, Math.round((Date.parse(item.endedAt) - Date.parse(item.startedAt)) / 60_000)) : null
            return <li key={item.id}><b>{item.subject?.name ?? copy.roomSubjectNone}</b><span>{length === null ? "—" : minutes(length)}</span>
              <span>{fill(copy.endedSubjectScreens, { count: screens.filter(row => row.lesson.id === item.id).length })}</span></li>
          })}
        </ul>
      </section>
      <section className="rec-card" aria-label={copy.recordScreens}>
        <h2>{copy.recordScreens}</h2>
        {!captures.value ? <ListStatus error={captures.error} retry={captures.reload} /> : !screens.length ? <p className="rec-muted">{copy.recordScreensEmpty}</p>
          : <ul className="rec-screens">{screens.map((row, index) => <li key={row.image.id}><StoredNoteImage id={row.image.id} label={`저장한 화면 ${index + 1}`} /><small>{row.lesson.subject?.name ?? ""}</small></li>)}</ul>}
        {user.id === first.teacher.id && sitting.lessons.map(item => <LessonRecordings key={item.id} lessonId={item.id} />)}
      </section>
    </div>
  </section>
}

// ---- Teacher: 회원 · 출결 ---------------------------------------------------------------------------------------------

export function MemberList({ students, lessons, onOpen, onMakeSchedule }: { students: User[]; lessons: Lesson[]; onOpen: (studentId: string) => void; onMakeSchedule?: (studentId: string) => void }) {
  const now = useNow()
  const [search, setSearch] = useState("")
  const sorted = [...students].sort((a, b) => a.name.localeCompare(b.name, "ko"))
  return <main className="page rec-members" aria-label={copy.membersTitle}>
    <header className="rec-members-head"><h1>{copy.membersTitle}</h1><span>{fill(copy.membersCount, { count: students.length })}</span></header>
    <label className="rec-search"><Icon name="search" size={17} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder={copy.membersSearch} aria-label={copy.membersSearch} /></label>
    {!students.length ? <Empty icon="file">{copy.attendanceEmptyStudents}</Empty> : <div className="rec-table rec-member-table" role="table">
      <div className="rec-row rec-head" role="row"><span role="columnheader">{copy.membersColName}</span><span role="columnheader">{copy.membersColSchedule}</span></div>
      {sorted.filter(student => student.name.includes(search.trim())).map(student => {
        const schedules = memberSchedules(lessons, student.id, now)
        return <div key={student.id} className="rec-row" role="row">
          <span role="cell"><button className="rec-member-name" onClick={() => onOpen(student.id)}><b>{student.name}</b><Icon name="chevron" size={18} /></button></span>
          <span role="cell" className="rec-member-schedule">
            {schedules.length ? schedules.map(schedule => <button key={schedule.seriesId} className="rec-schedule-chip" onClick={() => onOpen(student.id)}><Icon name="calendar" size={15} />{scheduleChip(schedule)}</button>)
              : onMakeSchedule && <button className="rec-make" onClick={() => onMakeSchedule(student.id)}>+ {copy.memberScheduleMake}</button>}
          </span>
        </div>
      })}
    </div>}
  </main>
}

export type MemberTab = "records" | "attendance" | "homework"

export function MemberDetail({ studentId, tab, onTab, lessons, user, students, onBack, onOpenRecord, onHomeworkStudents, onHomeworkChanged, onEditSchedule, onMakeSchedule }: {
  studentId: string; tab: MemberTab; onTab: (tab: MemberTab) => void; lessons: Lesson[]; user: User; students: User[]
  onBack: () => void; onOpenRecord: (lessonId: string) => void; onHomeworkStudents?: (rows: readonly Pick<HomeworkStudent, "pending">[]) => void; onHomeworkChanged?: () => Promise<void> | void; onEditSchedule?: (schedule: MemberSchedule) => void; onMakeSchedule?: () => void
}) {
  const homeworkEnabled = useFeature(homeworkFeature)
  const student = students.find(item => item.id === studentId)
  const tabs: [MemberTab, string][] = [["records", copy.memberTabRecords], ["attendance", copy.memberTabAttendance], ...(homeworkEnabled ? [["homework", copy.memberTabHomework] as [MemberTab, string]] : [])]
  return <main className="page rec-member-page" aria-label={copy.membersTitle}>
    <header className="rec-detail-head">
      <button className="rec-back" aria-label={copy.membersTitle} onClick={onBack}><Icon name="back" size={22} /></button>
      <h1>{student?.name ?? ""}</h1>
      <nav className="rec-tabs" aria-label={student?.name}>
        {tabs.map(([key, label]) => <button key={key} aria-current={tab === key ? "page" : undefined} onClick={() => onTab(key)}>{label}</button>)}
      </nav>
    </header>
    {tab === "records" ? <TeacherRecords lessons={lessons} user={user} onOpen={onOpenRecord} studentId={studentId} />
      : tab === "homework" && homeworkEnabled ? <TeacherHomework studentId={studentId} onStudentsLoaded={onHomeworkStudents} onHomeworkChanged={onHomeworkChanged} />
      : <MemberAttendance studentId={studentId} lessons={lessons} user={user} onEditSchedule={onEditSchedule} onMakeSchedule={onMakeSchedule} />}
  </main>
}

type AttendanceLine = { lessonId: string; startsAt: number; record?: LessonRecord; row?: StudentAttendanceRow; excluded?: "cancelled" | "notHeld" }

function MemberAttendance({ studentId, lessons, user, onEditSchedule, onMakeSchedule }: { studentId: string; lessons: Lesson[]; user: User; onEditSchedule?: (schedule: MemberSchedule) => void; onMakeSchedule?: () => void }) {
  const now = useNow()
  const scheduleEdit = useFeature(FEATURE_IDS.ClassroomScheduleEdit)
  const [month, setMonth] = useState(() => seoulMonth(now))
  const [report, setReport] = useState<{ month: string; rows: StudentAttendanceRow[] }>()
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [editing, setEditing] = useState<StudentAttendanceRow>()
  useEffect(() => {
    const request = new AbortController()
    setError("")
    call("listStudentAttendance", { params: { studentId }, query: { month }, signal: request.signal }).then(value => setReport({ month, rows: value.rows }))
      .catch((failure: unknown) => { if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : copy.attendanceLoadError) })
    return () => request.abort()
  }, [studentId, month, retry])
  const schedules = memberSchedules(lessons, studentId, now)
  const records = useMemo(() => teacherRecords(lessons, user.id, now).filter(record => record.student?.id === studentId), [lessons, user.id, now, studentId])
  const recordOf = useCallback((lessonId: string) => records.find(record => record.sitting.lessons.some(lesson => lesson.id === lessonId)), [records])
  const rows = report?.month === month ? report.rows : undefined
  // Attendance comes from the server (it holds the teacher's corrections); cancelled and never-opened lessons are added from the lesson list.
  const lines: AttendanceLine[] | undefined = rows && [
    ...rows.map(row => ({ lessonId: row.lessonId, startsAt: Date.parse(row.startsAt), row, record: recordOf(row.lessonId) })),
    ...records.filter(record => (record.state === "cancelled" || record.state === "notHeld") && seoulMonth(record.scheduledStart) === month && record.scheduledStart <= now)
      .map(record => ({ lessonId: record.sitting.id, startsAt: record.scheduledStart, record, excluded: record.state as "cancelled" | "notHeld" })),
  ].sort((a, b) => b.startsAt - a.startsAt)
  const present = rows?.filter(row => row.status !== "ABSENT").length ?? 0, absent = rows?.filter(row => row.status === "ABSENT").length ?? 0
  const excluded = lines?.filter(line => line.excluded).length ?? 0
  return <section className="rec-attendance" aria-label={copy.attendanceTitle}>
    <div className="rec-schedule-card">
      <Icon name="calendar" size={20} />
      <div><small>{copy.memberSchedule}</small>
        {schedules.length ? schedules.map(schedule => <p key={schedule.seriesId}><b>{scheduleLabel(schedule)}</b> <span>1:1 · {fill(copy.memberScheduleUntil, { date: dayLabel.format(Date.parse(`${schedule.until}T00:00:00+09:00`)) })}</span>
          {scheduleEdit && onEditSchedule && <button className="rec-link" onClick={() => onEditSchedule(schedule)}><Icon name="pen" size={15} />{copy.memberScheduleEdit}</button>}</p>)
          : <p><span>{copy.memberScheduleNone}</span>{onMakeSchedule && <button className="rec-link" onClick={onMakeSchedule}>+ {copy.memberScheduleMake}</button>}</p>}
      </div>
    </div>
    <dl className="rec-summary three">
      <div><dt>{copy.attendancePresent}</dt><dd className="good">{present}</dd></div>
      <div><dt>{copy.attendanceAbsent}</dt><dd className="bad">{absent}</dd></div>
      <div><dt>{copy.attendanceExcluded}</dt><dd className="muted">{excluded}</dd><small>{copy.attendanceExcludedHint}</small></div>
    </dl>
    <MonthSwitch month={month} onMonth={setMonth} />
    {!lines ? <ListStatus error={error || undefined} retry={() => setRetry(value => value + 1)} /> : !lines.length ? <Empty icon="file">{copy.attendanceEmpty}</Empty> : <div className="rec-table rec-attendance-table" role="table">
      <div className="rec-row rec-head" role="row">
        <span role="columnheader">{copy.attendanceColDate}</span><span role="columnheader">{copy.attendanceColScheduled}</span><span role="columnheader">{copy.attendanceColActual}</span>
        <span role="columnheader">{copy.attendanceColTotal}</span><span role="columnheader">{copy.attendanceTitle}</span>
      </div>
      {lines.map(line => {
        const record = line.record, row = line.row
        const subjects = record ? sittingSubjects(record.sitting) : []
        return <div key={line.lessonId} className={`rec-row ${line.excluded ? "excluded" : ""}`} role="row">
          <span role="cell" className="rec-member"><b>{dayLabel.format(line.startsAt)}</b>{subjects.length > 0 && <small>{subjects.join(" · ")}</small>}</span>
          <span role="cell" data-label={copy.attendanceColScheduled}>{record ? range(record) : seoulClock(line.startsAt)}</span>
          <span role="cell">{line.excluded ? <span className="rec-muted">{line.excluded === "cancelled" ? copy.attendanceCancelledRow : copy.attendanceNotOpenedRow}</span>
            : row?.firstJoinedAt ? <span className="rec-stay"><b>{seoulClock(Date.parse(row.firstJoinedAt))} 입장 · {row.lastLeftAt ? seoulClock(Date.parse(row.lastLeftAt)) : "—"} 퇴장</b>{record && record.rejoins > 0 && <small className="late">{fill(copy.recordsRejoined, { count: record.rejoins })}</small>}</span>
            : <span className="rec-muted">{copy.recordNoEntry}</span>}</span>
          <span role="cell" data-label={copy.attendanceColTotal}>{line.excluded ? "—" : minutes(Math.round((row?.durationSeconds ?? 0) / 60))}</span>
          <span role="cell" className="rec-status">
            {line.excluded ? <em className="excluded">{copy.attendanceExcluded}</em> : <>
              <em className={row!.status === "ABSENT" ? "absent" : "present"}>{row!.status === "ABSENT" ? copy.attendanceAbsent : copy.attendancePresent}</em>
              <button aria-label={`${dayLabel.format(line.startsAt)} ${copy.attendanceEdit}`} onClick={() => setEditing(row)}>{copy.attendanceEditAction}</button>
            </>}
          </span>
        </div>
      })}
    </div>}
    <p className="rec-note"><Icon name="alert" size={16} />{copy.attendanceNote}</p>
    {editing && <AttendanceEdit row={editing} studentId={studentId} twoStates onCancel={() => setEditing(undefined)} onSave={value => { setReport({ month, rows: value.rows }); setEditing(undefined) }} />}
  </section>
}
