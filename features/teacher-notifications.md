# 선생님 알림 설정

선생님만 설정에서 수업 10분 전, 시작 시각, 시작 5분 뒤 미입장, 숙제 제출 알림을 각각 켜고 끕니다. 기본은 모두 켜짐입니다. 계정별로 변경한 항목만 저장합니다. 실패하면 기존 값을 유지하고 다시 시도할 수 있습니다.

웹과 Android·iOS는 왼쪽 메뉴 하단, 휴대폰은 하단 탭에서 엽니다. 장치 설정과 앱 정보는 비활성 상태입니다. 본인 수업과 제출만 조회하며 종료·취소된 수업의 시간 알림은 제외합니다. 앱 내 알림만 제공하며 종료 상태의 OS 푸시는 지원하지 않습니다.

## 동작과 제한

- 계약 revision 27의 `teacher.notifications` 지원이 필요합니다. 서버 배포 전 `server/`에서 대상 DB의 `DATABASE_URL`을 설정하고 `npx prisma migrate deploy`를 실행합니다.
- `GET /api/v1/teacher/notifications`는 본인 설정과 최근 1분의 알림을 반환합니다. `PUT`은 `kind`와 `enabled`만 받습니다. 클라이언트는 약 15초마다 조회하고 직전 조회와 같은 알림은 다시 표시하지 않습니다. 1분 이상 연결이 끊기면 알림을 놓칠 수 있고 화면을 새로 불러오면 최근 알림이 다시 보일 수 있습니다.
- 예정 수업은 시작 10분 전부터, 예정·진행 수업은 시작 시각과 5분 뒤에 검사합니다. 미입장은 차단되지 않은 학생 중 입장 기록이 한 번도 없는 학생을 묶어 표시합니다. 숙제는 첫 페이지 또는 기존 단일 사진 기준입니다. 알림을 꺼도 첨삭 대기 건수는 유지합니다.
- 조회에 실패하면 설정 화면에서 재시도할 수 있습니다. 저장 응답을 기다리는 동안 추가 입력을 막고, 저장에 실패하면 직전 값을 표시합니다.

## 검증 기록

2026-12-19 별도 작업 디렉터리와 임시 PostgreSQL 18에서 확인했습니다.

- 루트 `npm run shared:generate`, `npm run shared:check`, `npm run verify` 통과. 공통 14건, 서버 108건, 웹 40건과 타입 검사·웹 빌드를 확인했습니다.
- `server/`에서 별도 DB에 `npx prisma migrate deploy` 후 같은 DB를 쓰는 로컬 API로 `NOTIFICATIONS_TEST_ORIGIN=http://127.0.0.1:19446 node --test test/notifications.integration.mjs` 1건 통과. 권한·설정 분리·수업 시각·출석·숙제 묶음·개별 비활성화를 확인했습니다.
- 웹 Playwright 1280×800, 390×844에서 설정을 열고 네 값을 변경한 뒤 새로고침해 확인했습니다. PUT 503 모의 실패에서 값 유지와 재시도 성공을 확인했습니다. 정상 흐름에서 콘솔·HTTP 오류는 없었습니다.
- `mobile/`에서 JDK 17과 로컬 HTTPS 주소(`THINK_MEET_SERVER_ORIGIN`), 디버그 CA(`THINK_MEET_SERVER_CA_FILE`)를 설정하고 `./gradlew --offline :composeApp:assemblePlayStoreDebug :composeApp:testPlayStoreDebugUnitTest :composeApp:compileBookpadDebugKotlinAndroid :composeApp:compileKotlinIosSimulatorArm64` 통과. 기존 앱을 보존하기 위해 임시 Gradle 초기화 스크립트로 디버그 패키지에 별도 접미사를 붙였습니다. Android 단위 검사 89건 통과.
- 기존 Android test_device의 휴대폰 1080×2400(420dpi), 태블릿 1920×1200(240dpi)에서 같은 선생님 계정과 네 항목이 켜진 상태를 웹과 비교했습니다. 시스템 영역과 줄바꿈에 차이가 있습니다. Android에서 변경한 값의 웹 반영과 두 화면의 10분 전 알림 표시를 확인했습니다.
- iOS는 시뮬레이터 대상 Kotlin 컴파일만 확인했습니다. Xcode 빌드·실제 iOS 실행·원격 CI는 미실행입니다. iOS 휴대폰·태블릿 검증을 포함한 전체 완료 조건이 남아 있어 단계는 in-progress입니다.
