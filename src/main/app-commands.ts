import { shell, type BrowserWindow, type WebContents } from 'electron';
import { MUSIC_URL } from '../policy';
import type { AppActions } from './app-actions';

export function createAppCommands(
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
    settings: actions.openSettings,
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
    browser: () => {
      void shell.openExternal(MUSIC_URL);
    },
  };
}
