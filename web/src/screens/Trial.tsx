import { useEffect, useMemo, useState } from "react"
import { BrandMark } from "../components/BrandSymbol"
import { Chip, Confirm, Icon } from "../components/ui"
import type { TeacherSubject, TrialLessonInfo, TrialLessonLink } from "../generated/contracts"
import { designContent as copy } from "../generated/design-content"
import { ApiError, call, displayLesson, type ApiLesson, type User } from "../lib/api"
import { conflictOf, defaultPlan, freeTimes, instantOf } from "../lib/lessonSchedule"
import { dateLabel, koreaDate } from "../lib/schedule"
import { externalBrowserHref, formatTrialWhen, isInAppBrowser, trialShareUrl } from "../lib/trial"
import "../schedule.css"
import "../trial.css"

type Lesson = ReturnType<typeof displayLesson>
const TRIAL_MINUTES = 30
const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""))

function addMinutes(time: string, minutes: number) {
  const [hour, minute] = time.split(":").map(Number)
  const total = hour * 60 + minute + minutes
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
}

export function TrialShareModal({
  link,
  created = false,
  onRotated,
  onClose,
}: {
  link: TrialLessonLink
  created?: boolean
  onRotated?: (next: TrialLessonLink) => void
  onClose: () => void
}) {
  const [current, setCurrent] = useState(link)
  const [notice, setNotice] = useState("")
  const [confirmRotate, setConfirmRotate] = useState(false)
  const [rotating, setRotating] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => { setCurrent(link) }, [link])

  const url = trialShareUrl(current.sharePath, window.location.origin)
  const guestName = current.lesson.students[0]?.name || current.lesson.title.replace(/\s*무료체험 수업$/, "")
  const when = formatTrialWhen(current.lesson.startsAt)

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setNotice(copy.trialCopied)
      setError("")
    } catch {
      setError("클립보드 복사를 지원하지 않는 환경이에요. 아래 링크를 직접 복사해 주세요.")
    }
  }

  const rotate = async () => {
    if (rotating) return
    setRotating(true)
    setError("")
    try {
      const next = await call("rotateTrialLessonLink", { params: { id: current.lesson.id } })
      setCurrent(next)
      onRotated?.(next)
      setConfirmRotate(false)
      setNotice(copy.trialRotateDone)
    } catch (err) {
      setError(err instanceof Error ? err.message : "링크를 새로 만들지 못했어요.")
      setConfirmRotate(false)
    } finally {
      setRotating(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal trial-share-dialog" role="dialog" aria-modal="true" aria-label={copy.trialShareTitle} onClick={event => event.stopPropagation()}>
        <div className="trial-share-head">
          <div>
            <h2>{copy.trialShareTitle}</h2>
            <p>{fill(created ? copy.trialShareSubtitle : copy.trialShareExistingSubtitle, { name: guestName, when })}</p>
          </div>
          <button type="button" className="icon-button" aria-label="닫기" onClick={onClose}><Icon name="close" size={20} /></button>
        </div>

        <div className="trial-url-box">
          <span className="trial-url-tag">{copy.trialShareUrlLabel}</span>
          <span className="trial-url-text" title={url}>{url}</span>
          <button type="button" className="trial-copy-btn" onClick={() => void copyUrl()}>{copy.trialCopyUrl}</button>
        </div>

        <div className="trial-share-options">
          <button type="button" className="trial-share-option is-sms" onClick={() => { setError(""); setNotice(copy.trialShareSmsComingSoon) }}>
            <Icon name="chat" size={28} />
            <span>{copy.trialShareSms}</span>
            <small>{copy.trialShareSmsHint}</small>
          </button>
          <button type="button" className="trial-share-option is-kakao" onClick={() => { setError(""); setNotice(copy.trialShareKakaoComingSoon) }}>
            <span className="trial-kakao-mark" aria-hidden="true" />
            <span>{copy.trialShareSystem}</span>
            <small>{copy.trialShareSystemHint}</small>
          </button>
        </div>

        {notice && <p role="status" className="service-notice">{notice}</p>}
        {error && <p role="alert" className="service-error">{error}</p>}

        <button type="button" className="trial-share-later" onClick={onClose}>{copy.trialShareLater}</button>
        <div className="trial-share-foot">
          <button type="button" className="trial-share-rotate" onClick={() => setConfirmRotate(true)}>{copy.trialRotateAction}</button>
        </div>

        {confirmRotate && (
          <Confirm
            icon="alert"
            title={copy.trialRotateConfirmTitle}
            copy={copy.trialRotateConfirmCopy}
            cancelText="취소"
            confirmText={rotating ? "만드는 중…" : copy.trialRotateAction}
            cancel={() => { if (!rotating) setConfirmRotate(false) }}
            confirm={() => void rotate()}
          />
        )}
      </div>
    </div>
  )
}

export function TrialLessonForm({
  lessons,
  onBack,
  onCreated,
}: {
  lessons: Lesson[]
  onBack: () => void
  onCreated: (link: TrialLessonLink) => void
}) {
  const initial = useMemo(() => defaultPlan(), [])
  const [guestName, setGuestName] = useState("")
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [subjectId, setSubjectId] = useState("")
  const [subjects, setSubjects] = useState<TeacherSubject[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [createdLink, setCreatedLink] = useState<TrialLessonLink | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void call("listTeacherSubjects", { signal: controller.signal }).then(setSubjects, () => undefined)
    return () => controller.abort()
  }, [])

  const startsAt = instantOf(date, time)
  const endsAt = new Date(startsAt + TRIAL_MINUTES * 60_000).getTime()
  const isPast = startsAt <= Date.now()
  const conflict = useMemo(() => conflictOf({ date, start: startsAt, end: endsAt }, lessons), [date, startsAt, endsAt, lessons])
  const free = useMemo(() => conflict ? freeTimes([date], time, lessons) : [], [conflict, date, time, lessons])
  const chosenSubject = subjects.find(item => item.id === subjectId)
  const blocked = !guestName.trim() || isPast || Boolean(conflict) || saving

  const submit = async () => {
    if (blocked) return
    setSaving(true)
    setError("")
    try {
      const link = await call("createTrialLesson", {
        body: {
          guestName: guestName.trim(),
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
          ...(subjectId ? { subjectId } : { subjectId: null }),
        },
      })
      setCreatedLink(link)
    } catch (err) {
      setError(err instanceof Error ? err.message : "무료체험 수업을 만들지 못했어요.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="schedule-page">
      <header className="page-head">
        <button className="icon-button" onClick={onBack} aria-label="이전 화면으로 돌아가기"><Icon name="back" size={26} /></button>
        <h1>{copy.trialCreateTitle}</h1>
      </header>

      <div className="schedule-grid">
        <section className="plan-card" aria-label={copy.trialCustomerSection}>
          <h2>{copy.trialCustomerSection}</h2>
          <div className="plan-field">
            <label className="field-label" htmlFor="trial-guest-name">{copy.trialGuestNameLabel}</label>
            <input
              id="trial-guest-name"
              className="trial-input"
              maxLength={60}
              value={guestName}
              onChange={event => { setGuestName(event.target.value); setError("") }}
              placeholder={copy.trialGuestNamePlaceholder}
            />
          </div>

          <div className="plan-field">
            <span className="field-label">{copy.trialScheduleLabel}</span>
            <div className="trial-seg">
              <div className="trial-seg-item is-on">
                <strong>{copy.trialScheduleOnce}</strong>
                <small>{copy.trialScheduleOnceHint}</small>
              </div>
              <div className="trial-seg-item is-disabled" aria-disabled="true">
                <strong>{copy.trialScheduleRepeatDisabled}</strong>
                <small>{copy.trialScheduleRepeatHint}</small>
              </div>
            </div>
          </div>

          <div className="plan-field">
            <span className="field-label">{copy.scheduleStartDate} · {copy.scheduleStartTime}</span>
            <div className="schedule-fields">
              <label className={`picker-field${isPast ? " is-invalid" : ""}`}>
                <Icon name="calendar" size={20} />
                <span>{dateLabel(date)}</span>
                <input type="date" value={date} min={koreaDate(Date.now())} aria-label={copy.scheduleStartDate}
                  onChange={event => { if (event.target.value) { setDate(event.target.value); setError("") } }} />
              </label>
              <label className={`picker-field${conflict || isPast ? " is-invalid" : ""}`}>
                <Icon name="clock" size={20} />
                <span>{time} ~ {addMinutes(time, TRIAL_MINUTES)}</span>
                <input type="time" value={time} step={60} aria-label={copy.scheduleStartTime}
                  onChange={event => { if (event.target.value) { setTime(event.target.value); setError("") } }} />
              </label>
            </div>
            {isPast && <p className="service-error" role="alert">{copy.scheduleProblemPast}</p>}
            {conflict && (
              <div className="conflict-box" role="alert">
                <p><strong>{conflict.people}</strong> 수업({conflict.startTime})과 시간이 겹쳐요.</p>
                {free.length > 0 && (
                  <div className="free-times">
                    <span>{copy.scheduleFreeTimes}</span>
                    {free.map(slot => <button type="button" key={slot} onClick={() => setTime(slot)}>{slot}</button>)}
                  </div>
                )}
              </div>
            )}
          </div>

          {subjects.length > 0 && (
            <div className="plan-field">
              <label className="field-label" htmlFor="trial-subject">{copy.trialSubjectLabel}</label>
              <select
                id="trial-subject"
                className="trial-input"
                value={subjectId}
                onChange={event => setSubjectId(event.target.value)}
              >
                <option value="">{copy.trialSubjectAuto}</option>
                {subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <small className="plan-hint">{copy.trialSubjectHint}</small>
            </div>
          )}
        </section>

        <section className="plan-card plan-summary" aria-label={copy.trialEntryGuideTitle}>
          <h2>{copy.trialEntryGuideTitle}</h2>
          <div className="trial-guide-box">
            <strong>{copy.trialEntryGuideHead}</strong>
            <p>{copy.trialEntryGuideBody}</p>
          </div>

          <div className="trial-preview">
            <small>{copy.trialPreviewLabel}</small>
            <div className="trial-preview-row">
              <b>{time}</b>
              <span>{guestName.trim() || "체험 학생"}</span>
              <Chip tone="accent">{copy.trialBadge}</Chip>
              {chosenSubject && <Chip>{chosenSubject.name}</Chip>}
            </div>
            <small>{dateLabel(date)} · {TRIAL_MINUTES}분</small>
          </div>

          <div className="summary-spacer" />
          {error && <p className="service-error" role="alert">{error}</p>}

          <button type="button" className="submit-button" disabled={blocked} onClick={() => void submit()}>
            {saving ? copy.scheduleSubmitting : copy.trialSubmitAction}
          </button>
        </section>
      </div>

      {createdLink && (
        <TrialShareModal
          link={createdLink}
          created
          onRotated={setCreatedLink}
          onClose={() => { const done = createdLink; setCreatedLink(null); onCreated(done) }}
        />
      )}
    </main>
  )
}

export function TrialEntry({
  token,
  onEntered,
}: {
  token: string
  onEntered: (user: User, lesson: ApiLesson) => void
}) {
  const [info, setInfo] = useState<TrialLessonInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [entering, setEntering] = useState(false)
  const [error, setError] = useState("")
  const [copied, setCopied] = useState(false)

  const ua = typeof navigator !== "undefined" ? navigator.userAgent : ""
  const inApp = isInAppBrowser(ua)
  const externalHref = typeof window !== "undefined" ? externalBrowserHref(window.location.href, ua) : null

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError("")
    call("getTrialLesson", { params: { token }, signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) { setInfo(result); setLoading(false) } })
      .catch(err => {
        if (controller.signal.aborted) return
        setInfo(null)
        setError(err instanceof ApiError ? err.message : "무료체험 수업 링크를 확인하지 못했어요.")
        setLoading(false)
      })
    return () => controller.abort()
  }, [token])

  const enter = async () => {
    if (entering) return
    setEntering(true)
    setError("")
    try {
      const result = await call("enterTrialLesson", { params: { token } })
      onEntered(result.user, result.lesson)
    } catch (err) {
      setError(err instanceof Error ? err.message : "수업에 입장하지 못했어요.")
      setEntering(false)
    }
  }

  const copyCurrentUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
    } catch { /* ignore */ }
  }

  if (loading) {
    return (
      <main className="trial-entry-page">
        <div className="trial-entry-card">
          <div className="trial-entry-brand"><BrandMark size={32} /><strong>{copy.brandName}</strong></div>
          <p className="trial-entry-sub">무료체험 수업 정보를 확인하고 있어요…</p>
        </div>
      </main>
    )
  }

  const unavailable = !info || info.status === "CANCELLED" || info.status === "ENDED"
  return (
    <main className="trial-entry-page">
      <section className="trial-entry-card" aria-label={copy.trialBadge}>
        <div className="trial-entry-brand">
          <BrandMark size={34} />
          <strong>{copy.brandName}</strong>
          <Chip tone="accent">{copy.trialBadge}</Chip>
        </div>

        {unavailable ? (
          <>
            <h1 className="trial-entry-title">
              {info?.status === "CANCELLED" ? "취소된 무료체험 수업이에요"
                : info?.status === "ENDED" ? "이미 종료된 무료체험 수업이에요"
                : "수업 링크를 확인할 수 없어요"}
            </h1>
            <p className="trial-entry-sub">{error || "선생님께 새 수업 링크를 요청해 주세요."}</p>
          </>
        ) : (
          <>
            <h1 className="trial-entry-title">{fill(copy.trialEntryTitle, { name: info.guestName })}</h1>
            <p className="trial-entry-sub">{fill(copy.trialEntrySubtitle, { teacher: info.teacherName })}</p>

            {inApp && (
              <div className="trial-inapp-banner" role="alert">
                <strong>{copy.trialEntryInAppTitle}</strong>
                <p>{copy.trialEntryInAppCopy}</p>
                <div className="trial-inapp-actions">
                  {externalHref && (
                    <a className="pill-button is-filled" href={externalHref}>{copy.trialEntryOpenExternal}</a>
                  )}
                  <button type="button" className="pill-button is-outline" onClick={() => void copyCurrentUrl()}>
                    {copied ? copy.trialCopied : copy.trialCopyUrl}
                  </button>
                </div>
              </div>
            )}

            <div className="trial-entry-meta">
              <div className="trial-entry-meta-row">
                <span>학생</span>
                <strong>{info.guestName}</strong>
              </div>
              <div className="trial-entry-meta-row">
                <span>선생님</span>
                <strong>{info.teacherName} 선생님</strong>
              </div>
              <div className="trial-entry-meta-row">
                <span>수업 일시</span>
                <strong>{formatTrialWhen(info.startsAt)}</strong>
              </div>
              {info.subject && (
                <div className="trial-entry-meta-row">
                  <span>{copy.lessonSubjectLabel}</span>
                  <strong>{info.subject.name}</strong>
                </div>
              )}
            </div>

            {error && <p className="service-error" role="alert">{error}</p>}

            <button type="button" className="primary full" disabled={entering} onClick={() => void enter()}>
              <Icon name="video" size={20} />
              {entering ? copy.trialEntryEntering : copy.trialEntryEnter}
            </button>
          </>
        )}
      </section>
    </main>
  )
}
