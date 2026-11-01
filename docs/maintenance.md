# 유지보수 안내

파일은 함께 변경되는 작은 기능 단위로 나눈다. 진입점은 기능을 연결하고, 실제 처리는 담당 모듈에 둔다. 한 줄짜리 함수를 모두 별도 파일로 만들기보다 하나의 역할을 함께 읽을 수 있게 유지한다.

## 수정할 위치

| 변경할 기능                                | 담당 파일 또는 폴더                                            |
| ------------------------------------------ | -------------------------------------------------------------- |
| 앱 실행·단일 인스턴스·종료 이벤트          | `src/main.ts`                                                  |
| 창·메뉴·트레이·PiP 연결                    | `src/desktop-app.ts`                                           |
| 메인 창 생성·보안 옵션                     | `src/main/main-window.ts`, `browser-session.ts`                |
| 메뉴 동작과 편집·확대/축소 대상            | `src/main/app-menu.ts`                                         |
| 커스텀 상단 UI·IPC 검증·뷰 배치            | `src/main/window-chrome.ts`                                    |
| 제목·메뉴·드롭다운 색상                    | `src/window-chrome/theme.ts`                                   |
| 메뉴 항목·단축키·뷰 크기 계산              | `src/window-chrome/menu-model.ts`, `shortcuts.ts`, `layout.ts` |
| 커스텀 메뉴 표시·키보드 탐색               | `src/chrome-preload.ts`, `src/preload/chrome/menu-view.ts`     |
| 제목·메뉴 표시줄 마크업과 스타일           | `assets/chrome.html`, `assets/chrome.css`                      |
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
```

이 검사는 실제 Google 계정 로그인이나 실제 YouTube Music의 소리 재생을 확인하는 검사가 아니다.

## preload 분리 시 지켜야 할 사항

각 렌더러는 `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`를 유지한다. 샌드박스 preload는 로컬 모듈을 직접 `require`할 수 없으므로 `npm run compile`이 TypeScript 컴파일 뒤 `scripts/build-preloads.cjs`로 서비스·PiP·상단 UI 세 진입점의 의존 모듈을 묶는다. Electron API만 외부 의존성으로 남긴다. 개발 중에도 `tsc`만 실행하지 말고 `npm run compile`을 사용한다.

`player-command.ts`의 `runPlayerCommand`는 문자열로 직렬화해 사이트 페이지 안에서 실행한다. 함수 밖의 변수나 런타임 import를 참조하면 페이지에서 실행할 수 없다. 필요한 로직은 함수 내부에 유지한다. 번들 이름 보존 옵션으로 외부 헬퍼가 삽입되지 않도록 `keepNames: false`를 유지한다.

서비스 DOM이 변경되면 우선 `read-state.ts`와 `player-command.ts`의 선택자를 확인한다. IPC 발신 창·프레임·URL 검증은 `playback-bridge.ts`와 `service-controller.ts`가 담당한다. 페이지에 Node API나 임의 코드 실행 API를 노출하지 않는다.

## Windows 사본과 패키징

WSL 소스를 수정한 뒤 `python3 scripts/sync-windows.py`로 Windows 사본에 반영한다. 포맷 설정과 새 하위 폴더도 동기화한다. 의존성은 두 환경에서 별도로 설치한다. 의존성이나 잠금 파일을 변경했으면 Windows에서도 `npm ci`를 실행한다.

새 런타임 모듈은 `dist/src/`에 컴파일된다. 패키지 검사는 하위 폴더의 JavaScript와 소스맵까지 현재 빌드와 비교한다. 소스·테스트·도구·포맷 설정은 설치 패키지에서 제외한다. 설치 파일을 만드는 절차는 루트 README를 따른다.

## 커스텀 제목 표시줄과 메뉴 표시줄

메인 창은 Windows 기본 창 버튼을 `titleBarOverlay`로 유지하고, `WebContentsView` 두 개에 서비스와 로컬 상단 UI를 따로 표시한다. 서비스 페이지에 제목 표시줄 DOM이나 스타일을 삽입하지 않는다. 상단 UI는 로컬 파일만 로드하며, 서비스는 기존 `persist:youtube-music` 세션을 사용한다.

재생·탐색·편집·확대/축소 코드는 `DesktopApp.serviceContents`를 대상으로 한다. `win.webContents`는 빈 호스트이므로 서비스 대상으로 사용하지 않는다. 상단 UI는 `DesktopApp.chromeContents`에서 검사한다. PiP에는 실제 서비스 WebContents를 넘긴다.

메뉴를 열면 상단 뷰를 창 크기로 확장해 드롭다운과 투명한 바깥 클릭 영역을 표시한다. 서비스 뷰의 위치·크기·재생 상태는 유지한다. 메뉴를 닫으면 상단 뷰를 원래 62px 높이로 줄인다. 전체 화면에서는 제목 영역을 숨겨 메뉴 30px만 남긴다. 창을 닫을 때 두 WebContents도 명시적으로 정리한다.

색상을 바꾸려면 `src/window-chrome/theme.ts`를 수정한다. 배경·글자·흐린 글자·호버·드롭다운·테두리 색상이 CSS 변수와 Windows 창 버튼에 전달된다. 상단 높이를 변경하면 `theme.ts`와 `assets/chrome.css`의 제목·메뉴 높이를 함께 조정한다.

`chrome:*` IPC는 로컬 상단 뷰의 메인 프레임과 정확한 파일 URL에서 보낸 요청만 처리한다. 메뉴 ID는 메뉴 모델에 등록되고 활성화된 항목만 실행한다. 서비스 페이지의 동일 채널 요청은 거절한다. 확대/축소는 서비스 뷰에만 적용하며, 편집 명령은 서비스 입력란에 초점을 돌린 뒤 실행한다.

## PiP 색상 변경

PiP는 아이콘과 어울리는 붉은색 계열을 사용한다. `assets/pip.css` 상단의 `--pip-*` 변수에서 배경·글자·강조·호버·슬라이더·드래그·클릭 효과 색상을 관리한다. `button-feedback.ts`도 `--pip-pressed`를 읽어 애니메이션에 적용한다. 배경색을 변경하면 `src/pip-window.ts`의 초기 창 배경도 같은 색으로 맞춘다.

PiP 재생·일시정지는 문자 대신 `assets/pip.html`의 SVG를 사용한다. 버튼은 CSS Grid로 SVG를 중앙에 놓고, `data-playing` 상태로 도형을 전환한다. 삼각형은 무게중심, 일시정지 막대는 대칭 중심이 모두 SVG 좌표 `(12, 12)`에 오도록 구성해 폰트의 기준선·여백 영향을 없앤다. 아이콘을 변경할 때 두 상태의 중심과 높이를 함께 확인한다.

## 앱 이름과 기존 설치 호환성

표시 이름은 `src/app-identity.ts`의 `APP_NAME`과 `package.json`의 `productName`으로 관리한다. 메인·PiP 창 제목, 트레이, 도움말, 커스텀 상단 UI에 적용한다. 정적 HTML의 초기 제목·브랜드도 이름을 변경할 때 함께 맞춘다. 설치 파일 이름은 `YTMusicPlayer-<version>-Setup.exe`다.

`PROFILE_DIRECTORY`와 `APP_USER_MODEL_ID`, Forge의 `executableName`·Squirrel `name`·`appBundleId`는 기존 설치의 식별자다. 표시 이름을 바꾸더라도 이 값은 유지한다. `main.ts`가 앱의 `userData`와 `sessionData` 경로를 이전 프로필로 지정한 다음 인스턴스 잠금을 요청하므로, 이름 변경으로 새 프로필이 생성되거나 로그인이 분리되는 것을 방지한다. 테스트 스크립트는 자체 임시 프로필을 사용한다.
