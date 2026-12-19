export type { Role } from "./generated/contracts"
export type Screen = "settings" | "home" | "class-notes" | "records" | "students" | "attendance" | "detail" | "form" | "prejoin" | "waiting" | "meeting" | "ended" | "exception" | "observe"
export type HomeState = "default" | "noHistory" | "noSchedule" | "empty" | "search" | "noSearch" | "loading" | "error"
export type Panel = "people" | "more" | "chat" | "invite" | "settings" | "content" | null
export type MeetingState = "solo" | "one" | "group" | "unstable" | "reconnecting"
