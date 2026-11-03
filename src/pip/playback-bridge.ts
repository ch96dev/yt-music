import { ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron';
import { PIP_URL } from '../app-paths';
import type { PlaybackController } from '../main/playback-controller';

// Authenticate PiP requests before delegating to the shared playback controller.
export class PlaybackBridge {
  constructor(
    private readonly getPip: () => BrowserWindow | undefined,
    private readonly restore: () => void,
    private readonly playback: PlaybackController,
  ) {
    playback.on('state', this.onState);
    playback.on('result', this.onResult);
    ipcMain.on('pip:ready', this.onReady);
    ipcMain.on('pip:command', this.onCommand);
    ipcMain.on('pip:restore', this.onRestore);
    ipcMain.on('pip:close', this.onClose);
  }

  publish(force = false): void {
    const win = this.getPip();
    if (win && !win.isDestroyed() && (force || win.isVisible())) {
      win.webContents.send('pip:state', this.playback.state);
    }
  }

  refresh(): void {
    this.playback.refresh();
  }

  dispose(): void {
    this.playback.removeListener('state', this.onState);
    this.playback.removeListener('result', this.onResult);
    for (const [channel, listener] of [
      ['pip:ready', this.onReady],
      ['pip:command', this.onCommand],
      ['pip:restore', this.onRestore],
      ['pip:close', this.onClose],
    ] as const)
      ipcMain.removeListener(channel, listener);
  }

  private fromPip(event: IpcMainEvent): boolean {
    const win = this.getPip();
    return (
      !!win &&
      !win.isDestroyed() &&
      event.sender === win.webContents &&
      event.senderFrame === event.sender.mainFrame &&
      event.senderFrame?.url === PIP_URL
    );
  }

  private onState = (): void => {
    this.publish();
  };

  private onResult = (ok: boolean): void => {
    const win = this.getPip();
    if (!ok && win && !win.isDestroyed())
      win.webContents.send('pip:notice', '조작하지 못했습니다. 원본 창을 확인하세요.');
  };

  private onReady = (event: IpcMainEvent): void => {
    if (!this.fromPip(event)) return;
    this.publish();
    this.refresh();
  };

  private onCommand = (event: IpcMainEvent, raw: unknown): void => {
    if (this.fromPip(event)) this.playback.command(raw);
  };

  private onRestore = (event: IpcMainEvent): void => {
    if (this.fromPip(event)) this.restore();
  };
  private onClose = (event: IpcMainEvent): void => {
    if (this.fromPip(event)) this.getPip()?.close();
  };
}
