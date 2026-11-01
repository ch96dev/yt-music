import { ipcMain, type BrowserWindow, type IpcMainEvent, type WebContents } from 'electron';
import { PIP_URL } from '../app-paths';
import { EMPTY_PLAYBACK, parseCommand, parsePlayback, type PlaybackState } from '../playback-state';

// One bridge for the source window's lifetime, shared across PiP hide/reopen.
export class PlaybackBridge {
  private state: PlaybackState = { ...EMPTY_PLAYBACK };

  constructor(
    private readonly source: BrowserWindow,
    private readonly getPip: () => BrowserWindow | undefined,
    private readonly restore: () => void,
    private readonly contents: WebContents = source.webContents,
  ) {
    ipcMain.on('playback:state', this.onState);
    ipcMain.on('playback:result', this.onResult);
    ipcMain.on('pip:ready', this.onReady);
    ipcMain.on('pip:command', this.onCommand);
    ipcMain.on('pip:restore', this.onRestore);
    ipcMain.on('pip:close', this.onClose);
    contents.on('did-start-navigation', this.onNavigation);
    contents.on('render-process-gone', this.reset);
  }

  publish(force = false): void {
    const win = this.getPip();
    // Cache while hidden to avoid background metadata paints/album downloads.
    if (win && !win.isDestroyed() && (force || win.isVisible())) {
      win.webContents.send('pip:state', this.state);
    }
  }

  refresh(): void {
    if (!this.source.isDestroyed()) this.contents.send('playback:refresh');
  }

  dispose(): void {
    for (const [channel, listener] of [
      ['playback:state', this.onState],
      ['playback:result', this.onResult],
      ['pip:ready', this.onReady],
      ['pip:command', this.onCommand],
      ['pip:restore', this.onRestore],
      ['pip:close', this.onClose],
    ] as const) {
      ipcMain.removeListener(channel, listener);
    }
    if (!this.source.isDestroyed()) {
      this.contents.removeListener('did-start-navigation', this.onNavigation);
      this.contents.removeListener('render-process-gone', this.reset);
    }
  }

  private fromSource(event: IpcMainEvent): boolean {
    if (
      this.source.isDestroyed() ||
      event.sender !== this.contents ||
      event.senderFrame !== event.sender.mainFrame
    )
      return false;
    try {
      return new URL(event.senderFrame.url).origin === 'https://music.youtube.com';
    } catch {
      return false;
    }
  }

  private fromPip(event: IpcMainEvent): boolean {
    const win = this.getPip();
    return (
      !!win &&
      !win.isDestroyed() &&
      event.sender === win.webContents &&
      event.senderFrame === event.sender.mainFrame &&
      event.senderFrame.url === PIP_URL
    );
  }

  private onNavigation = (
    _event: unknown,
    _url: string,
    inPlace: boolean,
    mainFrame: boolean,
  ): void => {
    if (mainFrame && !inPlace) this.reset();
  };

  private reset = (): void => {
    this.state = { ...EMPTY_PLAYBACK };
    this.publish();
  };

  private onState = (event: IpcMainEvent, raw: unknown): void => {
    if (!this.fromSource(event)) return;
    const state = parsePlayback(raw);
    if (!state) return;
    this.state = state;
    this.publish();
  };

  private onResult = (event: IpcMainEvent, ok: unknown): void => {
    if (this.fromSource(event) && ok === false) {
      this.getPip()?.webContents.send('pip:notice', '조작하지 못했습니다. 원본 창을 확인하세요.');
    }
  };

  private onReady = (event: IpcMainEvent): void => {
    if (!this.fromPip(event)) return;
    this.publish();
    this.refresh();
  };

  private onCommand = (event: IpcMainEvent, raw: unknown): void => {
    if (!this.fromPip(event) || this.source.isDestroyed()) return;
    const command = parseCommand(raw);
    if (command && this.state.available) {
      this.contents.send('playback:command', command);
    }
  };

  private onRestore = (event: IpcMainEvent): void => {
    if (this.fromPip(event)) this.restore();
  };

  private onClose = (event: IpcMainEvent): void => {
    if (this.fromPip(event)) this.getPip()?.close();
  };
}
