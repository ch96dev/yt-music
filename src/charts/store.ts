import { readFile, rename, writeFile } from 'node:fs/promises';
import type { ChartSnapshot } from './model';
import type { ChartStore } from './updater';

export class FileChartStore implements ChartStore {
  constructor(private readonly file: string) {}

  async read(): Promise<unknown> {
    return JSON.parse(await readFile(this.file, 'utf8'));
  }

  async write(snapshot: ChartSnapshot): Promise<void> {
    const temporary = this.file + '.tmp';
    await writeFile(temporary, JSON.stringify(snapshot), 'utf8');
    await rename(temporary, this.file);
  }
}
