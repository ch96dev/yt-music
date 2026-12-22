# 유지보수 안내

파일은 함께 변경되는 작은 기능 단위로 나눈다. 진입점은 기능을 연결하고, 실제 처리는 담당 모듈에 둔다. 한 줄짜리 함수를 모두 별도 파일로 만들기보다 하나의 역할을 함께 읽을 수 있게 유지한다.

## 수정할 위치

| 변경할 기능                                | 담당 파일 또는 폴더                                            |
| ------------------------------------------ | -------------------------------------------------------------- |
| 앱 실행·단일 인스턴스·종료 이벤트          | `src/main.ts`                                                  |
| 창·메뉴·트레이·PiP 연결                    | `src/desktop-app.ts`                                           |
| 메인 창 생성·보안 옵션                     | `src/main/main-window.ts`, `browser-session.ts`                |
| 앱 동작과 편집·확대/축소 대상              | `src/main/app-commands.ts`                                     |
| 커스텀 상단 UI·IPC 검증·뷰 배치            | `src/main/window-chrome.ts`                                    |
| 제목 표시줄·창 버튼 색상                   | `src/window-chrome/theme.ts`                                   |
| 동작 목록·단축키·뷰 크기 계산              | `src/window-chrome/commands.ts`, `shortcuts.ts`, `layout.ts`   |
| 제목 표시줄 버튼·키보드 탐색               | `src/chrome-preload.ts`, `src/preload/chrome/title-actions.ts` |
| 제목 표시줄 마크업과 스타일                | `assets/chrome.html`, `assets/chrome.css`                      |
| 바로가기 목록·검색 주소                    | `src/window-chrome/shortcuts-bar.ts`                           |
| 트레이 메뉴와 복원                         | `src/main/tray.ts`                                             |
| 창 위치 복원·저장·모니터 변경 대응         | `src/main/window-state-manager.ts`, `src/window-state.ts`      |
| 시작 재시도·로그인 이동·오류 화면          | `src/main/service-controller.ts`, `src/startup-recovery.ts`    |
| 로컬 로그                                  | `src/main/logger.ts`                                           |
| PiP 창 생성·준비·숨김·재사용               | `src/pip-window.ts`                                            |
| 원본↔PiP IPC 검증·상태 전달                | `src/pip/playback-bridge.ts`                                   |
| 재생 상태·명령 타입 및 입력 검증           | `src/playback-state.ts`                                        |
| 허용 주소·탐색 정책                        | `src/policy.ts`                                                |
| 런타임 자산·preload 경로                   | `src/app-paths.ts`                                             |
| 서비스 preload 진입점                      | `src/preload.ts`                                               |
| 서비스 준비 감지·유휴 PiP 준비             | `src/preload/service/`                                         |
| 재생 정보 읽기                             | `src/preload/playback/read-state.ts`                           |
| 미디어 이벤트·DOM 변경 감지                | `src/preload/playback/observe-playback.ts`                     |
| 재생 명령 실행·사이트 음량 슬라이더 동기화 | `src/preload/playback/player-command.ts`                       |
| 서비스 재생 IPC 연결·명령 직렬 처리        | `src/preload/playback/connection.ts`                           |
| PiP preload 진입점                         | `src/pip-preload.ts`                                           |
| PiP 메타데이터·버튼 상태·알림 표시         | `src/preload/pip/view.ts`                                      |
| PiP 음량 입력·드래그·전송 주기             | `src/preload/pip/volume-control.ts`                            |
| PiP 버튼 애니메이션                        | `src/preload/pip/button-feedback.ts`                           |
| PiP·오류 화면 마크업과 스타일              | `assets/*.html`, `assets/*.css`                                |

설정 모달과 전역 단축키 관련 소스는 아래에서 관리한다.

| 변경할 기능                         | 담당 파일                                                     |
| ----------------------------------- | ------------------------------------------------------------- |
| OS 단축키 등록·충돌 복구·적용·해제  | `src/shortcuts/manager.ts`                                    |
| 기본 키·설정 타입·중복 검사         | `src/shortcuts/settings.ts`                                   |
| 키 조합 정규화·물리 키 변환         | `src/shortcuts/key-combination.ts`                            |
| 설정 파일 읽기·원자적 저장          | `src/shortcuts/store.ts`                                      |
| 설정 창 수명·IPC 발신자 검증        | `src/main/settings-window.ts`                                 |
| PiP·전역 단축키 공용 재생 상태·명령 | `src/main/playback-controller.ts`                             |
| 키 입력 대기·중단·재개              | `src/preload/shortcut-settings/key-recorder.ts`               |
| 단축키 초안·저장·오류 표시          | `src/preload/shortcut-settings/view.ts`                       |
| 설정 화면 진입점·마크업·스타일      | `src/settings-preload.ts`, `assets/settings.*`                |
| 실제 Windows 전역 키 입력 검사      | `scripts/shortcuts-smoke.cjs`, `scripts/send-test-hotkey.ps1` |

설정 탭 분류와 앱 정보 상태는 `src/settings/model.ts`, 모달 탭·앱 단축키 전달은 `src/preload/settings/view.ts`에서 관리한다. 단축키 초안과 키 기록은 기존 `src/preload/shortcut-settings/`에 유지한다.

## 코드 작성과 확인

들여쓰기는 공백 2칸을 사용한다. Python은 공백 4칸을 사용한다. 여러 동작을 한 줄에 압축하지 않고 의미 있는 이름과 빈 줄로 구분한다. 포맷 규칙은 `.prettierrc.json`, 편집기 기본값은 `.editorconfig`에 있다.

```bash
npm run format
npm run format:check
npm run typecheck
npm test
```

`npm run format`은 TypeScript·JavaScript·HTML·CSS·JSON·Markdown 서식을 정리한다. 생성물과 잠금 파일은 제외한다. Python은 포맷터 적용 대상이 아니다.

Windows에서 실행 관련 코드를 변경했으면 로컬 fixture를 쓰는 검사도 실행한다.

```powershell
npm run smoke:startup
npm run smoke:pip
npm run smoke:chrome
npm run smoke:shortcuts
```

이 검사는 실제 Google 계정 로그인이나 실제 YouTube Music의 소리 재생을 확인하는 검사가 아니다.

## preload 분리 시 지켜야 할 사항

각 렌더러는 `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`를 유지한다. 샌드박스 preload는 로컬 모듈을 직접 `require`할 수 없으므로 `npm run compile`이 TypeScript 컴파일 뒤 `scripts/build-preloads.cjs`로 서비스·PiP·상단 UI·설정 네 진입점의 의존 모듈을 묶는다. Electron API만 외부 의존성으로 남긴다. 개발 중에도 `tsc`만 실행하지 말고 `npm run compile`을 사용한다.

`player-command.ts`의 `runPlayerCommand`는 문자열로 직렬화해 사이트 페이지 안에서 실행한다. 함수 밖의 변수나 런타임 import를 참조하면 페이지에서 실행할 수 없다. 필요한 로직은 함수 내부에 유지한다. 번들 이름 보존 옵션으로 외부 헬퍼가 삽입되지 않도록 `keepNames: false`를 유지한다.

서비스 DOM이 변경되면 우선 `read-state.ts`와 `player-command.ts`의 선택자를 확인한다. IPC 발신 창·프레임·URL 검증은 `playback-bridge.ts`와 `service-controller.ts`가 담당한다. 페이지에 Node API나 임의 코드 실행 API를 노출하지 않는다.

## Windows 사본과 패키징

실행 중인 이전 출력 폴더를 보존하려면 `npm run make -- out-<label>`을 사용한다. 지정 이름은 `out` 또는 영문·숫자·점·하이픈으로 된 `out-<label>`만 받는다. 패키징·감사·포맷·Git에서 이 출력 폴더들을 제외한다. 별도 출력 패키지를 감사할 때는 `node scripts/audit-package.cjs 'out-<label>/YT Music Player-win32-x64'`로 경로를 넘긴다.

WSL 소스를 수정한 뒤 `python3 scripts/sync-windows.py`로 Windows 사본에 반영한다. 포맷 설정과 새 하위 폴더도 동기화한다. 의존성은 두 환경에서 별도로 설치한다. 의존성이나 잠금 파일을 변경했으면 Windows에서도 `npm ci`를 실행한다.

새 런타임 모듈은 `dist/src/`에 컴파일된다. 패키지 검사는 하위 폴더의 JavaScript와 소스맵까지 현재 빌드와 비교한다. 소스·테스트·도구·포맷 설정은 설치 패키지에서 제외한다. 설치 파일을 만드는 절차는 루트 README를 따른다.

## 제목 표시줄과 설정 모달

메인 창은 Windows 기본 창 버튼을 `titleBarOverlay`로 유지하고, `WebContentsView` 두 개에 서비스와 로컬 상단 UI를 따로 표시한다. `chromeLayout`은 32px 제목 줄과 44px 바로가기 줄을 예약한다. 메뉴 줄·드롭다운은 제거했으며 전체 화면에서도 네 도구를 유지하고 Windows 창 버튼용 여백만 줄인다. 서비스 페이지에 상단 DOM·스타일을 삽입하지 않는다.

`src/window-chrome/commands.ts`의 `TITLE_ACTIONS`는 홈·새로고침·설정·PiP 순서와 상단 IPC의 허용 범위다. 실제 아이콘 마크업은 `assets/chrome.html`, 서식은 `assets/chrome.css`, F10·방향키·Esc 탐색은 `src/preload/chrome/title-actions.ts`에서 관리한다. 네 버튼은 드래그 영역에서 제외하고 창 제어 버튼 왼쪽 148px의 여유를 둔다. 색상과 높이는 `theme.ts` 및 CSS를 함께 수정한다.

`src/main/settings-window.ts`가 메인 창의 `parent`와 `modal: true`를 지정하고 하나의 설정 창만 재사용한다. 창이 열리면 부모 입력은 Windows가 차단한다. 모달의 크기는 해당 모니터 작업 영역을 넘지 않으며 각 패널은 필요할 때 스크롤된다. 모달 껍데기와 시작·창 동작·단축키·도움말 세 탭은 `src/preload/settings/view.ts`, 허용 명령·상태 타입은 `src/settings/model.ts`, 기존 단축키 편집기는 `src/preload/shortcut-settings/`에 나눠 둔다. 분류 전환은 단축키 초안을 재생성하지 않는다. 앱 동작·화면 탭은 없으며 기본 탭은 시작·창 동작이다. 앱 정보 IPC는 이름·버전만 반환한다.

상단의 `chrome:*`, 모달의 `settings:*`·`shortcuts:*`·`startup:*` 요청은 각각 자신에게 연결된 로컬 렌더러의 메인 프레임과 정확한 파일 URL만 허용한다. 설정 명령은 `SETTINGS_COMMANDS`에 있는 항목만 실행한다. 버튼으로는 브라우저에서 열기만 제공하고, 기존 숨기기·종료·전체 화면·배율 단축키는 `shortcutAction`을 해석해 이 IPC로 전달한다. 키 기록기는 이벤트를 먼저 소비하므로 기록 중에 앱 동작을 실행하지 않는다. 숨기기·전체 화면·종료는 모달을 닫은 뒤 부모에 적용한다. 부모 종료 시 모달·IPC·키 기록 상태를 정리한다.

재생·탐색·편집·확대/축소 대상은 `DesktopApp.serviceContents`다. `win.webContents`는 빈 호스트다. 화면 배율은 서비스만 바뀌며 제목 도구와 모달은 100%를 유지한다. `Ctrl+,`는 모달을 열고, 기존 편집·재생·화면 단축키는 상단 메뉴 유무와 무관하게 처리한다.

`smoke:chrome`은 네 버튼 배치와 640·1000·1200px 창, 실제 모달 부모 차단, 세 분류 탭 표시, 저장 전 초안, 메인·모달의 기존 배율 단축키, 도움말, PiP, 전체 화면·숨기기·복원·종료 단축키 및 IPC 발신자 거절을 확인한다. `smoke:pip`·`smoke:chrome`만 검사 창이 다른 앱에 가려져도 프레임을 얻도록 `CalculateNativeWinOcclusion`을 끈다. 제품 실행의 유휴 준비 정책은 변경하지 않는다.

## 바로가기 줄

`한국 TOP 100`·`내 믹스`·`추천`의 목적지는 `src/window-chrome/shortcuts-bar.ts`의 `BAR_SHORTCUTS`에서, 버튼 문구는 `assets/chrome.html`의 같은 `data-shortcut` 항목에서 관리한다.

`힙합 TOP 100`·`가요 TOP 100`은 TJ미디어 노래방 차트를 앱 안의 목록으로 보여 준다. 차트 종류와 장르 코드·정리 규칙은 `src/charts/model.ts`, 갱신은 `src/charts/updater.ts`, 요청은 `src/main/chart-source.ts`, 목록 화면은 `src/main/charts-panel.ts`와 `assets/charts.*`가 담당한다.

차트는 시작에 영향을 주지 않아야 한다. 저장된 차트 읽기와 네트워크 요청은 페이지 로딩이 끝나고 5초 뒤(`DesktopApp.refreshChartsAfterLoad`) 또는 사용자의 버튼 클릭에서만 시작하고, 목록 렌더러는 첫 클릭 때 만든다. 두 차트는 병렬로, 성공하면 한국 날짜 기준 하루 한 번만 받는다. 실패하면 `userData/charts.json`의 지난 목록을 유지한다. 실행 검사는 `chartLoader` 옵션으로 실제 요청을 막는다.

Google 계정을 연결하면 차트를 내 비공개 재생목록으로 만들고, 상단 버튼은 그 재생목록을 연다. 동기화 순서·한도 처리·삭제 규칙은 `src/playlists/sync.ts`, 공식 YouTube Data API 호출과 영상 선택은 `src/playlists/youtube-api.ts`, 브라우저 승인과 토큰 보관은 `src/main/google-account.ts`에 있다. 권한 파일 `google-client.json`과 Windows 암호화로 저장한 `google-token.bin`은 `userData`에만 두고 저장소에 넣지 않는다. 앱이 넣지 않은 곡은 지우지 않으며, 하루 한도를 넘으면 진행 상태를 `playlists.json`에 남기고 다음 실행 때 이어서 한다. `smoke:google`은 모의 서버로 승인·갱신·만료를 검사한다.

`ServiceController.open`은 사이트의 `yt-navigate` 이벤트로 먼저 이동해 재생을 유지한다. 3초 안에 주소가 바뀌지 않으면 페이지를 새로 불러오며, 이때는 재생이 멈춘다. 로그에 `in-page-navigation-ignored`가 남으면 사이트의 이동 방식이 바뀐 것이다. 상단 검색창에서는 복사·붙여넣기 등 편집 키를 서비스로 보내지 않는다.

## PiP 색상 변경

PiP는 아이콘과 어울리는 붉은색 계열을 사용한다. `assets/pip.css` 상단의 `--pip-*` 변수에서 배경·글자·강조·호버·슬라이더·드래그·클릭 효과 색상을 관리한다. `button-feedback.ts`도 `--pip-pressed`를 읽어 애니메이션에 적용한다. 배경색을 변경하면 `src/pip-window.ts`의 초기 창 배경도 같은 색으로 맞춘다.

PiP 재생·일시정지는 문자 대신 `assets/pip.html`의 SVG를 사용한다. 버튼은 CSS Grid로 SVG를 중앙에 놓고, `data-playing` 상태로 도형을 전환한다. 삼각형은 무게중심, 일시정지 막대는 대칭 중심이 모두 SVG 좌표 `(12, 12)`에 오도록 구성해 폰트의 기준선·여백 영향을 없앤다. 아이콘을 변경할 때 두 상태의 중심과 높이를 함께 확인한다.

## 앱 이름과 기존 설치 호환성

표시 이름은 `src/app-identity.ts`의 `APP_NAME`과 `package.json`의 `productName`으로 관리한다. 메인·PiP 창 제목, 트레이, 도움말, 커스텀 상단 UI에 적용한다. 정적 HTML의 초기 제목·브랜드도 이름을 변경할 때 함께 맞춘다. 설치 파일 이름은 `YTMusicPlayer-<version>-Setup.exe`다.

`PROFILE_DIRECTORY`와 `APP_USER_MODEL_ID`, Forge의 `executableName`·Squirrel `name`·`appBundleId`는 기존 설치의 식별자다. 표시 이름을 바꾸더라도 이 값은 유지한다. `main.ts`가 앱의 `userData`와 `sessionData` 경로를 이전 프로필로 지정한 다음 인스턴스 잠금을 요청하므로, 이름 변경으로 새 프로필이 생성되거나 로그인이 분리되는 것을 방지한다. 테스트 스크립트는 자체 임시 프로필을 사용한다.

## 전역 단축키 설정의 적용과 검증

`GlobalShortcuts`는 Electron API를 인터페이스로 받아 순수 단위 검사가 가능하다. 시작 시 저장된 설정을 읽고 등록 결과를 동작별로 보관한다. 설정을 변경할 때 새로 필요한 키를 먼저 등록하고, 모든 키를 사용할 수 있으면 파일 저장 후 이전 키를 해제한다. 실패 시 새로 확보한 키만 정리하므로 기존 단축키와 파일을 유지한다. 기존 키를 서로 교환할 때도 등록 공백이 생기지 않도록 콜백에서 현재 동작 매핑을 조회한다.

설정 창의 메인 프레임과 정확한 파일 URL에서 보낸 IPC만 허용한다. 입력 대기 요청은 설정 창에 초점이 있을 때만 받는다. 입력 완료·입력란 변경·창 초점 해제·렌더러 종료·앱 종료 시 중단 상태를 해제한다. 저장 중의 중복 요청은 거절하고, 종료 시 저장 대기 중에 확보한 키까지 정리한다.

`PlaybackController`가 원본 서비스에서 보낸 상태를 검증하고 PiP와 전역 단축키의 명령을 처리한다. 실제 재생 가능 여부와 이전·다음 버튼 상태를 확인한다. 전역 단축키는 창을 복원하거나 초점을 바꾸지 않는다. 음량 증감은 `volume-step` 명령으로 전달해 기존 직렬 명령 큐에서 실제 음량을 기준으로 계산한다. 빠른 연속 입력도 이전 상태 캐시를 재사용하지 않으며 음량은 0~100 범위로 제한한다.

단위 검사는 중복·예약 키, 키 교환, 등록 충돌, 저장 실패, 설정 손상, 사용 해제, 저장 중 종료와 파일 재열기를 확인한다. Windows 실행 검사는 로컬 미디어와 별도 프로필을 사용하고, 전용 전면 창에만 Ctrl+Alt+Shift+F13~F24를 입력한다. 전면 창 조건을 충족하지 못하면 실제 OS 키 입력 검사는 `skipped`로 기록하고, 공용 제어기의 실제 미디어 조작과 설정·키 등록 검사를 계속한다. `--require-global-input` 옵션은 이 경우 검사 실패로 처리한다. 실제 서비스 계정이나 소리 재생을 검증하는 검사는 아니다. 검사 산출물과 임시 프로필은 다시 생성할 수 있다.

## 시작·창 동작 설정

| 책임                                      | 파일                                      |
| ----------------------------------------- | ----------------------------------------- |
| 네 옵션 타입·기본값·입력 검사             | `src/startup/settings.ts`                 |
| 설정 로드·적용·실패 시 자동 실행 복구     | `src/startup/manager.ts`                  |
| 작은 설정 파일의 동기 원자적 저장         | `src/startup/store.ts`                    |
| 설치판·포터블 자동 실행 경로 선택         | `src/startup/login-target.ts`             |
| Windows 로그인 항목 등록과 실제 상태 확인 | `src/main/login-item.ts`                  |
| PiP 좌표 검증·작업 영역 보정              | `src/pip/window-state.ts`                 |
| PiP 상태 로드·이벤트 저장·화면 변경 감시  | `src/main/pip-window-state.ts`            |
| 설정 체크박스 초안·저장·기본값            | `src/preload/settings/startup-options.ts` |
| 실행 시 창 표시·자동 PiP 조율             | `src/desktop-app.ts`                      |

`DesktopApp.start`는 설정과 PiP 상태를 읽은 뒤 이번 실행의 옵션을 고정한다. 설정 저장은 자동 실행 등록만 즉시 바꾸며 나머지는 다음 실행에 적용한다. 메인 창의 최대화는 실제 복원 시점까지 미뤄 숨긴 시작 중 창이 표시되지 않게 한다. 두 번째 인스턴스의 복원 요청이 준비보다 먼저 들어와도 준비 후 표시한다. 트레이 생성 실패 시에는 창을 표시한다.

자동 PiP는 서비스 유휴 알림 또는 UI 준비 후 1초 지연으로 연다. 수동 열기와 종료는 대기 중인 자동 열기를 취소한다. 자동 열기는 `showInactive`로 초점을 유지한다. PiP 숨김 사전 준비는 위치를 저장하지 않으며 실제 열기 이후 이동·크기 변경을 250ms로 모아 저장한다. 숨기기·앱 종료·Windows 세션 종료는 즉시 저장한다.

Windows 자동 실행은 현재 사용자와 `APP_USER_MODEL_ID` 이름의 항목만 관리한다. 설치판은 Squirrel 상위 스텁 실행 파일을 우선 사용하고 스텁이 없으면 Update.exe의 `--processStart`를 사용한다. 포터블은 현재 실행 파일을 사용한다. 조회할 때 이름·사용자 범위·경로·인수가 모두 맞는 항목만 사용한다. 로드·조회는 Windows 등록을 바꾸지 않으며, 저장 실패 시 등록/활성화의 이전 상태를 복원한다. Squirrel 제거 이벤트에서는 인스턴스 잠금 전에 자신의 항목을 해제한다.

`tests/startup-options.test.ts`는 유효성·저장 재열기·손상 파일·Windows 미지원·등록/디스크 실패 복구·업데이트 경로·다중 모니터 좌표를 검사한다. `smoke:startup-options`는 실제 Windows Electron 창과 UI, 트레이 실패, 조기 복원, 오프라인 자동 PiP, 숨김 사전 준비, 실제 레지스트리 등록/비활성화/해제를 검사한다. 레지스트리 검사는 고유한 테스트 이름을 쓰고 Run 및 StartupApproved의 해당 값만 제거한다. 사용자 프로필이나 제품의 자동 실행 등록을 바꾸지 않는다. 재부팅은 수행하지 않는다.

## 숨김 시작의 연결 복구

`StartupRecovery`는 `navigation`과 `readiness` 두 단계를 관리한다. 실제 네트워크 탐색의 기본 한도는 45초이고, `did-finish-load` 이후 표시된 창의 셸 준비 한도는 15초다. 숨김·최소화 중에는 문서 로드가 완료된 화면의 준비 시간을 재지 않는다. `show`·`hide`·`minimize`·`restore`는 창의 실제 상태로 `setVisible`을 갱신하며, 숨김 중에도 진행 중인 네트워크 탐색의 한도는 유지한다. 준비 완료 이후의 탐색이나 가시성 변경은 자동 재시도를 다시 시작하지 않는다.

`src/preload/service/shell-readiness.ts`는 연결된 `ytmusic-app` 안의 `ytmusic-nav-bar`를 검사한다. 숨긴 문서는 배치 크기를 요구하지 않고, 표시된 문서는 크기와 CSS 표시 상태도 확인한다. 준비 감시기는 폴링과 `visibilitychange`를 사용하며 준비·페이지 종료 시 리스너와 타이머를 정리한다. PiP 사전 준비는 기존 유휴 정책을 따른다.

`ServiceController.retryStartup`의 두 분기는 모두 서비스 `contents`를 사용한다. 주소가 아직 커밋되지 않은 최초 탐색의 재시도에서도 `win.loadURL`을 사용하면 안 된다. 해당 네이티브 소유 창에는 서비스 preload가 없고, 상단 UI 및 서비스 뷰와 별도의 원격 탐색이 생기기 때문이다. 재시도 전 새 탐색 타이머를 등록하므로 동기 준비 완료나 중단도 안전하게 취소할 수 있다. 로그인 이동과 종료는 두 단계를 모두 취소한다.

`tests/startup.test.ts`는 단계별 시간·숨김 일시 정지·복원·재시도 한도·중단을 가상 시간으로 검사한다. `tests/service-readiness.test.ts`는 숨김 상태의 배치 없는 DOM과 표시된 상태의 빈·숨겨진 영역을 구분한다. `smoke:tray-startup`는 `CalculateNativeWinOcclusion`을 끄지 않고 Windows의 실제 숨긴 창으로 9초 정상 응답·복원 후 초기화·빈 응답 재시도·커밋 전 탐색 정지·수동 복구·오프라인·로그인·종료를 확인한다. 시간 초과 분기 검사는 `DesktopOptions.startupTiming`으로 짧은 시간을 주입하며 제품 실행의 기본값은 바꾸지 않는다.

## Windows 배포 언어와 병렬 시작

`forge.config.cjs`의 `packagerConfig.afterExtract`는 `scripts/package-locales.cjs`를 호출한다. 현재 고정 의존성 @electron/packager 20의 훅 인수는 `{ buildPath, electronVersion, platform, arch }` 객체이며 async Promise 완료를 기다린다. Windows일 때만 추출한 런타임 사본의 locales를 처리한다. PACKAGED_LOCALES는 en-US.pak·ko.pak이다. 두 파일의 존재·내용 크기를 먼저 확인하고 다른 정규 .pak 파일만 제거한다. Unicode·코덱·그래픽 런타임 파일은 처리 대상이 아니다. `scripts/audit-package.cjs`가 결과 폴더의 언어 목록과 설치된 Electron 원본 파일의 바이트 일치를 검사한다.

`DesktopApp.start`는 서비스 컨트롤러와 IPC·창 수명·트레이·설정·제목 표시줄 명령을 모두 연결한 뒤 `loadHome`을 호출한다. 다음으로 `Promise.all([chrome.load(), shortcuts.start()])`를 기다려 네트워크 탐색과 로컬 준비를 겹친다. ready는 둘이 완료된 뒤 설정하므로 복원·설정 대기 요청, 트레이 시작, 지연 최대화가 기존 규칙을 따른다. 서비스 유휴 알림은 serviceIdle에 보관하고 ready 이후에만 `preparePipWhenReady`에서 처리한다. 자동 PiP의 1초 대체 경로도 ready 이후 시작한다. 병렬 준비 중 종료로 생긴 로드 취소는 정상 종료로 처리한다.

`tests/package-locales.test.ts`는 실제 Forge 설정에 연결된 훅을 호출해 선택 언어·영문 대체·비언어 자산의 보존과 필수 언어가 없을 때의 중단을 확인한다. `smoke:locales`는 개발 Electron 설치를 복사한 검사 전용 런타임에 동일한 축소 함수를 적용해 한국어·영어·프랑스어 환경에서 숨긴 창 렌더링을 검사한다. 미지원 언어는 사용 가능한 기본 언어로 대체되며 이 PC의 프랑스어 요청은 한국어로 선택됐다.

`smoke:startup-performance`는 실제 WindowChrome.load와 GlobalShortcuts.start의 완료를 시험용 Promise로 보류한다. 서비스 요청·준비가 두 작업 완료 이전에 일어나는지, 메인 창과 PiP가 조기에 표시되지 않는지 확인한다. 조기 종료와 초기 네트워크 오류 이후 수동 복구도 검사한다. 0.2.9 ASAR와의 순차 시작 비교 결과는 `artifacts/optimization-build/startup-baseline.json`에 보관했다. 이전 빌드 의존성을 제거하기 위해 비교 전용 모드는 정리하고 현재 소스의 회귀 검사만 남겼다. 지연 주입·로컬 응답 수치는 제품의 실계정 cold start 성능 수치로 해석하지 않는다.

## 산출물 정리

최신 `out-0.2.11`의 실행 폴더 전체와 Setup.exe를 보관한다. 앱 실행에 필요한 DLL·pak·라이선스 파일은 실행 폴더와 함께 유지한다. 별도로 배포 피드를 운영하지 않는 현재 프로젝트에서는 재생성 가능한 외부 `.nupkg`·`RELEASES`·`make-results`와 이전 버전 출력을 제거했다. 검사·빌드 기록은 `artifacts/optimization-build`·`artifacts/release`, 정리 결과는 `artifacts/cleanup`에 보관한다. 실행 중인 경로와 자동 실행 등록 경로는 삭제 전에 확인하며 설치 폴더·프로필·시작 앱 등록은 수정하지 않는다.
