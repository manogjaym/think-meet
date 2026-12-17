import { TeacherWorksheets } from "./ClassNotes"
import { LessonRecordings } from "../components/LessonRecordings"
import { useState } from "react"
import { designContent } from "../generated/design-content"
import { useFeature } from "../lib/useFeature"
import { completedLessonTime } from "../lib/lessonRecord"
import { colorFor, joinLink } from "../lib/api"
import type { Role, Screen } from "../models"
import type { Lesson } from "./Home"
import { Avatar, Badge, Confirm, Icon } from "../components/ui"
import { FEATURE_IDS } from "../generated/feature-policy"

function formatTime(value: string) {
  const [hours, minutes] = value.split(":").map(Number)
  return `${
    hours >= 12 ? "오후" : "오전"
  } ${hours % 12 || 12}:${String(minutes).padStart(2, "0")}`
}

export function Detail({
  role,
  setScreen,
  lesson,
  onCancel,
  onEdit,
  onShareTrial,
  notesEnabled,
}: {
  role: Role
  notesEnabled?: boolean
  setScreen: (s: Screen) => void
  lesson: Lesson
  onCancel?: (lesson: Lesson) => Promise<void>
  onEdit?: (lesson: Lesson) => void
  onShareTrial?: () => void
}) {
  const subjectsEnabled = useFeature(FEATURE_IDS.ClassroomSubjects)
  const recordingEnabled = useFeature(FEATURE_IDS.ClassroomRecording)
  const [cancel, setCancel] = useState(false)
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  )
  const details = lesson
  const isLive = lesson.state === "진행 중"
  const isUpcoming = lesson.state === "예정"
  const isOpen = lesson.accessMode === "OPEN"
  const canJoin = isLive || isUpcoming
  const actualTime = subjectsEnabled && lesson.subject ? completedLessonTime(lesson) : undefined
  const participants = lesson.students.map((student) => ({
    ...student,
    color: colorFor(student.id),
    status: lesson.participants?.some((p) => p.userId === student.id)
      ? "참여 중"
      : "아직 입장하지 않음",
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [day, start] = lesson.date.split(", ")
  const time =
    details.startTime && details.endTime
      ? `${formatTime(details.startTime)} – ${formatTime(details.endTime)} · ${lesson.duration}`
      : `${start || "시간 미정"} · ${lesson.duration}`
  return (
    <main className="page detail-page">
      <div className="detail-grid">
        <section className="detail-main">
          <div className="detail-title">
            <div className="lesson-badges">
              <Badge tone={isLive ? "live" : isUpcoming ? "blue" : "muted"}>
                {lesson.state}
              </Badge>
              {lesson.trial && <Badge tone="blue">{designContent.trialBadge}</Badge>}
              {isOpen && (
                <span className="lesson-access-badge">
                  <Icon name="globe" size={14} />
                  공개 수업
                </span>
              )}
            </div>
            <h1>{lesson.title}</h1>
            <p>
              {details.description ||
                `${lesson.teacher.name} 선생님과 함께하는 화상 수업`}
            </p>
          </div>
          <div className="info-grid">
            <Info icon="calendar" label="날짜" value={day} />
            <Info icon="clock" label="수업 시간" value={time} />
            <Info
              icon="users"
              label="선생님"
              value={`${lesson.teacher.name} 선생님`}
            />
            <Info
              icon={isOpen ? "globe" : "lock"}
              label="참여 방식"
              value={isOpen ? "누구나 참여 가능" : "선택한 학생만 참여"}
            />
            {subjectsEnabled && lesson.subject && (
              <Info icon="file" label={designContent.lessonSubjectLabel} value={lesson.subject.name} />
            )}
            {actualTime && <Info icon="clock" label={designContent.lessonSubjectActualTime} value={actualTime} />}
          </div>
          {isOpen && (
            <div className="detail-access-note">
              <Icon name="globe" size={20} />
              <div>
                <strong>함께하고 싶은 누구나 참여할 수 있어요</strong>
                <p>
                  {canJoin
                    ? "로그인 후 수업 목록이나 참여 링크로 입장할 수 있어요."
                    : "누구나 참여할 수 있도록 열린 공개 수업이에요."}
                </p>
              </div>
            </div>
          )}
          <div className="student-block">
            <div className="section-title">
              <h2>{isOpen ? "참여자" : canJoin ? "초대 학생" : "참여 학생"}</h2>
              <span>{participants.length}명</span>
            </div>
            {isOpen && participants.length === 0 && (
              <div className="lesson-participants-empty">
                <Icon name="users" size={24} />
                <p>
                  {canJoin
                    ? "아직 참여한 사람이 없어요."
                    : "참여 기록이 없어요."}
                </p>
                {canJoin && (
                  <span>참여 링크를 공유해 함께할 사람을 만나 보세요.</span>
                )}
              </div>
            )}
            {participants.map((student) => (
              <div className="student-row" key={student.id}>
                <Avatar name={student.name} color={student.color} />
                <div>
                  <strong>{student.name}</strong>
                  <span>
                    {isOpen
                      ? student.role === "teacher"
                        ? "선생님"
                        : "학생"
                      : "초등 5학년"}
                  </span>
                </div>
                <Badge
                  tone={
                    isLive && student.status === "참여 중" ? "live" : "muted"
                  }
                >
                  {isLive
                    ? student.status
                    : isUpcoming
                      ? isOpen
                        ? "입장 대기"
                        : "초대됨"
                      : lesson.state === "취소"
                        ? "취소"
                        : "수업 종료"}
                </Badge>
              </div>
            ))}
          </div>
        </section>
        <aside className="detail-aside">
          <p className="eyebrow">{canJoin ? "수업 참여" : "수업 기록"}</p>
          <h2>
            {isLive
              ? "지금 수업이 진행 중이에요"
              : isUpcoming
                ? "수업을 미리 준비해 보세요"
                : lesson.state === "취소"
                  ? "취소된 수업이에요"
                  : "종료된 수업이에요"}
          </h2>
          <p>
            {canJoin
              ? "입장 전에 카메라와 마이크를 확인할 수 있어요."
              : "내 수업에서 다른 일정과 지난 수업을 확인할 수 있어요."}
          </p>
          {canJoin ? (
            <button
              className="primary full"
              onClick={() => setScreen("prejoin")}
            >
              <Icon name="video" />
              {isUpcoming ? "입장 준비" : "수업 참여"}
            </button>
          ) : (
            <button className="primary full" onClick={() => setScreen("home")}>
              홈으로 돌아가기
            </button>
          )}
          {role === "teacher" && isUpcoming && (
            <>
              <button
                className="secondary full"
                onClick={() => (onEdit ? onEdit(lesson) : setScreen("form"))}
              >
                일정 수정
              </button>
              <button
                className="danger-text full"
                onClick={() => setCancel(true)}
              >
                예정 수업 취소
              </button>
            </>
          )}
              {canJoin && lesson.trial && onShareTrial ? (
                <>
                  <div className="divider" />
                  <button className="link-button" onClick={onShareTrial}>
                    <Icon name="share" />
                    {designContent.trialShareButton}
                  </button>
                  <p className="detail-link-note">
                    {designContent.trialEntryGuideHead}
                  </p>
                </>
              ) : canJoin && (
            <>
              <div className="divider" />
              <button
                className="link-button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(joinLink(lesson))
                    setCopyState("copied")
                  } catch {
                    setCopyState("failed")
                  }
                }}
              >
                <Icon name={copyState === "copied" ? "check" : "copy"} />
                {copyState === "copied"
                  ? "참여 링크 복사 완료"
                  : "참여 링크 복사"}
              </button>
              {isOpen && (
                <p className="detail-link-note">
                  로그인한 누구나 이 링크로 참여할 수 있어요.
                </p>
              )}
              {copyState === "failed" && (
                <p role="status">복사하지 못했어요. {joinLink(lesson)}</p>
              )}
            </>
          )}
        </aside>
      </div>
      {notesEnabled && role === "teacher" && <TeacherWorksheets key={lesson.id} lessonId={lesson.id} />}
      {recordingEnabled && role === "teacher" && lesson.startedAt && <LessonRecordings key={`recordings-${lesson.id}`} lessonId={lesson.id} />}
      {error && (
        <p className="service-error" role="alert">
          {error}
        </p>
      )}
      {cancel && (
        <Confirm
          title="이 수업을 취소할까요?"
          copy="취소한 수업은 예정된 수업에서 더 이상 참여할 수 없습니다."
          cancel={() => setCancel(false)}
          confirm={async () => {
            if (busy) return
            setBusy(true)
            setError("")
            try {
              await onCancel?.(lesson)
              setCancel(false)
              setScreen("home")
            } catch (e) {
              setError(e instanceof Error ? e.message : "취소하지 못했어요.")
              setCancel(false)
            } finally {
              setBusy(false)
            }
          }}
          confirmText="수업 취소"
        />
      )}
    </main>
  )
}

function Info({
  icon,
  label,
  value,
}: {
  icon: string
  label: string
  value: string
}) {
  return (
    <div className="info">
      <span>
        <Icon name={icon} />
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </div>
  )
}
