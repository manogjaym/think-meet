/** Builds an absolute share URL from the server's relative `/t/<token>` path. */
export function trialShareUrl(sharePath: string, origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "")
  const cleanPath = sharePath.startsWith("/") ? sharePath : `/${sharePath}`
  return `${cleanOrigin}${cleanPath}`
}

/** Formats an ISO lesson time range in Korea time for share copy and previews, e.g. "11월 28일 (토) 15:00". */
export function formatTrialWhen(startsAt: string): string {
  const date = new Date(startsAt)
  if (Number.isNaN(date.getTime())) return ""
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      month: "numeric",
      day: "numeric",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date).map(part => [part.type, part.value]),
  )
  return `${parts.month}월 ${parts.day}일 (${parts.weekday}) ${parts.hour}:${parts.minute}`
}

/** Standard SMS share message sent directly from the teacher's own phone/app (no server SMS cost). */
export function trialShareMessage(guestName: string, startsAt: string, url: string): string {
  const when = formatTrialWhen(startsAt)
  return `[ThinkMeet 무료체험 수업]\n${guestName} 학생 · ${when}\n아래 링크를 눌러 바로 입장해 주세요.\n${url}`
}

/** Platform-appropriate `sms:` URI (`&body=` on iOS/iPadOS, `?body=` elsewhere). */
export function trialSmsHref(guestName: string, startsAt: string, url: string, userAgent = ""): string {
  const body = encodeURIComponent(trialShareMessage(guestName, startsAt, url))
  const ios = /iPhone|iPad|iPod/i.test(userAgent)
  return `sms:${ios ? "&" : "?"}body=${body}`
}

/** Detects common Korean/social in-app WebViews where WebRTC getUserMedia often fails or lacks permissions. */
export function isInAppBrowser(userAgent: string): boolean {
  return /KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\/|DaumApps|Whale\/.*Mobile|; wv\)/i.test(userAgent)
}

/** Android Chrome intent URI to break out of an in-app browser; null on platforms without intent links. */
export function externalBrowserHref(currentUrl: string, userAgent: string): string | null {
  if (!/Android/i.test(userAgent)) return null
  try {
    const parsed = new URL(currentUrl)
    const scheme = parsed.protocol.replace(":", "")
    if (scheme !== "http" && scheme !== "https") return null
    return `intent://${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}#Intent;scheme=${scheme};package=com.android.chrome;end`
  } catch {
    return null
  }
}
