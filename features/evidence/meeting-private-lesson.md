# 1:1 수업 검증 기록

2026-11-27(한국 시간), 작업 트리를 공용 로컬 서버와 분리한 격리 환경에서 실행했습니다. 공용 DB를 복제한 `think_meet_private`에 새 API 이미지(마이그레이션 `20261127100000_private_lesson` 적용)를 별도 컨테이너로 띄우고, 같은 Caddy CA를 쓰는 임시 Caddy(`https://10.0.2.2:8444`, 새 웹 빌드)를 앞에 두었습니다. LiveKit은 공용 서비스를 썼습니다. 검증 계정(선생님 1명, 학생 2명)은 복제 DB에만 만들었고, 검증 후 컨테이너·이미지·복제 DB를 지웠습니다. 공용 DB에는 마이그레이션·계정·수업이 추가되지 않았습니다.

| 대상 | 실행 결과 |
|---|---|
| 공통·서버·웹 | 저장소 루트에서 `npm run shared:check`, `npm run verify` 통과(서버 83개 중 1:1 수업 4개 포함, 웹 19개, 타입 검사, 웹 빌드) |
| 서버 단위 | `server/test/private-lesson.test.ts`: 시작 시 공유 종료와 expected 불일치 거부, 대기 학생 스냅숏(공유·판서·studentId 없음), LiveKit 호출(대기 학생 구독 권한 끔, 선생님·지정 학생의 대기 학생 트랙 구독 해제, 변경·종료·지정 학생 퇴장 시 복원), 대기 학생 명령 제한(손들기만 허용), 1:1 채팅 공개 범위(종료 후에도 유지), 다른 학생 미러링 요청 거부, 대기 학생 입장 토큰의 구독 권한 없음, 수업 모드 없는 수업 거부 |
| 앱 빌드 | `mobile/`에서 JDK 17, `THINK_MEET_SERVER_ORIGIN=https://10.0.2.2:8444`, `THINK_MEET_SERVER_CA_FILE=<Caddy 공개 루트 CA>`로 `./gradlew :composeApp:checkDesignTokens :composeApp:checkContracts :composeApp:testDebugUnitTest :composeApp:assembleDebug --offline` 통과(단위 테스트 57개), `:composeApp:compileKotlinIosSimulatorArm64 --offline` 통과 |
| 웹 실행 | `web/`에서 `BASE_URL=https://10.0.2.2:8444 PRIVATE_LESSON_HOST_RULES="MAP 10.0.2.2 127.0.0.1" PLAYWRIGHT_CHROMIUM_PATH=<Chromium 1255> TEST_TEACHER=… TEST_STUDENTS=…,… TEST_PASSWORD=… npx playwright test e2e/private-lesson.spec.ts` 통과(37초) |
| Android 실행 | 기존 `test_device`(API 35, 1080×2400) 에뮬레이터에 격리 서버용 debug APK를 설치해 학생·선생님으로 각각 확인 |
| iOS | 공통 Kotlin 컴파일만 확인. Swift 변경 없음. iPhone·iPad 실행은 하지 않음 |

## 웹 실행 내용

선생님·학생 2명이 Chromium(가짜 카메라·마이크)으로 같은 수업에 입장했습니다. 각 페이지의 WebRTC 수신 통계에서 패킷이 계속 늘어나는 원격 오디오 트랙 수를 세어 실제 LiveKit 수신을 확인했습니다.

| 단계 | 선생님 | 지정 학생(김하늘) | 대기 학생(이바다) |
|---|---|---|---|
| 1:1 전 | 2 | — | 2 |
| 1:1 중 | 1 | 1 | 0 |
| 대기 학생 새로고침 후 재입장 | — | — | 0 |
| 1:1 종료 후 | 2 | 2 | 2 |

함께 확인한 화면 동작입니다.

1. 1:1 버튼은 선생님에게만 보이고, 학생 선택 → **1:1 수업 시작** 후 눌림 상태와 "김하늘 학생과 1:1 수업 중" 상태 줄이 표시됩니다.
2. 대기 학생은 **다른 수업 중입니다** 화면을 보고 채팅 버튼이 없습니다. 선생님·지정 학생 화면에는 대기 학생 타일이 없습니다.
3. 1:1 중 수업방 모드 화면 공유는 지정 학생에게만 보이고, 대기 학생의 스냅숏 API 응답은 `share: null`, `privateLesson.studentId` 없음, 1:1 채팅 없음입니다. 채팅 안내는 "1:1 수업 중에는 선생님과 학생 두 사람에게만…"으로 바뀝니다.
4. 공유가 있는 상태에서 상태 줄의 **1:1 수업 끝내기**는 확인 창을 거치고, 대기 학생에게 "다시 모두 함께 수업해요."가 나옵니다. 공유도 끝나며 1:1 채팅은 계속 숨겨집니다.
5. 페이지 오류 0건.

## Android 실행 내용

웹 선생님·웹 학생(김하늘)과 Android 학생(이바다, 카메라 끔)으로 1:1 시작 → 대상 변경 → 종료를 진행했습니다. 이어서 Android 선생님과 웹 학생 2명으로 버튼·학생 선택 창·시작·상태 줄의 끝내기를 확인했습니다. 화면 밀도 420(휴대폰)과 180(태블릿 폭)으로 비교했습니다.

- Android 대기 학생: 휴대폰·태블릿 모두 대기 화면, 채팅·보기 전환 버튼 숨김.
- Android 지정 학생(대상을 이바다로 바꾼 뒤): "선생님과 1:1 수업 중이에요." 상태 줄, 자기와 선생님 타일만 표시. 김하늘(새 대기 학생) 웹 화면은 대기 화면.
- 종료 후 Android 학생 화면에 김하늘 영상이 다시 움직여 구독 복원을 확인.
- Android 선생님: 세 번째 **1:1 수업** 버튼, 학생 선택 창, 시작 후 눌림 상태·상태 줄, 태블릿 폭 오른쪽 열에 지정 학생과 선생님만 표시, 상태 줄 끝내기 후 모든 학생 타일과 웹 학생 영상 복원.

검증 뒤 에뮬레이터 화면 밀도를 420으로 되돌리고, 미리 받아 둔 원래 설치본(SHA-256 `e056d8f6…`)을 다시 설치한 뒤 공용 서버 teacher1 로그인을 복원했습니다. 에뮬레이터는 검증 전처럼 종료했습니다.

## 화면 기록

| 화면 | 휴대폰 | 태블릿 | 데스크톱 |
|---|---|---|---|
| 웹 선생님 1:1 중 | [390×844](meeting-private-lesson/web-teacher-phone-private.png) | [834×1194](meeting-private-lesson/web-teacher-tablet-private.png) | [1280×800](meeting-private-lesson/web-teacher-desktop-private.png) |
| 웹 선생님 학생 선택 | [390×844](meeting-private-lesson/web-teacher-phone-dialog.png) | | |
| 웹 지정 학생 | [390×844](meeting-private-lesson/web-student-phone-private.png) | [834×1194](meeting-private-lesson/web-student-tablet-private.png) | |
| 웹 대기 학생 | [390×844](meeting-private-lesson/web-student-phone-waiting.png) | [834×1194](meeting-private-lesson/web-student-tablet-waiting.png) | |
| Android 선생님 | [1:1 중](meeting-private-lesson/android-teacher-phone-private.png), [학생 선택](meeting-private-lesson/android-teacher-phone-dialog.png) | [1:1 중](meeting-private-lesson/android-teacher-tablet-private.png) | |
| Android 지정 학생 | [420dpi](meeting-private-lesson/android-student-phone-private.png) | [180dpi](meeting-private-lesson/android-student-tablet-private.png) | |
| Android 대기 학생 | [420dpi](meeting-private-lesson/android-student-phone-waiting.png) | [180dpi](meeting-private-lesson/android-student-tablet-waiting.png) | |

## 공용 로컬 서버 배포 (2026-11-29)

1. 진행 중인 수업이 없는 것을 확인했습니다. LIVE로 남은 2건은 접속자 0명이고 3~4일 전 기록이라 그대로 두었습니다.
2. `infra/local/`에서 이전 이미지를 `think-meet-api:pre-private-lesson`·`think-meet-web:pre-private-lesson`으로 태그한 뒤 `docker compose build api web`, `docker compose up -d --no-deps api web`을 실행했습니다. 마이그레이션 `20261127100000_private_lesson`이 적용됐고 capabilities는 revision 18, `meeting.private-lesson: true`입니다.
3. 임시 계정으로 `BASE_URL=https://115.68.2.13`에서 `e2e/private-lesson.spec.ts`를 통과했습니다. 격리 환경과 달리 실제 API가 LiveKit 웹훅(`track_published` 포함)을 받는 환경입니다.
4. main(`47e8f01`)에서 릴리스 APK를 빌드·서명해 `/downloads/think-meet.apk`를 교체했습니다(SHA-256 `1a5b470b…`, 이전 파일은 `artifacts/think-meet.pre-private-lesson.apk.bak`). 에뮬레이터에 설치해 임시 학생으로 공용 서버 수업에 들어가, 웹 선생님이 다른 학생과 1:1을 시작하면 대기 화면이 나오고 끝내면 영상이 돌아오는 것을 확인했습니다.
5. 임시 계정과 수업을 지웠습니다(수업 13개로 복원, 업로드 파일 없음). 에뮬레이터는 새 릴리스 앱에 teacher1 로그인을 복원한 뒤 종료했습니다.

에뮬레이터를 빠른 부팅 스냅숏으로 켜면 기기 시계가 스냅숏 시각(3일 전)으로 돌아가, 그 사이 갱신된 서버 인증서를 아직 유효하지 않다고 보고 "서버에 연결하지 못했어요"가 나왔습니다. `-no-snapshot-load`로 다시 부팅해 해결했습니다.

## 미실행

- iOS: Swift 컴파일·iPhone·iPad 실행(이 Linux 환경에서 불가). 공통 Compose 코드라 화면 구성은 Android와 같지만 실제 확인 전에는 `ready`로 바꾸지 않습니다.
- Android 선생님의 화면 공유(MediaProjection)와 1:1 중 미러링(Android 학생 앱 2대 필요)은 실행하지 않았습니다. 미러링 대상 제한은 서버 단위 검사로만 확인했습니다.
- Android 실기기, 원격 CI.
