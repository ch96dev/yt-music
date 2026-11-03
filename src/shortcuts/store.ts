import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface ShortcutStore {
  read(): Promise<unknown>;
  write(settings: unknown): Promise<void>;
}

export class FileShortcutStore implements ShortcutStore {
  constructor(private readonly file: string) {}

  async read(): Promise<unknown> {
    try {
      return JSON.parse(await readFile(this.file, 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
  }

  async write(settings: unknown): Promise<void> {
    const temporary = this.file + '.tmp';
    await mkdir(path.dirname(this.file), { recursive: true });
    try {
      await writeFile(temporary, JSON.stringify(settings, null, 2) + '\n', 'utf8');
      await rename(temporary, this.file);
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
  }
}
