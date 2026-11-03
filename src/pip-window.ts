import { APP_NAME } from './app-identity';
import { BrowserWindow, type NativeImage, type WebContents } from 'electron';
import { readFile } from 'node:fs/promises';
import { PIP_FILE, PIP_PRELOAD, PIP_STYLESHEET } from './app-paths';
import { PlaybackBridge } from './pip/playback-bridge';
import type { PlaybackController } from './main/playback-controller';
import type { PipWindowState } from './main/pip-window-state';

// One coordinator for the lifetime of the original window, not one per PiP open.
export class PipWindow {
  win?: BrowserWindow;
  private readonly bridge: PlaybackBridge;
  private disposed = false;
  private preparation?: Promise<void>;
  private documentLoad?: Promise<void>;
  constructor(
    private readonly source: BrowserWindow,
    restore: () => void,
    private readonly icon: NativeImage,
    private readonly contents: WebContents,
    playback: PlaybackController,
    private readonly placement: PipWindowState,
    private readonly restoreBounds: boolean,
  ) {
    this.bridge = new PlaybackBridge(() => this.win, restore, playback);
    source.once('closed', () => this.dispose());
  }
  // File I/O is asynchronous. The short native window creation must still run
  // on Electron's main thread; callers schedule this only after renderer idle.
  prepare(): Promise<void> {
    if (this.disposed || this.source.isDestroyed()) return Promise.resolve();
    if (this.win && !this.win.isDestroyed()) return this.documentLoad ?? Promise.resolve();
    if (this.preparation) return this.preparation;
    this.preparation = Promise.all([
      readFile(PIP_FILE),
      readFile(PIP_STYLESHEET),
      readFile(PIP_PRELOAD),
    ])
      .then(() => {
        this.createWindow();
        return this.documentLoad;
      })
      .catch(() => {
        // Open can retry normally; preparation failure must not interrupt the source.
      })
      .finally(() => {
        this.preparation = undefined;
      });
    return this.preparation;
  }
  private createWindow(): void {
    if (this.disposed || this.source.isDestroyed() || (this.win && !this.win.isDestroyed())) return;
    const bounds = this.placement.bounds(this.source, this.restoreBounds);
    const win = new BrowserWindow({
      ...bounds,
      minWidth: Math.min(300, bounds.width),
      minHeight: Math.min(212, bounds.height),
      maxWidth: 640,
      maxHeight: 360,
      title: `${APP_NAME} — PiP`,
      frame: false,
      alwaysOnTop: true,
      show: false,
      paintWhenInitiallyHidden: false,
      backgroundColor: '#191517',
      autoHideMenuBar: true,
      icon: this.icon,
      // Deliberately no parent: minimize/hide of the original must not hide PiP.
      webPreferences: {
        preload: PIP_PRELOAD,
        nodeIntegration: false,
        // Reuse the initialized browser context instead of opening a second disk session.
        session: this.contents.session,
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: true,
      },
    });
    this.win = win;
    this.placement.watch(win);
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.on('will-redirect', (event) => event.preventDefault());
    // Keep the same renderer when the user closes PiP. Reopening needs no process
    // startup or document/image reload, while music continues in the source.
    win.on('close', (event) => {
      if (!this.disposed) {
        event.preventDefault();
        this.placement.save(win);
        win.hide();
        win.webContents.setBackgroundThrottling(true);
      }
    });
    win.once('closed', () => {
      if (this.win === win) {
        this.win = undefined;
        this.documentLoad = undefined;
      }
    });
    this.documentLoad = win.loadFile(PIP_FILE).catch(() => {
      if (!win.isDestroyed()) win.destroy();
    });
  }
  open(focus = true): void {
    // Explicit user action can create it immediately even if async prefetch is pending.
    // createWindow is guarded, so a concurrent idle preparation cannot duplicate it.
    this.createWindow();
    const win = this.win;
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    // Show immediately. First paint/remote cover downloads must not gate opening.
    win.webContents.setBackgroundThrottling(false);
    this.bridge.publish(true);
    this.placement.markOpened(win);
    if (focus) {
      win.show();
      win.focus();
    } else win.showInactive();
    this.bridge.refresh();
  }
  dispose(): void {
    this.placement.save(this.win);
    this.disposed = true;
    this.bridge.dispose();
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = undefined;
  }
}
