import test from 'node:test';
import assert from 'node:assert/strict';
import type { Chart, ChartId } from '../src/charts/model';
import { PlaylistSync } from '../src/playlists/sync';
import { pickVideo, YouTubeApi } from '../src/playlists/youtube-api';

const songs = (...titles: string[]) => titles.map((title) => ({ title, artist: '가수' }));

/** A small stand-in for the parts of the YouTube Data API that are used. */
function fixture(charts: Partial<Record<ChartId, Chart>>) {
  const playlists = new Map<string, { id: string; videoId: string }[]>();
  const world = {
    playlists,
    searches: 0,
    writes: 0,
    searchLimit: Infinity,
    unavailable: '',
    saved: undefined as unknown,
    connected: true,
    charts,
    titles: (id: string) => playlists.get(id)!.map((item) => item.videoId),
    sync: () =>
      new PlaylistSync(
        {
          hasClient: async () => true,
          isConnected: async () => world.connected,
          connect: async () => {
            world.connected = true;
          },
        },
        new YouTubeApi(async (method, path, query, body: any) => {
          const fail = (status: number, reason: string) => ({
            status,
            body: { error: { errors: [{ reason }] } },
          });
          if (path === 'search') {
            if (++world.searches > world.searchLimit) return fail(403, 'quotaExceeded');
            return {
              status: 200,
              body: { items: [{ id: { videoId: query.q }, snippet: { title: query.q } }] },
            };
          }
          if (method !== 'GET') world.writes++;
          if (path === 'playlists') {
            const id = `PL${playlists.size + 1}`;
            assert.equal(body.status.privacyStatus, 'private');
            playlists.set(id, []);
            return { status: 200, body: { id } };
          }
          if (method === 'DELETE') {
            for (const [id, items] of playlists)
              playlists.set(
                id,
                items.filter((item) => item.id !== query.id),
              );
            return { status: 204, body: undefined };
          }
          const items = playlists.get(
            method === 'GET' ? query.playlistId : body.snippet.playlistId,
          );
          if (!items) return fail(404, 'playlistNotFound');
          if (method === 'GET') {
            const start = Number(query.pageToken ?? 0);
            return {
              status: 200,
              body: {
                items: items
                  .slice(start, start + 50)
                  .map(({ id, videoId }) => ({ id, contentDetails: { videoId } })),
                nextPageToken: start + 50 < items.length ? String(start + 50) : undefined,
              },
            };
          }
          const { videoId } = body.snippet.resourceId;
          if (videoId === world.unavailable) return fail(404, 'videoNotFound');
          assert.ok(body.snippet.position <= items.length);
          const item = { id: `item-${world.writes}`, videoId };
          items.splice(body.snippet.position, 0, item);
          return { status: 200, body: item };
        }),
        {
          read: async () => structuredClone(world.saved),
          write: async (state) => {
            world.saved = structuredClone(state);
          },
        },
        (id) => world.charts[id],
      ),
  };
  return world;
}

test('official audio wins over covers and karaoke, unless the song itself is live', () => {
  const item = (videoId: string, title: string, channelTitle: string) => ({
    id: { videoId },
    snippet: { title, channelTitle },
  });
  const items = [
    item('cover', '노래 COVER', 'x'),
    item('mv', '노래 MV', '가수'),
    item('audio', '노래', '가수 - Topic'),
  ];
  const song = { title: '노래', artist: '가수' };
  assert.equal(pickVideo(items, song), 'audio');
  assert.equal(pickVideo(items.slice(0, 2), song), 'mv');
  assert.equal(pickVideo(items.slice(0, 1), song), undefined);
  assert.equal(pickVideo(items.slice(0, 1), { title: '노래 (Live)', artist: '가수' }), 'cover');
});

test('playlists follow chart order and only changes are written the next day', async () => {
  const world = fixture({
    hiphop: { day: '1', songs: songs('a', 'b', 'c') },
    kayo: { day: '1', songs: songs('x') },
  });
  const sync = world.sync();
  await sync.run();
  assert.deepEqual(world.titles('PL1'), ['a 가수', 'b 가수', 'c 가수']);
  assert.deepEqual(world.titles('PL2'), ['x 가수']);
  assert.equal(await sync.playlistId('hiphop'), 'PL1');

  // The user's own addition stays; the dropped chart song goes.
  world.playlists.get('PL1')!.push({ id: 'mine', videoId: 'my song' });
  const before = [world.searches, world.writes];
  await sync.run();
  assert.deepEqual([world.searches, world.writes], before);
  world.charts.hiphop = { day: '2', songs: songs('a', 'new', 'c') };
  await world.sync().run();
  assert.deepEqual(world.titles('PL1'), ['a 가수', 'new 가수', 'c 가수', 'my song']);
  assert.deepEqual([world.searches - before[0], world.writes - before[1]], [1, 2]);
});

test('a used-up quota keeps both partial playlists and continues without repeating work', async () => {
  const world = fixture({
    hiphop: { day: '1', songs: songs('a', 'b', 'c') },
    kayo: { day: '1', songs: songs('x', 'y', 'z') },
  });
  world.searchLimit = 4;
  const sync = world.sync();
  await sync.run();
  assert.equal(sync.view('hiphop').status, 'waiting');
  assert.deepEqual([world.titles('PL1').length, world.titles('PL2').length], [2, 2]);
  world.searchLimit = Infinity;
  const resumed = world.sync();
  await resumed.run();
  assert.equal(resumed.view('kayo').status, 'ready');
  assert.deepEqual(world.titles('PL2'), ['x 가수', 'y 가수', 'z 가수']);
  assert.equal(world.playlists.size, 2);
  assert.equal(world.searches, 7);
});

test('an unavailable video is skipped and a deleted playlist is made again', async () => {
  const world = fixture({ hiphop: { day: '1', songs: songs('a', 'gone', 'b') } });
  world.unavailable = 'gone 가수';
  await world.sync().run();
  assert.deepEqual(world.titles('PL1'), ['a 가수', 'b 가수']);
  world.playlists.delete('PL1');
  world.playlists.set('other', []);
  world.charts.hiphop!.day = '2';
  await world.sync().run();
  assert.deepEqual(world.titles('PL2'), ['a 가수', 'b 가수']);
});

test('nothing is sent before the user connects', async () => {
  const world = fixture({ hiphop: { day: '1', songs: songs('a') } });
  world.connected = false;
  const sync = world.sync();
  await sync.run();
  assert.equal(sync.view('hiphop').status, 'disconnected');
  assert.deepEqual([world.searches, world.writes], [0, 0]);
  await sync.connect();
  assert.equal(sync.view('hiphop').status, 'ready');
  assert.equal(world.playlists.size, 1);
});
