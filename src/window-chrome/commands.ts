export interface AppCommand {
  id: string;
  label: string;
  enabled?: boolean;
}

export const TITLE_ACTIONS = ['home', 'reload', 'settings', 'pip'] as const;

export function createCommands(canHide: boolean): AppCommand[] {
  return [
    { id: 'home', label: '홈' },
    { id: 'reload', label: '새로고침' },
    { id: 'settings', label: '설정' },
    { id: 'pip', label: 'PiP 미니 플레이어' },
    { id: 'hide', label: '트레이로 숨기기', enabled: canHide },
    { id: 'quit', label: '앱 종료' },
    { id: 'undo', label: '실행 취소' },
    { id: 'redo', label: '다시 실행' },
    { id: 'cut', label: '잘라내기' },
    { id: 'copy', label: '복사' },
    { id: 'paste', label: '붙여넣기' },
    { id: 'selectAll', label: '모두 선택' },
    { id: 'resetZoom', label: '화면 배율 초기화' },
    { id: 'zoomIn', label: '확대' },
    { id: 'zoomOut', label: '축소' },
    { id: 'fullscreen', label: '전체 화면' },
    { id: 'browser', label: '브라우저에서 YouTube Music 열기' },
  ];
}
