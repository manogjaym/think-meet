import { useEffect, useState } from "react"
import type { Lesson } from "./Home"
import { EndedRecordingUploads } from "../components/LessonRecordings"
import type { Role, Screen } from "../models"
import type { User } from "../lib/api"
import { Icon } from "../components/ui"
import { designContent as content } from "../generated/design-content"
import { lessonRecordStart } from "../lib/lessonRecord"
import { noteCaptures, notesFeature } from "../lib/classNotes"
import { useFeature } from "../lib/useFeature"
import { FEATURE_IDS } from "../generated/feature-policy"

/** Minutes the user spent in the lesson: teachers see the lesson length, students their own attendance. */
function lessonMinutes(lesson: Lesson, user: User, role: Role, bySubject: boolean) {
  const fallbackFinish = lesson.endedAt || sessionStorage.getItem(`think-meet.left.${lesson.id}`) || new Date().toISOString()
  if (role === "student") {
    const intervals = lesson.attendance?.filter(item => item.userId === user.id) || []
    if (!intervals.length) return null
    return intervals.reduce((total, item) => total + Math.max(0, Date.parse(item.leftAt || fallbackFinish) - Date.parse(item.joinedAt)), 0) / 60000
  }
  const startedAt = bySubject && lesson.subject ? lessonRecordStart(lesson) : lesson.startedAt
  return startedAt ? Math.max(0, Date.parse(fallbackFinish) - Date.parse(startedAt)) / 60000 : null
}

/** Screens this user saved in each of these lessons; undefined while loading or when the list is unavailable. */
function useSavedScreens(lessonIds: string[], enabled: boolean) {
  const [counts, setCounts] = useState<Map<string, number>>()
  const key = lessonIds.join(",")
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const ids = key.split(",")
    noteCaptures(controller.signal)
      .then(rows => setCounts(new Map(ids.map(id => [id, rows.filter(row => row.lesson.id === id && row.source === "self").length]))))
      .catch(() => undefined)
    return () => controller.abort()
  }, [key, enabled])
  return counts
}

/** classroom.subject-switch: the lessons one sitting was split into, oldest first, ending with `lesson`. */
function lessonChain(lesson: Lesson, lessons: Lesson[]) {
  const chain = [lesson]
  for (let previous = lessons.find(item => item.nextLessonId === lesson.id); previous && chain.length < 20; previous = lessons.find(item => item.nextLessonId === chain[0].id))
    chain.unshift(previous)
  return chain
}

const clock = (iso: string, withPeriod = true) => new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Seoul" })
  .format(new Date(iso)).replace(withPeriod ? /^$/ : /^(오전|오후)\s*/, "")

export function Ended({
  role,
  setScreen,
  lesson,
  lessons = [],
  user,
  onRecords,
}: {
  role: Role
  setScreen: (s: Screen) => void
  lesson: Lesson
  /** The user's lessons, to show every subject of a lesson that changed subject. */
  lessons?: Lesson[]
  user: User
  onRecords: () => void
}) {
  const ended = lesson.status === "ENDED"
  const subjectsEnabled = useFeature(FEATURE_IDS.ClassroomSubjects)
  const notesEnabled = useFeature(notesFeature) && !user.guest
  const chain = lessonChain(lesson, lessons)
  const parts = chain.map(item => ({ lesson: item, minutes: lessonMinutes(item, user, role, subjectsEnabled) }))
  const measured = parts.filter(part => part.minutes !== null)
  const minutes = measured.length ? measured.reduce((total, part) => total + part.minutes!, 0) : null
  const counts = useSavedScreens(chain.map(item => item.id), notesEnabled)
  const saved = counts && [...counts.values()].reduce((total, count) => total + count, 0)
  const host = lesson.teacher.id === user.id
  const subjects = subjectsEnabled ? parts.filter(part => part.lesson.subject) : []
  const subjectNames = [...new Set(subjects.map(part => part.lesson.subject!.name))]
  const student = lesson.students.length === 1 ? lesson.students[0] : undefined
  const attended = student && chain.some(item => item.attendance?.some(entry => entry.userId === student.id))
  const startedAt = chain[0].startedAt, endedAt = lesson.endedAt
  return (
    <main className="center-page ended-page">
      <section className="ended-screen" aria-labelledby="ended-title">
        <div className="ended-check">
          <Icon name="check" size={36} />
        </div>
        <h1 id="ended-title">{user.guest ? content.trialEndedTitle : ended ? content.endedTitle : content.endedLeftTitle}</h1>
        {user.guest && <p className="ended-meta">{content.trialEndedCopy}</p>}
        {host && ended && student && startedAt && endedAt && <p className="ended-meta">
          {content.endedLessonMeta.replace("{name}", student.name).replace("{time}", `${clock(startedAt)} ~ ${clock(endedAt, false)}`)}
        </p>}
        <dl className="ended-stats">
          <div>
            <dt>{host ? content.endedJoinTime : content.endedDuration}</dt>
            <dd>{minutes === null ? "–" : `${Math.round(minutes)}분`}</dd>
          </div>
          {host && ended && student && <div>
            <dt>{content.endedAttendance}</dt>
            <dd>{attended ? content.endedPresent : content.endedAbsent}</dd>
          </div>}
          {notesEnabled && <div>
            <dt>{content.endedSavedScreens}</dt>
            <dd>{saved === undefined ? "–" : `${saved}장`}</dd>
          </div>}
        </dl>
        {!host && subjectNames.length > 0 && <p className="ended-subjects">
          {content.endedSubjects}{subjectNames.map(name => <span key={name}>{name}</span>)}
        </p>}
        {host && subjects.length > 0 && <section className="ended-records" aria-labelledby="ended-records-title">
          <h2 id="ended-records-title">{content.endedSubjectRecords}</h2>
          <ul>
            {subjects.map(part => <li key={part.lesson.id}>
              {part.lesson.subject!.name}
              <span>{part.minutes === null ? "–" : `${Math.round(part.minutes)}분`}</span>
              <span>{notesEnabled && counts ? content.endedSubjectScreens.replace("{count}", String(counts.get(part.lesson.id) ?? 0)) : ""}</span>
            </li>)}
          </ul>
        </section>}
        {host && ended && <p className="ended-saved"><Icon name="check" size={18} />{content.endedSavedNotice}</p>}
        {host && <EndedRecordingUploads lessonId={lesson.id} />}
        {user.guest ? (
          <p className="ended-meta">{content.trialEndedNote}</p>
        ) : (
          <div className="ended-actions">
            <button className={host ? "outline" : "primary"} onClick={() => notesEnabled ? onRecords() : setScreen("detail")}>
              {content.endedViewRecords}
            </button>
            <button className={host ? "primary" : "outline"} onClick={() => setScreen("home")}>
              {content.endedHome}
            </button>
          </div>
        )}
        {!ended && (
          <button className="ghost ended-rejoin" onClick={() => setScreen("prejoin")}>
            {content.endedRejoin}
          </button>
        )}
      </section>
    </main>
  )
}
export type { ExceptionType } from "../routes"
import type { ExceptionType } from "../routes"
const copy: Record<ExceptionType, [string, string]> = {
  invalid: [
    "수업을 찾을 수 없어요",
    "링크 또는 참여 코드가 올바른지 확인해 주세요.",
  ],
  account: [
    "초대된 계정이 아니에요",
    "초대받은 계정으로 다시 로그인해 주세요.",
  ],
  cancelled: ["취소된 수업이에요", "선생님이 이 수업 일정을 취소했습니다."],
  ended: [
    "이미 종료된 수업이에요",
    "지난 수업 기록은 홈에서 확인할 수 있어요.",
  ],
  failed: [
    "수업 입장에 실패했어요",
    "네트워크 상태를 확인한 후 다시 시도해 주세요.",
  ],
  kicked: [
    "선생님에 의해 수업에서 퇴장되었습니다",
    "수업에 다시 참여하려면 선생님에게 문의해 주세요.",
  ],
  moved: [
    "다른 기기에서 수업에 참여했어요",
    "같은 계정으로 새로 입장하여 이 기기의 연결이 종료되었습니다.",
  ],
}
export function Exception({
  setScreen,
  type = "failed",
  message,
  guest = false,
  onLogout,
}: {
  setScreen: (s: Screen) => void
  type?: ExceptionType
  message?: string
  guest?: boolean
  onLogout?: () => void
}) {
  return (
    <main className="center-page">
      <div className="exception-card">
        <div className="error-icon">
          <Icon name="alert" size={28} />
        </div>
        <h1>{copy[type][0]}</h1>
        <p>{message || copy[type][1]}</p>
        {!guest && (
          <button
            className="primary full"
            onClick={() => setScreen(type === "failed" ? "prejoin" : "home")}
          >
            {type === "failed" ? "다시 시도" : "홈으로 돌아가기"}
          </button>
        )}
        {!guest && type === "account" && onLogout && (
          <button className="ghost full" onClick={onLogout}>
            다른 계정으로 로그인
          </button>
        )}
      </div>
    </main>
  )
}
