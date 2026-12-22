import { APP_NAME } from '../app-identity';
import { ipcMain, type BrowserWindow, type IpcMainEvent, type WebContents } from 'electron';
import { ERROR_FILE, ERROR_URL } from '../app-paths';
import { isAllowedNavigation, MUSIC_URL, shouldShowLoadError } from '../policy';
import { StartupRecovery, type StartupTiming } from '../startup-recovery';
import { isAtDestination, type Destination } from '../window-chrome/shortcuts-bar';
import { log } from './logger';

const IN_PAGE_TIMEOUT = 3000;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class ServiceController {
  private readonly startup: StartupRecovery;
  private startupNavigation = false;
  private openRequest = 0;

  constructor(
    private readonly win: BrowserWindow,
    private readonly isQuitting: () => boolean,
    private readonly preparePip: () => void,
    private readonly contents: WebContents = win.webContents,
    timing?: StartupTiming,
  ) {
    this.startup = new StartupRecovery(
      () => this.retryStartup(),
      () => {
        log('startup-timeout');
        void this.showError();
      },
      timing,
    );
    this.watchNavigation();
    this.watchServiceMessages();
    win.once('closed', () => this.startup.stop());
  }

  loadHome(): void {
    if (this.isQuitting() || this.win.isDestroyed()) return;
    this.openRequest++;
    this.win.setTitle(`${APP_NAME} — 연결 중`);
    this.startup.start(this.win.isVisible() && !this.win.isMinimized());
    void this.contents.loadURL(MUSIC_URL).catch(() => {
      // did-fail-load handles failure.
    });
  }

  /** Prefer the site's own navigation, which keeps music playing; reload only if it is ignored. */
  async open(destination: Destination): Promise<void> {
    if (this.isQuitting() || this.win.isDestroyed()) return;
    const request = ++this.openRequest;
    const from = this.contents.getURL();
    if (isAtDestination(from, destination)) return;

    if (from.startsWith(MUSIC_URL)) {
      const detail = JSON.stringify({ endpoint: destination.endpoint });
      void this.contents
        .executeJavaScript(
          `document.querySelector('ytmusic-app')?.dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: ${detail} })); true`,
          true,
        )
        .catch(() => {});
      const deadline = Date.now() + IN_PAGE_TIMEOUT;
      while (Date.now() < deadline) {
        await delay(100);
        if (this.isQuitting() || this.win.isDestroyed() || request !== this.openRequest) return;
        // Arrived, or the user has already moved somewhere else.
        if (this.contents.getURL() !== from) return;
      }
      log('in-page-navigation-ignored');
    }

    this.startup.stop();
    // The site vetoes unloading while music plays; this navigation was requested.
    this.startupNavigation = true;
    try {
      await this.contents.loadURL(destination.url);
    } catch {
      // did-fail-load handles failure.
    } finally {
      if (request === this.openRequest) this.startupNavigation = false;
    }
  }

  stop(): void {
    this.startup.stop();
  }

  private retryStartup(): void {
    if (this.isQuitting() || this.win.isDestroyed()) return;
    log('startup-retry');
    this.startupNavigation = true;

    // Recover a stalled first navigation without deleting cookies or site storage.
    if (this.contents.getURL().startsWith(MUSIC_URL)) {
      this.contents.reloadIgnoringCache();
    } else {
      void this.contents
        .loadURL(MUSIC_URL, { extraHeaders: 'Cache-Control: no-cache\r\n' })
        .catch(() => {});
    }
  }

  private leaveStartupForLogin(url: string): void {
    if (isAllowedNavigation(url) && new URL(url).origin !== new URL(MUSIC_URL).origin) {
      this.startup.stop();
      this.startupNavigation = false;
    }
  }

  private markReady(): void {
    this.startup.stop();
    this.startupNavigation = false;
  }

  private watchNavigation(): void {
    const contents = this.contents;
    const updateVisibility = () =>
      this.startup.setVisible(this.win.isVisible() && !this.win.isMinimized());
    this.win.on('show', updateVisibility);
    this.win.on('hide', updateVisibility);
    this.win.on('minimize', updateVisibility);
    this.win.on('restore', updateVisibility);
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-prevent-unload', (event) => {
      // Here preventDefault ignores the renderer's veto and allows native quit/recovery.
      if (this.isQuitting() || this.startupNavigation) {
        log('quit-unload-override');
        event.preventDefault();
      }
    });
    contents.on('will-navigate', (event, url) => {
      if (!isAllowedNavigation(url)) event.preventDefault();
      else this.leaveStartupForLogin(url);
    });
    contents.on('will-redirect', (event, url, _inPlace, mainFrame) => {
      if (!mainFrame) return;
      if (!isAllowedNavigation(url)) event.preventDefault();
      else this.leaveStartupForLogin(url);
    });
    contents.on('media-started-playing', () => this.markReady());
    contents.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
      if (shouldShowLoadError(code, mainFrame, this.isQuitting())) {
        log('network-error', { code });
        void this.showError();
      }
    });
    contents.on('render-process-gone', (_event, details) => {
      log('renderer-gone', { reason: details.reason });
      if (!this.isQuitting()) void this.showError();
    });
    contents.on('did-finish-load', () => {
      this.startupNavigation = false;
      if (contents.getURL().startsWith(MUSIC_URL)) this.startup.documentLoaded();
      log('page-loaded', { localError: contents.getURL() === ERROR_URL });
    });
  }

  private watchServiceMessages(): void {
    const fromMainFrame = (event: IpcMainEvent): boolean => {
      const contents = this.contents;
      return event.sender === contents && event.senderFrame === contents.mainFrame;
    };
    const onRetry = (event: IpcMainEvent) => {
      if (fromMainFrame(event) && event.senderFrame?.url === ERROR_URL) this.loadHome();
    };
    const onReady = (event: IpcMainEvent) => {
      if (!fromMainFrame(event) || !event.senderFrame?.url.startsWith(MUSIC_URL)) return;
      this.markReady();
      this.win.setTitle(APP_NAME);
      log('service-ready');
    };
    const onIdle = (event: IpcMainEvent) => {
      if (
        !this.isQuitting() &&
        fromMainFrame(event) &&
        event.senderFrame?.url.startsWith(MUSIC_URL)
      ) {
        this.preparePip();
      }
    };

    ipcMain.on('service:retry', onRetry);
    ipcMain.on('service:ready', onReady);
    ipcMain.on('service:idle', onIdle);
    this.win.once('closed', () => {
      ipcMain.removeListener('service:retry', onRetry);
      ipcMain.removeListener('service:ready', onReady);
      ipcMain.removeListener('service:idle', onIdle);
    });
  }

  private async showError(): Promise<void> {
    this.startup.stop();
    if (this.isQuitting() || this.win.isDestroyed() || this.contents.getURL() === ERROR_URL) return;
    this.startupNavigation = true;
    try {
      await this.contents.loadFile(ERROR_FILE);
    } catch {
      log('error-page-failed');
    } finally {
      this.startupNavigation = false;
    }
  }
}
