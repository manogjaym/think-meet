import { designContent } from "../generated/design-content"
import type { Role, Screen } from "../models"
import { Icon } from "./ui"
import { StudentHeader, type NotesTab } from "./shell/Shell"
import type { User } from "../lib/api"

export function TopBar({
  role,
  user,
  onLogout,
  screen,
  setScreen,
  attendanceEnabled = false,
  isEditing = false,
  prejoinEnabled = false,
  notesEnabled = false,
  lessonEnded = false,
  notesTab = "worksheets",
  onNotes,
  onBack,
  backLabel = "이전 화면으로 돌아가기",
}: {
  role: Role
  user: User
  onLogout: () => Promise<void>
  screen: Screen
  isEditing?: boolean
  attendanceEnabled?: boolean
  prejoinEnabled?: boolean
  notesEnabled?: boolean
  lessonEnded?: boolean
  notesTab?: NotesTab
  onNotes: (tab: NotesTab) => void
  onBack?: () => void
  backLabel?: string
  setScreen: (s: Screen) => void
}) {
  // The schedule screens (classroom.schedule) draw their own page header beside the teacher rail.
  if (screen === "meeting" || (role === "teacher" && screen === "form")) return null
  // Students have one root screen (home); every other screen is reached from it and shows a back bar.
  const isRoot = role === "teacher"
    ? screen === "settings" || screen === "home" || screen === "records" || (screen === "form" && !isEditing) || (screen === "students" && attendanceEnabled) || (screen === "class-notes" && notesEnabled)
    : screen === "home"
  if (!isRoot) {
    const canGoBack =
      screen === "detail" ||
      screen === "class-notes" ||
      screen === "prejoin"
    const titles: Partial<Record<Screen, string>> = {
      detail: "수업 상세",
      "class-notes": notesTab === "records" ? designContent.menuRecords : designContent.menuHomework,
      students: designContent.attendanceStudents,
      attendance: designContent.attendanceTitle,
      prejoin: prejoinEnabled ? (role === "student" ? designContent.prejoinStudentTitle : designContent.prejoinTitle) : "입장 준비",
      waiting: "입장 대기",
      // A student who only left sees the lesson continuing; match the end card badge.
      ended: lessonEnded ? "수업 종료" : "수업에서 나감",
      exception: "안내",
    }
    return (
      <header className="screen-appbar" aria-label="화면 내비게이션">
        {canGoBack && (
          <button
            className="appbar-back"
            onClick={onBack || (() => setScreen("home"))}
            aria-label={backLabel}
          >
            <Icon name="back" size={24} />
          </button>
        )}
        <span className="appbar-title">{titles[screen]}</span>
        {!canGoBack && (
          <button
            className="appbar-close"
            onClick={() => setScreen("home")}
            aria-label="닫고 내 수업으로 이동"
          >
            <Icon name="close" size={23} />
          </button>
        )}
      </header>
    )
  }
  // Teachers get the brand, tabs and profile from the navigation rail (TeacherNav in App.tsx).
  if (role === "teacher") return null
  return <StudentHeader user={user} screen={screen} notesTab={notesTab} notesEnabled={notesEnabled} setScreen={setScreen} onNotes={onNotes} onLogout={onLogout} />
}
