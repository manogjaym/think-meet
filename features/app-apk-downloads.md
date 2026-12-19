# S3 APK 저장·웹 다운로드 및 업로드 (`app.apk-downloads`)

## 목적

정적 파일 경로(`/downloads/think-meet.apk` 등)로 APK를 직접 배포하는 대신 S3 호환 저장소(로컬 MinIO·AWS S3)의 전용 폴더(`apks/`)에 APK를 저장하고, 비밀번호로 보호된 웹 페이지(`/downloads`)에서 목록 조회·내려받기·직접 업로드를 제공합니다.

## 저장소·권한 규칙

- S3 버킷: 기존 `S3_BUCKET`(기본 `think-meet`)의 `apks/` 폴더(`APK_S3_PREFIX`, 기본 `apks/`)에 저장합니다. 폴더가 비어 있어도 `apks/` 폴더 마커를 보장합니다.
- 비밀번호: 서버 환경변수 `APK_DOWNLOAD_PASSWORD`(기본값 `thinkmeettest`)와 일치할 때만 서명된 `HttpOnly` 쿠키(`think_meet_apk_access`, 유효 12시간)를 발급합니다.
- Think Meet 서비스 계정 로그인(`think_meet_session`)과 독립적으로 동작하므로 앱 설치 전 기기에서도 비밀번호만으로 접근할 수 있습니다.
- 비밀번호 검증 실패가 같은 IP에서 5분 내 10회 이상 반복되면 `429 RATE_LIMIT`을 반환합니다.
- APK 업로드 전 인증 가드(`ApkAccessGuard`)를 먼저 통과해야 하며, 비인증 요청은 파일 본문을 저장하지 않고 `401 UNAUTHENTICATED`를 반환합니다.

## API 계약 (`x-contract-revision: 26`)

- `POST /api/v1/apks/unlock`: 비밀번호 확인 후 접근 쿠키 발급
- `POST /api/v1/apks/lock`: 접근 쿠키 제거
- `GET /api/v1/apks`: S3 `apks/` 폴더의 `.apk` 목록(`name`, `key`, `size`, `updatedAt`) 반환
- `POST /api/v1/apks`: `multipart/form-data`로 `.apk` 파일 업로드(최대 500MiB, ZIP 매직 바이트 `PK\x03\x04` 검증, 같은 이름이면 덮어쓰기)
- `GET /api/v1/apks/{name}/download`: S3에서 `application/vnd.android.package-archive` 첨부 파일 스트리밍(바이트 범위 요청 지원)
- `DELETE /api/v1/apks/{name}`: S3에서 해당 APK 삭제

## 웹 화면 (`/downloads`)

- 잠금 상태: 비밀번호 입력 화면을 표시하고, 올바른 비밀번호 입력 시 목록·업로드 화면으로 전환합니다.
- 해제 상태:
  - 상단 업로드 영역에서 `.apk` 파일 선택 또는 끌어다 놓기, 저장 파일명 지정, 업로드 진행률 표시·취소를 지원합니다.
  - 하단 목록에서 S3 `apks/` 폴더의 APK 파일명·크기·수정 시각·다운로드·삭제 버튼을 제공합니다.
  - 상단 잠금 버튼으로 세션을 즉시 종료할 수 있습니다.
- 기존 정적 `/downloads/*.apk` 경로는 제거하고, 이전 앱 링크가 `/downloads/...`로 열려도 `/downloads` 웹 페이지로 안내합니다.

## 플랫폼 범위

- `server`: S3 `apks/` 조회·업로드·다운로드·삭제 및 비밀번호 쿠키 인증 구현
- `web`: `/downloads` 비밀번호 입력·목록·다운로드·업로드 화면 구현
- `android`: 앱 업데이트 팝업 다운로드 경로를 `/downloads` 웹 페이지로 연결
- `ios`: 제외 — iOS는 Android APK 설치·내려받기를 지원하지 않음

## 완료 조건

- `npm run shared:generate`, `npm run shared:check`, `npm run verify` 통과
- 서버 단위 테스트로 비밀번호 인증·오류 제한·S3 폴더 생성·업로드 검증·다운로드·삭제 확인
- 웹 라우트 테스트 및 로컬 스택 검사 통과
- 실제 휴대폰·태블릿 화면 비교 및 Android 업데이트 링크 동작 확인 후 `ready` 전환
