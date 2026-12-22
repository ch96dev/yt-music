import {
  ipcMain,
  WebContentsView,
  type BrowserWindow,
  type IpcMainEvent,
  type Rectangle,
  type WebContents,
} from 'electron';
import { CHARTS_FILE, CHARTS_PRELOAD, CHARTS_URL } from '../app-paths';
import { songQuery, type ChartId, type Song } from '../charts/model';
import type { ChartUpdater } from '../charts/updater';
import type { PlaylistSync } from '../playlists/sync';
import {
  playlistDestination,
  searchDestination,
  type Destination,
} from '../window-chrome/shortcuts-bar';
import { CHROME_THEME } from '../window-chrome/theme';

/** Local chart list shown over the player. Its renderer is created on first use, not at startup. */
export class ChartsPanel {
  onCreate: (contents: WebContents) => void = () => {};
  onVisibilityChange: () => void = () => {};
  private view?: WebContentsView;
  private bounds: Rectangle = { x: 0, y: 0, width: 0, height: 0 };
  private current?: ChartId;
  private shown: Song[] = [];

  constructor(
    private readonly win: BrowserWindow,
    private readonly updater: ChartUpdater,
    private readonly playlists: PlaylistSync,
    private readonly refresh: () => void,
    private readonly navigate: (destination: Destination) => void,
    private readonly focusService: () => void,
  ) {
    updater.onChange = () => this.publish();
    playlists.onChange = () => this.publish();
    this.watchMessages();
  }

  get active(): ChartId | undefined {
    return this.current;
  }

  /** Play the user's playlist once it exists; until then show the chart itself. */
  async select(id: ChartId): Promise<void> {
    const playlist = await this.playlists.playlistId(id);
    if (this.win.isDestroyed()) return;
    // A lost connection needs the panel, where the user can connect again.
    if (playlist && this.playlists.view(id).status !== 'disconnected') this.openPlaylist(playlist);
    else this.open(id);
  }

  private openPlaylist(id: string): void {
    this.hide();
    this.focusService();
    this.navigate(playlistDestination(id));
  }

  open(id: ChartId): void {
    this.current = id;
    const view = (this.view ??= this.create());
    view.setVisible(true);
    view.webContents.focus();
    // Also covers a day change while the app stays open.
    this.refresh();
    this.publish();
    this.onVisibilityChange();
  }

  hide(): void {
    if (!this.current) return;
    this.current = undefined;
    this.view?.setVisible(false);
    this.onVisibilityChange();
  }

  setBounds(bounds: Rectangle): void {
    this.bounds = bounds;
    this.view?.setBounds(bounds);
  }

  private create(): WebContentsView {
    const view = new WebContentsView({
      webPreferences: {
        preload: CHARTS_PRELOAD,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    const contents = view.webContents;
    view.setBackgroundColor(CHROME_THEME.background);
    view.setBounds(this.bounds);
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => event.preventDefault());
    this.win.contentView.addChildView(view);
    this.onCreate(contents);
    void contents.loadFile(CHARTS_FILE).catch(() => {});
    return view;
  }

  private watchMessages(): void {
    const handlers = {
      'charts:ready': () => this.publish(),
      'charts:close': () => {
        this.hide();
        this.focusService();
      },
      'charts:retry': () => {
        this.refresh();
        this.publish();
      },
      'charts:connect': () => void this.playlists.connect(),
      'charts:playlist': () => void this.showPlaylist(),
      'charts:play': (index: unknown) => {
        const song = typeof index === 'number' ? this.shown[index] : undefined;
        if (!song) return;
        this.hide();
        this.focusService();
        this.navigate(searchDestination(songQuery(song)));
      },
    };
    const listeners = Object.entries(handlers).map(([channel, handler]) => {
      const listener = (event: IpcMainEvent, value: unknown) => {
        if (this.fromPanel(event)) handler(value);
      };
      ipcMain.on(channel, listener);
      return { channel, listener };
    });
    this.win.once('closed', () => {
      for (const { channel, listener } of listeners) ipcMain.removeListener(channel, listener);
      const contents = this.view?.webContents;
      if (contents && !contents.isDestroyed()) contents.close({ waitForBeforeUnload: false });
    });
  }

  private async showPlaylist(): Promise<void> {
    if (!this.current) return;
    const playlist = await this.playlists.playlistId(this.current);
    if (playlist) this.openPlaylist(playlist);
  }

  private fromPanel(event: IpcMainEvent): boolean {
    const contents = this.view?.webContents;
    return (
      !!contents &&
      !contents.isDestroyed() &&
      event.sender === contents &&
      event.senderFrame === contents.mainFrame &&
      event.senderFrame?.url === CHARTS_URL
    );
  }

  private publish(): void {
    const contents = this.view?.webContents;
    if (!this.current || !contents || contents.isDestroyed()) return;
    const chart = this.updater.view(this.current);
    this.shown = chart.songs;
    contents.send('charts:state', chart, this.playlists.view(this.current));
  }
}
