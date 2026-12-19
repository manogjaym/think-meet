package com.woongjin.thinkmeet.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.sp
import com.woongjin.thinkmeet.ErrorCard
import com.woongjin.thinkmeet.config.AppVersion
import com.woongjin.thinkmeet.data.User
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout
import com.woongjin.thinkmeet.design.generated.DesignTokens.LineHeight as Leading
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import com.woongjin.thinkmeet.platform.BackHandler

// App shell shared by every signed-in screen: student header + drawer, teacher navigation rail,
// phone header + bottom tabs, and the back/close bar (web: components/shell/Shell.tsx, TopBar.tsx).

/** Navigation targets of the shell. Feature checks stay with the caller. */
internal class ShellActions(
    val home: () -> Unit, val create: () -> Unit, val notes: (NotesTab) -> Unit, val records: () -> Unit, val students: () -> Unit, val logout: () -> Unit, val settings: (() -> Unit)? = null,
)

/**
 * [rail]: the teacher navigation stays visible. [root]: the screen shows the brand header instead of the back bar.
 * [pageHeader]: the screen draws its own page header, so the shell adds no bar above it (web: TopBar returns null, .app-rail-sub).
 */
/** [ownHead]: the page shows its own head inside its content; the shell only keeps clear of the status bar (web: TopBar hidden). */
internal data class ShellLayout(val rail: Boolean, val root: Boolean, val pageHeader: Boolean = false, val ownHead: Boolean = false)

/** A teacher's finished or cancelled lesson opens as its record, which has its own head (web: App.tsx teacherRecord). */
internal fun Route.isRecordDetail(): Boolean = this is Route.Detail && (lesson.status == "ENDED" || lesson.status == "CANCELLED")

/** classroom.schedule: member list, trial creation, schedule form and lesson change. */
internal fun Route.isSchedule(): Boolean = this == Route.Create || this == Route.TrialCreate || this is Route.Schedule || this is Route.Edit
/** The create action is current on the member list and the form it leads to (web: screen "form" without a lesson). */
private fun Route.isCreating(): Boolean = this == Route.Create || this == Route.TrialCreate || (this is Route.Schedule && series == null)

/** Teachers keep the navigation on every management screen; students have one root screen (web: App.tsx rail, TopBar isRoot). */
internal fun shellLayout(route: Route, teacher: Boolean, notesEnabled: Boolean, attendanceEnabled: Boolean): ShellLayout {
    if (!teacher) return ShellLayout(rail = false, root = route == Route.Home)
    val root = route == Route.Settings || route == Route.Home || route == Route.Records || (route == Route.Students && attendanceEnabled) || (route is Route.Notes && notesEnabled)
    val schedule = route.isSchedule()
    val ownHead = (route is Route.Attendance && attendanceEnabled) || route.isRecordDetail()
    return ShellLayout(rail = root || schedule || route is Route.Detail || (route is Route.Attendance && attendanceEnabled), root = root, pageHeader = schedule, ownHead = ownHead)
}

@Composable
private fun ShellIconButton(icon: String, label: String, iconSize: Dp, onClick: () -> Unit, size: Dp = 44.dp, radius: Dp = Radius.R12,
    background: Color = Color.Transparent, tint: Color = Ink) {
    Box(Modifier.size(size).clip(RoundedCornerShape(radius)).background(background).clickable(role = Role.Button, onClick = onClick), contentAlignment = Alignment.Center) {
        DesignIcon(icon, Modifier.size(iconSize), tint, label)
    }
}

@Composable
private fun BrandButton(onHome: () -> Unit, logo: @Composable () -> Unit) {
    Box(Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(Radius.R12)).clickable(role = Role.Button, onClick = onHome)
        .semantics { contentDescription = "${DesignContent.BrandName} ${DesignContent.MenuHome}" }, contentAlignment = Alignment.CenterStart) { logo() }
}

@Composable
private fun ShellHeader(height: Dp, padding: Dp, gap: Dp, content: @Composable RowScope.() -> Unit) {
    Surface(color = Palette.Surface) {
        Column(Modifier.statusBarsPadding()) {
            Row(Modifier.fillMaxWidth().height(height).padding(horizontal = padding), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(gap), content = content)
            HorizontalDivider(color = Palette.Line, thickness = 1.dp)
        }
    }
}

/** Student root header: brand, profile and the menu that opens from the right. */
@Composable
internal fun StudentHeader(user: User, phone: Boolean, onHome: () -> Unit, onMenu: () -> Unit) {
    ShellHeader(if (phone) Layout.StudentHeaderCompactHeight else Layout.StudentHeaderHeight, if (phone) 16.dp else 28.dp, if (phone) 10.dp else 14.dp) {
        BrandButton(onHome) { BrandLogo(if (phone) 32.dp else 40.dp, nameSize = if (phone) 20.sp else 26.sp, gap = if (phone) 8.dp else 10.dp) }
        Spacer(Modifier.weight(1f))
        InitialAvatar(user.name, if (phone) 36.dp else 40.dp)
        ShellIconButton("menu", DesignContent.MenuOpen, 30.dp, onMenu)
    }
}

/** The student menu: scrim and a panel from the right edge. Closes on a scrim tap, back, or after choosing an item. */
@Composable
internal fun StudentDrawer(open: Boolean, user: User, route: Route, notesEnabled: Boolean, phone: Boolean, windowWidth: Dp, busy: Boolean, error: String?,
    actions: ShellActions, onClose: () -> Unit) {
    BackHandler(open, onClose)
    val slide = with(LocalDensity.current) { 24.dp.roundToPx() }
    AnimatedVisibility(open, enter = fadeIn(tween(160)), exit = fadeOut(tween(120))) {
        Box(Modifier.fillMaxSize()) {
            Box(Modifier.matchParentSize().background(Ink.copy(alpha = .5f))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClickLabel = DesignContent.MenuClose, onClick = onClose))
            Surface(Modifier.align(Alignment.CenterEnd).animateEnterExit(enter = slideInHorizontally(tween(220)) { slide })
                .width(min(if (phone) Layout.DrawerCompactWidth else Layout.DrawerWidth, windowWidth * .88f)).fillMaxHeight(),
                shape = RoundedCornerShape(topStart = Radius.R24, bottomStart = Radius.R24), color = Palette.Surface, shadowElevation = 16.dp) {
                // The note belongs to a logout started here, not to other requests that keep the app busy.
                var loggingOut by remember { mutableStateOf(false) }
                val go = { action: () -> Unit -> onClose(); action() }
                Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).statusBarsPadding().navigationBarsPadding()
                    .padding(start = if (phone) 12.dp else 16.dp, end = if (phone) 12.dp else 16.dp, top = 8.dp, bottom = 20.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Box(Modifier.padding(bottom = 4.dp)) { ShellIconButton("close", DesignContent.MenuClose, 26.dp, onClose) }
                    Row(Modifier.padding(start = 10.dp, end = 10.dp, top = 4.dp, bottom = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        InitialAvatar(user.name, 52.dp)
                        Column {
                            Text(user.name, style = designText(19.sp, DesignWeight.Bold), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(DesignContent.RoleStudent, style = designText(14.sp), color = Palette.MutedAlt)
                        }
                    }
                    MenuItemRow("home", DesignContent.MenuHome, { go(actions.home) }, active = route == Route.Home)
                    if (notesEnabled) {
                        MenuItemRow("file", DesignContent.MenuHomework, { go { actions.notes(NotesTab.Worksheets) } }, active = route == Route.Notes(NotesTab.Worksheets))
                        MenuItemRow("calendar", DesignContent.MenuRecords, { go { actions.notes(NotesTab.Records) } }, active = route == Route.Notes(NotesTab.Records))
                    }
                    HorizontalDivider(Modifier.padding(8.dp), color = Palette.Line)
                    MenuItemRow("logout", DesignContent.MenuLogout, { loggingOut = true; actions.logout() }, quiet = true, enabled = !busy)
                    if (loggingOut && busy) Text("${DesignContent.MenuLogout}…", Modifier.padding(horizontal = 14.dp), style = designText(Type.Caption), color = Muted)
                    if (error != null) ErrorCard(error)
                    Spacer(Modifier.weight(1f))
                    Text("v${AppVersion.NAME}", Modifier.padding(horizontal = 14.dp, vertical = 6.dp), style = designText(12.sp, DesignWeight.Medium), color = Palette.DisabledText)
                }
            }
        }
    }
}

/** Avatar (and name in the rail) that opens the account popover with the logout action. */
@Composable
private fun ProfileMenu(user: User, busy: Boolean, onLogout: () -> Unit, modifier: Modifier = Modifier, fill: Boolean = false, trigger: @Composable RowScope.() -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box(modifier) {
        Row((if (fill) Modifier.fillMaxWidth() else Modifier).clip(RoundedCornerShape(Radius.R12)).clickable(role = Role.Button, onClick = { open = !open })
            .semantics { contentDescription = DesignContent.NavProfile }, verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally), content = trigger)
        DropdownMenu(open, { open = false }, modifier = Modifier.width(280.dp), offset = DpOffset(0.dp, 8.dp), shape = RoundedCornerShape(Radius.R20),
            containerColor = Palette.Surface, tonalElevation = 0.dp, shadowElevation = 12.dp) {
            Row(Modifier.padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                InitialAvatar(user.name, 44.dp)
                Column {
                    Text("${user.name} ${DesignContent.RoleTeacher}", style = designText(17.sp, DesignWeight.Bold), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(user.username, style = designText(13.sp, DesignWeight.Bold), color = Palette.MutedAlt, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            HorizontalDivider(Modifier.padding(horizontal = 20.dp), color = Palette.Line)
            MenuItemRow("logout", DesignContent.MenuLogout, { open = false; onLogout() }, Modifier.padding(start = 12.dp, end = 12.dp, top = 6.dp, bottom = 4.dp), danger = true, enabled = !busy)
            HorizontalDivider(Modifier.padding(horizontal = 20.dp), color = Palette.Line)
            Text("v${AppVersion.NAME}", Modifier.padding(horizontal = 20.dp, vertical = 8.dp), style = designText(12.sp, DesignWeight.Medium), color = Palette.DisabledText)
        }
    }
}

private class NavItem(val icon: String, val label: String, val active: Boolean, val badge: Int = 0, val go: () -> Unit)

private fun teacherNavItems(route: Route, notesEnabled: Boolean, attendanceEnabled: Boolean, pendingHomeworkCount: Int, actions: ShellActions) = buildList {
    add(NavItem("calendar", DesignContent.NavSchedule, route == Route.Home || (route is Route.Detail && !route.isRecordDetail()) || route is Route.Edit || (route is Route.Schedule && route.series != null), go = actions.home))
    if (notesEnabled) {
        add(NavItem("file", DesignContent.NavRecords, route == Route.Records || route.isRecordDetail(), go = actions.records))
        add(NavItem("checkSquare", DesignContent.NavHomework, route == Route.Notes(NotesTab.Worksheets), badge = pendingHomeworkCount) { actions.notes(NotesTab.Worksheets) })
    }
    if (attendanceEnabled) add(NavItem("users", DesignContent.NavMembers, route == Route.Students || route is Route.Attendance, go = actions.students))
    actions.settings?.let { add(NavItem("settings", DesignContent.NavSettings, route == Route.Settings, go = it)) }
}

/** Circular/pill count badge for the teacher navigation item (web: .nav-rail-badge). */
@Composable
private fun NavCountBadge(count: Int, compact: Boolean, modifier: Modifier = Modifier) {
    val label = homeworkBadgeLabel(count)
    if (label.isEmpty()) return
    val size = if (compact) 18.dp else 24.dp
    val fontSize = if (compact) 11.sp else 13.sp
    Box(
        modifier
            .height(size)
            .defaultMinSize(minWidth = size)
            .background(Palette.NavBadge, RoundedCornerShape(percent = 50))
            .padding(horizontal = if (compact) 5.dp else 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, style = designText(fontSize, DesignWeight.Bold, fontSize), color = Palette.White, maxLines = 1, softWrap = false)
    }
}

/** Web .nav-rail-create. */
private val RailCreateStyle = PillStyle(58.dp, Radius.R16, 18.sp, 8.dp, icon = 24.dp, gap = 8.dp)

/** Brand shadow under the create button; an outer ring marks the open create form (web: .nav-rail-create.is-active). */
private fun Modifier.railCreate(active: Boolean): Modifier {
    val shape = RoundedCornerShape(Radius.R16)
    return shadow(6.dp, shape, ambientColor = Brand, spotColor = Brand).drawBehind {
        if (!active) return@drawBehind
        val ring = 4.dp.toPx()
        drawRoundRect(lerp(Palette.White, Brand, .28f), Offset(-ring, -ring), Size(size.width + ring * 2, size.height + ring * 2), CornerRadius(Radius.R16.toPx() + ring))
    }
}

/**
 * Teacher navigation beside the content on tablets. [iconOnly] is the collapsed rail; [canToggle] is false
 * at layout.navRailBreakpoint and below, where the rail is always icon-only.
 */
@Composable
internal fun TeacherNavRail(user: User, route: Route, iconOnly: Boolean, canToggle: Boolean, notesEnabled: Boolean, attendanceEnabled: Boolean,
    pendingHomeworkCount: Int, busy: Boolean, actions: ShellActions, onToggle: () -> Unit) {
    val width by animateDpAsState(if (iconOnly) Layout.NavRailCompactWidth else Layout.NavRailWidth, tween(280))
    Surface(color = Palette.Surface) {
        Row(Modifier.fillMaxHeight()) {
            Column(Modifier.width(width - 1.dp).fillMaxHeight().statusBarsPadding().navigationBarsPadding()
                .padding(start = if (iconOnly) 12.dp else 14.dp, end = if (iconOnly) 12.dp else 14.dp, top = 16.dp, bottom = 14.dp),
                horizontalAlignment = if (iconOnly) Alignment.CenterHorizontally else Alignment.Start, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                val toggle: @Composable () -> Unit = {
                    ShellIconButton(if (iconOnly) "chevron" else "back", if (iconOnly) DesignContent.NavExpand else DesignContent.NavCollapse, 20.dp, onToggle,
                        size = 34.dp, radius = Radius.R10, background = Canvas, tint = Palette.MutedAlt)
                }
                if (iconOnly) Column(Modifier.padding(bottom = 12.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    BrandButton(actions.home) { BrandLogo(36.dp, showName = false) }
                    if (canToggle) toggle()
                } else Row(Modifier.fillMaxWidth().padding(bottom = 12.dp).height(44.dp).padding(start = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    BrandButton(actions.home) { BrandLogo(36.dp, nameSize = 21.sp, gap = 8.dp) }
                    Spacer(Modifier.weight(1f))
                    if (canToggle) toggle()
                }
                PillButton(DesignContent.NavCreate, actions.create,
                    Modifier.padding(bottom = 14.dp).then(if (iconOnly) Modifier.width(58.dp) else Modifier.fillMaxWidth()).railCreate(route.isCreating()),
                    style = RailCreateStyle, icon = "plus", iconOnly = iconOnly)
                teacherNavItems(route, notesEnabled, attendanceEnabled, pendingHomeworkCount, actions).forEach { item ->
                    if (item.icon == "settings") Spacer(Modifier.weight(1f))
                    val color = if (item.active) Brand else Palette.NavText
                    val accessibleLabel = if (item.badge > 0) "${item.label}, 첨삭 대기 ${item.badge}건" else item.label
                    if (iconOnly) {
                        Box(Modifier.size(56.dp, 54.dp).clip(RoundedCornerShape(Radius.R14))
                            .background(if (item.active) Palette.Selection else Color.Transparent)
                            .clickable(role = Role.Tab, onClick = item.go).semantics { selected = item.active; contentDescription = accessibleLabel }) {
                            DesignIcon(item.icon, Modifier.size(24.dp).align(Alignment.Center), color)
                            NavCountBadge(item.badge, compact = true, Modifier.align(Alignment.TopEnd).padding(top = 6.dp, end = 6.dp))
                        }
                    } else {
                        Row(Modifier.fillMaxWidth().height(54.dp).clip(RoundedCornerShape(Radius.R14))
                            .background(if (item.active) Palette.Selection else Color.Transparent)
                            .clickable(role = Role.Tab, onClick = item.go).semantics { selected = item.active; if (item.badge > 0) contentDescription = accessibleLabel }
                            .padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            DesignIcon(item.icon, Modifier.size(24.dp), color)
                            Text(item.label, Modifier.weight(1f), style = designText(18.sp, DesignWeight.Bold), color = color, maxLines = 1, softWrap = false)
                            NavCountBadge(item.badge, compact = false)
                        }
                    }
                }
                if (actions.settings == null) Spacer(Modifier.weight(1f))
                HorizontalDivider(Modifier.padding(top = 4.dp), color = Palette.Line)
                ProfileMenu(user, busy, actions.logout, Modifier.padding(start = if (iconOnly) 0.dp else 6.dp, end = if (iconOnly) 0.dp else 6.dp, top = 10.dp, bottom = 2.dp), fill = true) {
                    InitialAvatar(user.name, 42.dp)
                    if (!iconOnly) {
                        Column(Modifier.weight(1f)) {
                            Text("${user.name} ${DesignContent.RoleTeacher}", style = designText(16.sp, DesignWeight.Bold), color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(user.username, style = designText(13.sp, DesignWeight.Bold), color = Palette.MutedAlt, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        DesignIcon("chevron", Modifier.size(18.dp), Palette.DisabledText)
                    }
                }
            }
            VerticalDivider(color = Palette.Line, thickness = 1.dp)
        }
    }
}

/** Teacher phone header: brand and the avatar that opens the account popover. */
@Composable
internal fun TeacherPhoneHeader(user: User, busy: Boolean, actions: ShellActions) {
    ShellHeader(Layout.StudentHeaderCompactHeight, 16.dp, 10.dp) {
        BrandButton(actions.home) { BrandLogo(32.dp, nameSize = 20.sp) }
        Spacer(Modifier.weight(1f))
        ProfileMenu(user, busy, actions.logout) { InitialAvatar(user.name, 36.dp) }
    }
}

/** Teacher phone navigation: the rail items as bottom tabs, with the create action second (web: .nav-rail at layout.rootNavigationMobile). */
@Composable
internal fun TeacherBottomTabs(route: Route, notesEnabled: Boolean, attendanceEnabled: Boolean, pendingHomeworkCount: Int, actions: ShellActions) {
    val items = teacherNavItems(route, notesEnabled, attendanceEnabled, pendingHomeworkCount, actions)
    val create = NavItem("plus", DesignContent.NavCreateShort, route.isCreating(), go = actions.create)
    Surface(color = Palette.Surface) {
        Column {
            HorizontalDivider(color = Palette.Line)
            Row(Modifier.fillMaxWidth().navigationBarsPadding().height(Layout.RootBottomNavigationHeight).padding(start = 8.dp, end = 8.dp, top = 4.dp)) {
                (items.take(1) + create + items.drop(1)).forEach { item ->
                    val color = if (item.active || item === create) Brand else Muted
                    val accessibleLabel = if (item.badge > 0) "${item.label}, 첨삭 대기 ${item.badge}건" else item.label
                    Column(Modifier.weight(1f).fillMaxHeight().clickable(role = Role.Tab, onClick = item.go).semantics { selected = item.active; if (item.badge > 0) contentDescription = accessibleLabel }.padding(4.dp),
                        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically)) {
                        Box(contentAlignment = Alignment.Center) {
                            DesignIcon(item.icon, Modifier.size(24.dp), color)
                            NavCountBadge(item.badge, compact = true, Modifier.align(Alignment.TopEnd).offset(x = 10.dp, y = (-4).dp))
                        }
                        Text(item.label, style = designText(11.sp, if (item.active) DesignWeight.Bold else DesignWeight.Medium, 11.sp * 1.4f), color = color,
                            maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

/** Back/close bar of every screen that is not a root (web: .screen-appbar). */
@Composable
internal fun ScreenAppBar(route: Route, mobile: Boolean, prejoinEnabled: Boolean, onBack: () -> Unit, onClose: () -> Unit, student: Boolean = false) {
    val canBack = route is Route.Prejoin || route is Route.Edit || route is Route.Detail || route is Route.Notes
    val title = when (route) {
        is Route.Notes -> if (route.tab == NotesTab.Records) DesignContent.MenuRecords else DesignContent.MenuHomework
        Route.Students -> DesignContent.AttendanceStudents
        is Route.Attendance -> DesignContent.AttendanceTitle
        is Route.Detail -> "수업 상세"
        is Route.Prejoin -> if (!prejoinEnabled) "입장 준비" else if (student) DesignContent.PrejoinStudentTitle else DesignContent.PrejoinTitle
        is Route.Edit -> DesignContent.ChangeTitle
        is Route.Waiting -> "입장 대기"
        // A student who only left sees the lesson continuing; match the end card badge (web: TopBar).
        is Route.Ended -> if (route.lesson.status == "ENDED") "수업 종료" else "수업에서 나감"
        else -> "안내"
    }
    ShellHeader(if (mobile) Layout.RootHeaderCompactHeight else Layout.RootHeaderHeight, if (mobile) 8.dp else 24.dp, 0.dp) {
        if (canBack) ShellIconButton("back", "이전 화면으로 돌아가기", 24.dp, onBack, size = 48.dp, tint = Palette.TextSecondary)
        Text(title, Modifier.weight(1f).padding(horizontal = 8.dp), style = designText(if (mobile) 18.sp else Type.Heading, DesignWeight.SemiBold, if (mobile) 27.sp else Leading.Heading),
            maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (!canBack) ShellIconButton("close", "닫고 내 수업으로 이동", 23.dp, onClose, size = 48.dp, tint = Palette.TextSecondary)
    }
}
