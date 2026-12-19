import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { NotificationKind, NotificationSettings, TeacherNotice } from "../generated/contracts"
import { designContent as copy } from "../generated/design-content"
import { call } from "../lib/api"
import "./notifications.css"

const kinds = ["beforeLesson", "lessonStart", "studentAbsent", "homeworkSubmitted"] as const

/** Kept above the router so lesson alerts also appear while teaching. */
export function useTeacherNotifications(teacherId?: string) {
  const [settings, setSettings] = useState<NotificationSettings>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [attempt, retry] = useState(0)
  const [notices, setNotices] = useState<TeacherNotice[]>([])
  const pending = useRef<AbortController | null>(null)
  const revision = useRef(0)

  useLayoutEffect(() => {
    setSettings(undefined)
    setError("")
    setSaving(false)
    setNotices([])
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [teacherId])

  useEffect(() => {
    if (!teacherId) return
    const controller = new AbortController()
    const { signal } = controller
    let seen = new Set<string>()
    let timer: number
    async function poll() {
      const version = revision.current
      try {
        const result = await call("getTeacherNotifications", { signal })
        if (signal.aborted || pending.current || revision.current !== version) return
        setSettings(result.settings)
        setError(previous => previous === copy.notificationLoadError ? "" : previous)
        const fresh = result.notices.filter(n => !seen.has(n.id))
        seen = new Set(result.notices.map(n => n.id))
        if (fresh.length) setNotices(fresh)
      } catch {
        if (!signal.aborted) setError(previous => previous || copy.notificationLoadError)
      } finally {
        if (!signal.aborted) timer = window.setTimeout(poll, 15_000)
      }
    }
    void poll()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [teacherId, attempt])

  useEffect(() => {
    if (!notices.length) return
    const timer = window.setTimeout(() => setNotices([]), 7000)
    return () => window.clearTimeout(timer)
  }, [notices])

  async function toggle(kind: NotificationKind) {
    if (!settings || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    revision.current++
    setSaving(true)
    setError("")
    try {
      const saved = await call("updateNotificationSetting", { body: { kind, enabled: !settings[kind] }, signal: controller.signal })
      if (!controller.signal.aborted) {
        setSettings(saved)
        setNotices(current => current.filter(n => saved[n.kind]))
      }
    } catch {
      if (!controller.signal.aborted) setError(copy.notificationSaveError)
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null
        revision.current++
        setSaving(false)
      }
    }
  }
  return { settings, notices, saving, error, toggle, reload: () => retry(n => n + 1) }
}

export function NotificationScreen({ settings, saving, error, toggle, reload }: ReturnType<typeof useTeacherNotifications>) {
  return (
    <main className="notification-settings">
      <header>
        <h1>{copy.navSettings}</h1>
        <strong>{copy.notificationTitle}</strong>
        <button disabled>{copy.deviceSettings}</button>
        <button disabled>{copy.appInfo}</button>
      </header>
      <section aria-label={copy.notificationTitle}>
        {error && <p className="service-error" role="alert">{error} {error === copy.notificationLoadError && <button onClick={reload}>{copy.notificationRetry}</button>}</p>}
        {!settings && !error && <p role="status">{copy.notificationLoading}</p>}
        {settings && kinds.map(kind => (
          <button key={kind} role="switch" aria-checked={settings[kind]} aria-label={copy[kind]} aria-describedby={kind}
            disabled={saving} onClick={() => void toggle(kind)}>
            <span>{copy[kind]}<small id={kind}>{copy[`${kind}Hint`]}</small></span>
            <i aria-hidden="true" />
          </button>
        ))}
      </section>
    </main>
  )
}

export function NotificationBanner({ notices }: { notices: TeacherNotice[] }) {
  return notices.length ? <div className="app-toast notification-banner" role="status">
    {notices.map(n => <div key={n.id}>{copy[n.kind]} · {n.detail}</div>)}
  </div> : null
}
