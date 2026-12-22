import { readFile, rename, writeFile } from 'node:fs/promises';

export class JsonFileStore<T> {
  constructor(private readonly file: string) {}

  async read(): Promise<unknown> {
    return JSON.parse(await readFile(this.file, 'utf8'));
  }

  async write(value: T): Promise<void> {
    const temporary = this.file + '.tmp';
    await writeFile(temporary, JSON.stringify(value), 'utf8');
    await rename(temporary, this.file);
  }
}
