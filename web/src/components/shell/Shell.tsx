import { useEffect, useRef, useState, type ReactNode } from "react"
import { designContent as copy } from "../../generated/design-content"
import type { User } from "../../lib/api"
import { APP_VERSION_LABEL } from "../../lib/appVersion"
import { homeworkBadgeLabel } from "../../lib/homeworkLogic"
import type { Screen } from "../../models"
import { BrandLogo } from "../BrandSymbol"
import { Icon } from "../ui"
import "./shell.css"

export type NotesTab = "worksheets" | "records"
type ShellProps = {
  user: User
  screen: Screen
  notesTab: NotesTab
  notesEnabled: boolean
  setScreen: (screen: Screen) => void
  onNotes: (tab: NotesTab) => void
  onLogout: () => Promise<void>
}

/** Last syllable of the name on the soft avatar, as in the mockup (박서준 → 준). */
export function InitialAvatar({ name, size }: { name: string; size?: number }) {
  return <span className="initial-avatar" style={size ? { width: size, height: size, fontSize: Math.round(size * 0.42) } : undefined} aria-hidden="true">{name.trim().slice(-1)}</span>
}

function useLogout(onLogout: () => Promise<void>) {
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const logout = async () => {
    if (pending) return
    setPending(true); setError("")
    try { await onLogout() } catch (e) { setError(e instanceof Error ? e.message : copy.menuLogoutError) } finally { setPending(false) }
  }
  return { logout, error, pending }
}

/** Closes a popover or drawer on Escape and on a press outside `ref`. */
function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return
    const press = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) close() }
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") close() }
    document.addEventListener("pointerdown", press)
    document.addEventListener("keydown", key)
    return () => { document.removeEventListener("pointerdown", press); document.removeEventListener("keydown", key) }
  }, [open, close, ref])
}

function MenuItem({ icon, label, active, quiet, danger, onClick }: { icon: string; label: string; active?: boolean; quiet?: boolean; danger?: boolean; onClick: () => void }) {
  return (
    <button className={`menu-item${active ? " is-active" : ""}${quiet ? " is-quiet" : ""}${danger ? " is-danger" : ""}`} aria-current={active ? "page" : undefined} onClick={onClick}>
      <Icon name={icon} size={quiet ? 20 : 22} />
      <span>{label}</span>
    </button>
  )
}

/** Student root header: brand, profile and the menu that opens from the right. */
export function StudentHeader({ user, screen, notesTab, notesEnabled, setScreen, onNotes, onLogout }: ShellProps) {
  const [open, setOpen] = useState(false)
  const drawer = useRef<HTMLDivElement>(null)
  const { logout, error, pending } = useLogout(onLogout)
  useDismiss(open, () => setOpen(false), drawer)
  const go = (action: () => void) => () => { setOpen(false); action() }
  return (
    <header className="student-header">
      <button className="brand-button" onClick={() => setScreen("home")} aria-label={`${copy.brandName} ${copy.menuHome}`}><BrandLogo /></button>
      <span className="shell-spacer" />
      <InitialAvatar name={user.name} />
      <button className="icon-button" aria-label={copy.menuOpen} aria-expanded={open} aria-controls="student-menu" onClick={() => setOpen(true)}><Icon name="menu" size={30} /></button>
      {open && (
        <div className="drawer-layer">
          <div className="drawer-dim" />
          <div className="drawer" id="student-menu" role="dialog" aria-modal="true" aria-label={copy.menuOpen} ref={drawer}>
            <div className="drawer-head"><button className="icon-button" aria-label={copy.menuClose} onClick={() => setOpen(false)} autoFocus><Icon name="close" size={26} /></button></div>
            <div className="drawer-profile">
              <InitialAvatar name={user.name} size={52} />
              <div><b>{user.name}</b><span>{copy.roleStudent}</span></div>
            </div>
            <MenuItem icon="home" label={copy.menuHome} active={screen === "home"} onClick={go(() => setScreen("home"))} />
            {notesEnabled && <MenuItem icon="file" label={copy.menuHomework} active={screen === "class-notes" && notesTab === "worksheets"} onClick={go(() => onNotes("worksheets"))} />}
            {notesEnabled && <MenuItem icon="calendar" label={copy.menuRecords} active={screen === "class-notes" && notesTab === "records"} onClick={go(() => onNotes("records"))} />}
            <div className="drawer-rule" />
            <MenuItem icon="logout" label={copy.menuLogout} quiet onClick={() => void logout()} />
            {pending && <p className="drawer-note" role="status">{copy.menuLogout}…</p>}
            {error && <p className="service-error" role="alert">{error}</p>}
            <span className="shell-spacer" />
            <p className="shell-version">{APP_VERSION_LABEL}</p>
          </div>
        </div>
      )}
    </header>
  )
}

function ProfileMenu({ user, onLogout, children, className }: { user: User; onLogout: () => Promise<void>; children: ReactNode; className: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const { logout, error } = useLogout(onLogout)
  useDismiss(open, () => setOpen(false), box)
  return (
    <div className={`profile-anchor ${className}`} ref={box}>
      <button className="profile-trigger" aria-label={copy.navProfile} aria-expanded={open} onClick={() => setOpen(value => !value)}>{children}</button>
      {open && (
        <div className="profile-popover" role="menu">
          <div className="profile-popover-head"><InitialAvatar name={user.name} size={44} /><div><b>{user.name} {copy.roleTeacher}</b><small>{user.username}</small></div></div>
          <button className="menu-item is-danger" role="menuitem" onClick={() => void logout()}><Icon name="logout" size={22} /><span>{copy.menuLogout}</span></button>
          {error && <p className="service-error" role="alert">{error}</p>}
          <p className="profile-popover-version">{APP_VERSION_LABEL}</p>
        </div>
      )}
    </div>
  )
}

const RAIL_KEY = "think-meet.nav-collapsed"

/** Teacher navigation: a left rail on tablets and desktops, bottom tabs with a slim brand header on phones. */
/** `recordOpen`: the lesson on the detail screen is shown as its record, which belongs to 수업 기록. */
export function TeacherNav({ settingsEnabled, user, screen, notesTab, notesEnabled, attendanceEnabled, isEditing, recordOpen = false, pendingHomeworkCount = 0, setScreen, onNotes, onLogout }: ShellProps & { settingsEnabled: boolean; attendanceEnabled: boolean; isEditing: boolean; recordOpen?: boolean; pendingHomeworkCount?: number }) {
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(RAIL_KEY) === "1" } catch { return false } })
  const toggle = () => setCollapsed(value => { try { localStorage.setItem(RAIL_KEY, value ? "0" : "1") } catch { /* private mode */ } return !value })
  const creating = screen === "form" && !isEditing
  const items: { key: string; icon: string; label: string; active: boolean; badge?: number; go: () => void }[] = [
    { key: "schedule", icon: "calendar", label: copy.navSchedule, active: screen === "home" || (screen === "detail" && !recordOpen) || (screen === "form" && isEditing), go: () => setScreen("home") },
    ...(notesEnabled ? [
      { key: "records", icon: "file", label: copy.navRecords, active: screen === "records" || (screen === "detail" && recordOpen), go: () => setScreen("records") },
      { key: "homework", icon: "checkSquare", label: copy.navHomework, active: screen === "class-notes" && notesTab === "worksheets", badge: pendingHomeworkCount, go: () => onNotes("worksheets") },
    ] : []),
    ...(attendanceEnabled ? [{ key: "members", icon: "users", label: copy.navMembers, active: screen === "students" || screen === "attendance", go: () => setScreen("students") }] : []),
  ]
  return (
    <>
      <header className="teacher-phone-head">
        <button className="brand-button" onClick={() => setScreen("home")} aria-label={`${copy.brandName} ${copy.menuHome}`}><BrandLogo size={32} /></button>
        <span className="shell-spacer" />
        <ProfileMenu user={user} onLogout={onLogout} className="is-header"><InitialAvatar name={user.name} size={36} /></ProfileMenu>
      </header>
      <nav className={`nav-rail${collapsed ? " is-collapsed" : ""}`} aria-label="주요 화면">
        <div className="nav-rail-head">
          <button className="brand-button" onClick={() => setScreen("home")} aria-label={`${copy.brandName} ${copy.menuHome}`}><BrandLogo size={36} /></button>
          <button className="nav-rail-toggle" onClick={toggle} aria-label={collapsed ? copy.navExpand : copy.navCollapse} aria-pressed={collapsed}><Icon name={collapsed ? "chevron" : "back"} size={20} /></button>
        </div>
        <button className={`nav-rail-create${creating ? " is-active" : ""}`} onClick={() => setScreen("form")} title={copy.navCreate} aria-label={copy.navCreate} aria-current={creating ? "page" : undefined}>
          <Icon name="plus" size={24} /><span className="nav-rail-label-wide">{copy.navCreate}</span><span className="nav-rail-label-phone">{copy.navCreateShort}</span>
        </button>
        <div className="nav-rail-items">
          {items.map(item => {
            const badge = item.badge ?? 0
            const badgeText = homeworkBadgeLabel(badge)
            const accessibleLabel = badge > 0 ? `${item.label}, 첨삭 대기 ${badge}건` : item.label
            return (
              <button key={item.key} className={`nav-rail-item${item.active ? " is-active" : ""}`} onClick={item.go} title={accessibleLabel} aria-label={accessibleLabel} aria-current={item.active ? "page" : undefined}>
                <Icon name={item.icon} size={24} />
                <span className="nav-rail-item-label">{item.label}</span>
                {badgeText && <span className="nav-rail-badge" aria-hidden="true">{badgeText}</span>}
              </button>
            )
          })}
        </div>
        <span className="shell-spacer" />
        {settingsEnabled && <button className={`nav-rail-item${screen === "settings" ? " is-active" : ""}`}
          title={copy.navSettings} aria-label={copy.navSettings} aria-current={screen === "settings" ? "page" : undefined}
          onClick={() => setScreen("settings")}>
          <Icon name="settings" size={24} /><span className="nav-rail-item-label">{copy.navSettings}</span>
        </button>}
        <ProfileMenu user={user} onLogout={onLogout} className="is-rail">
          <InitialAvatar name={user.name} size={42} />
          <span className="nav-rail-profile-text"><b>{user.name} {copy.roleTeacher}</b><small>{user.username}</small></span>
          <span className="nav-rail-profile-chevron"><Icon name="chevron" size={18} /></span>
        </ProfileMenu>
      </nav>
    </>
  )
}
