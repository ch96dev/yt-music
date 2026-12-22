import test from 'node:test';
import assert from 'node:assert/strict';
import { chartPeriod, parseChart, readSnapshot, songQuery } from '../src/charts/model';
import { ChartUpdater, type ChartStore } from '../src/charts/updater';

const response = (...songs: [string, string][]) => ({
  resultCode: '99',
  resultData: {
    items: songs.map(([indexTitle, indexSong], index) => ({
      rank: String(index + 1),
      indexTitle,
      indexSong,
    })),
  },
});

const memoryStore = (saved?: unknown) => {
  const store = {
    saved,
    reads: 0,
    writes: 0,
    async read() {
      store.reads++;
      if (store.saved === undefined) throw new Error('missing');
      return store.saved;
    },
    async write(snapshot: unknown) {
      store.writes++;
      store.saved = structuredClone(snapshot);
    },
  };
  return store satisfies ChartStore;
};

test('charts drop invisible characters, repeated karaoke versions and Japanese songs', () => {
  const songs = parseChart(
    response(
      ['\u200b삐딱하게(Crooked)\u200b', 'G-DRAGON'],
      ['うさぎラップ', 'うさぎ'],
      ['?(물음표)', '프라이머리(Feat.최자,Zion.T)'],
      ['삐딱하게(Crooked)', '\u200bG-DRAGON'],
      ['사쿠란보', 'YENA(최예나)'],
    ),
  );
  assert.deepEqual(
    songs.map((song) => song.title),
    ['삐딱하게(Crooked)', '?(물음표)', '사쿠란보'],
  );
  assert.equal(songQuery(songs[0]), '삐딱하게 G-DRAGON');
  assert.throws(() => parseChart({ resultData: {} }));
  assert.throws(() => parseChart(response()));
});

test('ranks are ordered numerically even if the service returns text out of order', () => {
  const data = response(['b', 'x'], ['a', 'x']);
  data.resultData.items[0].rank = '10';
  assert.deepEqual(
    parseChart(data).map((song) => song.title),
    ['a', 'b'],
  );
});

test('the chart period follows the Korean calendar day', () => {
  assert.deepEqual(chartPeriod(new Date('2026-12-22T15:30:00Z')), {
    start: '2026-11-24',
    end: '2026-12-23',
  });
});

test('damaged saved charts are ignored', () => {
  assert.deepEqual(readSnapshot('broken'), {});
  assert.deepEqual(readSnapshot({ hiphop: { day: 1 }, kayo: { day: 'x', songs: [null] } }), {});
});

test('nothing runs before refresh, then both charts load in parallel once per day', async () => {
  const store = memoryStore();
  let now = new Date('2026-12-22T03:00:00Z');
  let active = 0;
  let peak = 0;
  let calls = 0;
  const updater = new ChartUpdater(
    store,
    async () => {
      calls++;
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return response(['노래', '가수']);
    },
    undefined,
    () => now,
  );
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual([store.reads, calls], [0, 0]);
  await Promise.all([updater.refresh(), updater.refresh()]);
  assert.deepEqual([calls, peak, store.writes], [2, 2, 1]);
  await updater.refresh();
  assert.equal(calls, 2);
  now = new Date('2026-12-23T03:00:00Z');
  await updater.refresh();
  assert.equal(calls, 4);
  assert.equal(updater.view('kayo').status, 'ready');
});

test('a failed update keeps the previous songs, saves the other chart and can be retried', async () => {
  const old = { day: '2026-12-01', songs: [{ title: '지난 곡', artist: '가수' }] };
  const store = memoryStore({ hiphop: old, kayo: old });
  let broken = true;
  const updater = new ChartUpdater(
    store,
    async (genre) => {
      if (broken && genre === '10') throw new Error('offline');
      return response(['새 곡', '가수']);
    },
    undefined,
    () => new Date('2026-12-22T03:00:00Z'),
  );
  await updater.refresh();
  assert.equal(updater.view('hiphop').status, 'failed');
  assert.equal(updater.view('hiphop').songs[0].title, '지난 곡');
  assert.equal(updater.view('kayo').songs[0].title, '새 곡');
  broken = false;
  await updater.refresh();
  assert.equal(updater.view('hiphop').status, 'ready');
  assert.equal(updater.view('hiphop').songs[0].title, '새 곡');
});
