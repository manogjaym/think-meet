package com.woongjin.thinkmeet

import androidx.activity.compose.setContent
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.woongjin.thinkmeet.data.*
import com.woongjin.thinkmeet.design.ThinkMeetTheme
import com.woongjin.thinkmeet.meeting.*
import com.woongjin.thinkmeet.platform.createHttpClient
import com.woongjin.thinkmeet.platform.rememberMediaController
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class StageZoomTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    @Test
    fun remoteActionWaitsForSingleFingerEvenWhenSecondFingerLandsInMargin() {
        var actions = 0
        compose.activity.runOnUiThread {
            compose.activity.setContent {
                val zoom = remember { StageZoom() }
                Box(Modifier.fillMaxSize().testTag("viewport").stageViewport(zoom, Size(300f, 300f))) {
                    Box(Modifier.fillMaxSize().pointerInput(Unit) {
                        awaitEachGesture {
                            if (awaitStageAction(awaitFirstDown()) != null) actions++
                        }
                    })
                }
            }
        }
        val viewport = compose.onNodeWithTag("viewport")
        viewport.performTouchInput {
            down(0, center)
            down(1, center + Offset(250f, 0f))
            up(1)
            up(0)
        }
        compose.runOnIdle { assertEquals(0, actions) }
        viewport.performTouchInput { click() }
        compose.runOnIdle { assertEquals(1, actions) }
    }

    @Test
    fun pinchWithPenSelectedSharesButtonScaleAndDoesNotCommitInk() {
        val teacher = User("teacher", "teacher1", "선생님", "teacher")
        val time = "2026-12-19T00:00:00Z"
        val lesson = Lesson("lesson", "확대", teacher = teacher, students = emptyList(), startsAt = time, status = "LIVE", code = "ZOOM")
        val share = mutableStateOf(Share("doc", "document", teacher.id, updatedAt = time))
        val errors = mutableListOf<Throwable>()
        compose.activity.runOnUiThread {
            compose.activity.setContent {
                val client = remember { createHttpClient() }
                DisposableEffect(client) { onDispose { client.close() } }
                val api = remember { ThinkMeetApi(client, "https://example.invalid") }
                val scope = rememberCoroutineScope()
                // No connection or lesson ID: any accidental stroke command reports an error.
                val realtime = remember { MeetingRealtime(api, scope, null) }
                val current = share.value
                val snapshot = MeetingSnapshot(lesson.id, lesson, LessonInstruction("classroom", time),
                    share = current, serverTime = time, strokes = listOf(Stroke("ink", teacher.id, current.id,
                        current.page, "pen", "#4386d8", listOf(Point(.3, .6), Point(.5, .4), Point(.7, .6)))))
                ThinkMeetTheme {
                    MeetingStageTheme {
                        BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding()) {
                            CompositionLocalProvider(LocalMeetingCompact provides (maxWidth < 600.dp), LocalMeetingVideoRendering provides false) {
                                SharedStage(api, snapshot, teacher, rememberMediaController(), realtime,
                                    Modifier.fillMaxSize(), { errors.add(it) }, {}, dockedParticipants = true)
                            }
                        }
                    }
                }
            }
        }
        val canvas = compose.onNodeWithContentDescription("수업 판서 영역")
        fun pinchBy(factor: Float) {
            canvas.performTouchInput {
                val radius = Offset(width / 12f, 0f)
                down(0, center - radius)
                down(1, center + radius)
                updatePointerTo(0, center - radius * factor)
                updatePointerTo(1, center + radius * factor)
                move()
                up(1)
                moveTo(0, center)
                up(0)
            }
        }
        pinchBy(2f)
        compose.onNodeWithText("200%").assertIsDisplayed()
        val top = canvas.fetchSemanticsNode().positionInRoot.y
        canvas.performTouchInput {
            down(0, centerLeft + Offset(width * .4f, 0f))
            down(1, centerRight - Offset(width * .4f, 0f))
            updatePointerBy(0, Offset(0f, 60f))
            updatePointerBy(1, Offset(0f, 60f))
            move()
            up(1)
            up(0)
        }
        assertEquals(top + 60f, canvas.fetchSemanticsNode().positionInRoot.y, 1f)
        compose.onNodeWithContentDescription("PDF 확대").performClick()
        compose.onNodeWithText("225%").assertIsDisplayed()
        pinchBy(.1f)
        compose.onNodeWithText("50%").assertIsDisplayed()
        compose.onNodeWithContentDescription("화면에 맞추기").performClick()
        compose.onNodeWithText("100%").assertIsDisplayed()
        compose.onNodeWithContentDescription("지우개").performClick()
        canvas.performTouchInput {
            // Start on the apex of the existing stroke.
            down(0, Offset(center.x, height * .4f))
            down(1, Offset(center.x, height * .6f))
            up(1)
            up(0)
        }
        compose.onNodeWithContentDescription("펜").performClick()
        pinchBy(5f)
        compose.onNodeWithText("400%").assertIsDisplayed()
        compose.runOnIdle { share.value = share.value.copy(page = 2) }
        compose.onNodeWithText("100%").assertIsDisplayed()
        compose.runOnIdle { share.value = Share("screen", "screen", teacher.id, updatedAt = time) }
        val original = canvas.fetchSemanticsNode().size.width
        pinchBy(2f)
        assertEquals(original * 2f, canvas.fetchSemanticsNode().size.width.toFloat(), 1f)
        compose.runOnIdle { assertEquals(emptyList<Throwable>(), errors) }
        canvas.performTouchInput { click() }
        compose.runOnIdle { assertEquals(1, errors.size) }
    }
}
