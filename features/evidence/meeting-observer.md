# 관리자·학부모 수업 참관 검증 기록

기능: [meeting.observer](../meeting-observer.md). 실행 일시는 2026-12-05 16:30~16:50(한국 시간)입니다.

## 검증 환경

공용 로컬 스택 옆에 격리 환경을 만들어 확인했습니다. 공용 DB는 변경하지 않았습니다.

| 항목 | 내용 |
|---|---|
| DB | 공용 DB를 복제한 `think_meet_observer`. 마이그레이션 `20261205100000_meeting_observer`는 복제본에만 적용 |
| API | 브랜치 `server/`로 빌드한 임시 이미지. `PUBLIC_ORIGIN=https://10.0.2.2:8444` |
| 웹 | 브랜치 웹 빌드를 담은 임시 Caddy(`https://10.0.2.2:8444`, 공용 Caddy CA) |
| LiveKit·MinIO | 공용 서비스. LiveKit 웹훅은 공용 API로만 가므로 격리 API에서는 웹훅 경로를 실행하지 않았습니다(입장은 신호 프록시 인증·10초 점검으로 처리). |
| 계정 | 복제본에만 만든 선생님 1, 학생 2, 관리자 1, 학부모 1(학생 1명과 연결) |
| 웹 브라우저 | Chromium 1255 headless, 가짜 카메라·마이크 |
| Android | 기존 `test_device`(API 35, 1080×2400). 격리 서버용 debug APK |

## 결과

| 확인 | 결과 |
|---|---|
| 관리자 목록 | 진행 중 수업 모두 표시. 오래된 진행 중 수업(영상 방 없음)에서 참관하기를 누르면 "수업 영상이 아직 연결되지 않았어요…"(`NOT_READY`) 표시 |
| 학부모 목록 | 자녀가 참여한 수업만 표시하고 "자녀 김자녀" 표시 |
| 숨김 | LiveKit 서버 참여자 목록에서 참관자는 `observer:<id>`, `hidden=true`, `canPublish=false`, 트랙 0개. 선생님 스냅숏·화면의 참가자는 3명(선생님·학생 2)으로 참관자가 없음. 복제 DB에 참관자의 `LessonMember`·`Attendance` 0건 |
| 수신 | 참관자 웹 페이지에 원격 오디오 3개(선생님·학생 2), 공유 PDF·판서·선생님 영상 표시 |
| 읽기 전용 | 판서 도구 없음, 페이지 이동 버튼 비활성, 채팅 입력 없음("참관 중에는 채팅을 볼 수만 있어요."). 참관자 세션으로 `POST /lessons/{id}/join` 요청 시 403 |
| 1:1 수업 | 참관자에게 "김자녀 학생과 1:1 수업 중", 1:1 채팅, 모든 학생 영상 표시(웹·Android) |
| 종료 | 관리자 **참관 종료** 후 목록으로 이동. 선생님이 수업을 종료하면 웹·Android 모두 "수업이 종료되어 참관을 마쳤어요." 안내와 함께 목록으로 이동 |
| 콘솔 오류 | 로그인 전 `auth/me` 401, 위 `NOT_READY` 409, 일부러 보낸 join 403 외에는 없음. 참관 화면의 수업 상세 403은 수정 후 재확인 |

검증 중 고친 문제는 두 가지입니다.

1. 웹 앱 셸이 참관자에게도 회원용 수업 상세(`getLesson`)를 불러 403이 났습니다. 참관자는 불러오지 않도록 수정했습니다.
2. 학부모 목록이 비면 자녀가 연결돼 있어도 "연결된 자녀가 없어요"가 나왔습니다. 두 경우 모두 맞는 문구로 바꿨습니다.

## 화면

| 플랫폼·폭 | 파일 |
|---|---|
| 웹 휴대폰 390×844(관리자) | [목록](meeting-observer/web-admin-phone-home.png), [참관](meeting-observer/web-admin-phone-meeting.png), [채팅](meeting-observer/web-admin-phone-chat.png), [영상 방 없음](meeting-observer/web-admin-phone-not-ready.png) |
| 웹 태블릿 820×1180(학부모) | [목록](meeting-observer/web-parent-tablet-home.png), [참관](meeting-observer/web-parent-tablet-meeting.png), [1:1 채팅](meeting-observer/web-parent-tablet-private-chat.png), [참석자](meeting-observer/web-parent-tablet-people.png), [종료 후](meeting-observer/web-parent-tablet-ended.png) |
| 웹 선생님 1280×800 | [1:1 수업 중 참가자 3명](meeting-observer/web-teacher-desktop-private.png) |
| Android 휴대폰 420dpi(학부모) | [목록](meeting-observer/android-parent-phone-home.png), [참관](meeting-observer/android-parent-phone-meeting.png), [채팅](meeting-observer/android-parent-phone-chat.png) |
| Android 태블릿 폭 180dpi(학부모) | [1:1 수업](meeting-observer/android-parent-tablet-private.png), [종료 후](meeting-observer/android-parent-tablet-ended.png) |

## 정리

- MinIO에 올린 PDF 2개 삭제, 남은 LiveKit 방 삭제, 복제 DB·임시 컨테이너·이미지·Chromium 종료.
- 에뮬레이터: 화면 밀도 420 복원, 원래 설치본 재설치(SHA-256 `58df40c6a5f502e6…` 일치), 공용 서버 teacher1 로그인 화면 확인. 에뮬레이터는 원래 실행 중이었으므로 끄지 않았습니다.

## 미실행

- iOS Swift 빌드와 iPhone·iPad 실행(Linux 환경). 공통 Kotlin의 `compileKotlinIosSimulatorArm64`만 통과.
- LiveKit 웹훅 경로(격리 API에 웹훅이 오지 않음). 서버 단위 테스트로만 확인.
- 학부모 자녀 연결 해제 후 실제 연결 끊김, 과목 변경 중 참관 이어가기, 화면 공유(screen) 참관, Android 실기기, 원격 CI.
