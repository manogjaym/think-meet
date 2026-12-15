package com.woongjin.thinkmeet.data

import com.woongjin.thinkmeet.ui.AppState
import com.woongjin.thinkmeet.ui.Route
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockEngineConfig
import io.ktor.client.engine.mock.respond
import io.ktor.client.plugins.HttpTimeout
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.encodeToString
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class AppStateSafetyTest {
    private val teacher = User("teacher", "teacher1", "선생님", "teacher")
    private val lesson = Lesson("lesson", "수업", teacher = teacher, startsAt = "2027-01-01T07:00:00Z", status = "SCHEDULED", code = "abc")
    private val jsonHeaders = headersOf("Content-Type", "application/json")

    @Test
    fun rapidJoinTapsIssueExactlyOneAdmissionRequest() = runTest {
        var joins = 0
        val releaseJoin = CompletableDeferred<Unit>()
        val engine = MockEngine(MockEngineConfig().apply {
            dispatcher = StandardTestDispatcher(testScheduler)
            addHandler { request ->
            val body = when (request.url.encodedPath) {
                "/api/v1/auth/me" -> ThinkMeetJson.encodeToString(teacher)
                "/api/v1/lessons" -> ThinkMeetJson.encodeToString(listOf(lesson))
                "/api/v1/students" -> "[]"
                "/api/v1/lessons/lesson" -> ThinkMeetJson.encodeToString(lesson)
                "/api/v1/lessons/lesson/join" -> {
                    joins++
                    releaseJoin.await()
                    ThinkMeetJson.encodeToString(JoinResult(false, lesson, "admission", "wss://example.test/livekit"))
                }
                else -> error("Unexpected request: ${request.url.encodedPath}")
            }
            respond(body, headers = jsonHeaders)
            }
        })
        val client = HttpClient(engine) { install(HttpTimeout) }
        val controller = AppState(ThinkMeetApi(client, "https://example.test"), backgroundScope)
        try {
            runCurrent()
            controller.prejoin(lesson)
            runCurrent()
            repeat(100) { controller.join() }
            runCurrent()
            assertEquals(1, joins)
            releaseJoin.complete(Unit)
            runCurrent()
            val meeting = assertIs<Route.Meeting>(controller.state.value.route)
            assertEquals(lesson, meeting.lesson)
            assertEquals("admission", meeting.admission.token)
        } finally { controller.close(); client.close() }
    }

    @Test
    fun returningToPrejoinCancelsInflightWaitingPollBeforeItCanAdmit() = runTest {
        val student = User("student", "student1", "학생", "student")
        val scheduled = lesson.copy(students = listOf(student))
        val live = scheduled.copy(status = "LIVE")
        var lessonRequests = 0
        var joins = 0
        val pollStarted = CompletableDeferred<Unit>()
        val releasePoll = CompletableDeferred<Unit>()
        val prejoinStarted = CompletableDeferred<Unit>()
        val releasePrejoin = CompletableDeferred<Unit>()
        val engine = MockEngine(MockEngineConfig().apply {
            dispatcher = StandardTestDispatcher(testScheduler)
            addHandler { request ->
                val body = when (request.url.encodedPath) {
                    "/api/v1/auth/me" -> ThinkMeetJson.encodeToString(student)
                    "/api/v1/lessons" -> ThinkMeetJson.encodeToString(listOf(scheduled))
                    "/api/v1/lessons/lesson" -> ThinkMeetJson.encodeToString(when (++lessonRequests) {
                        1 -> scheduled
                        2 -> {
                            pollStarted.complete(Unit)
                            // A transport may finish delivering its response after cancellation.
                            withContext(NonCancellable) { releasePoll.await() }
                            live
                        }
                        3 -> {
                            prejoinStarted.complete(Unit)
                            releasePrejoin.await()
                            scheduled
                        }
                        else -> error("Unexpected lesson poll after leaving the waiting room")
                    })
                    "/api/v1/lessons/lesson/join" -> {
                        joins++
                        ThinkMeetJson.encodeToString(if (joins == 1) JoinResult(true, scheduled)
                            else JoinResult(false, live, "unexpected-admission", "wss://example.test/livekit"))
                    }
                    else -> error("Unexpected request: ${request.url.encodedPath}")
                }
                respond(body, headers = jsonHeaders)
            }
        })
        val client = HttpClient(engine) { install(HttpTimeout) }
        val controller = AppState(ThinkMeetApi(client, "https://example.test"), backgroundScope)
        try {
            runCurrent()
            controller.prejoin(scheduled)
            runCurrent()
            controller.join()
            runCurrent()
            assertEquals(Route.Waiting(scheduled), controller.state.value.route)
            assertTrue(pollStarted.isCompleted)

            controller.prejoin(scheduled)
            runCurrent()
            assertTrue(prejoinStarted.isCompleted)
            assertEquals(Route.Waiting(scheduled), controller.state.value.route)
            // Keep open() pending so its route change cannot hide a stale automatic join.
            releasePoll.complete(Unit)
            runCurrent()
            assertEquals(1, joins)
            assertEquals(Route.Waiting(scheduled), controller.state.value.route)

            releasePrejoin.complete(Unit)
            runCurrent()
            advanceTimeBy(3_001)
            runCurrent()
            assertEquals(Route.Prejoin(scheduled), controller.state.value.route)
            assertEquals(1, joins)
            assertEquals(3, lessonRequests)
        } finally {
            releasePoll.complete(Unit)
            releasePrejoin.complete(Unit)
            controller.close(); client.close()
        }
    }

    @Test
    fun joinLinkLeadsThroughPrejoinWaitingMeetingAndEnded() = runTest {
        val student = User("student", "student1", "학생", "student")
        val scheduled = lesson.copy(students = listOf(student))
        val live = scheduled.copy(status = "LIVE")
        val ended = live.copy(status = "ENDED")
        val other = scheduled.copy(id = "other-lesson", code = "other")
        var current = scheduled
        var joins = 0
        val secondLinkStarted = CompletableDeferred<Unit>()
        val releaseSecondLink = CompletableDeferred<Unit>()
        val engine = MockEngine(MockEngineConfig().apply {
            dispatcher = StandardTestDispatcher(testScheduler)
            addHandler { request ->
                val body = when (request.url.encodedPath) {
                    "/api/v1/auth/me" -> ThinkMeetJson.encodeToString(student)
                    "/api/v1/lessons" -> ThinkMeetJson.encodeToString(listOf(scheduled))
                    "/api/v1/join/abc" -> ThinkMeetJson.encodeToString(scheduled)
                    "/api/v1/join/other" -> {
                        secondLinkStarted.complete(Unit)
                        releaseSecondLink.await()
                        ThinkMeetJson.encodeToString(other)
                    }
                    "/api/v1/lessons/lesson" -> ThinkMeetJson.encodeToString(current)
                    "/api/v1/lessons/lesson/join" -> {
                        joins++
                        val result = if (current.status == "LIVE") JoinResult(false, current, "live-admission", "wss://example.test/livekit")
                            else JoinResult(true, current)
                        ThinkMeetJson.encodeToString(result)
                    }
                    else -> error("Unexpected request: ${request.url.encodedPath}")
                }
                respond(body, headers = jsonHeaders)
            }
        })
        val client = HttpClient(engine) { install(HttpTimeout) }
        val controller = AppState(ThinkMeetApi(client, "https://example.test"), backgroundScope)
        try {
            runCurrent()
            controller.joinCode("https://example.test/join/abc?source=invite")
            runCurrent()
            assertEquals(Route.Prejoin(scheduled), controller.state.value.route)
            controller.devices(camera = false, microphone = true)
            controller.join()
            runCurrent()
            assertEquals(Route.Waiting(scheduled), controller.state.value.route)
            assertEquals(1, joins)

            // The new link must not replace a meeting that opens while its lookup is pending.
            controller.joinCode("other")
            runCurrent()
            assertTrue(secondLinkStarted.isCompleted)
            current = live
            advanceTimeBy(3_001)
            runCurrent()
            val meeting = assertIs<Route.Meeting>(controller.state.value.route)
            assertEquals(live, meeting.lesson)
            assertEquals("live-admission", meeting.admission.token)
            assertEquals("wss://example.test/livekit", meeting.admission.livekitUrl)
            assertFalse(controller.state.value.camera)
            assertTrue(controller.state.value.microphone)
            assertEquals(2, joins)
            releaseSecondLink.complete(Unit)
            runCurrent()
            assertEquals(meeting, controller.state.value.route)

            current = ended
            controller.meetingExit(ended = true)
            runCurrent()
            assertEquals(Route.Ended(ended), controller.state.value.route)
            controller.home()
            runCurrent()
            assertEquals(Route.Home, controller.state.value.route)
        } finally {
            releaseSecondLink.complete(Unit)
            controller.close(); client.close()
        }
    }

    @Test
    fun delayedExitSummaryCannotOverwriteAdmissionOnReentry() = runTest {
        val live = lesson.copy(status = "LIVE")
        val rejoined = live.copy(title = "새 입장의 수업 정보")
        val stale = live.copy(title = "이전 퇴장의 수업 정보")
        var lessonRequests = 0
        var joins = 0
        val summaryStarted = CompletableDeferred<Unit>()
        val releaseSummary = CompletableDeferred<Unit>()
        val engine = MockEngine(MockEngineConfig().apply {
            dispatcher = StandardTestDispatcher(testScheduler)
            addHandler { request ->
                val body = when (request.url.encodedPath) {
                    "/api/v1/auth/me" -> ThinkMeetJson.encodeToString(teacher)
                    "/api/v1/lessons" -> ThinkMeetJson.encodeToString(listOf(live))
                    "/api/v1/students" -> "[]"
                    "/api/v1/lessons/lesson" -> ThinkMeetJson.encodeToString(when (++lessonRequests) {
                        1, 3 -> live
                        2 -> {
                            summaryStarted.complete(Unit)
                            releaseSummary.await()
                            stale
                        }
                        else -> error("Unexpected lesson refresh")
                    })
                    "/api/v1/lessons/lesson/join" -> {
                        val result = if (++joins == 1) JoinResult(false, live, "first", "wss://example.test/livekit")
                            else JoinResult(false, rejoined, "second", "wss://example.test/livekit")
                        ThinkMeetJson.encodeToString(result)
                    }
                    else -> error("Unexpected request: ${request.url.encodedPath}")
                }
                respond(body, headers = jsonHeaders)
            }
        })
        val client = HttpClient(engine) { install(HttpTimeout) }
        val controller = AppState(ThinkMeetApi(client, "https://example.test"), backgroundScope)
        try {
            runCurrent()
            controller.prejoin(live)
            runCurrent()
            controller.join()
            runCurrent()
            assertEquals("first", assertIs<Route.Meeting>(controller.state.value.route).admission.token)

            controller.meetingExit(ended = false)
            runCurrent()
            assertTrue(summaryStarted.isCompleted)
            val ended = assertIs<Route.Ended>(controller.state.value.route)
            controller.prejoin(ended.lesson)
            runCurrent()
            assertEquals(Route.Prejoin(live), controller.state.value.route)
            controller.join()
            runCurrent()
            releaseSummary.complete(Unit)
            runCurrent()
            val meeting = assertIs<Route.Meeting>(controller.state.value.route)
            assertEquals(rejoined, meeting.lesson)
            assertEquals("second", meeting.admission.token)
            assertEquals(2, joins)
        } finally {
            releaseSummary.complete(Unit)
            controller.close(); client.close()
        }
    }

    @Test
    fun scheduleAndChangeReturnHomeWithANoticeAndServerErrorsStayOnTheForm() = runTest {
        val student = User("student", "student1", "이서윤", "student")
        val created = lesson.copy(id = "new-lesson", students = listOf(student), seriesId = "series")
        val later = created.copy(id = "later-lesson", startsAt = "2027-01-08T07:00:00Z")
        var saved = emptyList<Lesson>()
        var conflict = true
        val bodies = mutableListOf<String>()
        val engine = MockEngine(MockEngineConfig().apply {
            dispatcher = StandardTestDispatcher(testScheduler)
            addHandler { request ->
                val path = request.url.encodedPath
                if (request.method == HttpMethod.Post) bodies += (request.body as TextContent).text
                when {
                    // A server answer replaces the baseline, so it lists every feature the screens use.
                    path == "/api/v1/capabilities" -> respond(ThinkMeetJson.encodeToString(
                        CapabilitiesResponse(ContractProtocol.Revision, ContractProtocol.Features.associate { it.id to true })), headers = jsonHeaders)
                    path == "/api/v1/auth/me" -> respond(ThinkMeetJson.encodeToString(teacher), headers = jsonHeaders)
                    path == "/api/v1/students" -> respond(ThinkMeetJson.encodeToString(listOf(student)), headers = jsonHeaders)
                    path == "/api/v1/lessons" -> respond(ThinkMeetJson.encodeToString(saved), headers = jsonHeaders)
                    path == "/api/v1/lesson-schedules" && conflict -> {
                        conflict = false
                        respond("""{"code":"CONFLICT","message":"다른 수업과 시간이 겹쳐요."}""", HttpStatusCode.Conflict, jsonHeaders)
                    }
                    path == "/api/v1/lesson-schedules" -> {
                        saved = listOf(created, later)
                        respond(ThinkMeetJson.encodeToString(LessonSchedule(saved, listOf("2027-01-15"))), headers = jsonHeaders)
                    }
                    path == "/api/v1/lessons/new-lesson/reschedule" -> respond(ThinkMeetJson.encodeToString(LessonReschedule(saved)), headers = jsonHeaders)
                    else -> error("Unexpected request: ${request.method} $path")
                }
            }
        })
        val client = HttpClient(engine) { install(HttpTimeout) }
        val controller = AppState(ThinkMeetApi(client, "https://example.test"), backgroundScope)
        try {
            runCurrent()
            controller.form()
            assertEquals(Route.Create, controller.state.value.route)
            controller.schedule(student)
            val input = LessonScheduleInput(student.id, created.startsAt, LessonScheduleRepeat(listOf(5), "2027-01-15"), skipConflicts = true)
            // An overlap the server finds stays on the form as an error.
            controller.createSchedule(input)
            runCurrent()
            assertEquals(Route.Schedule(student), controller.state.value.route)
            assertEquals("다른 수업과 시간이 겹쳐요.", controller.state.value.error)
            assertNull(controller.state.value.notice)
            controller.createSchedule(input)
            runCurrent()
            assertEquals(Route.Home, controller.state.value.route)
            assertEquals("이서윤 수업 2회를 만들었어요 · 겹치는 1회는 뺐어요", controller.state.value.notice)
            assertNull(controller.state.value.error)
            assertEquals(saved, controller.state.value.lessons)
            assertEquals(input, ThinkMeetJson.decodeFromString<LessonScheduleInput>(bodies.last()))
            // Opening another screen drops the notice; a change of the following lessons reports how many moved.
            controller.edit(created)
            assertEquals(Route.Edit(created), controller.state.value.route)
            assertNull(controller.state.value.notice)
            controller.reschedule("2027-01-01T08:00:00Z", "FOLLOWING")
            runCurrent()
            assertEquals(Route.Home, controller.state.value.route)
            assertEquals("이서윤 수업 2회의 시간을 바꿨어요", controller.state.value.notice)
            assertEquals(LessonRescheduleInput("2027-01-01T08:00:00Z", "FOLLOWING"), ThinkMeetJson.decodeFromString<LessonRescheduleInput>(bodies.last()))
            controller.dismissNotice()
            assertNull(controller.state.value.notice)
        } finally { controller.close(); client.close() }
    }

    @Test
    fun scheduleRowsReturnHomeAfterCancelAndRememberThePrejoinOrigin() = runTest {
        var cancelled = false
        val engine = MockEngine(MockEngineConfig().apply {
            dispatcher = StandardTestDispatcher(testScheduler)
            addHandler { request ->
                val current = if (cancelled) lesson.copy(status = "CANCELLED") else lesson
                val body = when (request.url.encodedPath) {
                    "/api/v1/auth/me" -> ThinkMeetJson.encodeToString(teacher)
                    "/api/v1/students" -> "[]"
                    "/api/v1/lessons" -> ThinkMeetJson.encodeToString(listOf(current))
                    "/api/v1/lessons/lesson" -> ThinkMeetJson.encodeToString(current)
                    "/api/v1/lessons/lesson/cancel" -> { cancelled = true; ThinkMeetJson.encodeToString(lesson.copy(status = "CANCELLED")) }
                    else -> error("Unexpected request: ${request.url.encodedPath}")
                }
                respond(body, headers = jsonHeaders)
            }
        })
        val client = HttpClient(engine) { install(HttpTimeout) }
        val controller = AppState(ThinkMeetApi(client, "https://example.test"), backgroundScope)
        try {
            runCurrent()
            // A schedule row opens prejoin directly, so back returns home; from the detail screen it returns there.
            controller.prejoin(lesson)
            runCurrent()
            assertEquals(Route.Prejoin(lesson), controller.state.value.route)
            controller.open(lesson)
            runCurrent()
            controller.prejoin(lesson)
            runCurrent()
            assertEquals(Route.Prejoin(lesson, fromDetail = true), controller.state.value.route)
            // Cancelling from the change screen returns to the schedule with a notice instead of the detail screen.
            controller.edit(lesson)
            controller.cancel()
            runCurrent()
            assertTrue(cancelled)
            assertEquals(Route.Home, controller.state.value.route)
            assertEquals("초대 학생 없음 수업을 취소했어요", controller.state.value.notice)
            assertEquals(listOf("CANCELLED"), controller.state.value.lessons.map { it.status })
        } finally { controller.close(); client.close() }
    }

    @Test
    fun startup401IsQuietAndExpiredAuthenticatedSessionClearsPrivateState() = runTest {
        var authenticated = false
        var expired = false
        val engine = MockEngine(MockEngineConfig().apply {
            dispatcher = StandardTestDispatcher(testScheduler)
            addHandler { request ->
            when {
                request.url.encodedPath == "/api/v1/auth/me" && !authenticated ->
                    respond("{\"code\":\"UNAUTHENTICATED\",\"message\":\"로그인이 필요합니다.\"}", HttpStatusCode.Unauthorized, jsonHeaders)
                request.url.encodedPath == "/api/v1/auth/login" -> {
                    authenticated = true
                    respond(ThinkMeetJson.encodeToString(teacher), headers = jsonHeaders)
                }
                expired -> respond("{\"code\":\"UNAUTHENTICATED\",\"message\":\"로그인이 만료되었습니다.\"}", HttpStatusCode.Unauthorized, jsonHeaders)
                request.url.encodedPath == "/api/v1/lessons" -> respond(ThinkMeetJson.encodeToString(listOf(lesson)), headers = jsonHeaders)
                request.url.encodedPath == "/api/v1/students" -> respond("[]", headers = jsonHeaders)
                else -> error("Unexpected request: ${request.url.encodedPath}")
            }
            }
        })
        val client = HttpClient(engine) { install(HttpTimeout) }
        val controller = AppState(ThinkMeetApi(client, "https://example.test"), backgroundScope)
        try {
            runCurrent()
            assertNull(controller.state.value.user)
            assertNull(controller.state.value.error)
            assertFalse(controller.state.value.loading)
            controller.login("teacher1", "mock-password")
            runCurrent()
            assertEquals(teacher.id, controller.state.value.user?.id)
            assertEquals(1, controller.state.value.lessons.size)
            expired = true
            controller.reload()
            runCurrent()
            assertNull(controller.state.value.user)
            assertEquals(Route.Home, controller.state.value.route)
            assertEquals(emptyList(), controller.state.value.lessons)
            assertEquals(emptyList(), controller.state.value.students)
            assertFalse(controller.state.value.busy)
        } finally { controller.close(); client.close() }
    }
}
