package com.woongjin.thinkmeet.meeting

import com.woongjin.thinkmeet.data.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.platform.MediaFailure
import com.woongjin.thinkmeet.ui.AppState
import com.woongjin.thinkmeet.ui.Route
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockEngineConfig
import io.ktor.client.engine.mock.respond
import io.ktor.client.plugins.HttpTimeout
import io.ktor.http.headersOf
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.encodeToString
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** meeting.observer: read-only lesson rules and the observer's routing. */
@OptIn(ExperimentalCoroutinesApi::class)
class ObserverTest {
    private val teacher = User("teacher", "teacher1", "선생님", "teacher")
    private val child = User("child", "student1", "학생", "student")
    private val other = User("other", "student2", "다른 학생", "student")
    private val parent = User("parent", "parent1", "학부모", "parent")
    private val lesson = Lesson("lesson", "수업", teacher = teacher, students = listOf(child, other), startsAt = "2027-01-01T07:00:00Z", status = "LIVE", code = "abc")
    private fun snapshot(status: String = "LIVE", next: String? = null, privateStudent: String? = null) = MeetingSnapshot(
        lessonId = lesson.id, lesson = lesson.copy(status = status, nextLessonId = next), serverTime = "2027-01-01T07:10:00Z",
        privateLesson = privateStudent?.let { PrivateLesson(it, "2027-01-01T07:05:00Z") })

    @Test
    fun observationFollowsSubjectChangesAndEndsWithTheLessonOrAccess() {
        assertNull(observationStep(snapshot(), null))
        assertEquals(ObservationStep.Follow("next"), observationStep(snapshot("ENDED", "next"), null))
        assertEquals(ObservationStep.Exit(DesignContent.ObserverEnded), observationStep(snapshot("ENDED"), null))
        assertEquals(ObservationStep.Exit(DesignContent.ObserverEnded), observationStep(snapshot("CANCELLED"), null))
        assertIs<ObservationStep.Exit>(observationStep(snapshot(), MediaFailure.Removed))
        assertIs<ObservationStep.Exit>(observationStep(snapshot(), MediaFailure.Replaced))
        assertEquals(ObservationStep.Exit("권한 없음"), observationStep(null, null, "권한 없음"))
    }

    @Test
    fun observersNeverWaitAndSeeEveryoneDuringAPrivateLesson() {
        val view = privateLessonView(snapshot(privateStudent = child.id), parent.id, observer = true)
        assertTrue(view.active)
        assertFalse(view.waiting)
        assertFalse(view.hidden(other.id))
        // The same viewer without the observer flag would wait like a student outside the private lesson.
        assertTrue(privateLessonView(snapshot(privateStudent = child.id), parent.id).waiting)
    }

    @Test
    fun observersLoadTheObservationListAndOpenTheReadOnlyLesson() = runTest {
        val requests = mutableListOf<String>()
        val jsonHeaders = headersOf("Content-Type", "application/json")
        val engine = MockEngine(MockEngineConfig().apply {
            dispatcher = StandardTestDispatcher(testScheduler)
            addHandler { request ->
                requests += request.url.encodedPath
                val body = when (request.url.encodedPath) {
                    "/api/v1/auth/me" -> ThinkMeetJson.encodeToString(parent)
                    "/api/v1/capabilities" -> ThinkMeetJson.encodeToString(CapabilitiesResponse(ContractProtocol.Revision, mapOf(ContractProtocol.FeatureIds.MeetingObserver to true)))
                    "/api/v1/observations" -> ThinkMeetJson.encodeToString(listOf(ObservationLesson(lesson, listOf(child))))
                    else -> error("Unexpected request: ${request.url.encodedPath}")
                }
                respond(body, headers = jsonHeaders)
            }
        })
        val client = HttpClient(engine) { install(HttpTimeout) }
        val controller = AppState(ThinkMeetApi(client, "https://example.test"), backgroundScope)
        try {
            runCurrent()
            assertEquals(listOf(ObservationLesson(lesson, listOf(child))), controller.state.value.observations)
            // Observers are not members: no member lesson list or roster is requested.
            assertFalse("/api/v1/lessons" in requests)
            controller.observe(lesson)
            assertEquals(Route.Observe(lesson), controller.state.value.route)
            controller.observerExit(DesignContent.ObserverEnded)
            runCurrent()
            assertEquals(Route.Home, controller.state.value.route)
            assertEquals(DesignContent.ObserverEnded, controller.state.value.observerNotice)
        } finally { controller.close(); client.close() }
    }
}
