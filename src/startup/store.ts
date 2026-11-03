import { readFile } from 'node:fs/promises';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { StartupSettings } from './settings';

export interface StartupStore {
  read(): Promise<unknown>;
  write(settings: StartupSettings): void;
}

export class FileStartupStore implements StartupStore {
  constructor(private readonly file: string) {}

  async read(): Promise<unknown> {
    try {
      return JSON.parse(await readFile(this.file, 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  }

  write(settings: StartupSettings): void {
    const temporary = this.file + '.tmp';
    mkdirSync(path.dirname(this.file), { recursive: true });
    try {
      writeFileSync(temporary, JSON.stringify(settings, null, 2) + '\n', 'utf8');
      renameSync(temporary, this.file);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
}
