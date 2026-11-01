import { app } from 'electron';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

export function log(event: string, data: Record<string, unknown> = {}): void {
  // No account information, page titles, URLs, cookies or playback history.
  const time = new Date().toISOString();
  const line = JSON.stringify({ time, event, ...data });
  console.log(line);

  try {
    const directory = path.join(app.getPath('userData'), 'logs');
    mkdirSync(directory, { recursive: true });
    appendFileSync(path.join(directory, `app-${time.slice(0, 10)}.jsonl`), line + '\n');
  } catch {
    // Logging must not interrupt playback.
  }
}
