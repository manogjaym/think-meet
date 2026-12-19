package com.woongjin.thinkmeet.ui

import com.woongjin.thinkmeet.data.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.platform.lessonRecordingSupported
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.datetime.*
import kotlin.time.Instant
import kotlin.uuid.ExperimentalUuidApi
import kotlin.uuid.Uuid

sealed interface Route {
    data object Home : Route
    data object Settings : Route
    /** classroom.schedule: the member list that starts a new schedule. */
    data object Create : Route
    /** classroom.trial-lesson: one-off trial lesson creation for a non-member guest. */
    data object TrialCreate : Route
    /** classroom.schedule: the schedule form of one member. */
    data class Schedule(val student: User, /** classroom.schedule-edit: the member's weekly schedule being changed. */ val series: MemberSchedule? = null) : Route
    data class Notes(val tab: NotesTab) : Route
    /** The teacher's finished lessons (수업 기록). */
    data object Records : Route
    data object Students : Route
    /** One member's detail (회원 · 출결) on [tab]. */
    data class Attendance(val student: User, val tab: MemberTab = MemberTab.Attendance) : Route

    sealed interface ForLesson : Route { val lesson: Lesson }
    /** [back]: the list this lesson was opened from; without it, back returns home. */
    data class Detail(override val lesson: Lesson, val back: Route? = null) : ForLesson
    /** classroom.schedule: change or cancel one scheduled lesson. */
    data class Edit(override val lesson: Lesson) : ForLesson
    /** [fromDetail]: opened from the lesson detail, so back returns there instead of home (web: location.state.from). */
    data class Prejoin(override val lesson: Lesson, val fromDetail: Boolean = false) : ForLesson
    data class Waiting(override val lesson: Lesson) : ForLesson
    /**
     * [switched]: this admission continues a lesson whose subject the teacher changed (classroom.subject-switch).
     * [continued]: the admitted lesson continued in place as this lesson (same media room and admission).
     */
    data class Meeting(val admission: JoinResult, val switched: Boolean = false, val continued: Lesson? = null) : ForLesson {
        init { require(!admission.waiting) }
        override val lesson: Lesson get() = continued ?: admission.lesson
    }
    data class Ended(override val lesson: Lesson) : ForLesson
    /** meeting.observer: the read-only lesson of an admin or parent account. */
    data class Observe(override val lesson: Lesson) : ForLesson
}

private fun Route.refreshFrom(lessons: List<Lesson>): Route {
    if (this !is Route.ForLesson) return this
    val current = lessons.find { it.id == lesson.id } ?: return this
    return when (this) {
        is Route.Detail -> copy(lesson = current)
        is Route.Edit -> copy(lesson = current)
        is Route.Prejoin -> copy(lesson = current)
        is Route.Waiting -> copy(lesson = current)
        is Route.Meeting -> if (continued != null) copy(continued = current) else copy(admission = admission.copy(lesson = current))
        is Route.Ended -> copy(lesson = current)
        is Route.Observe -> this
    }
}

data class AppUiState(
    val loading: Boolean = true,
    val busy: Boolean = false,
    val user: User? = null,
    val lessons: List<Lesson> = emptyList(),
    val students: List<User> = emptyList(),
    /** classroom.homework: total unmarked homework count across the teacher's roster for the nav badge. */
    val pendingHomeworkCount: Int = 0,
    /** meeting.observer: lessons an admin or parent account may watch (empty for members). */
    val observations: List<ObservationLesson> = emptyList(),
    /** meeting.observer: why the last observation ended, shown on the observation list. */
    val observerNotice: String? = null,
    val route: Route = Route.Home,
    val error: String? = null,
    /** Short confirmation of a save that returned to another screen (web: Toast). Not an error. */
    val notice: String? = null,
    val camera: Boolean = true,
    val microphone: Boolean = false,
    /** The owner chose to record the screen for the next admission from prejoin. */
    val recordLesson: Boolean = false,
    /** After a subject change while recording: ask again in the new lesson, since the OS capture ended with the old one. */
    val recordPrompt: Boolean = false,
)

/** One owner for requests and admission: repeated taps cannot rotate a live admission token. */
class AppState(val api: ThinkMeetApi, private val scope: CoroutineScope) {
    private val mutable = MutableStateFlow(AppUiState())
    val state = mutable.asStateFlow()
    val capabilities = api.capabilities
    fun supportsFeature(feature: String): Boolean = api.supportsFeature(feature)
    private var waitingJob: Job? = null
    private var sessionJob: Job? = null
    private var operationJob: Job? = null
    private var postMeetingJob: Job? = null
    private var homeworkBadgeJob: Job? = null
    private var operationVersion = 0L
    private var sessionVersion = 0L
    private var closed = false
    private val refreshLock = kotlinx.coroutines.sync.Mutex()
    private val authObserver = scope.launch {
        api.authExpired.collect { message ->
            if (state.value.user != null) expireSession(message)
        }
    }
    private val capabilityJob = scope.launch {
        while (isActive) { api.refreshCapabilities(); delay(CapabilityRefreshIntervalMillis) }
    }
    /** Device recordings upload for the signed-in teacher only and pause while signed out. */
    val recordings = RecordingUploads(api, scope)
    private val recordingObserver = scope.launch {
        state.map { it.user?.takeIf { user -> user.isTeacher }?.id }.distinctUntilChanged().collect { recordings.attach(it) }
    }
    private val homeworkBadgeObserver = scope.launch {
        combine(
            state.map { it.user?.takeIf { user -> user.isTeacher }?.id }.distinctUntilChanged(),
            api.capabilities.map { it.supports(ContractProtocol.FeatureIds.ClassroomNotes) && it.supports(ContractProtocol.FeatureIds.ClassroomHomework) }.distinctUntilChanged(),
        ) { teacherId, enabled -> teacherId to enabled }.distinctUntilChanged().collect { (teacherId, enabled) ->
            homeworkBadgeJob?.cancel(); homeworkBadgeJob = null
            if (teacherId != null && enabled) refreshPendingHomework()
            else mutable.update { if (it.pendingHomeworkCount == 0) it else it.copy(pendingHomeworkCount = 0) }
        }
    }

    init { restore() }

    private fun work(block: suspend () -> Unit) {
        if (closed) return
        val before = mutable.value
        // Claim the action before launching: two taps in the same UI frame cannot both join.
        if (before.busy || !mutable.compareAndSet(before, before.copy(busy = true, error = null))) return
        val version = ++operationVersion
        operationJob = scope.launch(start = CoroutineStart.LAZY) {
            try { block() }
            catch (e: CancellationException) { throw e }
            catch (e: Throwable) { handleFailure(e) }
            finally {
                if (version == operationVersion && !closed) mutable.update { it.copy(busy = false, loading = false) }
            }
        }.also { it.start() }
    }

    private fun cancelWork() {
        operationVersion++
        operationJob?.cancel(); operationJob = null
        mutable.update { it.copy(busy = false, loading = false) }
    }

    private fun expireSession(message: String) {
        sessionVersion++
        sessionJob?.cancel(); sessionJob = null
        cancelWaiting()
        postMeetingJob?.cancel(); postMeetingJob = null
        homeworkBadgeJob?.cancel(); homeworkBadgeJob = null
        cancelWork()
        mutable.value = AppUiState(loading = false, error = message)
    }

    private fun handleFailure(error: Throwable) {
        if (error is ApiError && error.status == 401 && error.code != "INVALID_CREDENTIALS" && state.value.user != null) {
            expireSession(error.message)
        } else if (!closed) mutable.update { it.copy(error = error.message ?: "요청을 처리하지 못했어요.") }
    }

    fun restore() = work {
        val user = try { api.me() } catch (e: ApiError) {
            if (e.status == 401) null else throw e
        }
        if (user == null) {
            sessionVersion++
            sessionJob?.cancel(); cancelWaiting()
            mutable.value = AppUiState(loading = false, busy = true)
        } else {
            sessionVersion++
            mutable.update { it.copy(user = user) }
            refresh(); watchHome()
        }
    }

    fun login(username: String, password: String) = work {
        val user = api.login(username.trim(), password)
        sessionVersion++
        mutable.value = AppUiState(loading = false, busy = true, user = user)
        refresh(); watchHome()
    }

    @OptIn(FlowPreview::class)
    private fun watchHome() {
        sessionJob?.cancel()
        sessionJob = scope.launch {
            state.map { state ->
                val visible = when (state.route) {
                    // Records, notes and member screens are read from the lesson list, so they follow it too.
                    Route.Home, Route.Settings, is Route.Detail, is Route.Notes, Route.Records, Route.Students, is Route.Attendance -> true
                    else -> false
                }
                state.user?.id to visible
            }
                .distinctUntilChanged().collectLatest { (userId, visible) ->
                    if (userId == null || !visible) return@collectLatest
                    coroutineScope {
                        val socket = api.realtime(this)
                        suspend fun updateLessons() {
                            try { refresh() }
                            catch (e: CancellationException) { throw e }
                            catch (e: Throwable) { handleFailure(e) }
                        }
                        val changes = launch { socket.lessonsChanged.debounce(500).collect { updateLessons() } }
                        try {
                            while (isActive) { delay(15_000); updateLessons() }
                        } finally { changes.cancel(); socket.close() }
                    }
                }
        }
    }

    private fun homeworkBadgeSupported(): Boolean =
        supportsFeature(ContractProtocol.FeatureIds.ClassroomNotes) && supportsFeature(ContractProtocol.FeatureIds.ClassroomHomework)

    fun updatePendingHomework(rows: List<HomeworkStudent>) {
        if (closed || state.value.user?.isTeacher != true || !homeworkBadgeSupported()) return
        val count = pendingHomeworkTotal(rows)
        mutable.update { if (it.pendingHomeworkCount == count) it else it.copy(pendingHomeworkCount = count) }
    }

    fun refreshPendingHomework() {
        if (closed) return
        val user = state.value.user?.takeIf { it.isTeacher } ?: return
        if (!homeworkBadgeSupported()) return
        val version = sessionVersion
        homeworkBadgeJob?.cancel()
        homeworkBadgeJob = scope.launch {
            val count = try { pendingHomeworkTotal(api.homeworkStudents()) }
            catch (e: CancellationException) { throw e }
            catch (_: Throwable) { return@launch }
            currentCoroutineContext().ensureActive()
            mutable.update { old ->
                if (version != sessionVersion || old.user?.id != user.id || closed) old
                else old.copy(pendingHomeworkCount = count)
            }
        }
    }

    suspend fun refresh() {
        refreshLock.lock()
        try {
            val user = state.value.user ?: return
            val version = sessionVersion
            if (user.isObserver) {
                // meeting.observer: observers are not lesson members; an unsupported server leaves the list empty.
                val feature = ContractProtocol.FeatureIds.MeetingObserver
                // Right after sign-in the capability answer may still be loading; ask once before giving up.
                val rows = if (supportsFeature(feature) || api.refreshCapabilities().supports(feature)) api.observations() else emptyList()
                currentCoroutineContext().ensureActive()
                mutable.update { old ->
                    if (version != sessionVersion || old.user?.id != user.id || closed) old else old.copy(observations = rows, error = null)
                }
                return
            }
            coroutineScope {
                val lessons = async { api.lessons() }
                val students = async { if (user.role == "teacher") api.students() else emptyList() }
                val pendingHomework = async {
                    if (user.isTeacher && homeworkBadgeSupported()) {
                        try { pendingHomeworkTotal(api.homeworkStudents()) }
                        catch (e: CancellationException) { throw e }
                        catch (_: Throwable) { null }
                    } else 0
                }
                val rows = lessons.await(); val roster = students.await(); val pendingCount = pendingHomework.await()
                currentCoroutineContext().ensureActive()
                mutable.update { old ->
                    if (version != sessionVersion || old.user?.id != user.id || closed) old
                    else old.copy(
                        lessons = rows,
                        students = roster,
                        pendingHomeworkCount = pendingCount ?: old.pendingHomeworkCount,
                        route = old.route.refreshFrom(rows),
                        error = null,
                    )
                }
            }
        } finally { refreshLock.unlock() }
    }

    fun reload() = work { refresh() }
    fun dismissError() { mutable.update { it.copy(error = null) } }
    fun dismissNotice() { mutable.update { it.copy(notice = null) } }
    fun logout() = work {
        api.logout()
        sessionVersion++
        sessionJob?.cancel(); cancelWaiting(); postMeetingJob?.cancel(); homeworkBadgeJob?.cancel(); homeworkBadgeJob = null
        mutable.value = AppUiState(loading = false, busy = true)
    }
    fun home() {
        show(Route.Home)
        reload()
    }
    /** [back]: the records or member screen the lesson was opened from. */
    fun open(lesson: Lesson, back: Route? = null) = openLesson(lesson) { Route.Detail(it, back) }
    /** Returns to a list screen that opened a detail. */
    internal fun back(route: Route) = show(route)
    /** meeting.observer: opens the read-only lesson; the screen requests its own hidden admission. */
    fun observe(lesson: Lesson) {
        cancelWork(); cancelWaiting()
        mutable.update { it.copy(route = Route.Observe(lesson), error = null, observerNotice = null) }
    }
    /** meeting.observer: back to the observation list, with [notice] when the lesson ended or access was lost. */
    fun observerExit(notice: String?) {
        if (state.value.route !is Route.Observe) return
        mutable.update { it.copy(route = Route.Home, observerNotice = notice) }
        reload()
    }
    fun prejoin(lesson: Lesson) {
        chooseRecording(false)
        val fromDetail = state.value.route is Route.Detail
        openLesson(lesson) { Route.Prejoin(it, fromDetail) }
    }

    private fun openLesson(lesson: Lesson, destination: (Lesson) -> Route.ForLesson) = work {
        cancelWaiting()
        val fetched = api.lesson(lesson.id)
        currentCoroutineContext().ensureActive()
        mutable.update { it.copy(route = destination(fetched)) }
    }
    internal fun notes(tab: NotesTab) {
        show(Route.Notes(tab))
        if (tab == NotesTab.Records) reload()
    }
    internal fun settings() = show(Route.Settings)
    internal fun records() { show(Route.Records); reload() }
    internal fun attendanceStudents() { show(Route.Students); reload() }
    internal fun studentAttendance(student: User, tab: MemberTab = MemberTab.Attendance) = show(Route.Attendance(student, tab))
    /** classroom.schedule: choose the member of a new schedule, then make it, or change one lesson. */
    fun form() = show(Route.Create)
    fun trialCreate() = show(Route.TrialCreate)
    fun finishTrialCreate(notice: String) = work {
        refresh()
        mutable.update { it.copy(route = Route.Home, notice = notice, error = null) }
    }
    fun schedule(student: User, series: MemberSchedule? = null) = show(Route.Schedule(student, series))
    fun edit(lesson: Lesson) = show(Route.Edit(lesson))

    private fun show(route: Route) {
        cancelWork(); cancelWaiting()
        mutable.update { it.copy(route = route, error = null, notice = null) }
    }

    fun detail() {
        val current = state.value.route as? Route.ForLesson ?: return
        show(Route.Detail(current.lesson))
    }
    internal fun prejoinUnavailable(lessonId: String, status: String? = null, message: String? = null) {
        val route = state.value.route as? Route.Prejoin ?: return
        if (route.lesson.id != lessonId) return
        if (status == "ENDED" || status == "CANCELLED") show(Route.Ended(route.lesson.copy(status = status)))
        else {
            // Home rows open prejoin directly; only a visit that started on the detail screen returns to it.
            show(if (route.fromDetail) Route.Detail(route.lesson) else Route.Home)
            mutable.update { it.copy(error = message) }
        }
    }
    /** Only the lesson owner is asked, on a device that can record its own screen. */
    fun asksRecording(lesson: Lesson): Boolean = state.value.user?.let(lesson::isOwner) == true && lesson.canJoin &&
        supportsFeature(ContractProtocol.FeatureIds.ClassroomRecording) && lessonRecordingSupported()
    fun chooseRecording(record: Boolean) { mutable.update { it.copy(recordLesson = record) } }
    fun devices(camera: Boolean, microphone: Boolean) { mutable.update { it.copy(camera = camera, microphone = microphone) } }
    fun joinCode(value: String) = work {
        if (state.value.route is Route.Meeting) return@work
        val code = parseJoinCode(value, api.origin)
        val lesson = api.byCode(code)
        currentCoroutineContext().ensureActive()
        if (state.value.route is Route.Meeting) return@work
        cancelWaiting()
        mutable.update { it.copy(route = Route.Prejoin(lesson)) }
    }
    /** classroom.schedule: back to the schedule with a short notice of what was saved (web: scheduleDone). */
    private suspend fun scheduleDone(notice: String) {
        // Leaving the screen cancels the request, so the notice never lands on another screen.
        currentCoroutineContext().ensureActive()
        mutable.update { it.copy(route = Route.Home, notice = notice) }
        refresh()
    }
    /** classroom.schedule: makes the lessons of the member whose form is open. A server error (e.g. an overlap) stays on the form. */
    fun createSchedule(input: LessonScheduleInput) = work {
        val route = state.value.route as? Route.Schedule ?: return@work
        val result = api.createLessonSchedule(input)
        val text = if (result.skipped.isEmpty()) DesignContent.ScheduleCreated else DesignContent.ScheduleCreatedSkipped
        scheduleDone(text.fill("name" to route.student.name, "count" to result.lessons.size, "skipped" to result.skipped.size))
    }
    /** classroom.schedule-edit: back to the member's 출결 tab with a short notice of what was saved. */
    private suspend fun memberScheduleDone(student: User, notice: String) {
        currentCoroutineContext().ensureActive()
        mutable.update { it.copy(route = Route.Attendance(student), notice = notice) }
        refresh()
    }
    /** classroom.schedule-edit: changes the weekly schedule on the form from the next lesson on. A server error stays on the form. */
    fun replaceSchedule(input: LessonScheduleInput) = work {
        val route = state.value.route as? Route.Schedule ?: return@work
        val series = route.series ?: return@work
        val result = api.replaceLessonSchedule(series.seriesId, input)
        memberScheduleDone(route.student, DesignContent.ScheduleEditSaved.fill("name" to route.student.name, "count" to result.lessons.size))
    }
    /** classroom.schedule-edit: cancels every lesson of the schedule that has not started yet. */
    fun cancelSchedule() = work {
        val route = state.value.route as? Route.Schedule ?: return@work
        val series = route.series ?: return@work
        api.cancelLessonSchedule(series.seriesId)
        memberScheduleDone(route.student, DesignContent.ScheduleDeleted.fill("name" to route.student.name))
    }
    /** classroom.schedule: moves the lesson on the change screen; [scope] is ONE or FOLLOWING. */
    fun reschedule(startsAt: String, scope: LessonRescheduleScope) = work {
        val route = state.value.route as? Route.Edit ?: return@work
        val moved = api.rescheduleLesson(route.lesson.id, LessonRescheduleInput(startsAt, scope)).lessons
        val text = if (moved.size > 1) DesignContent.ChangeSavedMany else DesignContent.ChangeSaved
        scheduleDone(text.fill("name" to lessonPeople(route.lesson), "count" to moved.size))
    }
    /** Cancels the scheduled lesson shown on the detail screen, or the one on the change screen (then returns home with a notice). */
    fun cancel() = work {
        val route = state.value.route
        val target = when (route) { is Route.Detail -> route.lesson; is Route.Edit -> route.lesson; else -> return@work }
        val lesson = api.cancel(target.id)
        if (route is Route.Edit) return@work scheduleDone(DesignContent.ChangeCancelled.fill("name" to lessonPeople(target)))
        mutable.update { it.copy(route = Route.Detail(lesson)) }
        refresh()
    }
    fun join() = work {
        val prejoin = state.value.route as? Route.Prejoin ?: return@work
        val result = api.join(prejoin.lesson.id)
        currentCoroutineContext().ensureActive()
        val route = admissionRoute(result)
        mutable.update { it.copy(route = route, error = null) }
        if (route is Route.Waiting) waitForTeacher(route.lesson.id)
    }

    private fun admissionRoute(result: JoinResult): Route.ForLesson =
        if (result.waiting) Route.Waiting(result.lesson) else Route.Meeting(result)

    private fun cancelWaiting() {
        waitingJob?.cancel()
        waitingJob = null
    }

    @OptIn(ExperimentalUuidApi::class)
    private fun waitForTeacher(id: String) {
        cancelWaiting()
        val userId = state.value.user?.id ?: return
        val version = sessionVersion
        waitingJob = scope.launch {
            val realtime = api.realtime(this, id)
            val admissionLock = kotlinx.coroutines.sync.Mutex()
            fun waitingRoute(): Route.Waiting? {
                val current = state.value
                if (version != sessionVersion || current.user?.id != userId) return null
                return (current.route as? Route.Waiting)?.takeIf { it.lesson.id == id }
            }
            suspend fun consider(lesson: Lesson) {
                admissionLock.lock()
                try {
                    if (waitingRoute() == null) return
                    if (lesson.status in listOf("ENDED", "CANCELLED")) {
                        mutable.update { it.copy(route = Route.Ended(lesson), error = null) }
                        return
                    }
                    mutable.update { it.copy(route = Route.Waiting(lesson), error = null) }
                    if (lesson.status == "LIVE") {
                        // Socket broadcasts and fallback polls share one admission gate.
                        val result = api.join(id)
                        currentCoroutineContext().ensureActive()
                        if (waitingRoute() != null) mutable.update { it.copy(route = admissionRoute(result), error = null) }
                    }
                } finally { admissionLock.unlock() }
            }
            val updates = launch {
                realtime.snapshot.filterNotNull().collect { snapshot ->
                    try { consider(snapshot.lesson) }
                    catch (e: CancellationException) { throw e }
                    catch (e: Throwable) { handleFailure(e) }
                }
            }
            val presence = launch {
                if (state.value.user?.role != "student") return@launch
                val clientId = Uuid.random().toString()
                var registered = false
                try {
                    while (isActive && waitingRoute() != null) {
                        if (supportsFeature(ContractProtocol.FeatureIds.ClassroomPrejoin)) {
                            registered = true
                            withTimeoutOrNull(4_000) {
                                try { api.setPrejoinWait(id, clientId, active = true) }
                                catch (cancelled: CancellationException) { throw cancelled }
                                catch (_: ApiError) { /* Lesson polling handles admission and access errors. */ }
                            }
                        }
                        delay(5_000)
                    }
                } finally {
                    if (registered) withContext(NonCancellable) {
                        withTimeoutOrNull(4_000) {
                            try { api.setPrejoinWait(id, clientId, active = false) }
                            catch (cancelled: CancellationException) { throw cancelled }
                            catch (_: ApiError) { /* The server expires the waiting record. */ }
                        }
                    }
                }
            }
            try {
                while (isActive && waitingRoute() != null) {
                    try { consider(api.lesson(id)) }
                    catch (e: CancellationException) { throw e }
                    catch (e: ApiError) {
                        val waiting = waitingRoute() ?: return@launch
                        if (e.status == 401) { handleFailure(e); return@launch }
                        if (e.status in listOf(403, 404)) {
                            mutable.update { it.copy(route = Route.Ended(waiting.lesson), error = e.message) }
                            return@launch
                        }
                        mutable.update { it.copy(error = e.message) }
                    } catch (e: Throwable) { handleFailure(e) }
                    if (waitingRoute() != null) delay(3_000)
                }
            } finally { presence.cancel(); updates.cancel(); realtime.close() }
        }
    }
    /**
     * classroom.subject-switch: the meeting ended because its subject changed. Everyone (teacher and students)
     * joins the new live lesson with the same microphone/camera; a teacher who was recording is asked again.
     */
    fun followLesson(nextLessonId: String, askRecording: Boolean, camera: Boolean, microphone: Boolean) {
        val meeting = state.value.route as? Route.Meeting ?: return
        // A request still running from the old meeting must not block the admission.
        cancelWork(); cancelWaiting()
        mutable.update { it.copy(camera = camera, microphone = microphone, recordLesson = false, recordPrompt = false) }
        work {
            val result = try { api.join(nextLessonId) }
            catch (error: CancellationException) { throw error }
            catch (error: Exception) {
                // Without the new lesson the old one still shows its summary.
                if (state.value.route === meeting) meetingExit(true)
                throw error
            }
            currentCoroutineContext().ensureActive()
            if (state.value.route !== meeting) return@work
            val route = if (result.waiting) Route.Waiting(result.lesson) else Route.Meeting(result, switched = true)
            mutable.update { it.copy(route = route, error = null, recordPrompt = askRecording && route is Route.Meeting && asksRecording(result.lesson)) }
            if (route is Route.Waiting) waitForTeacher(route.lesson.id)
        }
    }
    /** classroom.subject-switch: the meeting continued in place as [next]; the screen and its media stay. */
    fun continueLesson(next: Lesson) {
        mutable.update { state ->
            val meeting = state.route as? Route.Meeting ?: return@update state
            state.copy(route = meeting.copy(continued = next))
        }
    }
    fun answerRecordPrompt(record: Boolean) { mutable.update { it.copy(recordPrompt = false, recordLesson = record) } }
    fun meetingExit(ended: Boolean) {
        val before = state.value
        val user = before.user ?: return
        val meeting = before.route as? Route.Meeting ?: return
        val exitedLesson = if (ended && meeting.lesson.status != "CANCELLED") {
            meeting.lesson.copy(status = "ENDED", participants = emptyList())
        } else meeting.lesson
        val endedRoute = Route.Ended(exitedLesson)
        val version = sessionVersion
        mutable.update { old ->
            val updatedLessons = if (ended) {
                if (old.lessons.any { it.id == exitedLesson.id }) old.lessons.map { if (it.id == exitedLesson.id) exitedLesson else it }
                else old.lessons + exitedLesson
            } else old.lessons
            old.copy(route = endedRoute, lessons = updatedLessons, recordLesson = false, recordPrompt = false)
        }
        postMeetingJob?.cancel()
        postMeetingJob = scope.launch {
            try {
                val lesson = api.lesson(meeting.lesson.id)
                currentCoroutineContext().ensureActive()
                mutable.update { old ->
                    if (version == sessionVersion && old.user?.id == user.id && !closed) {
                        val updatedLessons = if (old.lessons.any { it.id == lesson.id }) old.lessons.map { if (it.id == lesson.id) lesson else it }
                        else old.lessons + lesson
                        // The summary belongs to this visit to Ended, even if the user rejoins the same lesson.
                        val updatedRoute = if (old.route === endedRoute) Route.Ended(lesson) else old.route
                        old.copy(route = updatedRoute, lessons = updatedLessons)
                    } else old
                }
            } catch (e: CancellationException) { throw e }
            catch (e: ApiError) { if (e.status == 401) handleFailure(e) }
            catch (_: Exception) { /* Returning home remains available while offline. */ }
        }
    }
    fun close() {
        closed = true
        operationVersion++; sessionVersion++
        operationJob?.cancel(); waitingJob?.cancel(); sessionJob?.cancel(); postMeetingJob?.cancel(); homeworkBadgeJob?.cancel()
        authObserver.cancel(); capabilityJob.cancel(); recordingObserver.cancel(); homeworkBadgeObserver.cancel(); recordings.attach(null)
    }
}

fun parseJoinCode(value: String, origin: String): String {
    val text = value.trim()
    if (text.startsWith("https://") || text.startsWith("http://")) {
        require(text.startsWith("${origin.trimEnd('/')}/join/")) { "이 서버의 수업 참여 링크를 입력해 주세요." }
        val code = text.substringAfter("/join/").substringBefore('?').substringBefore('#').trimEnd('/')
        require(code.matches(Regex("[A-Za-z0-9_-]{1,100}"))) { "참여 링크가 올바르지 않아요." }
        return code
    }
    require(text.matches(Regex("[A-Za-z0-9_-]{1,100}"))) { "수업 코드 또는 참여 링크를 입력해 주세요." }
    return text
}

val Seoul: TimeZone = TimeZone.of("Asia/Seoul")
fun localDateTime(value: String): LocalDateTime? = runCatching { Instant.parse(value).toLocalDateTime(Seoul) }.getOrNull()
fun lessonDate(value: String): String = localDateTime(value)?.let {
    "${it.month.number}월 ${it.day}일 · ${it.hour.toString().padStart(2,'0')}:${it.minute.toString().padStart(2,'0')}"
} ?: value
fun statusText(value: String) = when(value) { "LIVE" -> "진행 중"; "ENDED" -> "종료"; "CANCELLED" -> "취소"; else -> "예정" }
