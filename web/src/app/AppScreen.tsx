import { lazy, useRef, useState, type ReactElement } from "react"
import type { Location, NavigateFunction } from "react-router-dom"
import { designContent } from "../generated/design-content"
import type { HomeworkStudent, TrialLessonLink } from "../generated/contracts"
import { call, displayLesson, type ApiLesson, type JoinResult, type User } from "../lib/api"
import type { Screen } from "../models"
import { exceptionType, type Route } from "../routes"
import { ClassNotes } from "../screens/ClassNotes"
import { Home, type HomeView } from "../screens/Home"
import type { JoinDevices } from "../screens/Join"
import { Detail } from "../screens/Lessons"
import { LessonChange, ScheduleForm, ScheduleMembers } from "../screens/Schedule"
import { TrialLessonForm, TrialShareModal } from "../screens/Trial"
import { MemberDetail, MemberList, RecordDetail, TeacherRecords } from "../screens/Records"
import { memberSchedules } from "../lib/lessonRecords"
import { useFeature } from "../lib/useFeature"
import { FEATURE_IDS } from "../generated/feature-policy"
import { Status } from "./Status"

const Prejoin = lazy(() => import("../screens/Join").then((m) => ({ default: m.Prejoin })))
const Waiting = lazy(() => import("../screens/Join").then((m) => ({ default: m.Waiting })))
const Meeting = lazy(() => import("../screens/Meeting").then((m) => ({ default: m.Meeting })))
const Ended = lazy(() => import("../screens/End").then((m) => ({ default: m.Ended })))
const Exception = lazy(() => import("../screens/End").then((m) => ({ default: m.Exception })))

export type AppScreenProps = {
  route: Route
  user: User
  location: Location
  navigate: NavigateFunction
  setScreen: (next: Screen) => void
  rememberScroll: () => void
  onLogout: () => void
  features: { notes: boolean; homework: boolean; attendance: boolean; prejoin: boolean; schedule: boolean; trial: boolean }
  directory: { lessons: ApiLesson[]; students: User[]; loading: boolean; error: string; refresh: () => Promise<void> | void }
  detail: { selected: ApiLesson | null; setSelected: (lesson: ApiLesson) => void; detailLoading: boolean; detailError: unknown }
  onHomeworkStudents: (rows: readonly Pick<HomeworkStudent, "pending">[]) => void
  onHomeworkChanged: () => Promise<void> | void
  homeView: HomeView
  setHomeView: (view: HomeView) => void
  devices: JoinDevices
  startJoin: (lesson: ApiLesson, devices: JoinDevices) => Promise<void>
  /** classroom.subject-switch: admits this user to the lesson that continues the current one. */
  followLesson: (nextLessonId: string, media: { mic: boolean; cam: boolean }) => Promise<void>
  admission?: JoinResult
  setAdmission: (result: JoinResult | undefined) => void
  waitingError: string
}

/** A meeting keeps its key (and its LiveKit room) while a subject change moves it to the next lesson. */
export function meetingKey(location: Location, lessonId: string | undefined) {
  return (location.state as { meetingKey?: string } | null)?.meetingKey ?? lessonId ?? ""
}

/** Chooses the screen component for the current route. Navigation rules live in ../routes.ts. */
export function AppScreen(props: AppScreenProps) {
  const { route, user, location, navigate, setScreen, rememberScroll, features, directory, detail } = props
  const { screen, lessonId } = route
  const { lessons, students, loading, error, refresh } = directory
  const selected = detail.selected && detail.selected.id === lessonId ? displayLesson(detail.selected) : null
  // classroom.subject-switch: the router commits the move to the next lesson as a transition, so for one render the
  // selected lesson and the address disagree. Keep the same meeting (and its LiveKit room) mounted through that gap.
  const shownMeeting = useRef<{ key: string; lesson: ReturnType<typeof displayLesson> } | null>(null)
  const currentMeetingKey = screen === "meeting" ? meetingKey(location, lessonId) : null
  if (selected && currentMeetingKey) shownMeeting.current = { key: currentMeetingKey, lesson: selected }
  const lesson = selected ?? (currentMeetingKey && shownMeeting.current?.key === currentMeetingKey ? shownMeeting.current.lesson : null)
  const lessonRole = lesson?.teacher.id === user.id ? "teacher" : "student"
  const scheduleEdit = useFeature(FEATURE_IDS.ClassroomScheduleEdit)
  const [trialLink, setTrialLink] = useState<TrialLessonLink | null>(null)
  const openTrialShare = async (target: ApiLesson) => {
    try {
      setTrialLink(await call("getTrialLessonLink", { params: { id: target.id } }))
    } catch { /* ignore when link is unavailable */ }
  }
  const shareModal = trialLink ? (
    <TrialShareModal link={trialLink} onRotated={setTrialLink} onClose={() => setTrialLink(null)} />
  ) : null
  const directoryGate = (ready: () => ReactElement) => loading ? <Status /> : error ? <Status error={error} retry={() => void refresh()} /> : ready()
  /** classroom.schedule: back to the schedule with a short notice of what was saved. */
  const scheduleDone = (notice: string) => { void refresh(); navigate("/", { state: { notice } }) }
  if (route.page !== "screen") return <Status />
  if (screen === "exception")
    return <Exception setScreen={setScreen} guest={Boolean(user.guest)} type={route.exception} message={(location.state as { message?: string } | null)?.message} onLogout={props.onLogout} />
  if (user.guest && !lessonId)
    return <Exception setScreen={setScreen} guest type="ended" message={designContent.trialEndedCopy} />
  if (screen === "home")
    return directoryGate(() => (
      <>
        <Home
          role={user.role}
          user={user}
          onNotes={features.notes && user.role === "student" ? tab => { rememberScroll(); navigate(`/class-notes?tab=${tab}`) } : undefined}
          lessons={lessons.map(displayLesson)}
          view={props.homeView}
          onViewChange={props.setHomeView}
          setScreen={setScreen}
          onOpen={(item) => { rememberScroll(); navigate(`/lessons/${item.id}`) }}
          onJoin={(item) => { if (item) { rememberScroll(); navigate(`/lessons/${item.id}/prejoin`, { state: { from: "/" } }) } }}
          onEdit={(item) => { rememberScroll(); navigate(`/lessons/${item.id}/edit`) }}
          onShareTrial={features.trial && user.role === "teacher" ? (item) => void openTrialShare(item) : undefined}
          members={user.role === "teacher" ? students.length : undefined}
          onMembers={features.attendance ? () => setScreen("students") : undefined}
        />
        {shareModal}
      </>
    ))
  if (screen === "class-notes")
    return features.notes ? <ClassNotes key={user.id} role={user.role} userId={user.id} lessons={lessons} lessonsLoading={loading} lessonsError={error} onRefreshLessons={refresh} onHomeworkStudents={props.onHomeworkStudents} onHomeworkChanged={props.onHomeworkChanged} tab={route.notesTab} onTab={tab => navigate(`/class-notes?tab=${tab}`, { replace: true })} /> : <Status error="수업 노트를 이용할 수 없어요." />
  const openRecord = (id: string) => { rememberScroll(); navigate(`/lessons/${id}`) }
  const makeSchedule = (studentId: string) => { rememberScroll(); navigate(`/lessons/new/${studentId}`) }
  if (screen === "records")
    return directoryGate(() => user.role !== "teacher" ? <Exception type="account" setScreen={setScreen} /> : (
      <main className="page rec-page" aria-label={designContent.recordsTitle}>
        <header className="rec-members-head"><h1>{designContent.recordsTitle}</h1><span>{designContent.recordsLead}</span></header>
        <TeacherRecords lessons={lessons} user={user} onOpen={openRecord} />
      </main>
    ))
  if (screen === "students" || screen === "attendance")
    return !features.attendance ? <Status error={designContent.attendanceUnavailable} /> : directoryGate(() =>
      screen === "students" ? <MemberList key={user.id} students={students} lessons={lessons} onOpen={id => { rememberScroll(); navigate(`/students/${encodeURIComponent(id)}/attendance`) }}
        onMakeSchedule={features.schedule ? makeSchedule : undefined} />
      : <MemberDetail key={`${user.id}:${route.studentId}`} studentId={route.studentId!} tab={route.memberTab} lessons={lessons} user={user} students={students}
        onTab={tab => navigate(`/students/${encodeURIComponent(route.studentId!)}/attendance?tab=${tab}`, { replace: true })}
        onBack={() => setScreen("students")} onOpenRecord={openRecord}
        onHomeworkStudents={props.onHomeworkStudents} onHomeworkChanged={props.onHomeworkChanged}
        onEditSchedule={scheduleEdit ? schedule => { rememberScroll(); navigate(`/students/${encodeURIComponent(route.studentId!)}/schedule/${schedule.seriesId}`) } : undefined}
        onMakeSchedule={features.schedule ? () => makeSchedule(route.studentId!) : undefined} />)
  if (screen === "form" && !features.schedule) return <Status error={designContent.scheduleUnavailable} />
  if (screen === "form" && !lessonId)
    return directoryGate(() => {
      if (user.role !== "teacher") return <Exception type="account" setScreen={setScreen} />
      const member = route.studentId ? students.find(student => student.id === route.studentId) : undefined
      if (route.studentId && !member) return <Exception type="invalid" setScreen={setScreen} />
      // classroom.schedule-edit: the member's weekly schedule, edited from the next lesson on.
      if (member && route.seriesId) {
        const schedule = scheduleEdit ? memberSchedules(lessons, member.id, Date.now()).find(item => item.seriesId === route.seriesId) : undefined
        if (!schedule) return <Exception type="invalid" setScreen={setScreen} />
        const back = `/students/${encodeURIComponent(member.id)}/attendance`
        return <ScheduleForm key={schedule.seriesId} student={member} series={{ seriesId: schedule.seriesId, count: schedule.count, plan: { date: schedule.from, time: schedule.time, repeat: true, weekdays: schedule.weekdays, weeks: 4, until: schedule.until } }}
          // The schedule's own upcoming lessons are not conflicts: they are the ones being moved.
          lessons={lessons.filter(item => !(item.seriesId === schedule.seriesId && item.status === "SCHEDULED")).map(displayLesson)}
          onBack={() => navigate(back)} onDone={notice => { void refresh(); navigate(back, { state: { notice } }) }} />
      }
      if (route.trial) {
        if (!features.trial) return <Status error={designContent.scheduleUnavailable} />
        return <TrialLessonForm lessons={lessons.map(displayLesson)} onBack={() => navigate("/lessons/new")}
          onCreated={() => scheduleDone("무료체험 수업을 만들었어요")} />
      }
      return member
        ? <ScheduleForm key={member.id} student={member} lessons={lessons.map(displayLesson)} onBack={() => navigate("/lessons/new")} onDone={scheduleDone} />
        : <ScheduleMembers students={students} onBack={() => setScreen("home")}
            onTrial={features.trial ? () => { rememberScroll(); navigate("/lessons/new/trial") } : undefined}
            onPick={student => { rememberScroll(); navigate(`/lessons/new/${student.id}`) }} />
    })
  if (detail.detailLoading && !lesson) return <Status />
  if (detail.detailError)
    return <Exception type={exceptionType(detail.detailError)} setScreen={setScreen} message={detail.detailError instanceof Error ? detail.detailError.message : undefined} />
  if (!lesson) return <Status />
  switch (screen) {
    case "detail":
      // A teacher's finished or cancelled lesson opens as its record (mockup 수업 기록 · 한 수업 자세히).
      if (lessonRole === "teacher" && (lesson.status === "ENDED" || lesson.status === "CANCELLED"))
        return directoryGate(() => <main className="page rec-page"><RecordDetail lesson={lesson} lessons={lessons} user={user}
          onBack={() => navigate(-1)} onMember={features.attendance ? id => navigate(`/students/${encodeURIComponent(id)}/attendance?tab=records`) : undefined} /></main>)
      return (
        <>
          <Detail
            lesson={lesson}
            role={lessonRole}
            notesEnabled={features.notes}
            setScreen={setScreen}
            onEdit={() => navigate(`/lessons/${lesson.id}/edit`)}
            onShareTrial={features.trial && lessonRole === "teacher" && lesson.trial ? () => void openTrialShare(lesson) : undefined}
            onCancel={async () => {
              await call("cancelLesson", { params: { id: lesson.id } })
              await refresh()
            }}
          />
          {shareModal}
        </>
      )
    case "form":
      return directoryGate(() => lesson.teacher.id === user.id && lesson.status === "SCHEDULED"
        ? <LessonChange key={lesson.id} lesson={lesson} lessons={lessons.map(displayLesson)} onBack={() => setScreen("home")} onDone={scheduleDone} />
        : <Exception type="account" message={designContent.changeUnavailable} setScreen={setScreen} />)
    case "prejoin":
      return lesson.status === "CANCELLED" || lesson.status === "ENDED"
        ? <Exception type={lesson.status === "CANCELLED" ? "cancelled" : "ended"} setScreen={setScreen} />
        : (
          <Prejoin
            lesson={lesson}
            user={user}
            role={lessonRole}
            setScreen={setScreen}
            onJoin={(value) => props.startJoin(lesson, value)}
            enhanced={features.prejoin}
            onUnavailable={(error) => {
              // An expired session is handled once by the app-wide 401 handler.
              if (error.status !== 401) navigate(`/error/${exceptionType(error)}?lesson=${lesson.id}`, { replace: true, state: { message: error.message } })
            }}
          />
        )
    case "waiting":
      return <Waiting lesson={lesson} user={user} setScreen={setScreen} error={props.waitingError} enhanced={features.prejoin} />
    case "meeting":
      return (
        <Meeting
          key={meetingKey(location, lesson.id)}
          lesson={lesson}
          user={user}
          initialDevices={props.devices}
          admission={props.admission?.lesson.id === lesson.id && !props.admission.waiting ? props.admission : undefined}
          switched={(location.state as { switched?: boolean } | null)?.switched === true}
          onContinued={next => {
            // Same room and admission: keep this Meeting mounted and only move the address to the new lesson.
            sessionStorage.setItem(`think-meet.left.${lesson.id}`, new Date().toISOString())
            detail.setSelected(next)
            navigate(`/lessons/${next.id}/meeting`, { replace: true, state: { meetingKey: meetingKey(location, lesson.id) } })
          }}
          onFollow={(nextLessonId, media) => {
            sessionStorage.setItem(`think-meet.left.${lesson.id}`, new Date().toISOString())
            props.setAdmission(undefined)
            void props.followLesson(nextLessonId, media)
          }}
          onWaiting={() => {
            props.setAdmission(undefined)
            navigate(`/lessons/${lesson.id}/waiting`, { replace: true, state: { waitConfirmed: true } })
          }}
          onEnded={(reason?: string) => {
            sessionStorage.setItem(`think-meet.left.${lesson.id}`, new Date().toISOString())
            props.setAdmission(undefined)
            void refresh()
            const type = exceptionType(reason)
            if (reason && reason !== "left" && type !== "ended") navigate(`/error/${type}?lesson=${lesson.id}`, { replace: true })
            else navigate(`/lessons/${lesson.id}/ended`, { replace: true })
          }}
        />
      )
    case "observe":
      // meeting.observer: only admin and parent accounts watch lessons (ObserverApp in App.tsx).
      return <Exception type="account" setScreen={setScreen} />
    default:
      return <Ended lesson={lesson} lessons={lessons.map(displayLesson)} user={user} role={lessonRole} setScreen={setScreen} // Teachers open this lesson's record; students open their saved screens.
        onRecords={() => navigate(lessonRole === "teacher" ? `/lessons/${lesson.id}` : "/class-notes?tab=records")} />
  }
}
