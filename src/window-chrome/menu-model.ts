export interface MenuAction {
  id: string;
  label: string;
  accelerator?: string;
  enabled?: boolean;
}

export type MenuEntry = MenuAction | { separator: true };

export interface MenuGroup {
  id: string;
  label: string;
  items: MenuEntry[];
}

export function createMenuModel(canHide: boolean): MenuGroup[] {
  return [
    {
      id: 'app',
      label: '앱',
      items: [
        { id: 'home', label: 'YouTube Music 홈', accelerator: 'Ctrl+H' },
        { id: 'reload', label: '새로고침 / 재시도', accelerator: 'Ctrl+R' },
        { id: 'pip', label: 'PiP 미니 플레이어', accelerator: 'Ctrl+Shift+P' },
        { separator: true },
        { id: 'hide', label: '트레이로 숨기기', accelerator: 'Ctrl+Shift+H', enabled: canHide },
        { id: 'restore', label: '창 복원' },
        { separator: true },
        { id: 'quit', label: '앱 종료', accelerator: 'Ctrl+Q' },
      ],
    },
    {
      id: 'edit',
      label: '편집',
      items: [
        { id: 'undo', label: '실행 취소', accelerator: 'Ctrl+Z' },
        { id: 'redo', label: '다시 실행', accelerator: 'Ctrl+Y' },
        { separator: true },
        { id: 'cut', label: '잘라내기', accelerator: 'Ctrl+X' },
        { id: 'copy', label: '복사', accelerator: 'Ctrl+C' },
        { id: 'paste', label: '붙여넣기', accelerator: 'Ctrl+V' },
        { id: 'selectAll', label: '모두 선택', accelerator: 'Ctrl+A' },
      ],
    },
    {
      id: 'view',
      label: '보기',
      items: [
        { id: 'resetZoom', label: '확대/축소 초기화', accelerator: 'Ctrl+0' },
        { id: 'zoomIn', label: '확대', accelerator: 'Ctrl++' },
        { id: 'zoomOut', label: '축소', accelerator: 'Ctrl+-' },
        { separator: true },
        { id: 'fullscreen', label: '전체 화면', accelerator: 'F11' },
      ],
    },
    {
      id: 'help',
      label: '도움말',
      items: [
        { id: 'help', label: '사용 방법' },
        { id: 'browser', label: '브라우저에서 YouTube Music 열기' },
      ],
    },
  ];
}
