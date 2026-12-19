package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.style.LineBreak
import com.woongjin.thinkmeet.data.*
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent as Copy
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import kotlinx.coroutines.*

private class Option(val kind: String, val label: String, val hint: String, val checked: (NotificationSettings) -> Boolean)
private val options = listOf(
    Option("beforeLesson", Copy.BeforeLesson, Copy.BeforeLessonHint, NotificationSettings::beforeLesson),
    Option("lessonStart", Copy.LessonStart, Copy.LessonStartHint, NotificationSettings::lessonStart),
    Option("studentAbsent", Copy.StudentAbsent, Copy.StudentAbsentHint, NotificationSettings::studentAbsent),
    Option("homeworkSubmitted", Copy.HomeworkSubmitted, Copy.HomeworkSubmittedHint, NotificationSettings::homeworkSubmitted),
)

internal class Notifications(private val api: ThinkMeetApi, private val scope: CoroutineScope) {
    var settings by mutableStateOf<NotificationSettings?>(null)
    var notices by mutableStateOf(emptyList<TeacherNotice>())
    var error by mutableStateOf("")
    var saving by mutableStateOf(false)
    var attempt by mutableIntStateOf(0)
    private var version = 0
    private var seen = emptySet<String>()

    suspend fun poll() {
        val requested = version
        try {
            val result = api.notifications()
            if (saving || requested != version) return
            settings = result.settings
            if (error == Copy.NotificationLoadError) error = ""
            val fresh = result.notices.filter { it.id !in seen }
            seen = result.notices.map { it.id }.toSet()
            if (fresh.isNotEmpty()) notices = fresh
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { if (error.isEmpty()) error = Copy.NotificationLoadError }
    }

    fun save(input: NotificationUpdate) {
        if (saving) return
        saving = true
        version++
        error = ""
        scope.launch {
            try {
                settings = api.updateNotification(input)
                if (!input.enabled) notices = notices.filterNot { it.kind == input.kind }
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { error = Copy.NotificationSaveError }
            finally { saving = false; version++ }
        }
    }
}

@Composable
internal fun rememberNotifications(api: ThinkMeetApi): Notifications {
    val scope = rememberCoroutineScope()
    val state = remember(api) { Notifications(api, scope) }
    LaunchedEffect(state, state.attempt) {
        while (isActive) {
            state.poll()
            delay(15_000)
        }
    }
    return state
}

@Composable
internal fun NotificationBanner(state: Notifications) {
    val notices = state.notices
    if (notices.isEmpty()) return
    LaunchedEffect(notices) { delay(7000); state.notices = emptyList() }
    Box(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = 16.dp, vertical = 88.dp), contentAlignment = Alignment.BottomCenter) {
        Text(notices.joinToString("\n") { n -> options.firstOrNull { it.kind == n.kind }?.label.orEmpty() + " · " + n.detail },
            Modifier.background(Ink, RoundedCornerShape(Radius.R12)).padding(horizontal = 20.dp, vertical = 12.dp),
            style = designText(Type.Label, DesignWeight.Bold), color = Palette.White)
    }
}

@Composable
internal fun NotificationScreen(state: Notifications, mobile: Boolean) {
    Column(Modifier.fillMaxSize()) {
        val tab = designText(if (mobile) Type.Support else Type.Body, DesignWeight.Bold)
        Row(Modifier.fillMaxWidth().background(Palette.Surface).horizontalScroll(rememberScrollState())
            .padding(horizontal = if (mobile) 16.dp else 28.dp),
            horizontalArrangement = Arrangement.spacedBy(if (mobile) 16.dp else 30.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(Copy.NavSettings, Modifier.padding(end = if (mobile) 0.dp else 24.dp),
                style = designText(if (mobile) Type.Heading else Type.Title, DesignWeight.Bold), color = Ink)
            Box(Modifier.width(IntrinsicSize.Max).height(if (mobile) 56.dp else 70.dp), contentAlignment = Alignment.Center) {
                Text(Copy.NotificationTitle, style = tab, color = Brand)
                Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(3.dp).background(Brand))
            }
            Text(Copy.DeviceSettings, style = tab, color = Palette.MutedAlt)
            Text(Copy.AppInfo, style = tab, color = Palette.MutedAlt)
        }
        HorizontalDivider(color = Palette.Line)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = if (mobile) 16.dp else 40.dp,
            vertical = if (mobile) 16.dp else 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (state.error.isNotEmpty()) {
                Text(state.error, color = Palette.ErrorInk)
                if (state.error == Copy.NotificationLoadError) Text(Copy.NotificationRetry, Modifier.clickable { state.attempt++ }.padding(12.dp), color = Brand)
            }
            val settings = state.settings
            if (settings == null && state.error.isEmpty()) Text(Copy.NotificationLoading)
            if (settings != null) options.forEach { option ->
                val checked = option.checked(settings)
                val shape = RoundedCornerShape(Radius.R18)
                Row(Modifier.fillMaxWidth().heightIn(min = 86.dp).clip(shape).background(Palette.Surface).border(1.dp, Palette.Line, shape)
                    .toggleable(checked, enabled = !state.saving, role = Role.Switch) { state.save(NotificationUpdate(option.kind, it)) }
                    .padding(horizontal = if (mobile) 14.dp else 18.dp, vertical = if (mobile) 14.dp else 16.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (mobile) 12.dp else 16.dp)) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(option.label, style = designText(Type.Body, DesignWeight.Bold), color = Ink)
                        Text(option.hint, style = designText(Type.Support, DesignWeight.SemiBold).copy(lineBreak = LineBreak.Heading), color = Palette.MutedAlt)
                    }
                    Box(Modifier.size(48.dp, 28.dp).background(if (checked) Brand else Palette.DisabledText, CircleShape).padding(4.dp),
                        contentAlignment = if (checked) Alignment.CenterEnd else Alignment.CenterStart) {
                        Box(Modifier.size(20.dp).background(Palette.White, CircleShape))
                    }
                }
            }
        }
    }
}
