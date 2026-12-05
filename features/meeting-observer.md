# 관리자·학부모 수업 참관

관리자와 학부모가 진행 중인 화상 수업을 **보기만** 합니다. 참관자는 영상·음성을 보내지 않고, 선생님·학생 화면의 참여자 목록에도 나타나지 않습니다. 기능 ID는 `meeting.observer`, 계약 revision은 20입니다.

## 계정과 참관 범위

| 역할 | `Role` 값 | 참관할 수 있는 수업 |
|---|---|---|
| 관리자 | `admin` | 모든 수업 |
| 학부모 | `parent` | 연결된 자녀(학생 계정)가 참여자로 등록된 수업. 퇴장당한 자녀의 수업은 제외합니다. |

계정과 자녀 연결은 서버 CLI로 만듭니다. 관리 화면은 없습니다([server/CONTRACT.md](../server/CONTRACT.md#계정-관리) 참고).

```sh
# server/ 또는 api 컨테이너의 /app
USER_PASSWORD=... npm run cli -- user:add <아이디> <admin|parent> <이름>
npm run cli -- guardian:add <학부모 아이디> <학생 아이디>
npm run cli -- guardian:remove <학부모 아이디> <학생 아이디>
```

참관 계정은 수업을 만들거나 참여하지 않습니다. 기존 수업 API·명령(입장·나가기·채팅·손들기·공유·판서·수업 노트·출결·자료 목록 등)은 `FORBIDDEN`으로 거부합니다.

## 사용 흐름

1. 참관 계정으로 로그인하면 홈에 **참관할 수 있는 수업** 목록이 나옵니다. 진행 중 수업이 위에, 예정 수업(시작 시각이 지난 지 하루 이내인 것까지)이 아래에 있고 학부모에게는 자녀 이름도 표시합니다.
2. 진행 중 수업의 **참관하기**를 누르면 장치 확인 없이 바로 수업 화면을 엽니다. 예정 수업은 버튼이 비활성이며 "수업이 시작되면 참관할 수 있어요."를 표시합니다.
3. 수업 화면은 선생님·학생 영상, 화면 공유·교재·판서, 채팅을 읽기 전용으로 보여 줍니다. 머리글에 **참관 중** 표시가 있습니다.
4. 하단 바에는 소리 끄기/켜기, 참석자, 채팅, **참관 종료**만 있습니다. 마이크·카메라·손들기·공유·판서 도구·채팅 입력은 없습니다.
5. 수업이 끝나면 "수업이 종료되었어요." 안내 후 참관 목록으로 돌아갑니다. 선생님이 과목을 바꾸면 새 수업으로 자동으로 이어집니다.

## 숨김과 읽기 전용

| 대상 | 규칙 |
|---|---|
| LiveKit 토큰 | `canPublish:false`, `canPublishData:false`, `canSubscribe:true`, `hidden:true`. identity는 `observer:<사용자 ID>`, metadata `role:"observer"`. 유효 시간 2분(첫 연결용). |
| 참여자 목록 | 참관자는 `LessonMember`·`Attendance`를 만들지 않으므로 수업 정보·스냅숏·출결·인원 수에 나타나지 않습니다. LiveKit의 `hidden`으로 다른 참여자 기기에서도 보이지 않습니다. |
| 입장 확인 | LiveKit 신호 프록시 인증, 참여자 웹훅, 10초 점검에서 참관 권한(역할·자녀 연결·수업 LIVE)을 다시 확인하고 아니면 내보냅니다. 참관자는 출석·접속 상태를 바꾸지 않습니다. |
| 1:1 수업 | 참관자는 대기 학생으로 취급하지 않습니다. 선생님·지정 학생의 영상과 1:1 채팅, 공유, 판서를 모두 봅니다. |
| 스냅숏·실시간 | 스냅숏 HTTP·Socket 구독, 스냅숏 방송, 판서 미리보기를 참관자에게도 보냅니다. 1:1 채팅도 포함합니다. |
| 공유 자료 | 현재 공유 중인 자료 파일(`getMaterialContent?lessonId=`)만 열 수 있습니다. |
| 명령 | 모든 Socket 명령과 판서 미리보기 송신을 `FORBIDDEN`으로 거부합니다. |

## 상태·계약

- `Role` enum에 `admin`·`parent`를 추가합니다. 구버전 클라이언트는 `Role`을 문자열로 읽고, 참관자는 다른 사람에게 보이지 않으므로 기존 선생님·학생 화면은 새 값을 받지 않습니다. 호환성 검사는 `x-additive-enum`이 표시된 enum의 값 추가만 허용합니다([contracts/README.md](../contracts/README.md)).
- `GET /api/v1/observations`(`listObservations`): 참관 가능한 `SCHEDULED`·`LIVE` 수업 목록 `ObservationLesson[]` = `{ lesson, children[] }`. 학부모는 `children`에 해당 수업의 자녀가 들어갑니다.
- `POST /api/v1/lessons/{id}/observe`(`observeLesson`): `ObserveResult { lesson, token, livekitUrl }`.
- DB: `UserRole`에 `admin`·`parent`, `ParentStudent(parentId, studentId)` 테이블(마이그레이션 `20261205100000_meeting_observer`).

| 요청 | 결과 |
|---|---|
| 선생님·학생이 참관 API 호출 | `FORBIDDEN` |
| 학부모가 자녀가 없는 수업 참관 | `ACCOUNT` |
| 예정 수업 참관 | `LESSON_NOT_STARTED` |
| 종료·취소 수업 참관 | `ENDED`·`CANCELLED` |
| 진행 중이지만 영상 방이 없음 | `NOT_READY` |
| revision 19 이하 클라이언트 | `CLIENT_UPDATE_REQUIRED` |

## 화면

| 화면 | 웹 | 앱 |
|---|---|---|
| 참관 목록 | `web/src/screens/Observe.tsx` `ObserverHome` | `mobile/.../ui/ObserverScreens.kt` `ObserverHomeScreen` |
| 참관 수업 | `web/src/screens/Observe.tsx` `ObserverMeeting` | `mobile/.../meeting/ObserverMeetingScreen.kt` |

문구는 `design/system.json`의 `observer*`를 공유합니다. 휴대폰은 공유 화면 아래 영상 줄, 태블릿·넓은 화면은 옆 패널을 사용합니다.

## 한계

- 참관 기록(누가 언제 참관했는지)은 남기지 않습니다.
- 같은 참관 계정은 기기 하나에서만 참관합니다. 다른 기기에서 열면 앞 기기의 연결이 끊깁니다.
- 자녀 연결을 해제하면 최대 10초 뒤 참관이 끊깁니다.
- 앱 참관 화면은 시스템 PiP(화면 속 화면)를 지원하지 않습니다.
- 업데이트하지 않은 앱(revision 19 이하)으로 참관 계정에 로그인하면 회원용 홈이 열리지만, 서버가 수업 목록과 모든 수업 요청을 거부합니다.

## 검증

검사 명령과 실제 실행 결과는 [변경 기록](changes/meeting-observer.json)과 [검증 기록](evidence/meeting-observer.md)에 남깁니다.
