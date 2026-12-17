import { ClassNotesHome, type NotesTab } from "./ClassNotes"
import { designContent as copy } from "../generated/design-content"
import { useEffect, useState } from "react"
import { displayLesson, type User } from "../lib/api"
import type { Role, Screen } from "../models"
import { Chip, Icon, Segmented } from "../components/ui"
import { addDays, callName, clockLabel, dateLabel, koreaDate, lessonsOn, minutesUntil, monthGrid, studentFocus, weekDates, weekdayLabel } from "../lib/schedule"

export type Lesson = ReturnType<typeof displayLesson>

export type HomeView = {
  tab: "today" | "week" | "month"
  /** Months away from the current month in the monthly view. */
  month: number
}

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""))
const oneToOne = (lesson: Lesson) => lesson.accessMode !== "OPEN" && lesson.students.length === 1
/** The clock drives "n분 후 시작" and the move from today to tomorrow, so re-render once a minute. */
function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(timer) }, [])
  return now
}

export function Home(props: {
  role: Role
  lessons: Lesson[]
  user: User
  /** Students registered to this teacher; shown as the schedule coverage on the teacher home. */
  members?: number
  onMembers?: () => void
  onNotes?: (tab: NotesTab) => void
  setScreen: (screen: Screen) => void
  onOpen: (lesson: Lesson) => void
  onEdit: (lesson: Lesson) => void
  onJoin: (lesson?: Lesson) => void
  onShareTrial?: (lesson: Lesson) => void
  view?: HomeView
  onViewChange?: (view: HomeView) => void
}) {
  return props.role === "teacher" ? <TeacherHome {...props} /> : <StudentHome {...props} />
}

function StudentHome({ lessons, user, onNotes, onJoin }: Parameters<typeof Home>[0]) {
  const now = useNow()
  const focus = studentFocus(lessons, now)
  const greeting = { live: copy.homeGreetingLive, today: copy.homeGreetingToday, done: copy.homeGreetingDone, next: copy.homeGreetingNone, empty: copy.homeGreetingEmpty }[focus.kind]
  return (
    <main className="student-home">
      <h1 className="home-greeting">{fill(greeting, { name: callName(user.name) })}</h1>
      <div className="student-home-grid">
        <LessonHero focus={focus} now={now} onJoin={onJoin} onRecords={onNotes ? () => onNotes("records") : undefined} />
        {onNotes && <ClassNotesHome refreshKey={lessons.map(item => `${item.id}:${item.state}:${item.date}`).join("|")} onOpen={onNotes} />}
      </div>
    </main>
  )
}

/** The student's lesson card: filled while a lesson is on or due today, outlined otherwise. */
function LessonHero({ focus, now, onJoin, onRecords }: { focus: ReturnType<typeof studentFocus<Lesson>>; now: number; onJoin: (lesson?: Lesson) => void; onRecords?: () => void }) {
  if (focus.kind === "empty") return (
    <section className="lesson-hero is-off is-empty" aria-label={copy.heroSchedule}>
      <div className="hero-chips"><Chip>{copy.heroSchedule}</Chip></div>
      <p className="hero-time">{copy.heroEmptyTitle}</p>
      <p className="hero-subject">{copy.heroEmptyBody}</p>
      <span className="hero-cta is-disabled">{copy.heroEmptyAction}</span>
    </section>
  )
  const { lesson, kind } = focus
  const active = kind === "live" || kind === "today"
  const today = koreaDate(now)
  const minutes = minutesUntil(lesson, now)
  const badge = kind === "live" ? copy.heroLive
    : kind === "today" ? (minutes > 0 && minutes <= 60 ? fill(copy.heroStartsIn, { minutes }) : minutes <= 0 ? copy.heroStartsSoon : "")
    : kind === "next" ? (lesson.dateISO === addDays(today, 1) ? `${copy.heroTomorrow} (${weekdayLabel(lesson.dateISO)})` : dateLabel(lesson.dateISO))
    : ""
  const time = kind === "done" && lesson.endTime ? `${clockLabel(lesson.startTime)} – ${clockLabel(lesson.endTime).replace(/^(오전|오후) /, "")}` : clockLabel(lesson.startTime)
  const following = focus.kind === "done" ? focus.following : undefined
  const lead = kind === "live" && lesson.dateISO !== today ? dateLabel(lesson.dateISO) : active || kind === "done" ? copy.heroToday : copy.heroNext
  return (
    <section className={`lesson-hero ${active ? "is-on" : "is-off"}${kind === "done" ? " is-done" : ""}`} aria-label={lead} aria-live="polite">
      <div className="hero-chips">
        <Chip tone={active ? "onBrand" : "brand"}>{lead}</Chip>
        {oneToOne(lesson) && <Chip tone={active ? "onBrand" : "brand"}>{copy.heroOneToOne}</Chip>}
        {kind === "done" ? <Chip tone="success"><Icon name="check" size={14} />{copy.heroDone}</Chip>
          : badge && <span className="hero-chip-end"><Chip tone={active ? "accent" : "neutral"}>{badge}</Chip></span>}
      </div>
      <p className="hero-time">{time}</p>
      <p className="hero-subject">{kind === "done" ? [lesson.duration, lesson.subject?.name].filter(Boolean).join(" · ") : oneToOne(lesson) ? copy.heroLessonOneToOne : copy.heroLesson}</p>
      <p className="hero-teacher"><span className="hero-teacher-icon"><Icon name="user" size={24} /></span>{fill(copy.heroTeacher, { name: lesson.teacher.name })}</p>
      {following && <p className="hero-following"><Icon name="calendar" size={16} />{copy.heroNext} · {dateLabel(following.dateISO)} {clockLabel(following.startTime)}</p>}
      {active ? <button className="hero-cta" onClick={() => onJoin(lesson)}>{copy.heroEnter}<Icon name="chevron" size={26} /></button>
        : kind === "done" ? onRecords && <button className="hero-cta is-filled" onClick={onRecords}>{copy.heroRecords}<Icon name="chevron" size={24} /></button>
        : <span className="hero-cta is-disabled">{copy.heroEnterLater}</span>}
    </section>
  )
}

const viewOptions = [{ value: "today", label: copy.viewToday }, { value: "week", label: copy.viewWeek }, { value: "month", label: copy.viewMonth }] as const

function TeacherHome({ lessons, user, members, onMembers, setScreen, onOpen, onEdit, onJoin, onShareTrial, view, onViewChange }: Parameters<typeof Home>[0]) {
  const now = useNow()
  const [localView, setLocalView] = useState<HomeView>({ tab: "today", month: 0 })
  const [dayModal, setDayModal] = useState<string | null>(null)
  const current = view ?? localView
  const update = (changes: Partial<HomeView>) => { const next = { ...current, ...changes }; setLocalView(next); onViewChange?.(next) }
  const openBoardLesson = (lesson: Lesson) => { if (lesson.status === "LIVE") onJoin(lesson); else onOpen(lesson) }
  const today = koreaDate(now)
  const todays = lessonsOn(lessons, today)
  const done = todays.filter(lesson => lesson.status === "ENDED").length
  const scheduled = new Set(lessons.filter(lesson => lesson.status === "SCHEDULED" || lesson.status === "LIVE").flatMap(lesson => lesson.students.filter(student => !student.guest).map(student => student.id))).size
  const summary = !todays.length ? copy.teacherTodayNone : done ? fill(copy.teacherTodayDone, { count: todays.length, done }) : fill(copy.teacherTodayCount, { count: todays.length })
  const week = weekDates(today)
  const grid = monthGrid(today, current.month)
  const hasSchedule = lessons.some(lesson => lesson.status !== "CANCELLED")
  const title = current.tab === "today" ? copy.scheduleToday : current.tab === "week" ? copy.scheduleWeek : copy.scheduleMonth
  const range = current.tab === "today" ? fill(copy.scheduleCount, { count: todays.length })
    : current.tab === "week" ? `${Number(week[0].slice(5, 7))}월 ${Number(week[0].slice(8))}일 – ${Number(week[6].slice(8))}일`
    : `${grid.year}년 ${grid.month}월`
  return (
    <main className="teacher-home">
      <header className="teacher-home-head">
        <div>
          <h1>{fill(copy.teacherGreeting, { name: user.name })}</h1>
          <p>{dateLabel(today)} · {summary}</p>
        </div>
        {members !== undefined && (
          <button className="coverage-pill" onClick={onMembers} disabled={!onMembers}>화상 스케줄 등록 <em>{scheduled}명</em> / 담당 회원 {members}명 ›</button>
        )}
      </header>
      <section className="schedule-card" aria-label={title}>
        <div className="schedule-card-head">
          <h2>{title}<Chip>{range}</Chip></h2>
          {current.tab === "month" && (
            <span className="month-pager">
              <button aria-label={copy.monthPrev} onClick={() => update({ month: current.month - 1 })}><Icon name="back" size={18} /></button>
              <button aria-label={copy.monthNext} onClick={() => update({ month: current.month + 1 })}><Icon name="chevron" size={18} /></button>
            </span>
          )}
          <Segmented label={copy.scheduleTitle} value={current.tab} options={viewOptions} onChange={tab => update({ tab, month: 0 })} />
        </div>
        {!hasSchedule ? (
          <div className="schedule-empty">
            <span className="schedule-empty-icon"><Icon name="calendar" size={44} /></span>
            <b>{copy.scheduleEmptyTitle}</b>
            <p>{copy.scheduleEmptyBody}</p>
            <button className="schedule-empty-action" onClick={() => setScreen("form")}><Icon name="plus" size={22} />{copy.navCreate}</button>
          </div>
        ) : current.tab === "today" ? (
          <TodayList lessons={todays} userId={user.id} onOpen={onOpen} onEdit={onEdit} onJoin={onJoin} onShareTrial={onShareTrial} />
        ) : current.tab === "week" ? (
          <div className="week-board">
            {week.map(date => {
              const items = lessonsOn(lessons, date)
              return (
                <div className={`week-day${date === today ? " is-today" : ""}`} key={date}>
                  <b>{weekdayLabel(date)} {Number(date.slice(8))}</b>
                  {items.map(lesson => <button type="button" className="week-lesson" key={lesson.id} onClick={() => openBoardLesson(lesson)}><strong>{lesson.startTime}</strong><span>{lesson.people}{lesson.trial ? ` · ${copy.trialBadge}` : ""}</span></button>)}
                  {!items.length && <small>{copy.weekNoLesson}</small>}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="month-board" role="grid" aria-label={`${grid.year}년 ${grid.month}월`}>
            <div className="month-weekdays" role="row">{["월", "화", "수", "목", "금", "토", "일"].map(day => <span key={day} role="columnheader">{day}</span>)}</div>
            {grid.weeks.map((row, index) => (
              <div className="month-week" role="row" key={index}>
                {row.map((date, column) => {
                  if (!date) return <span className="month-cell is-blank" role="gridcell" key={column} />
                  const items = lessonsOn(lessons, date)
                  return (
                    <div className={`month-cell${date === today ? " is-today" : ""}${date < today ? " is-past" : ""}${column > 4 ? " is-weekend" : ""}`} role="gridcell" key={date}>
                      <b>{Number(date.slice(8))}</b>
                      {items.slice(0, 3).map(lesson => <button type="button" className="month-lesson" key={lesson.id} onClick={() => openBoardLesson(lesson)}><em>{lesson.startTime}</em> {lesson.people}</button>)}
                      {items.length > 3 && <button type="button" className="month-more" onClick={() => setDayModal(date)}>{fill(copy.monthMore, { count: items.length - 3 })}</button>}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        )}
      </section>
      {dayModal && (
        <div className="dialog-backdrop" role="presentation" onClick={() => setDayModal(null)}>
          <div className="dialog month-day-dialog" role="dialog" aria-modal="true" aria-label={dateLabel(dayModal)} onClick={event => event.stopPropagation()}>
            <div className="month-day-dialog-head">
              <h3>{dateLabel(dayModal)}</h3>
              <button type="button" className="icon-button" aria-label="닫기" onClick={() => setDayModal(null)}><Icon name="close" size={20} /></button>
            </div>
            <TodayList lessons={lessonsOn(lessons, dayModal)} userId={user.id}
              onOpen={lesson => { setDayModal(null); onOpen(lesson) }}
              onEdit={lesson => { setDayModal(null); onEdit(lesson) }}
              onJoin={lesson => { setDayModal(null); onJoin(lesson) }}
              onShareTrial={onShareTrial ? lesson => { setDayModal(null); onShareTrial(lesson) } : undefined} />
          </div>
        </div>
      )}
    </main>
  )
}

/** Today's lessons in time order. The lesson to enter now is highlighted; finished lessons stay in place, greyed. */
function TodayList({ lessons, userId, onOpen, onEdit, onJoin, onShareTrial }: { lessons: Lesson[]; userId: string; onOpen: (lesson: Lesson) => void; onEdit: (lesson: Lesson) => void; onJoin: (lesson?: Lesson) => void; onShareTrial?: (lesson: Lesson) => void }) {
  if (!lessons.length) return (
    <div className="schedule-empty">
      <span className="schedule-empty-icon"><Icon name="calendar" size={44} /></span>
      <b>{copy.scheduleTodayNoneTitle}</b>
      <p>{copy.scheduleTodayNoneBody}</p>
    </div>
  )
  const current = lessons.find(lesson => lesson.status === "LIVE") ?? lessons.find(lesson => lesson.status === "SCHEDULED")
  return (
    <ul className="today-list">
      {lessons.map(lesson => {
        const ended = lesson.status === "ENDED"
        const live = lesson.status === "LIVE"
        return (
          <li className={`today-row${lesson === current ? " is-current" : ""}${ended ? " is-done" : ""}`} key={lesson.id}>
            <b className="today-time">{lesson.startTime}{lesson.endTime && <small>~ {lesson.endTime}</small>}</b>
            <div className="today-who">
              <div className="today-who-main">
                <b>{lesson.people}</b>
                {lesson.trial && <span className="trial-tag">{copy.trialBadge}</span>}
                {live && <Chip tone="accent">{copy.rowLive}</Chip>}
                {ended && <Chip tone="success"><Icon name="check" size={14} />{copy.rowDone}</Chip>}
              </div>
              {lesson.trial && <small className="today-who-sub">{copy.trialRowSummary}</small>}
            </div>
            {ended ? <button className="row-button is-wide" onClick={() => onOpen(lesson)}>{copy.rowCheck}</button> : <>
              {lesson.trial && lesson.teacher.id === userId && onShareTrial && (
                <button className="row-share" onClick={() => onShareTrial(lesson)} aria-label={`${lesson.people} ${copy.trialShareButton}`}>
                  {copy.trialShareButton}
                </button>
              )}
              {!live && lesson.teacher.id === userId && <button className="row-edit" onClick={() => onEdit(lesson)} aria-label={`${lesson.people} ${copy.rowChange}`}><Icon name="pen" size={18} />{copy.rowChange}</button>}
              <button className={`row-button${lesson === current ? " is-filled" : ""}`} onClick={() => onJoin(lesson)} aria-label={`${lesson.people} ${copy.rowEnter}`}>{copy.rowEnter}</button>
            </>}
          </li>
        )
      })}
    </ul>
  )
}
