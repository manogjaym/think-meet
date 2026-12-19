# 선생님 판서 이모티콘

선생님이 공유 화면 아래 판서 도구의 **이모티콘**을 눌러 별 눈 웃음, 100점, 박수, 금메달 중 하나를 보냅니다. 휴대폰에서는 웃는 얼굴 아이콘만 보입니다. 선택하면 목록이 닫히고 현재 펜과 색상은 유지됩니다.

학생 화면 중앙에 그림이 커졌다가 약 2초 뒤 사라집니다. 같은 그림도 다시 누르면 처음부터 재생하고, 다른 그림을 누르면 바로 교체합니다. 그림은 입력을 가로채지 않습니다. 미러링 중에는 Android의 기존 화면 안내 창 또는 iOS의 화면 속 화면(PiP)에서도 표시합니다.

## 권한과 전송

- 계약 revision 28의 `classroom.emoticons`가 지원되는 기기에서 `annotation.emoticon`으로 수업 ID, 현재 공유 ID, 그림 이름만 전송합니다. 그림 파일은 웹과 앱에 포함합니다.
- 진행 중인 수업의 현재 선생님 연결만 보낼 수 있습니다. 수업에 접속한 학생에게 전달하며, 1:1 수업은 지정 학생, 미러링은 화면을 공유하는 학생에게만 보냅니다. 대기자, 참관자, 구버전, 교체된 기기는 제외합니다.
- 공유가 바뀌었거나 보낼 수 있는 학생이 없으면 선생님에게 오류를 표시합니다. 채팅·판서 내역과 수업 상태에 저장하지 않으며 재접속 때 다시 보내지 않습니다.

## 완료 조건

웹·Android·iOS에서 휴대폰과 태블릿의 선택 창과 중앙 표시, 연속 수신과 자동 종료, 판서 유지, 권한과 수신 범위를 확인합니다. 실제 검증 전에는 `in-progress`로 둡니다.

## 검증 기록

2026-12-19에 별도 PostgreSQL·LiveKit과 테스트 계정으로 선생님 윤지아와 학생 김민준의 바로셈 수업을 확인했습니다. 웹은 덧셈 연습 화면을 합성해 공유했고 Android는 에뮬레이터의 실제 화면을 공유했습니다. Android와 웹 사이의 영상은 에뮬레이터의 H.264 송출 제약으로 검증 서버에서 VP8을 사용했습니다.

| 화면 | 선생님 선택 창 | 학생 중앙 표시 |
|---|---|---|
| 웹 1280 × 800 | [데스크톱](evidence/classroom-emoticons/web-teacher-desktop.png) | [100점](evidence/classroom-emoticons/web-student-desktop.png) |
| 웹 390 × 844 | [휴대폰](evidence/classroom-emoticons/web-teacher-phone.png) | [금메달](evidence/classroom-emoticons/web-student-phone.png) |
| 웹 1024 × 820 | [태블릿](evidence/classroom-emoticons/web-teacher-tablet.png) | [별 눈 웃음](evidence/classroom-emoticons/web-student-tablet.png) |
| Android 1080 × 2400, 420dpi | [휴대폰](evidence/classroom-emoticons/android-teacher-phone.png) | [금메달](evidence/classroom-emoticons/android-student-phone.png) |
| Android 1600 × 1200, 240dpi | [태블릿](evidence/classroom-emoticons/android-teacher-tablet.png) | [별 눈 웃음](evidence/classroom-emoticons/android-student-tablet.png) |

- 루트에서 `npm run shared:check`, 변경 파일 목록 검사와 `npm run verify`를 통과했습니다. 공통 14개, 서버 110개, 웹 40개와 타입 검사·웹 빌드를 포함합니다. [서버 테스트](../server/test/remote-assistance.test.ts)에서 전송 권한, 다른 공유 ID, 미지원·만료된 연결, 1:1 수업과 미러링 수신 범위를 확인했습니다.
- `web/`에서 검증 서버 주소를 `BASE_URL`로 지정하고 설치된 Chromium으로 `npx playwright test e2e/participant-controls.spec.ts`를 실행했습니다. [판서 테스트](../web/e2e/participant-controls.spec.ts)에서 네 그림의 로딩, 연속 전송, 자동 종료와 도구 유지를 확인했습니다. 두 브라우저로 과목 변경 시 연결 유지와 수업 종료 시 오류 없는 연결 정리도 확인했습니다.
- `mobile/`에서 검증용 서버 주소와 인증서를 설정하고 기존 앱과 패키지 이름을 분리해 `./gradlew :composeApp:testPlayStoreDebugUnitTest :composeApp:assemblePlayStoreDebug :composeApp:assemblePlayStoreDebugAndroidTest`를 실행했습니다. 단위 테스트 89개와 앱·테스트 APK 빌드를 통과했습니다. 기존 `test_device`에서 웹과 양방향 전송, 화면 중앙 표시와 자동 종료, 미러링 중 홈 화면 위 표시를 확인한 뒤 기기 설정을 복원했습니다.
- Linux 환경에서 iOS 빌드와 iPhone·iPad 실행, 원격 CI는 진행하지 않았습니다. iOS에서 다른 앱을 보면서 미러링할 때는 시스템 권한상 PiP 안에서만 표시됩니다.
