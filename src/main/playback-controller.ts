import { ipcMain, type IpcMainEvent, type WebContents } from 'electron';
import { EventEmitter } from 'node:events';
import { EMPTY_PLAYBACK, parseCommand, parsePlayback, type PlaybackState } from '../playback-state';

// PiP and global shortcuts share actual service state and one command queue.
export class PlaybackController extends EventEmitter {
  private current: PlaybackState = { ...EMPTY_PLAYBACK };
  private disposed = false;

  constructor(private readonly contents: WebContents) {
    super();
    ipcMain.on('playback:state', this.onState);
    ipcMain.on('playback:result', this.onResult);
    contents.on('did-start-navigation', this.onNavigation);
    contents.on('render-process-gone', this.reset);
    contents.once('destroyed', () => this.dispose());
  }

  get state(): Readonly<PlaybackState> {
    return this.current;
  }

  command(raw: unknown): boolean {
    const command = parseCommand(raw);
    if (
      !command ||
      this.disposed ||
      this.contents.isDestroyed() ||
      !this.current.available ||
      !this.isService()
    )
      return false;
    if (command.type === 'previous' && !this.current.canPrevious) return false;
    if (command.type === 'next' && !this.current.canNext) return false;
    this.contents.send('playback:command', command);
    return true;
  }

  refresh(): void {
    if (!this.disposed && !this.contents.isDestroyed()) this.contents.send('playback:refresh');
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    ipcMain.removeListener('playback:state', this.onState);
    ipcMain.removeListener('playback:result', this.onResult);
    if (!this.contents.isDestroyed()) {
      this.contents.removeListener('did-start-navigation', this.onNavigation);
      this.contents.removeListener('render-process-gone', this.reset);
    }
    this.removeAllListeners();
  }

  private isService(): boolean {
    try {
      return new URL(this.contents.getURL()).origin === 'https://music.youtube.com';
    } catch {
      return false;
    }
  }

  private fromSource(event: IpcMainEvent): boolean {
    if (
      this.disposed ||
      this.contents.isDestroyed() ||
      event.sender !== this.contents ||
      event.senderFrame !== this.contents.mainFrame ||
      !event.senderFrame
    )
      return false;
    try {
      return new URL(event.senderFrame.url).origin === 'https://music.youtube.com';
    } catch {
      return false;
    }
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
    this.current = { ...EMPTY_PLAYBACK };
    this.emit('state', this.current);
  };

  private onState = (event: IpcMainEvent, raw: unknown): void => {
    if (!this.fromSource(event)) return;
    const state = parsePlayback(raw);
    if (!state) return;
    this.current = state;
    this.emit('state', state);
  };

  private onResult = (event: IpcMainEvent, ok: unknown): void => {
    if (this.fromSource(event) && typeof ok === 'boolean') this.emit('result', ok);
  };
}
