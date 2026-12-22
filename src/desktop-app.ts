import {
  app,
  dialog,
  globalShortcut,
  nativeTheme,
  type BrowserWindow,
  type Tray,
  type WebContents,
} from 'electron';
import path from 'node:path';
import { GlobalShortcuts } from './shortcuts/manager';
import { FileShortcutStore } from './shortcuts/store';
import type { ShortcutAction } from './shortcuts/settings';
import type { PlaybackCommand } from './playback-state';
import { PlaybackController } from './main/playback-controller';
import { SettingsWindow } from './main/settings-window';
import { loadAppIcon } from './app-icon';
import { PipWindow } from './pip-window';
import type { AppActions } from './main/app-actions';
import { createAppCommands } from './main/app-commands';
import { JsonFileStore } from './json-file-store';
import { GoogleAccount } from './main/google-account';
import { PlaylistSync, type PlaylistAccount } from './playlists/sync';
import { YouTubeApi, type ApiRequest } from './playlists/youtube-api';
import { ChartUpdater, type ChartLoader } from './charts/updater';
import { loadTjChart } from './main/chart-source';
import { ChartsPanel } from './main/charts-panel';
import { createBrowserSession } from './main/browser-session';
import { log } from './main/logger';
import { createMainWindow } from './main/main-window';
import { ServiceController } from './main/service-controller';
import { createTray } from './main/tray';
import { WindowChrome } from './main/window-chrome';
import { WindowStateManager } from './main/window-state-manager';
import { WindowsLoginItem } from './main/login-item';
import { PipWindowState } from './main/pip-window-state';
import { StartupPreferences } from './startup/manager';
import { FileStartupStore } from './startup/store';
import type { Destination } from './window-chrome/shortcuts-bar';
import { MUSIC_URL } from './policy';
import type { StartupTiming } from './startup-recovery';

const CHARTS_DELAY = 5000;

interface DesktopOptions {
  startup?: StartupPreferences;
  trayFactory?: typeof createTray;
  startupTiming?: StartupTiming;
  chartLoader?: ChartLoader;
  google?: PlaylistAccount & { request: ApiRequest };
}

export class DesktopApp {
  win!: BrowserWindow;
  serviceContents!: WebContents;
  chromeContents!: WebContents;
  chrome?: WindowChrome;
  tray?: Tray;
  pip?: PipWindow;
  playback!: PlaybackController;
  shortcuts!: GlobalShortcuts;
  settings!: SettingsWindow;
  quitting = false;
  private readonly windowState = new WindowStateManager();
  private service?: ServiceController;
  readonly startup: StartupPreferences;
  private readonly charts: ChartUpdater;
  private readonly playlists: PlaylistSync;
  private readonly pipState = new PipWindowState();
  private ready = false;
  private restoreRequested = false;
  private settingsRequested = false;
  private autoPipRequested = false;
  private serviceIdle = false;
  private autoPipTimer?: ReturnType<typeof setTimeout>;
  private chartsTimer?: ReturnType<typeof setTimeout>;

  constructor(private readonly options: DesktopOptions = {}) {
    this.startup =
      options.startup ||
      new StartupPreferences(
        new FileStartupStore(path.join(app.getPath('userData'), 'startup-settings.json')),
        new WindowsLoginItem(),
      );
    this.charts = new ChartUpdater(
      new JsonFileStore(path.join(app.getPath('userData'), 'charts.json')),
      options.chartLoader || loadTjChart,
      log,
    );
    const google =
      options.google || new GoogleAccount(app.getPath('userData'), () => this.chooseGoogleClient());
    this.playlists = new PlaylistSync(
      google,
      new YouTubeApi(google.request),
      new JsonFileStore(path.join(app.getPath('userData'), 'playlists.json')),
      (id) => this.charts.chart(id),
      log,
    );
  }

  private async refreshCharts(): Promise<void> {
    await this.charts.refresh();
    if (!this.quitting) await this.playlists.run();
  }

  private async chooseGoogleClient(): Promise<string | undefined> {
    const result = await dialog.showOpenDialog(this.win, {
      title: 'Google 권한 파일 선택',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    return result.filePaths[0];
  }

  /**
   * Charts start only after the page has finished loading, plus a pause for it to settle.
   * A timer is used because a window hidden in the tray never reports being idle.
   */
  private refreshChartsAfterLoad(): void {
    const contents = this.serviceContents;
    contents.on('did-finish-load', () => {
      clearTimeout(this.chartsTimer);
      if (this.quitting || !contents.getURL().startsWith(MUSIC_URL)) return;
      this.chartsTimer = setTimeout(() => void this.refreshCharts(), CHARTS_DELAY);
    });
  }

  async start(): Promise<void> {
    const [icon] = await Promise.all([loadAppIcon(), this.startup.load(), this.pipState.load()]);
    if (this.quitting) return;
    const launch = this.startup.value;
    this.autoPipRequested = launch.openPip;

    nativeTheme.themeSource = 'dark';
    const browserSession = createBrowserSession();
    const savedWindow = this.windowState.load();
    const { win, serviceView, chromeView } = createMainWindow(savedWindow, icon, browserSession);
    this.win = win;
    this.serviceContents = serviceView.webContents;
    this.chromeContents = chromeView.webContents;
    this.playback = new PlaybackController(this.serviceContents);
    this.pip = new PipWindow(
      this.win,
      () => this.restore(),
      icon,
      this.serviceContents,
      this.playback,
      this.pipState,
      launch.restorePipBounds,
    );
    this.shortcuts = new GlobalShortcuts(
      globalShortcut,
      new FileShortcutStore(path.join(app.getPath('userData'), 'global-shortcuts.json')),
      (action) => this.runPlaybackShortcut(action),
    );
    this.win.once('closed', () => {
      this.settings?.dispose();
      this.shortcuts.dispose();
      this.playback.dispose();
    });
    this.service = new ServiceController(
      this.win,
      () => this.quitting,
      () => {
        this.serviceIdle = true;
        this.preparePipWhenReady();
      },
      this.serviceContents,
      this.options.startupTiming,
    );
    this.windowState.watch(this.win, savedWindow.maximized);
    this.win.on('close', (event) => {
      this.saveState();
      if (!this.quitting && this.tray && !this.tray.isDestroyed()) {
        event.preventDefault();
        this.hide();
      }
    });

    const actions: AppActions = {
      loadHome: () => this.loadHome(),
      openPip: () => this.openPip(),
      openSettings: () => this.openSettings(),
      hide: () => this.hide(),
      restore: () => this.restore(),
      quit: () => this.quit(),
    };
    this.tray = (this.options.trayFactory || createTray)(this.win, icon, actions);
    const commands = createAppCommands(this.win, this.serviceContents, actions);
    this.settings = new SettingsWindow(
      this.shortcuts,
      icon,
      this.win,
      commands,
      !!this.tray,
      this.startup,
    );
    const navigate = (destination: Destination) => void this.service?.open(destination);
    this.chrome = new WindowChrome(
      this.win,
      serviceView,
      chromeView,
      commands,
      !!this.tray,
      navigate,
      new ChartsPanel(
        this.win,
        this.charts,
        this.playlists,
        () => void this.refreshCharts(),
        navigate,
        () => this.serviceContents.focus(),
      ),
    );
    this.refreshChartsAfterLoad();
    // Navigation can use the prepared service IPC while local chrome and keys load.
    this.loadHome();
    try {
      await Promise.all([this.chrome.load(), this.shortcuts.start()]);
    } catch (error) {
      if (this.quitting || this.win.isDestroyed()) return;
      throw error;
    }
    if (this.quitting || this.win.isDestroyed()) return;
    this.ready = true;
    if (!launch.startInTray || !this.tray || this.restoreRequested) this.restore();
    if (this.settingsRequested) this.settings.open();
    log('app-start', { version: app.getVersion(), packaged: app.isPackaged });
    // Hidden/offline services may never paint or emit idle. Auto-open remains bounded.
    if (this.autoPipRequested) this.autoPipTimer = setTimeout(() => this.openInitialPip(), 1000);
    this.preparePipWhenReady();
  }

  private preparePipWhenReady(): void {
    if (!this.ready || !this.serviceIdle || this.quitting) return;
    this.serviceIdle = false;
    if (this.autoPipRequested) this.openInitialPip();
    else void this.pip?.prepare();
  }

  private openPip(): void {
    this.autoPipRequested = false;
    clearTimeout(this.autoPipTimer);
    this.pip?.open();
  }

  private openInitialPip(): void {
    clearTimeout(this.autoPipTimer);
    if (!this.autoPipRequested || this.quitting) return;
    void this.pip?.prepare().then(() => {
      if (!this.autoPipRequested || this.quitting) return;
      this.autoPipRequested = false;
      this.pip?.open(false);
    });
  }

  private openSettings(): void {
    this.restore();
    if (!this.ready) this.settingsRequested = true;
    else this.settings.open();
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
    this.restoreRequested = true;
    if (!this.ready || this.quitting || !this.win || this.win.isDestroyed()) return;
    if (this.win.isMinimized()) this.win.restore();
    this.windowState.keepVisible(this.win);
    this.windowState.show(this.win);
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
    this.autoPipRequested = false;
    clearTimeout(this.autoPipTimer);
    clearTimeout(this.chartsTimer);
    this.playlists.stop();
    this.saveState();
    log('quit-requested');
    if (this.tray && !this.tray.isDestroyed()) this.tray.destroy();
    this.tray = undefined;
    this.settings?.dispose();
    this.shortcuts?.dispose();
    this.pip?.dispose();
    this.playback?.dispose();
  }

  private runPlaybackShortcut(action: ShortcutAction): void {
    const commands: Record<ShortcutAction, PlaybackCommand> = {
      toggle: { type: 'toggle' },
      previous: { type: 'previous' },
      next: { type: 'next' },
      volumeUp: { type: 'volume-step', delta: 5 },
      volumeDown: { type: 'volume-step', delta: -5 },
    };
    this.playback.command(commands[action]);
  }

  recordQuit(): void {
    log('app-quit');
  }

  quit(): void {
    this.prepareToQuit();
    app.quit();
  }
}
