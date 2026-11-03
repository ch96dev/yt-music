import { app, screen, type BrowserWindow } from 'electron';
import { readFile } from 'node:fs/promises';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { restorePipBounds } from '../pip/window-state';
import { log } from './logger';
import type { Bounds } from '../window-state';

export class PipWindowState {
  private saved: unknown;
  private opened = false;
  private timer?: ReturnType<typeof setTimeout>;
  private readonly file = path.join(app.getPath('userData'), 'pip-window-state.json');

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8'));
      if (raw?.version === 1) this.saved = raw.bounds;
    } catch {
      /* First launch or an invalid file uses the normal PiP placement. */
    }
  }

  bounds(owner: BrowserWindow, restore: boolean): Bounds {
    const preferred = screen.getDisplayMatching(owner.getBounds()).workArea;
    return restorePipBounds(restore ? this.saved : undefined, [
      preferred,
      ...screen.getAllDisplays().map((display) => display.workArea),
    ]);
  }

  watch(win: BrowserWindow): void {
    const queue = () => {
      if (!this.opened || !win.isVisible()) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.save(win), 250);
    };
    const fit = () => {
      if (win.isDestroyed() || win.isMaximized()) return;
      win.setBounds(
        restorePipBounds(
          win.getBounds(),
          screen.getAllDisplays().map((display) => display.workArea),
        ),
      );
    };
    win.on('move', queue);
    win.on('resize', queue);
    win.on('session-end', () => this.save(win));
    screen.on('display-removed', fit);
    screen.on('display-metrics-changed', fit);
    win.once('closed', () => {
      clearTimeout(this.timer);
      screen.removeListener('display-removed', fit);
      screen.removeListener('display-metrics-changed', fit);
      this.opened = false;
    });
  }

  markOpened(win: BrowserWindow): void {
    this.opened = true;
    this.save(win);
  }

  save(win?: BrowserWindow): void {
    clearTimeout(this.timer);
    if (!this.opened || !win || win.isDestroyed()) return;
    const bounds = win.getNormalBounds();
    this.saved = bounds;
    const temporary = this.file + '.tmp';
    try {
      mkdirSync(path.dirname(this.file), { recursive: true });
      writeFileSync(temporary, JSON.stringify({ version: 1, bounds }) + '\n', 'utf8');
      renameSync(temporary, this.file);
    } catch {
      log('pip-window-state-save-failed');
    } finally {
      try {
        rmSync(temporary, { force: true });
      } catch {
        /* A locked temporary file must not block quitting. */
      }
    }
  }
}
