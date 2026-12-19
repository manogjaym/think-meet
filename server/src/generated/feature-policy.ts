// Generated from features/catalog.json and contracts/. Do not edit.
export const CONTRACT_REVISION = 28 as const;
export const CAPABILITY_HEADERS = {"platform":"X-ThinkMeet-Platform","revision":"X-ThinkMeet-Contract-Revision"} as const;
export type ClientPlatform = "web" | "android" | "ios";
export type FeatureDefinition = { readonly id: string; readonly stage: "baseline" | "planned" | "in-progress" | "ready"; readonly requiresRevision: number; readonly defaultEnabled: boolean; readonly platforms: readonly ClientPlatform[] };
export const FEATURE_DEFINITIONS = [
  {
    "id": "classroom.core",
    "stage": "baseline",
    "requiresRevision": 0,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "meeting.pip",
    "stage": "baseline",
    "requiresRevision": 0,
    "defaultEnabled": true,
    "platforms": [
      "android",
      "ios"
    ]
  },
  {
    "id": "meeting.remote-assistance",
    "stage": "in-progress",
    "requiresRevision": 4,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.subjects",
    "stage": "in-progress",
    "requiresRevision": 7,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.notes",
    "stage": "in-progress",
    "requiresRevision": 6,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.attendance",
    "stage": "in-progress",
    "requiresRevision": 8,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.prejoin",
    "stage": "in-progress",
    "requiresRevision": 9,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.lesson-modes",
    "stage": "in-progress",
    "requiresRevision": 10,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.textbook-picker",
    "stage": "in-progress",
    "requiresRevision": 11,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "meeting.participant-controls",
    "stage": "in-progress",
    "requiresRevision": 13,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.recording",
    "stage": "in-progress",
    "requiresRevision": 14,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.subject-storage",
    "stage": "in-progress",
    "requiresRevision": 15,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "meeting.remote-annotation",
    "stage": "in-progress",
    "requiresRevision": 16,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.repeat-schedule",
    "stage": "in-progress",
    "requiresRevision": 16,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.subject-switch",
    "stage": "in-progress",
    "requiresRevision": 17,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "meeting.private-lesson",
    "stage": "in-progress",
    "requiresRevision": 18,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "meeting.remote-control",
    "stage": "in-progress",
    "requiresRevision": 19,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "meeting.observer",
    "stage": "in-progress",
    "requiresRevision": 20,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.schedule",
    "stage": "in-progress",
    "requiresRevision": 21,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.homework",
    "stage": "in-progress",
    "requiresRevision": 22,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.schedule-edit",
    "stage": "in-progress",
    "requiresRevision": 23,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "app.version-update",
    "stage": "in-progress",
    "requiresRevision": 24,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.trial-lesson",
    "stage": "in-progress",
    "requiresRevision": 25,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "app.apk-downloads",
    "stage": "in-progress",
    "requiresRevision": 26,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android"
    ]
  },
  {
    "id": "teacher.notifications",
    "stage": "in-progress",
    "requiresRevision": 27,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  },
  {
    "id": "classroom.emoticons",
    "stage": "in-progress",
    "requiresRevision": 28,
    "defaultEnabled": true,
    "platforms": [
      "web",
      "android",
      "ios"
    ]
  }
] as const satisfies readonly FeatureDefinition[];
export type FeatureId = typeof FEATURE_DEFINITIONS[number]["id"];
export const FEATURE_IDS = {
  "ClassroomCore": "classroom.core",
  "MeetingPip": "meeting.pip",
  "MeetingRemoteAssistance": "meeting.remote-assistance",
  "ClassroomSubjects": "classroom.subjects",
  "ClassroomNotes": "classroom.notes",
  "ClassroomAttendance": "classroom.attendance",
  "ClassroomPrejoin": "classroom.prejoin",
  "ClassroomLessonModes": "classroom.lesson-modes",
  "ClassroomTextbookPicker": "classroom.textbook-picker",
  "MeetingParticipantControls": "meeting.participant-controls",
  "ClassroomRecording": "classroom.recording",
  "ClassroomSubjectStorage": "classroom.subject-storage",
  "MeetingRemoteAnnotation": "meeting.remote-annotation",
  "ClassroomRepeatSchedule": "classroom.repeat-schedule",
  "ClassroomSubjectSwitch": "classroom.subject-switch",
  "MeetingPrivateLesson": "meeting.private-lesson",
  "MeetingRemoteControl": "meeting.remote-control",
  "MeetingObserver": "meeting.observer",
  "ClassroomSchedule": "classroom.schedule",
  "ClassroomHomework": "classroom.homework",
  "ClassroomScheduleEdit": "classroom.schedule-edit",
  "AppVersionUpdate": "app.version-update",
  "ClassroomTrialLesson": "classroom.trial-lesson",
  "AppApkDownloads": "app.apk-downloads",
  "TeacherNotifications": "teacher.notifications",
  "ClassroomEmoticons": "classroom.emoticons"
} as const satisfies Record<string, FeatureId>;
export const HTTP_OPERATIONS: readonly { id: string; method: string; path: string; feature?: string; cleanup?: boolean }[] = [
  {
    "id": "health",
    "method": "GET",
    "path": "/api/v1/health"
  },
  {
    "id": "capabilities",
    "method": "GET",
    "path": "/api/v1/capabilities"
  },
  {
    "id": "authMe",
    "method": "GET",
    "path": "/api/v1/auth/me"
  },
  {
    "id": "authLogin",
    "method": "POST",
    "path": "/api/v1/auth/login"
  },
  {
    "id": "authLogout",
    "method": "POST",
    "path": "/api/v1/auth/logout"
  },
  {
    "id": "listStudents",
    "method": "GET",
    "path": "/api/v1/students",
    "feature": "classroom.core"
  },
  {
    "id": "listStudentAttendance",
    "method": "GET",
    "path": "/api/v1/students/{studentId}/attendance",
    "feature": "classroom.attendance"
  },
  {
    "id": "saveStudentAttendance",
    "method": "PUT",
    "path": "/api/v1/students/{studentId}/attendance/{lessonId}",
    "feature": "classroom.attendance"
  },
  {
    "id": "listTeacherSubjects",
    "method": "GET",
    "path": "/api/v1/subjects",
    "feature": "classroom.subjects"
  },
  {
    "id": "listLessons",
    "method": "GET",
    "path": "/api/v1/lessons",
    "feature": "classroom.core"
  },
  {
    "id": "createLesson",
    "method": "POST",
    "path": "/api/v1/lessons",
    "feature": "classroom.core"
  },
  {
    "id": "createLessonSeries",
    "method": "POST",
    "path": "/api/v1/lesson-series",
    "feature": "classroom.repeat-schedule"
  },
  {
    "id": "createLessonSchedule",
    "method": "POST",
    "path": "/api/v1/lesson-schedules",
    "feature": "classroom.schedule"
  },
  {
    "id": "resolveLesson",
    "method": "GET",
    "path": "/api/v1/join/{code}",
    "feature": "classroom.core"
  },
  {
    "id": "getLesson",
    "method": "GET",
    "path": "/api/v1/lessons/{id}",
    "feature": "classroom.core"
  },
  {
    "id": "updateLesson",
    "method": "PATCH",
    "path": "/api/v1/lessons/{id}",
    "feature": "classroom.core"
  },
  {
    "id": "cancelLesson",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/cancel",
    "feature": "classroom.core"
  },
  {
    "id": "rescheduleLesson",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/reschedule",
    "feature": "classroom.schedule"
  },
  {
    "id": "connectedLesson",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/connected",
    "feature": "classroom.core"
  },
  {
    "id": "endLesson",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/end",
    "cleanup": true
  },
  {
    "id": "switchLessonSubject",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/subject-switch",
    "feature": "classroom.subject-switch"
  },
  {
    "id": "joinLesson",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/join",
    "feature": "classroom.core"
  },
  {
    "id": "leaveLesson",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/leave",
    "cleanup": true
  },
  {
    "id": "kickParticipant",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/kick",
    "feature": "classroom.core"
  },
  {
    "id": "inviteStudents",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/invites",
    "feature": "classroom.core"
  },
  {
    "id": "getSnapshot",
    "method": "GET",
    "path": "/api/v1/lessons/{id}/snapshot",
    "feature": "classroom.core"
  },
  {
    "id": "listMaterials",
    "method": "GET",
    "path": "/api/v1/materials",
    "feature": "classroom.core"
  },
  {
    "id": "uploadMaterial",
    "method": "POST",
    "path": "/api/v1/materials",
    "feature": "classroom.core"
  },
  {
    "id": "deleteMaterial",
    "method": "DELETE",
    "path": "/api/v1/materials/{id}",
    "feature": "classroom.core"
  },
  {
    "id": "getMaterialContent",
    "method": "GET",
    "path": "/api/v1/materials/{id}/content",
    "feature": "classroom.core"
  },
  {
    "id": "livekitWebhook",
    "method": "POST",
    "path": "/api/v1/webhooks/livekit"
  },
  {
    "id": "getClassNoteTarget",
    "method": "GET",
    "path": "/api/v1/class-notes/target",
    "feature": "classroom.notes"
  },
  {
    "id": "listClassNoteWorksheets",
    "method": "GET",
    "path": "/api/v1/class-notes/worksheets",
    "feature": "classroom.notes"
  },
  {
    "id": "submitClassNoteWorksheet",
    "method": "POST",
    "path": "/api/v1/class-notes/lessons/{id}/worksheets",
    "feature": "classroom.notes"
  },
  {
    "id": "submitClassNoteCorrection",
    "method": "POST",
    "path": "/api/v1/class-notes/worksheets/{id}/correction",
    "feature": "classroom.notes"
  },
  {
    "id": "listClassNoteCaptures",
    "method": "GET",
    "path": "/api/v1/class-notes/captures",
    "feature": "classroom.notes"
  },
  {
    "id": "saveClassNoteCapture",
    "method": "POST",
    "path": "/api/v1/class-notes/lessons/{id}/captures",
    "feature": "classroom.notes"
  },
  {
    "id": "getClassNoteImage",
    "method": "GET",
    "path": "/api/v1/class-notes/images/{id}",
    "feature": "classroom.notes"
  },
  {
    "id": "getPrejoinStatus",
    "method": "GET",
    "path": "/api/v1/lessons/{id}/prejoin",
    "feature": "classroom.prejoin"
  },
  {
    "id": "renewPrejoinWait",
    "method": "PUT",
    "path": "/api/v1/lessons/{id}/waiting/{clientId}",
    "feature": "classroom.prejoin"
  },
  {
    "id": "clearPrejoinWait",
    "method": "DELETE",
    "path": "/api/v1/lessons/{id}/waiting/{clientId}",
    "feature": "classroom.prejoin"
  },
  {
    "id": "createLessonRecording",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/recordings",
    "feature": "classroom.recording"
  },
  {
    "id": "listLessonRecordings",
    "method": "GET",
    "path": "/api/v1/recordings",
    "feature": "classroom.recording"
  },
  {
    "id": "uploadLessonRecordingChunk",
    "method": "PUT",
    "path": "/api/v1/recordings/{id}/content",
    "feature": "classroom.recording"
  },
  {
    "id": "getLessonRecordingContent",
    "method": "GET",
    "path": "/api/v1/recordings/{id}/content",
    "feature": "classroom.recording"
  },
  {
    "id": "listObservations",
    "method": "GET",
    "path": "/api/v1/observations",
    "feature": "meeting.observer"
  },
  {
    "id": "observeLesson",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/observe",
    "feature": "meeting.observer"
  },
  {
    "id": "getHomeworkTarget",
    "method": "GET",
    "path": "/api/v1/homework/target",
    "feature": "classroom.homework"
  },
  {
    "id": "listHomework",
    "method": "GET",
    "path": "/api/v1/homework",
    "feature": "classroom.homework"
  },
  {
    "id": "listHomeworkStudents",
    "method": "GET",
    "path": "/api/v1/homework/students",
    "feature": "classroom.homework"
  },
  {
    "id": "submitHomeworkPage",
    "method": "POST",
    "path": "/api/v1/homework/{id}/pages",
    "feature": "classroom.homework"
  },
  {
    "id": "setHomeworkSubject",
    "method": "POST",
    "path": "/api/v1/homework/{id}/subject",
    "feature": "classroom.homework"
  },
  {
    "id": "openHomeworkMaterial",
    "method": "POST",
    "path": "/api/v1/homework/{id}/material",
    "feature": "classroom.homework"
  },
  {
    "id": "getHomeworkMarking",
    "method": "GET",
    "path": "/api/v1/homework/pages/{id}/marking",
    "feature": "classroom.homework"
  },
  {
    "id": "saveHomeworkMarking",
    "method": "PUT",
    "path": "/api/v1/homework/pages/{id}/marking",
    "feature": "classroom.homework"
  },
  {
    "id": "replaceLessonSchedule",
    "method": "PUT",
    "path": "/api/v1/lesson-schedules/{seriesId}",
    "feature": "classroom.schedule-edit"
  },
  {
    "id": "cancelLessonSchedule",
    "method": "DELETE",
    "path": "/api/v1/lesson-schedules/{seriesId}",
    "feature": "classroom.schedule-edit"
  },
  {
    "id": "createTrialLesson",
    "method": "POST",
    "path": "/api/v1/trial-lessons",
    "feature": "classroom.trial-lesson"
  },
  {
    "id": "getTrialLessonLink",
    "method": "GET",
    "path": "/api/v1/lessons/{id}/trial-link",
    "feature": "classroom.trial-lesson"
  },
  {
    "id": "rotateTrialLessonLink",
    "method": "POST",
    "path": "/api/v1/lessons/{id}/trial-link/rotate",
    "feature": "classroom.trial-lesson"
  },
  {
    "id": "getTrialLesson",
    "method": "GET",
    "path": "/api/v1/trial/{token}",
    "feature": "classroom.trial-lesson"
  },
  {
    "id": "enterTrialLesson",
    "method": "POST",
    "path": "/api/v1/trial/{token}/enter",
    "feature": "classroom.trial-lesson"
  },
  {
    "id": "unlockApkDownloads",
    "method": "POST",
    "path": "/api/v1/apks/unlock",
    "feature": "app.apk-downloads"
  },
  {
    "id": "lockApkDownloads",
    "method": "POST",
    "path": "/api/v1/apks/lock",
    "feature": "app.apk-downloads"
  },
  {
    "id": "listApkDownloads",
    "method": "GET",
    "path": "/api/v1/apks",
    "feature": "app.apk-downloads"
  },
  {
    "id": "uploadApkDownload",
    "method": "POST",
    "path": "/api/v1/apks",
    "feature": "app.apk-downloads"
  },
  {
    "id": "downloadApkFile",
    "method": "GET",
    "path": "/api/v1/apks/{name}/download",
    "feature": "app.apk-downloads"
  },
  {
    "id": "deleteApkDownload",
    "method": "DELETE",
    "path": "/api/v1/apks/{name}",
    "feature": "app.apk-downloads"
  },
  {
    "id": "getTeacherNotifications",
    "method": "GET",
    "path": "/api/v1/teacher/notifications",
    "feature": "teacher.notifications"
  },
  {
    "id": "updateNotificationSetting",
    "method": "PUT",
    "path": "/api/v1/teacher/notifications",
    "feature": "teacher.notifications"
  }
];
const COMMAND_FEATURES: Record<string, string | undefined> = {"lesson.start":"classroom.lesson-modes","lesson.mode.set":"classroom.lesson-modes","lesson.private.set":"meeting.private-lesson","chat.send":"classroom.core","hand.set":"classroom.core","share.start":"classroom.core","share.stop":undefined,"media.update":"classroom.core","document.page":"classroom.core","document.open":"classroom.textbook-picker","stroke.add":"classroom.core","stroke.erase":"classroom.core","annotation.undo":"classroom.core","annotation.redo":"classroom.core","annotation.clear":"classroom.core","assistance.request":"meeting.remote-assistance","assistance.respond":"meeting.remote-assistance","assistance.start":"meeting.remote-assistance","assistance.geometry":"meeting.remote-assistance","assistance.stop":undefined,"assistance.control.request":"meeting.remote-control","assistance.control.respond":"meeting.remote-control","assistance.control.stop":undefined,"participant.control":"meeting.participant-controls"};
const EVENT_FEATURES: Record<string, string | undefined> = {"subscribe":"classroom.core","command":undefined,"stroke.preview":"classroom.core","snapshot":undefined,"lessons:changed":undefined,"room:error":undefined,"session:replaced":undefined,"assistance.pointer":"meeting.remote-assistance","assistance.input":"meeting.remote-control","participant.media":"meeting.participant-controls","annotation.emoticon":"classroom.emoticons"};

function matchingOperation(method: string, input: string) {
  const route = input.split("?")[0].replace(/\/$/, "");
  const absolute = route.startsWith("/api/v1/") ? route : "/api/v1" + (route.startsWith("/") ? route : "/" + route);
  const parts = absolute.split("/");
  return HTTP_OPERATIONS.find(op => op.method === method.toUpperCase() && op.path.split("/").length === parts.length && op.path.split("/").every((part, index) => (part.startsWith("{") || part.startsWith(":")) ? Boolean(parts[index]) : part === parts[index]));
}
export const featureForHttp = (method: string, path: string): string | undefined => matchingOperation(method, path)?.feature;
export const isKnownHttpOperation = (method: string, path: string): boolean => matchingOperation(method, path) !== undefined;
export function featureForEvent(event: string, payload?: Record<string, unknown>): string | undefined {
  return event === "command" ? COMMAND_FEATURES[String(payload?.type)] : EVENT_FEATURES[event];
}
export function isKnownEvent(event: string, payload?: Record<string, unknown>): boolean {
  return event === "command" ? Object.prototype.hasOwnProperty.call(COMMAND_FEATURES, String(payload?.type)) : Object.prototype.hasOwnProperty.call(EVENT_FEATURES, event);
}
export const isKnownFeature = (id: string): boolean => FEATURE_DEFINITIONS.some(feature => feature.id === id);
export const baselineFeatureIds: readonly string[] = FEATURE_DEFINITIONS.filter(f => f.stage === "baseline" && f.defaultEnabled).map(f => f.id);
export function baselineFeatures(platform: string): Record<string, boolean> {
  return Object.fromEntries(FEATURE_DEFINITIONS.map(f => [f.id, f.stage === "baseline" && f.defaultEnabled && (f.platforms as readonly string[]).includes(platform)]));
}
