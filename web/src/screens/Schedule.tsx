// classroom.schedule: choose a member, make their 1:1 lessons (once or weekly), and change or cancel one lesson.
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { designContent as copy } from "../generated/design-content"
import { call, displayLesson, type User } from "../lib/api"
import { Chip, Confirm, Icon } from "../components/ui"
import { REPEAT_WEEKDAYS, shortDate, weekdayOf } from "../lib/lessonRepeat"
import { LESSON_MINUTES, conflictOf, defaultPlan, endTimeOf, freeTimes, groupSubjectsByKind, instantOf, lessonDurationMinutes, minuteRangesOverlap, minutesOfTime, planConflicts, planDates, planProblem, planUntil, scheduleInput, weekRangeLabel, weekScheduleHourRange, type PlannedScheduleSlot, type SchedulePlan } from "../lib/lessonSchedule"
import { addDays, dateLabel, koreaDate, lessonsOn, monthGrid, weekDates, weekdayLabel } from "../lib/schedule"
import "../schedule.css"
import "../trial.css"

type Lesson = ReturnType<typeof displayLesson>
const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""))
const message = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback
/** "12/9(수)" */
const compactDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}(${shortDate(date).slice(-2, -1)})`
const CHOSEONG = ["ㄱ", "ㄱ", "ㄴ", "ㄷ", "ㄷ", "ㄹ", "ㅁ", "ㅂ", "ㅂ", "ㅅ", "ㅅ", "ㅇ", "ㅈ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
const INITIALS = ["ㄱ", "ㄴ", "ㄷ", "ㄹ", "ㅁ", "ㅂ", "ㅅ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
const LATIN = "latin"
/** Filter group of a name: its first consonant (tense consonants fold into the plain one) or Latin letters. */
export function initialOf(name: string) {
  const code = name.trim().charCodeAt(0)
  if (code >= 0xac00 && code <= 0xd7a3) return CHOSEONG[Math.floor((code - 0xac00) / 588)]
  return /[a-z]/i.test(name.trim()[0] ?? "") ? LATIN : ""
}
/** Korean names first, then Latin, each in dictionary order. */
export const byMemberName = (a: User, b: User) => Number(initialOf(a.name) === LATIN) - Number(initialOf(b.name) === LATIN) || a.name.localeCompare(b.name, "ko")

function PageHead({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) {
  return (
    <header className="page-head">
      <button className="icon-button" onClick={onBack} aria-label="이전 화면으로 돌아가기"><Icon name="back" size={26} /></button>
      <h1>{title}</h1>
      {children}
    </header>
  )
}

export function ScheduleMembers({ students, onPick, onTrial, onBack }: { students: User[]; onPick: (student: User) => void; onTrial?: () => void; onBack: () => void }) {
  const [search, setSearch] = useState("")
  const [initial, setInitial] = useState("")
  const sorted = useMemo(() => [...students].sort(byMemberName), [students])
  const present = useMemo(() => new Set(sorted.map(student => initialOf(student.name))), [sorted])
  const shown = sorted.filter(student => student.name.includes(search.trim()) && (!initial || initialOf(student.name) === initial))
  return (
    <main className="schedule-page">
      <PageHead title={copy.scheduleMembersTitle} onBack={onBack}>
        {onTrial && (
          <button type="button" className="trial-head-action" onClick={onTrial}>
            <Icon name="plus" size={18} />
            {copy.trialCreateAction}
          </button>
        )}
      </PageHead>
      <p className="schedule-hint"><Icon name="users" size={18} />{copy.scheduleMembersHint}</p>
      <div className="member-filters">
        <label className="member-search">
          <Icon name="search" size={18} />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder={copy.scheduleMembersSearch} aria-label={copy.scheduleMembersSearch} />
          {search && <button onClick={() => setSearch("")} aria-label="검색어 지우기"><Icon name="close" size={16} /></button>}
        </label>
        <div className="member-initials" role="group" aria-label="이름 첫 글자">
          <button className={initial === "" ? "is-on" : ""} aria-pressed={initial === ""} onClick={() => setInitial("")}>{copy.scheduleMembersAll}</button>
          {INITIALS.map(letter => <button key={letter} className={initial === letter ? "is-on" : ""} aria-pressed={initial === letter} disabled={!present.has(letter)} onClick={() => setInitial(letter)}>{letter}</button>)}
          <button className={initial === LATIN ? "is-on" : ""} aria-pressed={initial === LATIN} disabled={!present.has(LATIN)} onClick={() => setInitial(LATIN)}>{copy.scheduleMembersLatin}</button>
        </div>
      </div>
      {shown.length ? (
        <ul className="member-grid">
          {shown.map(student => (
            <li className="member-card" key={student.id}>
              <b>{student.name}</b>
              <button className="pill-button is-outline" onClick={() => onPick(student)} aria-label={`${student.name} ${copy.scheduleMake}`}>{copy.scheduleMake}</button>
            </li>
          ))}
        </ul>
      ) : <p className="schedule-empty-note">{students.length ? copy.scheduleMembersNoMatch : copy.scheduleMembersEmpty}</p>}
    </main>
  )
}

/** Date or time field: shows the value in the product's format and opens the device picker on press. */
function PickerField({ type, value, onChange, label, text, icon, min, invalid }: { type: "date" | "time"; value: string; onChange: (value: string) => void; label: string; text: string; icon: string; min?: string; invalid?: boolean }) {
  return (
    <label className={`picker-field${invalid ? " is-invalid" : ""}`}>
      <Icon name={icon} size={20} />
      <span>{text}</span>
      <input type={type} value={value} min={min} step={type === "time" ? 60 : undefined} aria-label={label} required
        onChange={event => { if (event.target.value) onChange(event.target.value) }}
        onClick={event => { try { event.currentTarget.showPicker() } catch { /* not supported: the field still takes typed input */ } }} />
    </label>
  )
}

function FreeTimes({ label, times, onPick }: { label: string; times: string[]; onPick: (time: string) => void }) {
  return times.length ? (
    <div className="free-times"><span>{label}</span>{times.map(time => <button type="button" key={time} onClick={() => onPick(time)}>{time}</button>)}</div>
  ) : <p className="free-times"><span>{copy.scheduleFreeTimesNone}</span></p>
}

/** Month calendar of the plan: lesson days, days that overlap another lesson, and the repeat range. */
function PlanCalendar({ plan, dates, conflicts, month, onMonth, onPick }: { plan: SchedulePlan; dates: string[]; conflicts: Set<string>; month: number; onMonth: (offset: number) => void; onPick: (date: string) => void }) {
  const grid = monthGrid(plan.date, month)
  const inMonth = dates.filter(date => Number(date.slice(0, 4)) === grid.year && Number(date.slice(5, 7)) === grid.month).length
  const until = plan.repeat ? planUntil(plan) : plan.date
  return (
    <div className="plan-calendar">
      <div className="plan-calendar-head">
        <button type="button" aria-label={copy.monthPrev} onClick={() => onMonth(month - 1)}><Icon name="back" size={16} /></button>
        <b>{grid.year}년 {grid.month}월 <em>{fill(copy.scheduleCalendarCount, { count: inMonth })}</em></b>
        <button type="button" aria-label={copy.monthNext} onClick={() => onMonth(month + 1)}><Icon name="chevron" size={16} /></button>
      </div>
      <div className="plan-calendar-week" aria-hidden="true">{REPEAT_WEEKDAYS.map(item => <span key={item.day} className={item.day > 5 ? "is-weekend" : ""}>{item.label}</span>)}</div>
      {grid.weeks.map((week, row) => (
        <div className="plan-calendar-week" key={row}>
          {week.map((date, column) => {
            if (!date) return <span key={column} />
            const lesson = dates.includes(date), conflict = conflicts.has(date)
            const state = conflict ? " is-conflict" : lesson ? " is-lesson" : plan.repeat && date >= plan.date && date <= until ? " is-range" : ""
            return (
              <button type="button" key={date} className={`plan-day${state}${date === plan.date ? " is-start" : ""}${column > 4 ? " is-weekend" : ""}`}
                aria-label={`${dateLabel(date)}${conflict ? ` ${copy.scheduleLegendConflict}` : lesson ? ` ${copy.scheduleLegendLesson}` : ""}`} aria-pressed={date === plan.date} onClick={() => onPick(date)}>
                {Number(date.slice(8))}
                {conflict ? <i>{copy.scheduleConflictMark}</i> : lesson && <i>{plan.time}</i>}
              </button>
            )
          })}
        </div>
      ))}
      <p className="plan-legend">
        <span><i className="is-lesson" />{copy.scheduleLegendLesson}</span>
        {conflicts.size > 0 && <span><i className="is-conflict" />{copy.scheduleLegendConflict}</span>}
        {plan.repeat && <span><i className="is-range" />{copy.scheduleLegendRange}</span>}
        <span>{copy.scheduleCalendarHint}</span>
      </p>
    </div>
  )
}

const ALL_SCHEDULE_ROW_HEIGHT = 54

/** Weekly timetable modal showing existing booked lessons alongside the planned lesson(s) in dashed outlines. */
function AllScheduleModal({ anchorDate, lessons, planned, editing = false, onClose }: {
  anchorDate: string
  lessons: Lesson[]
  planned: PlannedScheduleSlot[]
  editing?: boolean
  onClose: () => void
}) {
  const [weekOffset, setWeekOffset] = useState(0)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])
  const days = useMemo(() => weekDates(addDays(anchorDate, weekOffset * 7)), [anchorDate, weekOffset])
  const columns = useMemo(() => days.map((dateISO, index) => {
    const booked = lessonsOn(lessons, dateISO).map(lesson => {
      const startMinutes = minutesOfTime(lesson.startTime)
      return {
        id: lesson.id,
        time: lesson.startTime,
        label: lesson.people,
        trial: Boolean(lesson.trial),
        occupies: lesson.status === "SCHEDULED" || lesson.status === "LIVE",
        startMinutes,
        endMinutes: startMinutes + lessonDurationMinutes(lesson),
      }
    })
    const drafts = planned.filter(slot => slot.dateISO === dateISO)
    const bookedWithOverlap = booked.map(item => ({
      ...item,
      overlapsDraft: item.occupies && drafts.some(slot => minuteRangesOverlap(slot.startMinutes, slot.endMinutes, item.startMinutes, item.endMinutes)),
    }))
    const draftsWithConflict = drafts.map(slot => ({
      ...slot,
      conflict: booked.some(item => item.occupies && minuteRangesOverlap(slot.startMinutes, slot.endMinutes, item.startMinutes, item.endMinutes)),
    }))
    return { dateISO, index, dayNumber: Number(dateISO.slice(8, 10)), weekday: weekdayLabel(dateISO), weekend: index > 4, booked: bookedWithOverlap, drafts: draftsWithConflict }
  }), [days, lessons, planned])
  const { startHour, endHour } = useMemo(
    () => weekScheduleHourRange(columns.flatMap(col => [...col.booked, ...col.drafts])),
    [columns],
  )
  const hours = useMemo(() => Array.from({ length: endHour - startHour }, (_, idx) => startHour + idx), [startHour, endHour])
  const gridHeight = hours.length * ALL_SCHEDULE_ROW_HEIGHT
  const topPx = (minutes: number) => ((minutes - startHour * 60) / 60) * ALL_SCHEDULE_ROW_HEIGHT
  const heightPx = (startMinutes: number, endMinutes: number) => {
    const clampedEnd = Math.min(endMinutes, endHour * 60)
    return Math.max(36, ((clampedEnd - startMinutes) / 60) * ALL_SCHEDULE_ROW_HEIGHT)
  }
  const plannedLegend = editing ? copy.scheduleAllChanged : copy.scheduleAllPlanned
  const plannedLabel = editing ? copy.scheduleAllChanged : copy.scheduleAllNewLesson
  return (
    <div className="dialog-backdrop all-schedule-backdrop" role="presentation" onClick={onClose}>
      <div className="all-schedule-dialog" role="dialog" aria-modal="true" aria-label={copy.scheduleAllTitle} onClick={event => event.stopPropagation()}>
        <div className="all-schedule-head">
          <h2>{copy.scheduleAllTitle}</h2>
          <div className="all-schedule-week-nav">
            <button type="button" aria-label={copy.scheduleAllPrevWeek} onClick={() => setWeekOffset(offset => offset - 1)}>
              <Icon name="back" size={16} />
            </button>
            <b>{weekRangeLabel(days)}</b>
            <button type="button" aria-label={copy.scheduleAllNextWeek} onClick={() => setWeekOffset(offset => offset + 1)}>
              <Icon name="chevron" size={16} />
            </button>
          </div>
          <div className="all-schedule-legend" aria-label="일정 범례">
            <span><i className="is-booked" />{copy.scheduleAllBooked}</span>
            <span><i className="is-planned" />{plannedLegend}</span>
          </div>
          <button type="button" className="all-schedule-close" aria-label="닫기" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="all-schedule-scroll">
          <div className="all-schedule-grid">
            <div className="all-schedule-times" aria-hidden="true">
              <span className="all-schedule-corner" />
              {hours.map(hour => <span key={hour} style={{ height: ALL_SCHEDULE_ROW_HEIGHT }}>{String(hour).padStart(2, "0")}:00</span>)}
            </div>
            {columns.map(col => (
              <div className={`all-schedule-day${col.weekend ? " is-weekend" : ""}`} key={col.dateISO}>
                <div className="all-schedule-day-head">
                  <b>{col.weekday}</b> <small>{col.dayNumber}</small>
                </div>
                <div className="all-schedule-col" style={{ height: gridHeight }}>
                  {hours.map(hour => <i key={hour} className="all-schedule-hour-line" style={{ height: ALL_SCHEDULE_ROW_HEIGHT }} />)}
                  {col.booked.map(item => (
                    <div
                      key={item.id}
                      className={`all-schedule-event${item.trial ? " is-trial" : ""}${item.overlapsDraft ? " is-half-left" : ""}`}
                      style={{ top: topPx(item.startMinutes), height: heightPx(item.startMinutes, item.endMinutes) }}
                      title={`${item.time} ${item.label}`}
                    >
                      <b>{item.time}</b>
                      <span>{item.label}</span>
                    </div>
                  ))}
                  {col.drafts.map((slot, idx) => (
                    <div
                      key={`${slot.dateISO}-${slot.time}-${idx}`}
                      className={`all-schedule-event is-planned${slot.conflict ? " is-conflict" : ""}`}
                      style={{ top: topPx(slot.startMinutes), height: heightPx(slot.startMinutes, slot.endMinutes) }}
                    >
                      <b>{slot.time}</b>
                      <span>{slot.conflict ? copy.scheduleAllConflict : plannedLabel}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** `series` edits a member's existing weekly schedule (classroom.schedule-edit) instead of making a new one. */
export type ScheduleSeries = { seriesId: string; plan: SchedulePlan; count: number }
export function ScheduleForm({ student, lessons, onBack, onDone, series }: { student: User; lessons: Lesson[]; onBack: () => void; onDone: (notice: string) => void; series?: ScheduleSeries }) {
  const [plan, setPlan] = useState<SchedulePlan>(() => series?.plan ?? defaultPlan())
  const [removing, setRemoving] = useState(false)
  const [month, setMonth] = useState(0)
  const [skip, setSkip] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [allScheduleOpen, setAllScheduleOpen] = useState(false)
  const update = (changes: Partial<SchedulePlan>) => {
    // Until repeat is turned on, the repeat weekday follows the chosen start date.
    setPlan(current => ({ ...current, ...changes, ...(changes.date && !current.repeat ? { weekdays: [weekdayOf(changes.date) ?? 1] } : {}) }))
    setSkip(false); setError("")
    if (changes.date) setMonth(0)
  }
  const problem = planProblem(plan)
  const dates = problem === "weekdays" || problem === "until" || problem === "empty" ? [] : planDates(plan)
  const conflicts = dates.length ? planConflicts(plan, lessons) : []
  const allConflict = conflicts.length > 0 && conflicts.length === dates.length
  const free = conflicts.length ? freeTimes(dates, plan.time, lessons) : []
  // With overlaps skipped, the summary counts only the lessons that will be made.
  const kept = skip ? dates.filter(date => !conflicts.some(item => item.slot.date === date)) : dates
  const count = kept.length
  const blocked = Boolean(problem) || (conflicts.length > 0 && !(skip && !allConflict))
  const problemText = problem && { past: copy.scheduleProblemPast, weekdays: copy.scheduleProblemWeekdays, until: copy.scheduleProblemUntil, empty: copy.scheduleProblemEmpty, limit: copy.scheduleProblemLimit }[problem]
  const submitLabel = saving ? copy.scheduleSubmitting : problemText ? problemText
    : conflicts.length && !skip ? (plan.repeat ? copy.scheduleSubmitResolve : copy.scheduleSubmitConflict)
    : series ? fill(copy.scheduleEditSubmit, { count })
    : plan.repeat ? fill(copy.scheduleSubmitCount, { count }) : copy.scheduleSubmit
  const until = planUntil(plan)
  const weekdayNames = REPEAT_WEEKDAYS.filter(item => plan.weekdays.includes(item.day)).map(item => item.label).join("·")
  const timeRange = `${plan.time} ~ ${endTimeOf(plan.time)}`
  const subjectGroups = useMemo(() => groupSubjectsByKind(student.subjects), [student.subjects])
  const hasSubjects = subjectGroups.paper.length > 0 || subjectGroups.digital.length > 0
  const plannedSlots = useMemo<PlannedScheduleSlot[]>(() => {
    const startMinutes = minutesOfTime(plan.time)
    return kept.map(dateISO => ({ dateISO, time: plan.time, startMinutes, endMinutes: startMinutes + LESSON_MINUTES }))
  }, [kept, plan.time])
  const submit = async () => {
    if (blocked || saving) return
    setSaving(true); setError("")
    try {
      if (series) {
        const result = await call("replaceLessonSchedule", { params: { seriesId: series.seriesId }, body: scheduleInput(plan, student.id, skip) })
        onDone(fill(copy.scheduleEditSaved, { name: student.name, count: result.lessons.length }))
        return
      }
      const result = await call("createLessonSchedule", { body: scheduleInput(plan, student.id, skip) })
      onDone(fill(result.skipped.length ? copy.scheduleCreatedSkipped : copy.scheduleCreated, { name: student.name, count: result.lessons.length, skipped: result.skipped.length }))
    } catch (e) { setError(message(e, "수업을 만들지 못했어요.")) } finally { setSaving(false) }
  }
  const remove = async () => {
    if (!series || saving) return
    setSaving(true); setError(""); setRemoving(false)
    try {
      await call("cancelLessonSchedule", { params: { seriesId: series.seriesId } })
      onDone(fill(copy.scheduleDeleted, { name: student.name }))
    } catch (e) { setError(message(e, "스케줄을 삭제하지 못했어요.")) } finally { setSaving(false) }
  }
  return (
    <main className="schedule-page">
      <PageHead title={series ? fill(copy.scheduleEditTitle, { name: student.name }) : copy.scheduleFormTitle} onBack={onBack}>
        <div className="page-head-actions">
          {series && <span className="page-head-hint"><Icon name="alert" size={16} />{copy.scheduleEditHint}</span>}
          <button type="button" className="all-schedule-button" onClick={() => setAllScheduleOpen(true)}>
            <Icon name="calendar" size={18} />
            {copy.scheduleAllButton}
          </button>
        </div>
      </PageHead>
      {allScheduleOpen && (
        <AllScheduleModal anchorDate={plan.date} lessons={lessons} planned={plannedSlots} onClose={() => setAllScheduleOpen(false)} />
      )}
      {removing && series && <Confirm title={copy.scheduleDeleteTitle} copy={fill(copy.scheduleDeleteCopy, { count: series.count })}
        cancel={() => setRemoving(false)} confirm={() => void remove()} confirmText={copy.scheduleDelete} />}
      <form className="schedule-grid" onSubmit={event => { event.preventDefault(); void submit() }}>
        <div className="schedule-column">
          <section className="plan-card plan-member" aria-label={student.name}>
            <div className="plan-member-info">
              <b>{student.name}</b>
              {hasSubjects && (
                <dl className="plan-member-subjects">
                  {subjectGroups.paper.length > 0 && (
                    <div className="plan-member-subject-row">
                      <dt className="plan-member-subject-kind is-paper">{copy.subjectKindPaper} :</dt>
                      <dd className="plan-member-subject-names">{subjectGroups.paper.join(", ")}</dd>
                    </div>
                  )}
                  {subjectGroups.digital.length > 0 && (
                    <div className="plan-member-subject-row">
                      <dt className="plan-member-subject-kind is-digital">{copy.subjectKindDigital} :</dt>
                      <dd className="plan-member-subject-names">{subjectGroups.digital.join(", ")}</dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
            {!series && <button type="button" className="quiet-button" onClick={onBack}>{copy.scheduleChangeMember}</button>}
          </section>
          <section className="plan-card" aria-label={copy.scheduleSettings}>
            <h2>{copy.scheduleSettings}</h2>
            <div className="schedule-fields">
              <div><span className="field-label">{copy.scheduleStartDate}</span>
                <PickerField type="date" label={copy.scheduleStartDate} icon="calendar" value={plan.date} text={dateLabel(plan.date)} onChange={date => update({ date })} /></div>
              <div><span className="field-label">{copy.scheduleStartTime}<em>{fill(copy.scheduleMinutes, { minutes: LESSON_MINUTES })} · {fill(copy.scheduleEndsAt, { time: endTimeOf(plan.time) })}</em></span>
                <PickerField type="time" label={copy.scheduleStartTime} icon="clock" value={plan.time} text={plan.time} invalid={conflicts.length > 0 || problem === "past"} onChange={time => update({ time })} /></div>
            </div>
            {conflicts.length > 0 && !plan.repeat && (
              <div className="conflict-note" role="alert">
                <p><Icon name="alert" size={18} />{fill(copy.scheduleConflictOnce, { date: dateLabel(plan.date), time: plan.time, name: conflicts[0].lesson.people })}</p>
                <FreeTimes label={copy.scheduleFreeTimes} times={free} onPick={time => update({ time })} />
              </div>
            )}
            {conflicts.length > 0 && plan.repeat && (
              <div className="conflict-box" role="alert">
                <p><Icon name="alert" size={18} /><b>{fill(copy.scheduleConflictMany, { count: conflicts.length })}</b></p>
                <small>{conflicts.slice(0, 4).map(item => `${compactDate(item.slot.date)} ${plan.time} ${item.lesson.people}`).join(" · ")}{conflicts.length > 4 ? ` 외 ${conflicts.length - 4}회` : ""} — {copy.scheduleConflictRule}</small>
                <FreeTimes label={copy.scheduleFreeTimes} times={free} onPick={time => update({ time })} />
                {!allConflict && <label className="check-row"><input type="checkbox" checked={skip} onChange={event => setSkip(event.target.checked)} />{fill(copy.scheduleSkipConflicts, { count: conflicts.length })}</label>}
              </div>
            )}
            <div className={`repeat-row${plan.repeat ? " is-on" : ""}`}>
              <div><b><Icon name="redo" size={18} />{copy.scheduleRepeat}</b><small>{plan.repeat ? copy.scheduleRepeatOn : copy.scheduleRepeatOff}</small></div>
              <button type="button" role="switch" aria-checked={plan.repeat} aria-label={copy.scheduleRepeat} className={`toggle${plan.repeat ? " is-on" : ""}`} disabled={!!series} onClick={() => update({ repeat: !plan.repeat })}><i /></button>
            </div>
            {plan.repeat && <>
              <span className="field-label">{copy.scheduleWeekdays}<em>{copy.scheduleWeekdaysHint}</em></span>
              <div className="weekday-row" role="group" aria-label={copy.scheduleWeekdays}>
                {REPEAT_WEEKDAYS.map(item => {
                  const on = plan.weekdays.includes(item.day)
                  return <button type="button" key={item.day} aria-pressed={on} className={`${on ? "is-on" : ""}${item.day > 5 ? " is-weekend" : ""}`}
                    onClick={() => update({ weekdays: on ? plan.weekdays.filter(day => day !== item.day) : [...plan.weekdays, item.day] })}>{item.label}</button>
                })}
              </div>
              <span className="field-label">{copy.schedulePeriod}</span>
              <div className="period-options" role="radiogroup" aria-label={copy.schedulePeriod}>
                <div className={`period-option${plan.until ? "" : " is-on"}`} role="radio" aria-label={`${plan.weeks}${copy.schedulePeriodWeeks}`} aria-checked={!plan.until} tabIndex={0} onClick={() => update({ until: undefined })} onKeyDown={event => { if (event.key === " " || event.key === "Enter") update({ until: undefined }) }}>
                  <span className="radio-dot" />
                  <span className="week-stepper" onClick={event => event.stopPropagation()}>
                    <button type="button" aria-label={copy.scheduleWeeksLess} disabled={plan.weeks <= 1} onClick={() => update({ weeks: plan.weeks - 1, until: undefined })}>−</button>
                    <output aria-live="polite">{plan.weeks}</output>
                    <button type="button" aria-label={copy.scheduleWeeksMore} disabled={plan.weeks >= 12} onClick={() => update({ weeks: plan.weeks + 1, until: undefined })}>+</button>
                  </span>
                  <b>{copy.schedulePeriodWeeks}</b>
                  {!plan.until && <small>~ {compactDate(until)}</small>}
                </div>
                <div className={`period-option${plan.until ? " is-on" : ""}`} role="radio" aria-label={copy.schedulePeriodUntil} aria-checked={Boolean(plan.until)} tabIndex={0} onClick={() => { if (!plan.until) update({ until }) }} onKeyDown={event => { if ((event.key === " " || event.key === "Enter") && !plan.until) update({ until }) }}>
                  <span className="radio-dot" />
                  <b>{copy.schedulePeriodUntil}</b>
                  {plan.until && <PickerField type="date" label={copy.schedulePeriodUntil} icon="calendar" value={plan.until} min={plan.date} text={dateLabel(plan.until)} invalid={problem === "until"} onChange={value => update({ until: value })} />}
                </div>
              </div>
            </>}
          </section>
        </div>
        <section className="plan-card plan-summary" aria-label={copy.scheduleSummary}>
          <div className="summary-box">
            <h2>{copy.scheduleSummary}</h2>
            {plan.repeat ? <>
              <p><span>{copy.scheduleSummaryPeriod}</span><b>{compactDate(plan.date)} ~ {compactDate(until)}{plan.until ? "" : ` · ${plan.weeks}주`}</b></p>
              <p><span>{copy.scheduleSummaryWeekdays}</span><b>{weekdayNames ? `${fill(copy.scheduleSummaryEvery, { days: weekdayNames })} · ${timeRange}` : "—"}</b></p>
              <p className="is-count"><span>{copy.scheduleSummaryCount}</span><b>{fill(copy.scheduleSummaryCountValue, { count })}</b></p>
              <p><span>{copy.scheduleSummaryRange}</span><b>{kept.length ? `${compactDate(kept[0])} ~ ${compactDate(kept[kept.length - 1])}` : "—"}</b></p>
            </> : <>
              <p><span>{copy.scheduleSummaryDate}</span><b>{dateLabel(plan.date)}</b></p>
              <p><span>{copy.scheduleSummaryTime}</span><b className={conflicts.length ? "is-struck" : ""}>{timeRange}</b></p>
              <p><span>{copy.scheduleSummaryRepeat}</span><b>{copy.scheduleSummaryOnce}</b></p>
            </>}
          </div>
          <PlanCalendar plan={plan} dates={dates} conflicts={new Set(conflicts.map(item => item.slot.date))} month={month} onMonth={setMonth} onPick={date => update({ date })} />
          {error && <p className="service-error" role="alert">{error}</p>}
          {series && <button type="button" className="schedule-delete" disabled={saving} onClick={() => setRemoving(true)}>{copy.scheduleDelete}</button>}
          <button type="submit" className="submit-button" disabled={blocked || saving}>{submitLabel}</button>
        </section>
      </form>
    </main>
  )
}

export function LessonChange({ lesson, lessons, onBack, onDone }: { lesson: Lesson; lessons: Lesson[]; onBack: () => void; onDone: (notice: string) => void }) {
  const [date, setDate] = useState(lesson.dateISO)
  const [time, setTime] = useState(lesson.startTime)
  const [scope, setScope] = useState<"ONE" | "FOLLOWING">("ONE")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [cancelOpen, setCancelOpen] = useState(false)
  const [allScheduleOpen, setAllScheduleOpen] = useState(false)
  const length = lesson.endsAt ? Date.parse(lesson.endsAt) - Date.parse(lesson.startsAt) : null
  const start = instantOf(date, time)
  const delta = start - Date.parse(lesson.startsAt)
  const following = useMemo(() => lesson.seriesId
    ? lessons.filter(item => item.seriesId === lesson.seriesId && item.status === "SCHEDULED" && item.startsAt >= lesson.startsAt).sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    : [], [lesson, lessons])
  const sameDate = date === lesson.dateISO
  const moving = scope === "FOLLOWING" && sameDate ? following : [lesson]
  const ignore = moving.map(item => item.id)
  const span = length ?? LESSON_MINUTES * 60_000
  const conflict = moving.map(item => { const from = Date.parse(item.startsAt) + delta; return { item, hit: conflictOf({ date: item.dateISO, start: from, end: from + span }, lessons, ignore) } }).find(entry => entry.hit)
  const changed = delta !== 0
  const free = freeTimes([date], time, lessons, { ignoreIds: ignore })
  const range = (from: string) => length === null ? from : `${from} ~ ${endTimeOf(from)}`
  const idle = !changed, blocked = idle || Boolean(conflict)
  const label = saving ? copy.changeSubmitting : idle ? copy.changeSubmitIdle : conflict ? copy.changeSubmitConflict : copy.changeSubmit
  const otherLessons = useMemo(() => lessons.filter(item => !ignore.includes(item.id)), [lessons, ignore])
  const plannedSlots = useMemo<PlannedScheduleSlot[]>(() => {
    const startMinutes = minutesOfTime(time)
    const duration = length === null ? LESSON_MINUTES : Math.max(1, Math.round(length / 60_000))
    return moving.map(item => ({ dateISO: koreaDate(Date.parse(item.startsAt) + delta), time, startMinutes, endMinutes: startMinutes + duration }))
  }, [moving, delta, time, length])
  const choose = (next: { date?: string; time?: string }) => { if (next.date) { setDate(next.date); if (next.date !== lesson.dateISO) setScope("ONE") } if (next.time) setTime(next.time); setError("") }
  const save = async () => {
    if (blocked || saving) return
    setSaving(true); setError("")
    try {
      const result = await call("rescheduleLesson", { params: { id: lesson.id }, body: { startsAt: new Date(start).toISOString(), scope: moving.length > 1 ? "FOLLOWING" : "ONE" } })
      onDone(fill(result.lessons.length > 1 ? copy.changeSavedMany : copy.changeSaved, { name: lesson.people, count: result.lessons.length }))
    } catch (e) { setError(message(e, "수업을 변경하지 못했어요.")) } finally { setSaving(false) }
  }
  return (
    <main className="schedule-page">
      <PageHead title={copy.changeTitle} onBack={onBack}>
        <Chip>{lesson.people} · {dateLabel(lesson.dateISO)} {lesson.startTime}</Chip>
        <div className="page-head-actions">
          <button type="button" className="all-schedule-button" onClick={() => setAllScheduleOpen(true)}>
            <Icon name="calendar" size={18} />
            {copy.scheduleAllButton}
          </button>
        </div>
      </PageHead>
      {allScheduleOpen && (
        <AllScheduleModal anchorDate={date} lessons={otherLessons} planned={plannedSlots} editing onClose={() => setAllScheduleOpen(false)} />
      )}
      <form className="schedule-grid" onSubmit={event => { event.preventDefault(); void save() }}>
        <div className="schedule-column">
          <section className="plan-card" aria-label={copy.changeWhen}>
            <h2><span className="step-number">1</span>{copy.changeWhen}</h2>
            <span className="field-label">{copy.changeDate}{sameDate && <em>{copy.changeSameDate}</em>}</span>
            <PickerField type="date" label={copy.changeDate} icon="calendar" value={date} text={dateLabel(date)} onChange={value => choose({ date: value })} />
            <span className="field-label">{copy.changeTime}{length !== null && <em>{fill(copy.scheduleMinutes, { minutes: Math.round(length / 60_000) })}</em>}</span>
            <PickerField type="time" label={copy.changeTime} icon="clock" value={time} text={range(time)} invalid={Boolean(conflict)} onChange={value => choose({ time: value })} />
            {conflict && <p className="conflict-note" role="alert"><Icon name="alert" size={18} />{fill(copy.changeConflict, { date: dateLabel(koreaDate(Date.parse(conflict.item.startsAt) + delta)), time, name: conflict.hit!.people })}</p>}
            <FreeTimes label={copy.changeFreeTimes} times={free} onPick={value => choose({ time: value })} />
          </section>
          {following.length > 1 && (
            <section className="plan-card" aria-label={copy.changeScope}>
              <h2><span className="step-number">2</span>{copy.changeScope}</h2>
              <div className="scope-options" role="radiogroup" aria-label={copy.changeScope}>
                <button type="button" role="radio" aria-checked={scope === "ONE"} className={scope === "ONE" ? "is-on" : ""} onClick={() => setScope("ONE")}>
                  <span className="radio-dot" /><span><b>{copy.changeScopeOne}</b><small>{fill(copy.changeScopeOneHint, { date: dateLabel(lesson.dateISO) })}</small></span>
                </button>
                <button type="button" role="radio" aria-checked={scope === "FOLLOWING"} className={scope === "FOLLOWING" ? "is-on" : ""} disabled={!sameDate} onClick={() => setScope("FOLLOWING")}>
                  <span className="radio-dot" /><span><b>{copy.changeScopeFollowing}</b><small>{sameDate ? fill(copy.changeScopeFollowingHint, { count: following.length }) : copy.changeScopeFollowingDate}</small></span>
                </button>
              </div>
            </section>
          )}
        </div>
        <section className="plan-card plan-summary" aria-label={copy.changePreview}>
          <div className="summary-box">
            <h2>{copy.changePreview}</h2>
            <div className="change-compare">
              <div><span>{copy.changeBefore}</span><b>{dateLabel(lesson.dateISO)}</b><b>{range(lesson.startTime)}</b></div>
              <i aria-hidden="true">→</i>
              <div className={changed ? "is-on" : ""}><span>{copy.changeAfter}</span><b>{dateLabel(date)}</b><b>{range(time)}</b></div>
            </div>
          </div>
          <span className="summary-spacer" />
          {error && <p className="service-error" role="alert">{error}</p>}
          <button type="submit" className="submit-button" disabled={blocked || saving}>{label}</button>
          <button type="button" className="danger-link" onClick={() => setCancelOpen(true)}>{copy.changeCancel}</button>
        </section>
      </form>
      {cancelOpen && (
        <Confirm title={copy.changeCancelTitle} copy={copy.changeCancelBody} confirmText={copy.changeCancelConfirm} cancel={() => setCancelOpen(false)}
          confirm={async () => {
            if (saving) return
            setSaving(true); setError("")
            try { await call("cancelLesson", { params: { id: lesson.id } }); onDone(fill(copy.changeCancelled, { name: lesson.people })) }
            catch (e) { setError(message(e, "취소하지 못했어요.")); setCancelOpen(false) } finally { setSaving(false) }
          }} />
      )}
    </main>
  )
}

