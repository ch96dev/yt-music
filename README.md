# YT Music Player 0.2.3

원본 YouTube Music 재생과 양방향으로 동기화되는 Windows x64 Electron 앱이다. PiP는 별도의 음악을 재생하지 않는다.

## 남겨 둔 파일

- `src/`, `assets/`: 앱 소스, PiP/오류 화면, 런타임 PNG 및 설치용 ICO.
- `package.json`, `package-lock.json`, `tsconfig.json`, `forge.config.cjs`, `.npmrc`, `.gitignore`: 고정 의존성·컴파일·설치 빌드 설정.
- `.editorconfig`, `.prettierrc.json`, `.prettierignore`: 들여쓰기·자동 서식 설정.
- `docs/maintenance.md`: 기능별 수정 위치와 유지보수 안내.
- `scripts/`: Windows 설치 빌드, WSL→Windows 동기화, 패키지 감사와 기본 회귀 검사 도구.
- `tests/`: 로직·상태·IPC 경계 회귀 검사 소스.

유지보수에 필요한 소스·자산·설정·문서·테스트·빌드 도구만 보관한다. WSL과 Windows 작업 폴더의 `node_modules`, `dist`, `.cache`, `artifacts`, `out` 및 이번 작업의 임시 백업을 정리했다. 설치 파일과 검사 화면·로그도 보관하지 않는다. 설치된 앱과 기본 로그인 프로필은 작업 폴더 밖에 있으며 정리 대상이 아니다. 다시 개발하거나 빌드할 때 각 환경에서 아래 `npm ci`로 의존성을 설치한다.

## 코드 구조와 서식

기능별 소스 위치와 수정 시 주의사항은 [유지보수 안내](docs/maintenance.md)에 정리했다. 메인 프로세스는 `src/main/`, 서비스·PiP preload 기능은 `src/preload/`, 창 사이 재생 IPC는 `src/pip/`에서 관리한다. `desktop-app.ts`와 각 preload 진입점은 이 기능들을 연결한다.

공백 2칸 들여쓰기와 Prettier 서식을 적용했다. `npm run format`으로 정리하고 `npm run format:check`로 검사한다. `npm run compile`은 타입스크립트 컴파일 후 샌드박스에서 실행할 수 있도록 서비스·PiP·상단 UI preload를 번들링한다.

## 개발 위치

소스 수정 기준은 WSL `/home/sch/workspace/gpt/yt-music`이다. Windows 실행·빌드 사본은 `C:\Users\sch10\OneDrive\바탕 화면\yt-music`이다. Windows 의존성을 WSL에서 실행하거나 공유하지 않는다.

WSL에서 소스 동기화:

```bash
python3 scripts/sync-windows.py
```

소스·설정만 복사해 SHA-256을 비교한다. 의존성·캐시·프로필은 복사하지 않는다. 삭제된 파일은 자동으로 지우지 않으므로 소스를 제거할 때 Windows 사본도 정리한다. 의존성을 변경할 때만 Windows `npm install` 후 WSL `python3 scripts/sync-windows.py --pull-lock`으로 잠금 파일을 가져온다.

## Windows 재빌드

Windows x64 Node.js/npm이 필요하다. 이전 검증 환경은 Node 24.20.0, npm 11.19.0, Electron 45.1.0, Forge 8.0.1, TypeScript 5.9.3이다. 설치 버전은 잠금 파일을 따른다.

Windows PowerShell에서:

```powershell
Set-Location -LiteralPath 'C:\Users\sch10\OneDrive\바탕 화면\yt-music'
$env:ELECTRON_CACHE = Join-Path $PWD '.cache\electron'
npm ci
npm run typecheck
npm test
npm run make
node scripts/audit-package.cjs
```

설치 파일은 `out\make\squirrel.windows\x64\YTMusicPlayer-0.2.3-Setup.exe`에 생성된다. 버전을 변경하면 출력 이름도 변경된다. 개발 실행은 `npm start`다. 실행 화면 검사는 `npm run smoke`, `npm run smoke:startup`, `npm run smoke:pip`다. `npm run smoke:chrome`은 커스텀 제목·메뉴 표시줄, 메뉴 탐색, 서비스 뷰와의 분리 및 IPC 경계를 검사한다. 검사는 별도 임시 프로필과 로컬 미디어를 사용한다.

`npm run make`는 Windows x64용 7-Zip 선택 오류를 준비 스크립트로 처리하고 한글 경로의 네이티브 설치 도구 오류를 피하기 위해 Windows TEMP의 영문 경로에서 빌드한 다음 out으로 복사한다. TEMP에도 비ASCII 문자가 있으면 영문 TEMP 경로를 지정한다. 의존성 소스는 수정하지 않는다.

WSL 터미널 수명과 분리해 빌드해야 하면 Windows에서 `node scripts/build-windows-job.cjs`를 사용할 수 있다. 빌드 결과와 로그는 `artifacts/build-<version>`에 생성된다. `.cache`, `node_modules`, `dist`, `out`, `artifacts`는 다시 생성되는 폴더다.

## 사용과 설치

제목 표시줄과 ‘앱·편집·보기·도움말’ 메뉴 표시줄은 메인 화면에 맞춘 검은색 커스텀 UI다. Windows의 최소화·최대화·닫기 버튼과 제목 영역 드래그를 유지한다. 메뉴는 마우스 또는 Alt/F10으로 접근하고, Alt+A/E/V/H로 각 메뉴를 열 수 있다. 방향키로 이동하고 Enter로 실행하며 Esc나 바깥 클릭으로 닫는다. 기존 Ctrl 단축키를 유지한다. 전체 화면에서는 제목 줄을 숨기고 메뉴 줄을 남긴다.

원본 앱 메뉴 또는 트레이 → **PiP 미니 플레이어**, **Ctrl+Shift+P**로 연다. 이전·재생/일시정지·다음·음량을 조작하며 원본 상태를 따른다. 재생 중 Ⅱ, 일시정지 중 ▶가 표시된다. ↗는 원본 복원, ×는 PiP 숨김이다. 원본 창을 최소화·트레이 숨김해도 재생을 유지한다. 앱/트레이 → **앱 종료** 또는 Ctrl+Q가 전체 종료다.

설치 파일을 적용하기 전에 실행 중인 앱을 앱 종료 메뉴로 종료한다. 표준 Setup은 기존 프로필을 삭제하지 않는다. 세션 파티션은 `persist:youtube-music`, 표시 이름은 `YT Music Player`이며 기존 로그인·설정을 이어 쓰도록 프로필은 `%APPDATA%\Personal YT Music`을 계속 사용한다. 내부 Squirrel 패키지·실행 파일 식별자도 업데이트 호환성을 위해 유지한다. 제거는 Windows 설정의 설치된 앱에서 수행하며 프로필은 자동 삭제하지 않는다.

## 변경·검증 요약

2026-11-02 최종 소스 검증: 앱 이름을 `YT Music Player`로 변경했고 기존 로그인 프로필·설치 식별자를 유지했다. 타입·서식 검사와 단위·번들·프로필 경로 검사 20개, Windows 커스텀 UI 8개·PiP 16개 검사를 통과했다. PiP는 붉은색 계열이며 재생·일시정지 SVG는 창 너비 300·360·640px에서 도형 중심 오차 0px를 확인했다. 실행 검사는 로컬 fixture 기준이다. 원본 검사 산출물은 유지보수 파일 정리 요청에 따라 삭제했다.

2026-11-02 커스텀 상단 UI: 제목 표시줄·메뉴 표시줄·드롭다운을 검은색 HTML/CSS UI로 구성하고 Windows 창 버튼을 유지했다. 서비스와 상단 UI를 별도 WebContentsView로 분리해 탐색·오류·확대/축소 중에도 메뉴를 유지한다. 색상은 `src/window-chrome/theme.ts`에서 관리한다. 타입·서식 검사와 단위·번들 검사 19개, Windows 상단 UI 검사 8개·PiP 검사 16개·시작 복구 검사를 통과했다. 실행 검증은 로컬 fixture 기준이며 기존 설치 앱의 업데이트는 별도 재빌드·설치가 필요하다.

2026-11-02 유지보수 리팩터링: 메뉴·트레이·창 상태 저장·연결 복구·재생 IPC·서비스 DOM 어댑터·PiP 화면과 음량 입력을 기능별로 분리했다. Prettier와 편집기 들여쓰기 규칙을 추가하고 두 preload를 샌드박스용으로 번들링한다. WSL과 Windows 타입 검사 및 단위·번들 회귀 검사 16개, Windows 시작 복구 검사와 PiP 검사 16개를 통과했다. 시작 복구는 1회 재시도·쿠키 보존·준비 후 추가 새로고침 없음을 확인했다. 이 결과는 로컬 fixture 기반 개발 소스 검증이며 설치판 재배포나 실제 계정·소리 재생 검증은 포함하지 않는다.

0.2.0에서 단일 PiP, 실제 미디어 상태 동기화와 200ms 버튼 효과를 추가했다. 0.2.1에서 PiP 재사용 및 원본 일반·확장 음량 슬라이더 갱신을 수정했다. 0.2.2에서 원본 로드·첫 렌더링·유휴 시간 이후 비동기 PiP 준비, 기존 세션 공유, 숨긴 창의 그리기/이미지 로드 보류를 적용했다. 시작 응답 없음이 남아 0.2.3에서는 동일 픽셀 PNG를 비동기로 한 번 읽어 NativeImage를 공유하고 느린 런타임 ICO 경로 처리를 제거했다. 설치용 ICO는 유지한다.

정리 전 Windows 검증: 타입 검사·컴파일·로직 14개, 개발 PiP 16개, 기존 실행 smoke 7개, 설치판 PiP 16개와 기존 기능 5개 통과. 표준 Setup 업데이트 및 최종 소스/ASAR 일치를 확인했다. 설치 파일 SHA-256은 `7f2ed77c3196168a1176feea0cf8b7a7e007307f89b0d0ed1b7855c2eaf962a6`이었다. 앞으로 다시 빌드한 파일은 해시가 달라질 수 있다.

최종 설치판의 계측된 DesktopApp.start는 143ms였고 일반 프로필 창의 응답 표본 22개가 정상이었다. 서비스 로드·실제 소리까지의 전체 시간이나 표본 사이 연속 응답성의 증거는 아니다. 사용자가 실제 소리·양방향 조작, PiP 열기/음량 수정의 정상 동작과 마지막 시작 문제에 대해 “해결되었다”고 확인했다. 이 문서는 기존 결과의 요약이며 원본 검사 산출물은 정리 요청에 따라 삭제했다.

## 알려진 제한

- 실제 서비스의 최신 자동 곡 전환·Google 로그인 종료/재실행 등 모든 항목을 개별 확인한 기록은 없다. 로컬 미디어 검사를 실제 계정·소리 검사로 대체하지 않는다. 실제 서비스 자동 검사는 이전에 ERR_ABORTED로 중단됐으며 통과가 아니다. 30분 실제 음악 검사는 중단된 상태다.
- YouTube Music의 DOM/플레이어 API에 의존한다. 사이트 구조가 바뀌면 어댑터 수정이 필요할 수 있다. 원본 음량 슬라이더 step이 5이면 표시가 반올림될 수 있으나 실제 음량은 요청값을 유지한다.
- 닫기 버튼은 즉시 창을 숨겨 200ms 효과 전체가 보이지 않을 수 있다. 원본 복원 시에도 PiP가 가려질 수 있다. 재생·곡 조작은 효과를 기다리지 않는다.
- 파일 I/O와 문서 준비는 비동기이지만 native BrowserWindow/Tray 생성 자체는 Electron 메인 스레드 API다. 이 호스트의 측정을 모든 환경의 성능 보장으로 확대하지 않는다.
- 개인용 비공식 앱이며 코드 서명하지 않았다. Google 로그인·재생은 계정/구독/지역/서비스 정책에 영향을 받는다. 인증 우회·광고 제거·다운로드 기능은 없다.
