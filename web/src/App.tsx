import { designContent } from "./generated/design-content"
import { lazy, Suspense, useCallback, useEffect, useState } from "react"
import { NotificationBanner, NotificationScreen, useTeacherNotifications } from "./screens/Notifications"
import { BrowserRouter, useLocation, useNavigate } from "react-router-dom"
import { AppScreen, meetingKey } from "./app/AppScreen"
import { Status } from "./app/Status"
import { useAuthRedirect } from "./app/useAuthRedirect"
import { useLessonDetail } from "./app/useLessonDetail"
import { useScreenTransition } from "./app/useScreenTransition"
import { useWaitingRoom } from "./app/useWaitingRoom"
import { TopBar } from "./components/TopBar"
import { TeacherNav } from "./components/shell/Shell"
import { ScreenTransition } from "./components/ScreenTransition"
import { Login } from "./screens/Login"
import { TrialEntry } from "./screens/Trial"
import { ApkDownloads } from "./screens/ApkDownloads"
import { ApiError, call, type ApiLesson, type JoinResult } from "./lib/api"
import { AuthProvider, useAuth } from "./lib/auth"
import { attachRecordingUploads } from "./lib/recordingUploads"
import { notesFeature } from "./lib/classNotes"
import { homeworkFeature } from "./lib/homework"
import { prejoinFeature } from "./lib/prejoin"
import { usePendingHomeworkCount } from "./lib/usePendingHomework"
import { useCapabilityRefresh, useFeature } from "./lib/useFeature"
import { FEATURE_IDS } from "./generated/feature-policy"
import { useLessonDirectory } from "./lib/useLessonDirectory"
import type { Screen } from "./models"
import { exceptionType, parseRoute, screenPath } from "./routes"
import type { HomeView } from "./screens/Home"
import { initialJoinDevices, type JoinDevices } from "./screens/Join"
import { attendanceFeature } from "./screens/StudentAttendance"
import { isObserverRole } from "./lib/observer"

const ObserverApp = lazy(() => import("./screens/Observe").then(m => ({ default: m.ObserverApp })))
import "./service.css"

export default function App() {
  useCapabilityRefresh()
  return (
    <BrowserRouter>
      <AuthProvider>
        <Application />
      </AuthProvider>
    </BrowserRouter>
  )
}

/** App shell: route, session, shared lesson state and the top bar. Screens are chosen by AppScreen. */
function Application() {
  const auth = useAuth(), { user } = auth
  // Recordings finished in this browser upload for the signed-in teacher only.
  useEffect(() => { attachRecordingUploads(user?.role === "teacher" ? user.id : undefined) }, [user?.id, user?.role])
  const location = useLocation(), navigate = useNavigate()
  const route = parseRoute(location.pathname, location.search)
  const { screen, lessonId } = route
  const features = {
    notes: useFeature(notesFeature) && !user?.guest,
    homework: useFeature(homeworkFeature) && !user?.guest,
    attendance: useFeature(attendanceFeature) && user?.role === "teacher",
    prejoin: useFeature(prejoinFeature),
    schedule: useFeature(FEATURE_IDS.ClassroomSchedule),
    trial: useFeature(FEATURE_IDS.ClassroomTrialLesson),
  }
  const settingsEnabled = useFeature(FEATURE_IDS.TeacherNotifications) && user?.role === "teacher" && !user.guest
  const notifications = useTeacherNotifications(settingsEnabled ? user.id : undefined)
  const directory = useLessonDirectory(user, screen !== "meeting" && screen !== "waiting")
  const pendingHomework = usePendingHomeworkCount(user, features.notes && features.homework, screen !== "meeting" && screen !== "waiting")
  // meeting.observer: observers load lessons through their own screens, never as members.
  const detail = useLessonDetail(isObserverRole(user?.role) ? undefined : user?.id, route, location.pathname, directory.lessons, navigate)
  const [homeView, setHomeView] = useState<HomeView>({ tab: "today", month: 0 })
  const [devices, setDevices] = useState<JoinDevices>(initialJoinDevices)
  const [admission, setAdmission] = useState<JoinResult>()
  const waitConfirmed = (location.state as { waitConfirmed?: boolean } | null)?.waitConfirmed === true
  const { motion, rememberScroll, scrollTop } = useScreenTransition(screen, location.pathname)
  useAuthRedirect(auth, route, location, navigate)
  const waitingError = useWaitingRoom({ route, user, prejoinEnabled: features.prejoin, waitConfirmed, navigate, setSelected: detail.setSelected, setAdmission })
  const setScreen = useCallback((next: Screen) => {
    rememberScroll()
    const target = screenPath(next, { screen, lessonId, pathname: location.pathname })
    navigate(target.to, target.state ? { state: target.state } : undefined)
  }, [navigate, lessonId, screen, location.pathname, rememberScroll])
  const startJoin = useCallback(async (lesson: ApiLesson, values: JoinDevices) => {
    setDevices(values)
    try {
      const result = await call("joinLesson", { params: { id: lesson.id } })
      setAdmission(result)
      detail.setSelected(result.lesson)
      navigate(`/lessons/${lesson.id}/${result.waiting ? "waiting" : "meeting"}`, result.waiting ? { state: { waitConfirmed: true } } : undefined)
    } catch (e) {
      if (e instanceof ApiError && e.status !== 0 && e.status < 500) {
        navigate(`/error/${exceptionType(e)}?lesson=${lesson.id}`, { state: { message: e.message } })
        return
      }
      throw e
    }
  }, [navigate, detail.setSelected])

  const followLesson = useCallback(async (nextLessonId: string, media: { mic: boolean; cam: boolean }) => {
    setDevices(current => ({ ...current, ...media }))
    try {
      const result = await call("joinLesson", { params: { id: nextLessonId } })
      setAdmission(result)
      detail.setSelected(result.lesson)
      navigate(`/lessons/${nextLessonId}/${result.waiting ? "waiting" : "meeting"}`, { replace: true, state: result.waiting ? { waitConfirmed: true } : { switched: true } })
    } catch (e) {
      navigate(`/error/${exceptionType(e)}?lesson=${nextLessonId}`, { replace: true, state: { message: e instanceof Error ? e.message : undefined } })
    }
  }, [navigate, detail.setSelected])

  if (route.page === "downloads") return <ApkDownloads />
  if (route.page === "trial" && route.trialToken) {
    return (
      <TrialEntry
        token={route.trialToken}
        onEntered={(guestUser, enteredLesson) => {
          auth.setSessionUser(guestUser)
          detail.setSelected(enteredLesson)
          navigate(`/lessons/${enteredLesson.id}/prejoin`, { replace: true })
        }}
      />
    )
  }
  if (auth.loading) return <Status />
  if (auth.error) return <Status error={auth.error} retry={auth.retry} />
  if (!user) return <Login />
  if (route.page === "login") return <Status />
  // meeting.observer: admin and parent accounts have their own list and read-only lesson screen.
  if (isObserverRole(user.role)) return <Suspense fallback={<Status />}><ObserverApp user={user} route={route} navigate={navigate} onLogout={() => void auth.logout()} /></Suspense>
  // Teachers keep the navigation rail on every management screen; it is hidden from device check to lesson end.
  const rail = user.role === "teacher" && (screen === "settings" || screen === "home" || screen === "records" || screen === "form" || screen === "detail" || (screen === "students" && features.attendance) || (screen === "attendance" && features.attendance) || (screen === "class-notes" && features.notes))
  const railRoot = rail && (screen === "settings" || screen === "home" || screen === "records" || screen === "students" || screen === "class-notes")
  // A teacher's finished or cancelled lesson opens as its record, which has its own header.
  const teacherRecord = screen === "detail" && user.role === "teacher" && detail.selected?.id === lessonId && (detail.selected?.status === "ENDED" || detail.selected?.status === "CANCELLED")
  const openNotes = (tab: "worksheets" | "records") => { rememberScroll(); navigate(`/class-notes?tab=${tab}`) }
  return (
    <div className={`app ${screen === "meeting" ? "app-meeting" : screen === "home" ? "app-home" : ""} ${rail ? `app-rail ${railRoot ? "" : "app-rail-sub"}` : ""}`}>
      {rail && <TeacherNav settingsEnabled={settingsEnabled}
        user={user} screen={screen} notesTab={route.notesTab} notesEnabled={features.notes} attendanceEnabled={features.attendance}
        isEditing={screen === "form" && (!!lessonId || !!route.seriesId)} recordOpen={teacherRecord} pendingHomeworkCount={pendingHomework.count}
        setScreen={setScreen} onNotes={openNotes} onLogout={auth.logout}
      />}
      <div className="app-main">
      {!(screen === "attendance" && features.attendance) && !user.guest && screen !== "waiting" && screen !== "ended" && !teacherRecord && <TopBar
        user={user}
        role={user.role}
        onLogout={auth.logout}
        screen={screen}
        attendanceEnabled={features.attendance}
        isEditing={screen === "form" && (!!lessonId || !!route.seriesId)}
        setScreen={setScreen}
        prejoinEnabled={features.prejoin}
        notesEnabled={features.notes}
        notesTab={route.notesTab}
        onNotes={openNotes}
        lessonEnded={detail.selected?.status === "ENDED"}
        onBack={() => {
          const from = (location.state as { from?: string } | null)?.from
          if (screen === "prejoin" && from?.startsWith("/") && !from.startsWith("//")) navigate(from)
          else setScreen("home")
        }}
      />}
      <Suspense fallback={<Status />}>
        <ScreenTransition key={screen === "meeting" ? `meeting:${meetingKey(location, lessonId)}` : location.pathname} screen={screen} motion={motion} scrollTop={scrollTop}>
          {screen === "settings" ? (settingsEnabled ? <NotificationScreen {...notifications} /> : <Status error={designContent.notificationUnavailable} />) : <AppScreen
            route={route} user={user} location={location} navigate={navigate} setScreen={setScreen} rememberScroll={rememberScroll}
            onLogout={() => void auth.logout()} features={features} directory={directory} detail={detail}
            onHomeworkStudents={pendingHomework.syncFromStudents} onHomeworkChanged={pendingHomework.refresh}
            homeView={homeView} setHomeView={setHomeView} devices={devices} startJoin={startJoin} followLesson={followLesson}
            admission={admission} setAdmission={setAdmission} waitingError={waitingError}
          />}
        </ScreenTransition>
      </Suspense>
      </div>
      {settingsEnabled && <NotificationBanner notices={notifications.notices} />}
      <Toast key={location.key} text={(location.state as { notice?: string } | null)?.notice} />
    </div>
  )
}

/** Short confirmation after a save that returns to another screen (passed as `notice` in the navigation state). */
function Toast({ text }: { text?: string }) {
  const [shown, setShown] = useState(Boolean(text))
  useEffect(() => { if (!text) return; const timer = window.setTimeout(() => setShown(false), 4000); return () => window.clearTimeout(timer) }, [text])
  return text && shown ? <div className="app-toast" role="status">{text}</div> : null
}
