package com.woongjin.thinkmeet.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.woongjin.thinkmeet.ErrorCard
import com.woongjin.thinkmeet.config.AppVersion
import com.woongjin.thinkmeet.data.Lesson
import com.woongjin.thinkmeet.data.ObservationLesson
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout as LayoutToken
import com.woongjin.thinkmeet.design.generated.DesignTokens.LineHeight as Leading
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.Spacing as Space
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type

/** meeting.observer: the account label of an observer (web: Observe.tsx roleLabel). */
fun observerRoleLabel(user: User) = if (user.role == "admin") DesignContent.ObserverRoleAdmin else DesignContent.ObserverRoleParent

/** meeting.observer: brand and account header of the observation list (web: .observer-topbar). */
@Composable
fun ObserverHeader(user: User, compact: Boolean, busy: Boolean, logout: () -> Unit) {
    Surface(color = Palette.White) {
        Column(Modifier.statusBarsPadding()) {
            Row(Modifier.fillMaxWidth().height(if (compact) LayoutToken.RootHeaderCompactHeight else LayoutToken.RootHeaderHeight).padding(horizontal = if (compact) Space.S20 else Space.S24),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S12)) {
                BrandLogo(36.dp, nameSize = if (compact) 20.sp else 26.sp)
                Spacer(Modifier.weight(1f))
                DesignAvatar(user.name, user.id, size = 30.dp)
                if (!compact) Column {
                    Text(user.name, fontSize = Type.Label, lineHeight = 22.sp, fontWeight = DesignWeight.SemiBold, color = Ink)
                    Text(observerRoleLabel(user), fontSize = Type.Caption, lineHeight = 19.5.sp, color = Muted)
                }
                DesignButton("로그아웃", logout, enabled = !busy, secondary = true)
            }
            HorizontalDivider(color = Palette.Line, thickness = 1.dp)
        }
    }
}

/** meeting.observer: live lessons first, then scheduled ones; only live lessons can be watched (web: ObserverHome). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ObserverHomeScreen(state: AppUiState, controller: AppState) {
    val user = state.user ?: return
    val parent = user.role == "parent"
    val live = remember(state.observations) { state.observations.filter { it.lesson.status == "LIVE" } }
    val scheduled = remember(state.observations) { state.observations.filter { it.lesson.status == "SCHEDULED" } }
    var refreshing by remember { mutableStateOf(false) }
    LaunchedEffect(state.busy) { if (!state.busy) refreshing = false }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val compact = maxWidth <= LayoutToken.DashboardCompact
        val gutter = when { compact -> Space.S16; maxWidth <= LayoutToken.DashboardFeatureWide -> Space.S24; else -> Space.S40 }
        PullToRefreshBox(isRefreshing = refreshing && state.busy, onRefresh = { if (!state.busy) { refreshing = true; controller.reload() } }, modifier = Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxHeight().widthIn(max = LayoutToken.DashboardMaxWidth).fillMaxWidth().align(Alignment.TopCenter),
                contentPadding = PaddingValues(start = gutter, end = gutter, top = if (compact) Space.S24 else Space.S32, bottom = Space.S40),
                verticalArrangement = Arrangement.spacedBy(Space.S12)) {
                item(key = "heading") {
                    Column(Modifier.padding(bottom = Space.S16)) {
                        Text("${user.name} ${observerRoleLabel(user)}", fontSize = Type.Support, lineHeight = 22.5.sp, color = Muted, fontWeight = DesignWeight.Medium)
                        Spacer(Modifier.height(5.dp))
                        Text(DesignContent.ObserverHomeTitle, fontSize = Type.Display, lineHeight = Leading.Display, letterSpacing = (-.025).em, fontWeight = DesignWeight.Bold, color = Ink)
                        Spacer(Modifier.height(Space.S8))
                        Text(if (parent) DesignContent.ObserverHomeParentCopy else DesignContent.ObserverHomeAdminCopy, fontSize = Type.Support, lineHeight = 22.5.sp, color = Palette.TextSecondary)
                    }
                }
                state.observerNotice?.let { notice -> item(key = "notice") {
                    Text(notice, Modifier.fillMaxWidth().background(Palette.Selection, RoundedCornerShape(Corner.R8)).padding(horizontal = Space.S16, vertical = Space.S12),
                        fontSize = Type.Support, lineHeight = 22.5.sp, color = Palette.PrimaryPressed)
                } }
                if (parent && state.observations.isEmpty() && !state.busy) item(key = "no-children") { ObserverEmpty(DesignContent.ObserverNoChildren) }
                else {
                    item(key = "live-heading") { ObserverSectionTitle(DesignContent.ObserverLiveSection, live.size) }
                    if (live.isEmpty()) item(key = "live-empty") { ObserverEmpty(DesignContent.ObserverEmptyLive) }
                    items(live, key = { "live:${it.lesson.id}" }) { ObserverLessonCard(it, parent, compact, controller::observe) }
                    item(key = "scheduled-heading") { Spacer(Modifier.height(Space.S16)); ObserverSectionTitle(DesignContent.ObserverScheduledSection, scheduled.size) }
                    if (scheduled.isEmpty()) item(key = "scheduled-empty") { ObserverEmpty(DesignContent.ObserverEmptyScheduled) }
                    items(scheduled, key = { "scheduled:${it.lesson.id}" }) { ObserverLessonCard(it, parent, compact, controller::observe) }
                }
                item(key = "app-version") {
                    Text("v${AppVersion.NAME}", Modifier.fillMaxWidth().padding(top = Space.S12), style = designText(12.sp, DesignWeight.Medium), color = Palette.DisabledText, textAlign = TextAlign.Center)
                }
            }
        }
    }
}

@Composable
private fun ObserverSectionTitle(title: String, count: Int) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S8)) {
        Text(title, fontSize = Type.Heading, lineHeight = Leading.Heading, fontWeight = DesignWeight.Bold, color = Ink)
        Text("$count", fontSize = Type.Caption, lineHeight = 19.5.sp, color = Muted, fontWeight = DesignWeight.Medium)
    }
}

@Composable
private fun ObserverEmpty(text: String) {
    Text(text, Modifier.fillMaxWidth().border(1.dp, Palette.LineInput, RoundedCornerShape(Corner.R10)).padding(Space.S24),
        fontSize = Type.Support, lineHeight = 22.5.sp, color = Muted, textAlign = TextAlign.Center)
}

@Composable
private fun ObserverLessonCard(item: ObservationLesson, parent: Boolean, compact: Boolean, onWatch: (Lesson) -> Unit) {
    val lesson = item.lesson
    val live = lesson.status == "LIVE"
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(Corner.R10), color = Palette.White, border = BorderStroke(1.dp, if (live) Palette.PrimarySoft else Palette.Line)) {
        val copy: @Composable (Modifier) -> Unit = { modifier ->
            Column(modifier, verticalArrangement = Arrangement.spacedBy(Space.S4)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(5.dp).background(if (live) Palette.SessionLiveDot else Palette.LineInput, CircleShape))
                    Text(if (live) DesignContent.ObserverLiveSection else lessonDate(lesson.startsAt), fontSize = Type.Caption, lineHeight = 19.5.sp, color = if (live) Palette.PrimaryPressed else Muted, fontWeight = DesignWeight.Medium)
                }
                Text(lesson.title, fontSize = Type.Body, lineHeight = 25.5.sp, fontWeight = DesignWeight.SemiBold, color = Ink)
                Text(listOfNotNull(lesson.subject?.name, "${lesson.teacher.name} 선생님", lesson.startedAt?.takeIf { live }?.let { "${lessonDate(it)} 시작" }).joinToString(" · "),
                    fontSize = Type.Support, lineHeight = 22.5.sp, color = Palette.TextSecondary)
                if (parent && item.children.isNotEmpty()) Text(DesignContent.ObserverChildren.replace("{names}", item.children.joinToString(", ") { it.name }),
                    fontSize = Type.Support, lineHeight = 22.5.sp, color = Palette.PrimaryPressed, fontWeight = DesignWeight.Medium)
            }
        }
        val action: @Composable (Modifier) -> Unit = { modifier ->
            if (live) DesignButton(DesignContent.ObserverWatch, { onWatch(lesson) }, modifier, icon = { DesignIcon("video", Modifier.size(18.dp), Palette.White) })
            else Text(DesignContent.ObserverNotStarted, modifier, fontSize = Type.Caption, lineHeight = 19.5.sp, color = Muted, textAlign = if (compact) TextAlign.Start else TextAlign.End)
        }
        if (compact) Column(Modifier.padding(Space.S16), verticalArrangement = Arrangement.spacedBy(Space.S12)) {
            copy(Modifier.fillMaxWidth()); action(Modifier.fillMaxWidth())
        } else Row(Modifier.padding(horizontal = Space.S24, vertical = Space.S20), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.S16)) {
            copy(Modifier.weight(1f)); action(Modifier.widthIn(max = 180.dp))
        }
    }
}
