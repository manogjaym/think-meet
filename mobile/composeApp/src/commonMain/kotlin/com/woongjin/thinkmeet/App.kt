package com.woongjin.thinkmeet

import com.woongjin.thinkmeet.data.ContractProtocol
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.woongjin.thinkmeet.data.ThinkMeetApi
import com.woongjin.thinkmeet.data.ClassNoteLesson
import com.woongjin.thinkmeet.data.TeacherSubject
import com.woongjin.thinkmeet.data.resolveAppUpdatePrompt
import com.woongjin.thinkmeet.config.AppVersion
import com.woongjin.thinkmeet.config.ServerConfig
import kotlinx.coroutines.launch
import com.woongjin.thinkmeet.design.*
import com.woongjin.thinkmeet.design.generated.DesignContent
import com.woongjin.thinkmeet.design.generated.DesignTokens.Colors as Palette
import com.woongjin.thinkmeet.design.generated.DesignTokens.Layout as LayoutToken
import com.woongjin.thinkmeet.design.generated.DesignTokens.Radius as Corner
import com.woongjin.thinkmeet.design.generated.DesignTokens.Typography as Type
import com.woongjin.thinkmeet.meeting.MeetingScreen
import com.woongjin.thinkmeet.meeting.ObserverMeetingScreen
import com.woongjin.thinkmeet.data.CapabilitySource
import com.woongjin.thinkmeet.meeting.MeetingLightTheme
import com.woongjin.thinkmeet.platform.*
import com.woongjin.thinkmeet.ui.*

@Composable
fun App() {
    ThinkMeetTheme {
        val client = remember { createHttpClient() }
        val api = remember { ThinkMeetApi(client, ServerConfig.ORIGIN) }
        val scope = rememberCoroutineScope()
        val controller = remember(api) { AppState(api, scope) }
        val state = controller.state.collectAsState().value
        val capabilities = api.capabilities.collectAsState().value
        val notesEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomNotes)
        val prejoinEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomPrejoin)
        val scheduleEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomSchedule)
        val trialEnabled = capabilities.supports(ContractProtocol.FeatureIds.ClassroomTrialLesson)
        val user = state.user
        val attendanceEnabled = user?.isTeacher == true && capabilities.supports(ContractProtocol.FeatureIds.ClassroomAttendance)
        val scheduleEditEnabled = scheduleEnabled && capabilities.supports(ContractProtocol.FeatureIds.ClassroomScheduleEdit)
        val route = state.route
        val notifications = if (user?.isTeacher == true && user.guest != true && capabilities.supports(ContractProtocol.FeatureIds.TeacherNotifications)) {
            key(user.id) { rememberNotifications(api) }
        } else null
        LaunchedEffect(route, notifications) {
            if (route == Route.Settings && notifications == null) controller.home()
        }
        // The teacher's choice to collapse the navigation rail survives the lesson screens that hide it.
        var railCollapsed by rememberSaveable { mutableStateOf(false) }
        var worksheetStudent by rememberSaveable { mutableStateOf<String?>(null) }
        var worksheetLesson by rememberSaveable { mutableStateOf<String?>(null) }
        var worksheetLabel by rememberSaveable { mutableStateOf("") }
        // classroom.homework: the multi-shot camera, with the lesson and subject the student chose (empty id: none/default).
        var homeworkStudent by rememberSaveable { mutableStateOf<String?>(null) }
        var homeworkLessonId by rememberSaveable { mutableStateOf("") }
        var homeworkSubjectId by rememberSaveable { mutableStateOf("") }
        var homeworkSubjectName by rememberSaveable { mutableStateOf("") }
        val inHomeworkCamera = (route == Route.Home || route is Route.Notes) && user != null && homeworkStudent == user.id
        val inWorksheetCamera = inHomeworkCamera || ((route == Route.Home || route is Route.Notes) && user != null && worksheetStudent == user.id && worksheetLesson != null)
        val worksheetLessons = remember(state.lessons) { state.lessons.map { Triple(it.id, it.status, it.startsAt) } }
        fun closeWorksheetCamera() { worksheetStudent = null; worksheetLesson = null; worksheetLabel = "" }
        fun openHomeworkCamera(lesson: ClassNoteLesson?, subject: TeacherSubject?) {
            homeworkStudent = user?.id ?: return
            homeworkLessonId = lesson?.id.orEmpty()
            homeworkSubjectId = subject?.id.orEmpty()
            homeworkSubjectName = subject?.name.orEmpty()
        }
        fun openWorksheetCamera(lesson: ClassNoteLesson) {
            worksheetStudent = user?.id ?: return
            worksheetLesson = lesson.id
            worksheetLabel = lesson.description()
        }
        val inMeeting = route is Route.Meeting || route is Route.Observe
        val updatePrompt = remember(capabilities.release) {
            resolveAppUpdatePrompt(AppVersion.NAME, AppVersion.BUILD, capabilities.release)
        }
        var dismissedUpdateBuild by rememberSaveable { mutableStateOf<Int?>(null) }
        val updateDownloadUrl = remember { appUpdateDownloadPath()?.let { "${ServerConfig.ORIGIN}$it" } }
        val pendingLink = AppLinks.code.collectAsState().value
        val snackbar = remember { SnackbarHostState() }
        val savedScreens = rememberSaveableStateHolder()
        // Dark bars for the dark room, waiting and camera screens; the teacher's light room keeps dark icons.
        ConfigureSystemAppearance(((inMeeting && !com.woongjin.thinkmeet.meeting.roomLightBars.value) || inWorksheetCamera || route is Route.Waiting) && user != null)
        DisposableEffect(controller) { onDispose { controller.close(); client.close() } }
        LaunchedEffect(pendingLink, user, state.busy, inMeeting, inWorksheetCamera) {
            if (pendingLink != null && user != null && !state.busy && !inMeeting && !inWorksheetCamera) {
                controller.joinCode(pendingLink); AppLinks.consume()
            }
        }
        LaunchedEffect(state.error) {
            if (state.error != null && user != null) snackbar.showSnackbar(state.error, actionLabel = "닫기", withDismissAction = true)
        }
        // classroom.schedule: a save that returns home says what happened for a few seconds (web: Toast).
        LaunchedEffect(state.notice) {
            val notice = state.notice
            if (notice != null && user != null) { snackbar.showSnackbar(notice, duration = SnackbarDuration.Short); controller.dismissNotice() }
        }
        // The schedule opens the change screen and prejoin directly, so back returns home unless prejoin came from the detail screen.
        val goBack = {
            when {
                route is Route.Prejoin && route.fromDetail -> controller.detail()
                route is Route.TrialCreate -> controller.form()
                route is Route.Schedule -> if (route.series != null) controller.studentAttendance(route.student) else controller.form()
                route is Route.Attendance -> controller.attendanceStudents()
                route is Route.Detail && route.back != null -> controller.back(route.back)
                else -> controller.home()
            }
        }
        BackHandler(user != null && route != Route.Home && !inMeeting, goBack)
        Surface(Modifier.fillMaxSize(), color = Canvas) {
            when {
                state.loading -> Box(Modifier.fillMaxSize().safeDrawingPadding(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(20.dp)) {
                        BrandLogo(); CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 3.dp)
                        Text("수업을 준비하고 있어요", color = Muted)
                    }
                }
                user == null -> LoginScreen(state.busy, state.error, controller::login)
                inHomeworkCamera -> HomeworkCameraScreen(api, user.id, homeworkSubjectId.ifEmpty { null }, homeworkSubjectName.ifEmpty { null }, homeworkLessonId.ifEmpty { null }, onClose = { homeworkStudent = null }) {
                    homeworkStudent = null
                    controller.notes(NotesTab.Worksheets)
                }
                inWorksheetCamera -> WorksheetCameraScreen(api, user.id, checkNotNull(worksheetLesson), worksheetLabel,
                    worksheetLessons, notesEnabled, ::closeWorksheetCamera) {
                    closeWorksheetCamera()
                    controller.notes(NotesTab.Worksheets)
                }
                // meeting.observer: admin and parent accounts only have the observation list and the read-only lesson.
                user.isObserver -> if (route is Route.Observe) key(route.lesson.id) {
                    ObserverMeetingScreen(api, route.lesson, user, controller::observerExit)
                } else BoxWithConstraints(Modifier.fillMaxSize()) {
                    val unavailable = capabilities.source != CapabilitySource.Baseline && !capabilities.supports(ContractProtocol.FeatureIds.MeetingObserver)
                    Scaffold(containerColor = Canvas, contentWindowInsets = WindowInsets(0, 0, 0, 0), snackbarHost = { SnackbarHost(snackbar) },
                        topBar = { ObserverHeader(user, maxWidth <= LayoutToken.RootHeaderCompact, state.busy, controller::logout) }) { padding ->
                        Box(Modifier.fillMaxSize().padding(padding).navigationBarsPadding()) {
                            if (unavailable) PageColumn { ErrorCard(DesignContent.ObserverUnavailable) } else ObserverHomeScreen(state, controller)
                            if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth().align(Alignment.TopCenter))
                        }
                    }
                }
                // Keyed by lesson: after a subject change the old screen's recorder finishes and enqueues for the old lesson.
                // Keyed by the admitted lesson: continuing in place after a subject change keeps the screen and media,
                // while a new admission recreates it (its recorder finishes for the old lesson).
                route is Route.Meeting -> key(route.admission.lesson.id) {
                    MeetingScreen(api, route.admission.lesson, user, route.admission, state.camera, state.microphone, controller::meetingExit,
                        record = state.recordLesson, onRecorded = { lessonId, file -> controller.recordings.enqueue(user.id, lessonId, file) },
                        onContinued = controller::continueLesson, onFollow = controller::followLesson, switched = route.switched)
                    if (state.recordPrompt) MeetingLightTheme {
                        RecordingPromptDialog(onChoice = controller::answerRecordPrompt, onDismiss = { controller.answerRecordPrompt(false) })
                    }
                }
                else -> BoxWithConstraints(Modifier.fillMaxSize()) {
                    val viewport = maxWidth
                    val mobile = viewport <= LayoutToken.RootNavigationMobile
                    val shell = shellLayout(route, user.isTeacher, notesEnabled, attendanceEnabled)
                    val actions = ShellActions(controller::home, controller::form, controller::notes, controller::records, controller::attendanceStudents, controller::logout,
                        settings = if (notifications != null) controller::settings else null)
                    var menuOpen by remember(user.id) { mutableStateOf(false) }
                    Row(Modifier.fillMaxSize()) {
                        if (shell.rail && !mobile) {
                            val narrow = viewport <= LayoutToken.NavRailBreakpoint
                            TeacherNavRail(user, route, narrow || railCollapsed, !narrow, notesEnabled, attendanceEnabled, state.pendingHomeworkCount, state.busy, actions) { railCollapsed = !railCollapsed }
                        }
                        Scaffold(Modifier.weight(1f), containerColor = Canvas, contentWindowInsets = WindowInsets(0, 0, 0, 0),
                            snackbarHost = { SnackbarHost(snackbar) },
                            topBar = {
                                when {
                                    shell.ownHead -> Spacer(Modifier.statusBarsPadding())
                                    // classroom.schedule screens draw their own page header beside the rail.
                                    shell.pageHeader -> Unit
                                    // Mockup: waiting and lesson end are full screens without a bar.
                                    route is Route.Waiting || route is Route.Ended -> Unit
                                    !shell.root -> ScreenAppBar(route, mobile, prejoinEnabled, goBack, controller::home, student = !user.isTeacher)
                                    !user.isTeacher -> StudentHeader(user, mobile, controller::home) { menuOpen = true }
                                    mobile -> TeacherPhoneHeader(user, state.busy, actions)
                                    // Tablet teachers get the brand and profile from the rail; only the status bar inset remains.
                                    else -> Spacer(Modifier.statusBarsPadding())
                                }
                            },
                            bottomBar = { if (shell.rail && mobile) TeacherBottomTabs(route, notesEnabled, attendanceEnabled, state.pendingHomeworkCount, actions) },
                        ) { padding ->
                            // The dark waiting screen runs under the navigation bar and pads itself.
                            Box(Modifier.fillMaxSize().padding(padding).then(if ((shell.rail && mobile) || route is Route.Waiting) Modifier else Modifier.navigationBarsPadding())) {
                                when (route) {
                                    Route.Settings -> notifications?.let { NotificationScreen(it, mobile) }
                                    Route.Home -> savedScreens.SaveableStateProvider("home:${user.id}") { HomeScreen(state, controller, viewport, ::openWorksheetCamera, ::openHomeworkCamera) }
                                    is Route.Notes -> if (notesEnabled) key(user.id) { ClassNotesScreen(api, route.tab, user.isTeacher, user.id, state.lessons, controller::notes, ::openWorksheetCamera, ::openHomeworkCamera, controller::updatePendingHomework, controller::refreshPendingHomework) }
                                        else PageColumn { ErrorCard("수업 노트를 이용할 수 없어요.") }
                                    Route.Records -> if (user.isTeacher) key(user.id) { TeacherRecordsScreen(state, user) { controller.open(it, route) } }
                                        else PageColumn { ErrorCard("수업 기록을 이용할 수 없어요.") }
                                    Route.Students -> if (attendanceEnabled) key(user.id) {
                                        MemberListScreen(state, { controller.studentAttendance(it) }, if (scheduleEnabled) ({ student -> controller.schedule(student) }) else null)
                                    } else PageColumn { ErrorCard(DesignContent.AttendanceUnavailable) }
                                    is Route.Attendance -> if (attendanceEnabled) key(user.id, route.student.id) {
                                        MemberDetailScreen(route.student, route.tab, state, controller, user, goBack, { controller.studentAttendance(route.student, it) },
                                            onOpenRecord = { controller.open(it, route) },
                                            onEditSchedule = if (scheduleEditEnabled) ({ schedule -> controller.schedule(route.student, schedule) }) else null,
                                            onMakeSchedule = if (scheduleEnabled) ({ controller.schedule(route.student) }) else null)
                                    } else PageColumn { ErrorCard(DesignContent.AttendanceUnavailable) }
                                    // classroom.schedule & classroom.trial-lesson: teachers choose a member, create a trial lesson, or change one scheduled lesson.
                                    Route.Create, Route.TrialCreate, is Route.Schedule, is Route.Edit -> when {
                                        !scheduleEnabled || (!user.isTeacher && route !is Route.Edit) -> ScheduleUnavailableScreen(DesignContent.ScheduleUnavailable, shell.pageHeader)
                                        route == Route.TrialCreate && !trialEnabled -> ScheduleUnavailableScreen(DesignContent.ScheduleUnavailable, shell.pageHeader)
                                        route == Route.TrialCreate -> key(user.id) { TrialLessonCreateScreen(state, controller, viewport, goBack, controller::finishTrialCreate) }
                                        route is Route.Schedule && route.series != null && !scheduleEditEnabled -> ScheduleUnavailableScreen(DesignContent.ScheduleUnavailable, shell.pageHeader)
                                        route is Route.Schedule -> key(user.id, route.student.id, route.series?.seriesId) { ScheduleFormScreen(route.student, state, controller, viewport, goBack, route.series) }
                                        route !is Route.Edit -> key(user.id) { ScheduleMembersScreen(state.students, viewport, goBack, controller::schedule, if (trialEnabled) controller::trialCreate else null) }
                                        route.lesson.isOwner(user) && route.lesson.status == "SCHEDULED" ->
                                            key(route.lesson.id) { LessonChangeScreen(route.lesson, state, controller, viewport, goBack) }
                                        else -> ScheduleUnavailableScreen(DesignContent.ChangeUnavailable, shell.pageHeader)
                                    }
                                    // A teacher's finished or cancelled lesson opens as its record (mockup 수업 기록 · 한 수업 자세히).
                                    is Route.Detail -> if (shell.ownHead) key(route.lesson.id) {
                                        RecordDetailScreen(route.lesson, state, controller, user, goBack,
                                            if (attendanceEnabled) ({ student -> controller.studentAttendance(student, MemberTab.Records) }) else null)
                                    } else LessonDetail(route.lesson, state, controller, api.origin)
                                    is Route.Prejoin -> PrejoinScreen(route.lesson, user, state, controller)
                                    is Route.Waiting -> WaitingScreen(route.lesson, user, state, controller)
                                    is Route.Ended -> EndedScreen(route.lesson, user, state, controller)
                                    is Route.Meeting, is Route.Observe -> Unit
                                }
                                if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth().align(Alignment.TopCenter))
                            }
                        }
                    }
                    if (!user.isTeacher) StudentDrawer(menuOpen && route == Route.Home, user, route, notesEnabled, mobile, viewport, state.busy, state.error, actions) { menuOpen = false }
                }
            }
            notifications?.let { NotificationBanner(it) }
            if (updatePrompt != null && !state.loading && !inMeeting && !inWorksheetCamera &&
                (updatePrompt.forceUpdate || dismissedUpdateBuild != updatePrompt.latestBuild)
            ) {
                AppUpdateDialog(
                    prompt = updatePrompt,
                    downloadUrl = updateDownloadUrl,
                    onDownload = { url -> openExternalUrl(url) },
                    onRetry = { scope.launch { api.refreshCapabilities() } },
                    onDismiss = { dismissedUpdateBuild = updatePrompt.latestBuild },
                )
            }
        }
    }
}

/** Sign-in: the brand panel beside the form on tablets, above the form sheet on phones (web: Login.tsx, .login-page). */
@Composable
private fun LoginScreen(busy: Boolean, error: String?, login: (String, String) -> Unit) {
    var username by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    val canSubmit = !busy && username.isNotBlank() && password.isNotEmpty()
    fun submit() { if (canSubmit) login(username, password) }
    val gradient = Brush.linearGradient(listOf(Palette.BrandGradientStart, Palette.BrandGradientEnd))
    BoxWithConstraints(Modifier.fillMaxSize().background(Palette.Surface)) {
        val wide = maxWidth > LayoutToken.LoginWide
        val brand: @Composable ColumnScope.() -> Unit = {
            BrandMarkTile(if (wide) 76.dp else 60.dp, inverse = true, radius = if (wide) 22.dp else 18.dp)
            Text(DesignContent.LoginBrand, style = designText(if (wide) 48.sp else 36.sp, DesignWeight.Bold, (if (wide) 48.sp else 36.sp) * 1.15f, -.01f), color = Palette.White)
            Text(DesignContent.LoginTagline, style = designText(if (wide) 24.sp else 19.sp, DesignWeight.Medium, (if (wide) 24.sp else 19.sp) * 1.4f), color = Palette.HeroSubtle)
        }
        val form: @Composable ColumnScope.() -> Unit = {
            Text(DesignContent.LoginTitle, style = designText(if (wide) 34.sp else Type.LoginHeading, DesignWeight.Bold, (if (wide) 34.sp else Type.LoginHeading) * 1.3f), color = Ink)
            Spacer(Modifier.height(8.dp))
            Text(DesignContent.LoginDescription, style = designText(17.sp, DesignWeight.Medium), color = Palette.MutedAlt)
            Spacer(Modifier.height(28.dp))
            LoginField("아이디", username, { username = it }, wide, !busy, keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next))
            Spacer(Modifier.height(18.dp))
            LoginField("비밀번호", password, { password = it }, wide, !busy, visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { submit() }))
            Spacer(Modifier.height(if (error != null) 12.dp else 26.dp))
            if (error != null) { ErrorCard(error); Spacer(Modifier.height(12.dp)) }
            PillButton(if (busy) "로그인 중…" else "로그인", ::submit, Modifier.fillMaxWidth(),
                PillStyle(if (wide) 62.dp else 60.dp, Corner.R18, if (wide) 21.sp else 20.sp, 16.dp), enabled = canSubmit)
            Spacer(Modifier.height(14.dp))
            Text(DesignContent.LoginHelp, Modifier.fillMaxWidth(), style = designText(14.5.sp), color = Palette.MutedAlt, textAlign = TextAlign.Center)
            Spacer(Modifier.height(10.dp))
            Text("v${AppVersion.NAME}", Modifier.fillMaxWidth(), style = designText(12.sp, DesignWeight.Medium), color = Palette.DisabledText, textAlign = TextAlign.Center)
        }
        if (wide) Row(Modifier.fillMaxSize()) {
            Column(Modifier.width(LayoutToken.LoginBrandWidth).fillMaxHeight().background(gradient).statusBarsPadding().padding(horizontal = 64.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically), content = brand)
            BoxWithConstraints(Modifier.weight(1f).fillMaxHeight().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical + WindowInsetsSides.End)),
                contentAlignment = Alignment.TopCenter) {
                // Web keeps 90px beside the form; a narrow tablet column gives the fields that room instead.
                val side = ((maxWidth - 400.dp) / 2).coerceIn(24.dp, 90.dp)
                Column(Modifier.widthIn(max = 674.dp).fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min = maxHeight).padding(horizontal = side, vertical = 40.dp),
                    verticalArrangement = Arrangement.Center, content = form)
            }
        } else Column(Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy((-24).dp)) {
            Column(Modifier.fillMaxWidth().background(gradient).statusBarsPadding().padding(start = 24.dp, end = 24.dp, top = 28.dp, bottom = 52.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp), content = brand)
            // The form sheet overlaps the brand block by 24dp.
            Column(Modifier.fillMaxWidth().background(Palette.Surface, RoundedCornerShape(topStart = Corner.R28, topEnd = Corner.R28)).navigationBarsPadding()
                .padding(start = 20.dp, end = 20.dp, top = 28.dp, bottom = 28.dp), content = form)
        }
    }
}

/** Web .login-card input: the label above a tall, softly filled field. */
@Composable
private fun LoginField(label: String, value: String, onValueChange: (String) -> Unit, wide: Boolean, enabled: Boolean,
    visualTransformation: VisualTransformation = VisualTransformation.None, keyboardOptions: KeyboardOptions = KeyboardOptions.Default, keyboardActions: KeyboardActions = KeyboardActions.Default) {
    var focused by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(Corner.R14)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, style = designText(16.sp, DesignWeight.Bold), color = Palette.MutedAlt)
        BasicTextField(value, onValueChange, Modifier.fillMaxWidth().height(if (wide) 60.dp else 56.dp).alpha(if (enabled) 1f else .45f).onFocusChanged { focused = it.isFocused }
            .semantics { contentDescription = label }.background(if (focused) Palette.Surface else Canvas, shape).border(1.5.dp, if (focused) Brand else Palette.Line, shape),
            enabled = enabled, singleLine = true, textStyle = designText(if (wide) 20.sp else 19.sp, DesignWeight.Medium).copy(color = Ink), cursorBrush = SolidColor(Brand),
            visualTransformation = visualTransformation, keyboardOptions = keyboardOptions, keyboardActions = keyboardActions,
            decorationBox = { input -> Box(Modifier.fillMaxSize().padding(horizontal = 18.dp), contentAlignment = Alignment.CenterStart) { input() } })
    }
}

@Composable
fun ErrorCard(message: String) {
    Surface(color = Palette.ServiceErrorBackground, shape = RoundedCornerShape(8.dp)) {
        Row(Modifier.padding(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            DesignIcon("alert", Modifier.size(17.dp), Palette.ServiceErrorText)
            Text(message, color = Palette.ServiceErrorText, fontSize = 14.sp, lineHeight = 21.sp)
        }
    }
}
