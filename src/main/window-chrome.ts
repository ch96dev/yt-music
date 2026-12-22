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
import { isChartId } from '../charts/model';
import { createCommands, TITLE_ACTIONS } from '../window-chrome/commands';
import { chromeLayout } from '../window-chrome/layout';
import { EDIT_ACTIONS, shortcutAction } from '../window-chrome/shortcuts';
import {
  activeShortcut,
  BAR_SHORTCUTS,
  parseSearchQuery,
  searchDestination,
  type Destination,
} from '../window-chrome/shortcuts-bar';
import type { ChartsPanel } from './charts-panel';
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
    private readonly navigate: (destination: Destination) => void,
    private readonly charts: ChartsPanel,
  ) {
    this.commands = createCommands(canHide);
    Menu.setApplicationMenu(null);
    this.watchMessages();
    this.watchKeyboard(serviceView.webContents);
    this.watchKeyboard(chromeView.webContents);
    charts.onCreate = (contents) => this.watchKeyboard(contents);
    charts.onVisibilityChange = () => this.publish();
    chromeView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    chromeView.webContents.on('will-navigate', (event) => event.preventDefault());
    chromeView.webContents.on('will-redirect', (event) => event.preventDefault());
    serviceView.webContents.on('did-navigate', () => this.publish());
    serviceView.webContents.on('did-navigate-in-page', () => this.publish());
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
    if (id === 'home' || id === 'reload') this.charts.hide();
    this.serviceView.webContents.focus();
    this.actions[id]?.();
  }

  private open(destination: Destination): void {
    this.charts.hide();
    this.serviceView.webContents.focus();
    this.navigate(destination);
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
    const shortcut = (event: IpcMainEvent, id: unknown) => {
      if (!this.fromChrome(event) || typeof id !== 'string') return;
      if (isChartId(id)) {
        void this.charts.select(id);
        return;
      }
      const destination = BAR_SHORTCUTS.get(id);
      if (destination) this.open(destination);
    };
    const search = (event: IpcMainEvent, value: unknown) => {
      if (!this.fromChrome(event)) return;
      const query = parseSearchQuery(value);
      if (query) this.open(searchDestination(query));
    };
    const focusService = (event: IpcMainEvent) => {
      if (this.fromChrome(event)) this.serviceView.webContents.focus();
    };
    ipcMain.on('chrome:ready', ready);
    ipcMain.on('chrome:command', command);
    ipcMain.on('chrome:shortcut', shortcut);
    ipcMain.on('chrome:search', search);
    ipcMain.on('chrome:focus-service', focusService);
    this.win.once('closed', () => {
      ipcMain.removeListener('chrome:ready', ready);
      ipcMain.removeListener('chrome:command', command);
      ipcMain.removeListener('chrome:shortcut', shortcut);
      ipcMain.removeListener('chrome:search', search);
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
      if (action === 'search') {
        event.preventDefault();
        this.chromeView.webContents.focus();
        this.chromeView.webContents.send('chrome:focus-search');
      } else if (action) {
        if (contents !== this.serviceView.webContents && EDIT_ACTIONS.has(action)) return;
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
    this.charts.setBounds(bounds.service);
  }

  private publish(): void {
    if (
      this.win.isDestroyed() ||
      this.chromeView.webContents.isDestroyed() ||
      this.serviceView.webContents.isDestroyed()
    )
      return;
    const state: ChromeState = {
      appName: APP_NAME,
      focused: this.win.isFocused(),
      fullScreen: this.win.isFullScreen(),
      activeShortcut: this.charts.active ?? activeShortcut(this.serviceView.webContents.getURL()),
      theme: CHROME_THEME,
    };
    this.chromeView.webContents.send('chrome:state', state);
  }
}
