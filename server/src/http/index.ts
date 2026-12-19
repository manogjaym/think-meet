import { NotificationsController } from './notifications.controller'
import { ApkAccessGuard, ApkDownloadsController } from './apk-downloads.controller'
import { AttendanceController } from './attendance.controller'
import { AuthController } from './auth.controller'
import { ClassNotesController } from './class-notes.controller'
import { HomeworkController } from './homework.controller'
import { LessonsController } from './lessons.controller'
import { MaterialsController } from './materials.controller'
import { RecordingsController } from './recordings.controller'
import { InternalController, SystemController } from './system.controller'
import { TrialLessonsController } from './trial-lessons.controller'

/** All HTTP controllers; contracts/scripts/check.mjs verifies their routes against contracts/openapi.json. */
export const CONTROLLERS = [NotificationsController, SystemController, AuthController, LessonsController, TrialLessonsController, AttendanceController, MaterialsController, ClassNotesController, HomeworkController, RecordingsController, ApkDownloadsController, InternalController]
export { AuthGuard, TeacherUploadGuard, Public, CurrentUser } from './auth-guard'
export { ApkAccessGuard }
export { SystemController, InternalController, AuthController, LessonsController, TrialLessonsController, AttendanceController, MaterialsController, ClassNotesController, HomeworkController, RecordingsController, ApkDownloadsController }
