// Genre codes used by the TJ Media TOP 100 page.
export const CHARTS = {
  hiphop: { title: '힙합 TOP 100', genre: '10' },
  kayo: { title: '가요 TOP 100', genre: '1' },
} as const;

export type ChartId = keyof typeof CHARTS;
export const CHART_IDS = Object.keys(CHARTS) as ChartId[];

export interface Song {
  title: string;
  artist: string;
}

export interface Chart {
  day: string;
  songs: Song[];
}

export type ChartSnapshot = Partial<Record<ChartId, Chart>>;

export interface ChartView {
  title: string;
  day?: string;
  songs: Song[];
  status: 'ready' | 'loading' | 'failed';
}

export function isChartId(value: unknown): value is ChartId {
  return typeof value === 'string' && Object.hasOwn(CHARTS, value);
}

const PERIOD_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

/** The last 30 days in Korean time, as the chart page expects them. */
export function chartPeriod(now: Date): { start: string; end: string } {
  const day = (time: number) => new Date(time + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return { start: day(now.getTime() - (PERIOD_DAYS - 1) * DAY), end: day(now.getTime()) };
}

const clean = (value: unknown) =>
  typeof value === 'string'
    ? value
        .replace(/[\p{Cf}\uFE0F]/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200)
    : '';
const withoutNotes = (value: string) => value.replace(/\([^)]*\)?.*$/u, '').trim() || value;
const comparable = (value: string) =>
  withoutNotes(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '') || value;
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** Songs in rank order, without repeated karaoke versions or Japanese songs. */
export function parseChart(value: unknown): Song[] {
  const items = (value as { resultData?: { items?: unknown } } | null)?.resultData?.items;
  if (!Array.isArray(items)) throw new Error('Unexpected chart response');
  const songs = new Map<string, Song>();
  const ranked = [...items].sort((a, b) => Number(a?.rank) - Number(b?.rank));
  for (const item of ranked) {
    // The service names the singer "indexSong".
    const title = clean(item?.indexTitle);
    const artist = clean(item?.indexSong);
    if (!title || !artist || JAPANESE.test(title + artist)) continue;
    const key = `${comparable(title)}|${comparable(artist)}`;
    if (!songs.has(key)) songs.set(key, { title, artist });
  }
  if (!songs.size) throw new Error('Empty chart response');
  return [...songs.values()].slice(0, 100);
}

export function songQuery(song: Song): string {
  return `${withoutNotes(song.title)} ${withoutNotes(song.artist)}`;
}

/** Saved files may be damaged or come from another version. */
export function readSnapshot(value: unknown): ChartSnapshot {
  const snapshot: ChartSnapshot = {};
  if (!value || typeof value !== 'object') return snapshot;
  for (const id of CHART_IDS) {
    const chart = (value as Record<string, Partial<Chart> | undefined>)[id];
    if (typeof chart?.day !== 'string' || !Array.isArray(chart.songs)) continue;
    const songs = chart.songs.filter(
      (song) => typeof song?.title === 'string' && typeof song?.artist === 'string',
    );
    if (songs.length) snapshot[id] = { day: chart.day, songs };
  }
  return snapshot;
}
