import { app, nativeTheme, type BrowserWindow, type Tray, type WebContents } from 'electron';
import { loadAppIcon } from './app-icon';
import { PipWindow } from './pip-window';
import type { AppActions } from './main/app-actions';
import { createMenuActions } from './main/app-menu';
import { createBrowserSession } from './main/browser-session';
import { log } from './main/logger';
import { createMainWindow } from './main/main-window';
import { ServiceController } from './main/service-controller';
import { createTray } from './main/tray';
import { WindowChrome } from './main/window-chrome';
import { WindowStateManager } from './main/window-state-manager';

export class DesktopApp {
  win!: BrowserWindow;
  serviceContents!: WebContents;
  chromeContents!: WebContents;
  chrome?: WindowChrome;
  tray?: Tray;
  pip?: PipWindow;
  quitting = false;
  private readonly windowState = new WindowStateManager();
  private service?: ServiceController;

  async start(): Promise<void> {
    const icon = await loadAppIcon();
    if (this.quitting) return;

    nativeTheme.themeSource = 'dark';
    const browserSession = createBrowserSession();
    const { win, serviceView, chromeView } = createMainWindow(
      this.windowState.load(),
      icon,
      browserSession,
    );
    this.win = win;
    this.serviceContents = serviceView.webContents;
    this.chromeContents = chromeView.webContents;
    this.pip = new PipWindow(this.win, () => this.restore(), icon, this.serviceContents);
    this.service = new ServiceController(
      this.win,
      () => this.quitting,
      () => {
        void this.pip?.prepare();
      },
      this.serviceContents,
    );
    this.windowState.watch(this.win);
    this.win.on('close', (event) => {
      this.saveState();
      if (!this.quitting && this.tray && !this.tray.isDestroyed()) {
        event.preventDefault();
        this.hide();
      }
    });

    const actions: AppActions = {
      loadHome: () => this.loadHome(),
      openPip: () => this.pip?.open(),
      hide: () => this.hide(),
      restore: () => this.restore(),
      quit: () => this.quit(),
    };
    this.tray = createTray(this.win, icon, actions);
    this.chrome = new WindowChrome(
      this.win,
      serviceView,
      chromeView,
      createMenuActions(this.win, this.serviceContents, actions),
      !!this.tray,
    );
    await this.chrome.load();
    if (this.quitting || this.win.isDestroyed()) return;
    this.win.show();
    this.serviceContents.focus();
    log('app-start', { version: app.getVersion(), packaged: app.isPackaged });
    this.loadHome();
  }

  loadHome(): void {
    this.service?.loadHome();
  }

  hide(): void {
    if (!this.tray || this.tray.isDestroyed()) return;
    this.saveState();
    this.win.hide();
    log('window-hidden');
  }

  restore(): void {
    if (!this.win || this.win.isDestroyed()) return;
    if (this.win.isMinimized()) this.win.restore();
    this.windowState.keepVisible(this.win);
    this.win.show();
    this.win.focus();
    this.serviceContents.focus();
    log('window-restored');
  }

  saveState(): void {
    this.windowState.save(this.win);
  }

  prepareToQuit(): void {
    if (this.quitting) return;
    this.service?.stop();
    this.quitting = true;
    this.saveState();
    log('quit-requested');
    this.pip?.dispose();
  }

  recordQuit(): void {
    log('app-quit');
  }

  quit(): void {
    this.prepareToQuit();
    app.quit();
  }
}
