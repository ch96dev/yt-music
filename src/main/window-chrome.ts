import { APP_NAME } from '../app-identity';
import {
  ipcMain,
  Menu,
  type BrowserWindow,
  type IpcMainEvent,
  type WebContents,
  type WebContentsView,
} from 'electron';
import { CHROME_FILE, CHROME_URL } from '../app-paths';
import { createCommands, TITLE_ACTIONS } from '../window-chrome/commands';
import { chromeLayout } from '../window-chrome/layout';
import { shortcutAction } from '../window-chrome/shortcuts';
import { CHROME_THEME } from '../window-chrome/theme';
import type { ChromeState } from '../window-chrome/state';

export class WindowChrome {
  readonly commands;

  constructor(
    private readonly win: BrowserWindow,
    private readonly serviceView: WebContentsView,
    private readonly chromeView: WebContentsView,
    private readonly actions: Record<string, () => void>,
    canHide: boolean,
  ) {
    this.commands = createCommands(canHide);
    Menu.setApplicationMenu(null);
    this.watchMessages();
    this.watchKeyboard(serviceView.webContents);
    this.watchKeyboard(chromeView.webContents);
    chromeView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    chromeView.webContents.on('will-navigate', (event) => event.preventDefault());
    chromeView.webContents.on('will-redirect', (event) => event.preventDefault());
    win.on('resize', () => this.layout());
    win.on('enter-full-screen', () => this.publish());
    win.on('leave-full-screen', () => this.publish());
    win.on('focus', () => this.publish());
    win.on('blur', () => this.publish());
    this.layout();
  }

  async load(): Promise<void> {
    await this.chromeView.webContents.loadFile(CHROME_FILE);
    this.publish();
  }

  execute(id: string): void {
    const command = this.commands.find((command) => command.id === id);
    if (!command || command.enabled === false) return;
    this.serviceView.webContents.focus();
    this.actions[id]?.();
  }

  private fromChrome(event: IpcMainEvent): boolean {
    const contents = this.chromeView.webContents;
    return (
      !contents.isDestroyed() &&
      event.sender === contents &&
      event.senderFrame === contents.mainFrame &&
      event.senderFrame?.url === CHROME_URL
    );
  }

  private watchMessages(): void {
    const ready = (event: IpcMainEvent) => {
      if (this.fromChrome(event)) this.publish();
    };
    const command = (event: IpcMainEvent, id: unknown) => {
      if (
        this.fromChrome(event) &&
        typeof id === 'string' &&
        TITLE_ACTIONS.some((action) => action === id)
      )
        this.execute(id);
    };
    const focusService = (event: IpcMainEvent) => {
      if (this.fromChrome(event)) this.serviceView.webContents.focus();
    };
    ipcMain.on('chrome:ready', ready);
    ipcMain.on('chrome:command', command);
    ipcMain.on('chrome:focus-service', focusService);
    this.win.once('closed', () => {
      ipcMain.removeListener('chrome:ready', ready);
      ipcMain.removeListener('chrome:command', command);
      ipcMain.removeListener('chrome:focus-service', focusService);
    });
  }

  private watchKeyboard(contents: WebContents): void {
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      if (input.key === 'F10' && !input.control && !input.meta && !input.alt && !input.shift) {
        event.preventDefault();
        this.chromeView.webContents.focus();
        this.chromeView.webContents.send('chrome:focus-toolbar');
        return;
      }
      const action = shortcutAction(input);
      if (action) {
        event.preventDefault();
        this.execute(action);
      }
    });
  }

  private layout(): void {
    if (this.win.isDestroyed()) return;
    const [width, height] = this.win.getContentSize();
    const bounds = chromeLayout(width, height);
    this.serviceView.setBounds(bounds.service);
    this.chromeView.setBounds(bounds.chrome);
  }

  private publish(): void {
    if (this.win.isDestroyed() || this.chromeView.webContents.isDestroyed()) return;
    const state: ChromeState = {
      appName: APP_NAME,
      focused: this.win.isFocused(),
      fullScreen: this.win.isFullScreen(),
      theme: CHROME_THEME,
    };
    this.chromeView.webContents.send('chrome:state', state);
  }
}
