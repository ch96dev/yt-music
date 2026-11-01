import { APP_NAME } from '../app-identity';
import { dialog, shell, type BrowserWindow, type WebContents } from 'electron';
import { MUSIC_URL } from '../policy';
import type { AppActions } from './app-actions';

function showHelp(win: BrowserWindow): void {
  void dialog.showMessageBox(win, {
    type: 'info',
    title: APP_NAME,
    message: '앱 → PiP 미니 플레이어 (Ctrl+Shift+P)로 작은 재생 창을 여세요.',
    detail:
      'PiP는 원본 창과 같은 음악을 제어합니다. PiP의 ×를 닫아도 음악은 계속 재생됩니다. ' +
      '창의 X 또는 앱 메뉴로 트레이에 숨겨도 재생은 계속됩니다. 트레이 아이콘을 클릭하면 복원됩니다. ' +
      '완전히 종료하려면 앱 또는 트레이 메뉴의 앱 종료를 선택하세요.\n\n' +
      'Google/YouTube와 무관한 개인용 비공식 앱입니다.',
  });
}

export function createMenuActions(
  win: BrowserWindow,
  contents: WebContents,
  actions: AppActions,
): Record<string, () => void> {
  const edit = (action: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll') => () => {
    contents.focus();
    contents[action]();
  };
  const zoom = (delta: number) => () => {
    contents.setZoomLevel(Math.max(-5, Math.min(5, contents.getZoomLevel() + delta)));
  };

  return {
    home: actions.loadHome,
    reload: actions.loadHome,
    pip: actions.openPip,
    hide: actions.hide,
    restore: actions.restore,
    quit: actions.quit,
    undo: edit('undo'),
    redo: edit('redo'),
    cut: edit('cut'),
    copy: edit('copy'),
    paste: edit('paste'),
    selectAll: edit('selectAll'),
    resetZoom: () => contents.setZoomLevel(0),
    zoomIn: zoom(1),
    zoomOut: zoom(-1),
    fullscreen: () => win.setFullScreen(!win.isFullScreen()),
    help: () => showHelp(win),
    browser: () => {
      void shell.openExternal(MUSIC_URL);
    },
  };
}
