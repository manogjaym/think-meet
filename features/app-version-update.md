# 배포 버전 표시 및 앱 업데이트 안내 (`app.version-update`)

## 목적

배포할 때마다 날짜 기반 버전을 기록하고, 서버·웹·Android·iOS가 같은 버전을 공유합니다. 앱 버전이 서버보다 낮으면 접속 시 업데이트 안내 팝업을 띄우며, 배포 시 선택한 강제 업데이트 여부(`forceUpdate`, 기본 `false`)에 따라 닫기 가능 또는 필수 업데이트로 동작합니다.

## 버전 규칙

- 원본 파일: 루트 `version.json` (`server/version.json`, iOS `Info.plist` 동기화)
- 표시 형식: 한국 시간(`Asia/Seoul`) 기준 `YYYY.MM.DD.N` (예: `2026.12.16.1`, 같은 날 재배포 시 `N` 증가)
- 비교용 빌드 번호: 단조 증가 정수 `YYYYMMDDNN` (예: `2026121601`, Android `versionCode`·iOS `CFBundleVersion`에 사용)
- 강제 업데이트 여부: `forceUpdate` (`false`가 기본값)
- 로컬 배포 이력: `infra/local/artifacts/releases.jsonl`에 배포 시각·버전·빌드·강제 여부·커밋을 누적 기록

## 서버·계약 동작

- `GET /api/v1/capabilities` 응답(`CapabilitiesResponse`)의 선택 필드 `release` (`{ version, build, forceUpdate }`)로 최신 배포 정보를 내려줍니다.
- `server/version.json`을 기본으로 읽으며, 런타임 환경변수(`THINK_MEET_APP_VERSION`, `THINK_MEET_APP_BUILD`, `THINK_MEET_FORCE_UPDATE`)가 있으면 해당 값을 우선합니다.
- 구버전 클라이언트와의 호환을 위해 `release`는 선택 필드로 유지합니다.

## 앱 업데이트 팝업 규칙

- 조건: 서버 `release`가 있고 `앱 빌드 번호 < 서버 release.build`일 때만 표시합니다(같거나 높으면 표시하지 않음).
- 표시 시점: 수업 진행 중(`Route.Meeting`, `Route.Observe`)과 학습지 촬영 화면에서는 방해하지 않고, 로그인·홈 등 일반 화면에서 표시합니다.
- 일반 업데이트(`forceUpdate: false`): `나중에` 버튼·바깥 터치·뒤로가기로 닫을 수 있고, 해당 빌드 번호에 대해서는 현재 세션 동안 다시 띄우지 않습니다.
- 강제 업데이트(`forceUpdate: true`): 닫기·바깥 터치·뒤로가기를 막고 `업데이트 다운로드`(Android)와 `다시 확인` 버튼을 제공합니다.
- Android는 설치 환경(`playStore` / `bookpad`)에 맞는 `<서버주소>/downloads/think-meet.apk` 또는 `think-meet-bookpad.apk`를 브라우저로 엽니다. iOS는 APK 링크 대신 최신 버전 설치 안내 문구를 표시합니다.

## 버전 표시 위치

웹과 앱(Android·iOS) 모두 같은 위치에 `v{version}` 형식으로 작게 표시합니다.

- 로그인 화면 안내 문구 하단
- 학생 오른쪽 메뉴(드로어) 하단
- 선생님 프로필 팝오버 하단
- 참관자 홈 목록 하단

## 완료 조건

- `npm run shared:generate`, `npm run shared:check`, `npm run verify` 통과
- 서버·모바일 단위 테스트로 버전 비교·강제 업데이트 여부·`capabilities.release` 응답 검증
- 로컬 배포(`infra/local/scripts/start.sh`) 및 일반·북패드 APK 빌드 후 버전 반영과 다운로드 응답 확인
- 실제 휴대폰·태블릿 화면 비교 및 iOS Xcode 실기기 검증 완료 후 `ready`로 전환
