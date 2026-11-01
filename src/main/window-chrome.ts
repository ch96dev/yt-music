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
import { chromeLayout } from '../window-chrome/layout';
import { createMenuModel, type MenuGroup } from '../window-chrome/menu-model';
import { menuMnemonic, shortcutAction } from '../window-chrome/shortcuts';
import { CHROME_THEME } from '../window-chrome/theme';
import type { ChromeState } from '../window-chrome/state';

export class WindowChrome {
  readonly menus: MenuGroup[];
  private menuOpen = false;
  private altPressedAlone = false;

  constructor(
    private readonly win: BrowserWindow,
    private readonly serviceView: WebContentsView,
    private readonly chromeView: WebContentsView,
    private readonly actions: Record<string, () => void>,
    canHide: boolean,
  ) {
    this.menus = createMenuModel(canHide);
    Menu.setApplicationMenu(null);
    this.watchMessages();
    this.watchKeyboard(serviceView.webContents);
    this.watchKeyboard(chromeView.webContents);
    chromeView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    chromeView.webContents.on('will-navigate', (event) => event.preventDefault());
    chromeView.webContents.on('will-redirect', (event) => event.preventDefault());
    win.on('resize', () => this.layout());
    win.on('enter-full-screen', () => this.update());
    win.on('leave-full-screen', () => this.update());
    win.on('focus', () => this.publish());
    win.on('blur', () => {
      this.closeMenu();
      this.publish();
    });
    this.layout();
  }

  async load(): Promise<void> {
    await this.chromeView.webContents.loadFile(CHROME_FILE);
    this.publish();
  }

  execute(id: string): void {
    const item = this.menus
      .flatMap((menu) => menu.items)
      .find((item) => 'id' in item && item.id === id);
    if (!item || !('id' in item) || item.enabled === false) return;
    this.closeMenu();
    this.serviceView.webContents.focus();
    this.actions[item.id]?.();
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
    const menuOpen = (event: IpcMainEvent, open: unknown) => {
      if (!this.fromChrome(event) || typeof open !== 'boolean') return;
      this.menuOpen = open;
      this.layout();
      if (!open) this.serviceView.webContents.focus();
    };
    const command = (event: IpcMainEvent, id: unknown) => {
      if (this.fromChrome(event) && typeof id === 'string') this.execute(id);
    };
    ipcMain.on('chrome:ready', ready);
    ipcMain.on('chrome:menu-open', menuOpen);
    ipcMain.on('chrome:command', command);
    this.win.once('closed', () => {
      ipcMain.removeListener('chrome:ready', ready);
      ipcMain.removeListener('chrome:menu-open', menuOpen);
      ipcMain.removeListener('chrome:command', command);
    });
  }

  private watchKeyboard(contents: WebContents): void {
    contents.on('before-input-event', (event, input) => {
      if (input.type === 'keyUp') {
        if (input.key === 'Alt' && this.altPressedAlone) {
          event.preventDefault();
          this.focusMenu();
        }
        this.altPressedAlone = false;
        return;
      }
      if (input.type !== 'keyDown') return;
      this.altPressedAlone = input.key === 'Alt';
      const mnemonic = menuMnemonic(input);
      const focusShortcut =
        input.key === 'F10' && !input.control && !input.meta && !input.alt && !input.shift;
      if (mnemonic || focusShortcut) {
        event.preventDefault();
        this.focusMenu(mnemonic);
        return;
      }
      const action = shortcutAction(input);
      if (action) {
        event.preventDefault();
        this.execute(action);
      }
    });
  }

  private focusMenu(group?: string): void {
    this.chromeView.webContents.focus();
    this.chromeView.webContents.send('chrome:focus-menu', group);
  }

  private closeMenu(): void {
    this.menuOpen = false;
    if (!this.chromeView.webContents.isDestroyed())
      this.chromeView.webContents.send('chrome:close-menu');
    this.layout();
  }

  private layout(): void {
    if (this.win.isDestroyed()) return;
    const [width, height] = this.win.getContentSize();
    const bounds = chromeLayout(width, height, this.win.isFullScreen(), this.menuOpen);
    this.serviceView.setBounds(bounds.service);
    this.chromeView.setBounds(bounds.chrome);
  }

  private update(): void {
    this.closeMenu();
    this.publish();
  }

  private publish(): void {
    if (this.win.isDestroyed() || this.chromeView.webContents.isDestroyed()) return;
    const state: ChromeState = {
      appName: APP_NAME,
      focused: this.win.isFocused(),
      fullScreen: this.win.isFullScreen(),
      menus: this.menus,
      theme: CHROME_THEME,
    };
    this.chromeView.webContents.send('chrome:state', state);
  }
}
