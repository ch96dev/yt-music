import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  screen,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type NativeImage,
} from 'electron';
import { APP_NAME } from '../app-identity';
import { SETTINGS_FILE, SETTINGS_PRELOAD, SETTINGS_URL } from '../app-paths';
import { isSettingsCommand, type SettingsState } from '../settings/model';
import type { GlobalShortcuts } from '../shortcuts/manager';
import { CHROME_THEME } from '../window-chrome/theme';
import type { StartupPreferences } from '../startup/manager';

export class SettingsWindow {
  win?: BrowserWindow;
  private disposed = false;

  constructor(
    private readonly manager: GlobalShortcuts,
    private readonly icon: NativeImage,
    private readonly parent: BrowserWindow,
    private readonly actions: Record<string, () => void>,
    private readonly canHide: boolean,
    private readonly startup: StartupPreferences,
  ) {
    ipcMain.handle('startup:read', (event) => {
      if (!this.fromSettings(event)) throw new Error('Unauthorized startup settings request');
      return this.startup.snapshot();
    });
    ipcMain.handle('startup:save', (event, raw: unknown) => {
      if (!this.fromSettings(event))
        return { ok: false, message: '설정 창에서 다시 시도해 주세요.' };
      return this.startup.apply(raw);
    });
    ipcMain.handle('shortcuts:read', (event) => {
      if (!this.fromSettings(event)) throw new Error('Unauthorized shortcut settings request');
      return manager.snapshot();
    });
    ipcMain.handle('shortcuts:save', (event, raw: unknown) => {
      if (!this.fromSettings(event))
        return { ok: false, message: '설정 창에서 다시 시도해 주세요.' };
      return manager.apply(raw);
    });
    ipcMain.handle('settings:read', (event) => {
      if (!this.fromSettings(event)) throw new Error('Unauthorized settings request');
      return this.state();
    });
    ipcMain.handle('settings:command', (event, id: unknown) => {
      if (!this.fromSettings(event) || !isSettingsCommand(id) || (id === 'hide' && !this.canHide))
        return;
      // Close the modal before actions that hide, resize or close its parent.
      if (['hide', 'quit', 'fullscreen'].includes(id)) this.win?.close();
      this.actions[id]?.();
      if (!this.disposed && !this.parent.isDestroyed()) return this.state();
    });
    ipcMain.on('shortcuts:capture', this.onCapture);
    manager.on('change', this.publish);
  }

  open(): void {
    if (this.disposed || this.parent.isDestroyed()) return;
    if (this.parent.isMinimized()) this.parent.restore();
    this.parent.show();
    if (this.win && !this.win.isDestroyed()) {
      this.win.show();
      this.win.focus();
      this.publish();
      return;
    }
    const area = screen.getDisplayMatching(this.parent.getBounds()).workArea;
    const width = Math.min(820, area.width - 24);
    const height = Math.min(740, area.height - 24);
    const win = new BrowserWindow({
      parent: this.parent,
      modal: true,
      width,
      height,
      minWidth: Math.min(660, width),
      minHeight: Math.min(520, height),
      title: `${APP_NAME} — 설정`,
      backgroundColor: CHROME_THEME.background,
      icon: this.icon,
      show: false,
      frame: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      webPreferences: {
        preload: SETTINGS_PRELOAD,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    this.win = win;
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.on('will-redirect', (event) => event.preventDefault());
    win.on('blur', () => this.manager.capture(false));
    win.webContents.on('render-process-gone', () => win.destroy());
    win.once('ready-to-show', () => {
      if (!win.isDestroyed() && !this.disposed) {
        win.show();
        win.focus();
      }
    });
    win.once('closed', () => {
      this.manager.capture(false);
      if (this.win === win) this.win = undefined;
      if (!this.disposed && !this.parent.isDestroyed()) this.parent.focus();
    });
    void win.loadFile(SETTINGS_FILE).catch(() => {
      if (!win.isDestroyed()) win.destroy();
      if (!this.disposed)
        dialog.showErrorBox(APP_NAME, '설정 화면을 열 수 없습니다. 앱을 다시 실행해 주세요.');
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.manager.capture(false);
    this.manager.removeListener('change', this.publish);
    for (const channel of [
      'shortcuts:read',
      'shortcuts:save',
      'settings:read',
      'settings:command',
      'startup:read',
      'startup:save',
    ])
      ipcMain.removeHandler(channel);
    ipcMain.removeListener('shortcuts:capture', this.onCapture);
    this.win?.destroy();
    this.win = undefined;
  }

  private state(): SettingsState {
    return {
      appName: APP_NAME,
      version: app.getVersion(),
    };
  }

  private fromSettings(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
    const win = this.win;
    return (
      !!win &&
      !win.isDestroyed() &&
      event.sender === win.webContents &&
      event.senderFrame === win.webContents.mainFrame &&
      event.senderFrame?.url === SETTINGS_URL
    );
  }

  private onCapture = (event: IpcMainEvent, active: unknown): void => {
    if (!this.fromSettings(event) || typeof active !== 'boolean') return;
    if (active && !this.win?.isFocused()) return;
    this.manager.capture(active);
  };

  private publish = (): void => {
    const win = this.win;
    if (win && !win.isDestroyed()) win.webContents.send('shortcuts:state', this.manager.snapshot());
  };
}
