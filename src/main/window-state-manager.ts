import { app, screen, type BrowserWindow } from 'electron';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { restoreWindowState, type Bounds, type WindowState } from '../window-state';
import { log } from './logger';

export class WindowStateManager {
  private timer?: ReturnType<typeof setTimeout>;
  private deferredMaximized = false;
  private readonly file = path.join(app.getPath('userData'), 'window-state.json');

  load(): WindowState {
    let saved: unknown;
    try {
      saved = JSON.parse(readFileSync(this.file, 'utf8'));
    } catch {
      // First run or invalid state uses the default bounds.
    }
    return restoreWindowState(saved, this.workAreas());
  }

  watch(win: BrowserWindow, initialMaximized = false): void {
    this.deferredMaximized = initialMaximized;
    const queueSave = () => {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.save(win), 300);
    };
    const keepVisible = () => this.keepVisible(win);

    win.on('resize', queueSave);
    win.on('move', queueSave);
    win.on('maximize', queueSave);
    win.on('unmaximize', queueSave);
    screen.on('display-removed', keepVisible);
    screen.on('display-metrics-changed', keepVisible);
    win.once('closed', () => {
      clearTimeout(this.timer);
      screen.removeListener('display-removed', keepVisible);
      screen.removeListener('display-metrics-changed', keepVisible);
    });
  }

  show(win: BrowserWindow): void {
    if (this.deferredMaximized) {
      this.deferredMaximized = false;
      win.maximize();
    }
    win.show();
  }

  save(win?: BrowserWindow): void {
    clearTimeout(this.timer);
    if (!win || win.isDestroyed()) return;

    try {
      const state: WindowState = {
        ...win.getNormalBounds(),
        maximized: this.deferredMaximized || win.isMaximized(),
      };
      const temporaryFile = this.file + '.tmp';
      mkdirSync(path.dirname(this.file), { recursive: true });
      writeFileSync(temporaryFile, JSON.stringify(state));
      renameSync(temporaryFile, this.file);
    } catch {
      log('window-state-save-failed');
    }
  }

  keepVisible(win: BrowserWindow): void {
    if (win.isDestroyed() || win.isMaximized() || win.isFullScreen()) return;
    win.setBounds(restoreWindowState(win.getNormalBounds(), this.workAreas()));
  }

  private workAreas(): Bounds[] {
    const primary = screen.getPrimaryDisplay();
    const secondary = screen.getAllDisplays().filter((display) => display.id !== primary.id);
    return [primary.workArea, ...secondary.map((display) => display.workArea)];
  }
}
