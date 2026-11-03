import { APP_NAME } from '../app-identity';
import { dialog, Menu, Tray, type BrowserWindow, type NativeImage } from 'electron';
import type { AppActions } from './app-actions';
import { log } from './logger';

export function createTray(
  win: BrowserWindow,
  icon: NativeImage,
  actions: AppActions,
): Tray | undefined {
  try {
    if (icon.isEmpty()) throw new Error('Missing icon');

    const tray = new Tray(icon);
    tray.setToolTip(`${APP_NAME} — 클릭하여 창 복원`);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '창 복원', click: actions.restore },
        { label: '트레이로 숨기기', click: actions.hide },
        { label: 'PiP 미니 플레이어', click: actions.openPip },
        { label: '설정', click: actions.openSettings },
        { type: 'separator' },
        { label: '앱 종료', click: actions.quit },
      ]),
    );
    tray.on('click', actions.restore);
    return tray;
  } catch {
    log('tray-create-failed');
    void dialog.showMessageBox(win, {
      type: 'warning',
      message: '트레이 아이콘을 만들 수 없습니다.',
      detail: '이번 실행에서는 창을 닫으면 앱이 종료됩니다.',
    });
    return undefined;
  }
}
