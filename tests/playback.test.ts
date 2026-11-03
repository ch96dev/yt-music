import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_PLAYBACK, parseCommand, parsePlayback } from '../src/playback-state';

test('only named playback commands and finite, bounded volumes cross IPC', () => {
  for (const raw of [
    null,
    {},
    { type: 'eval', value: 'process.exit()' },
    { type: 'volume', value: NaN },
    { type: 'volume', value: Infinity },
    { type: 'volume', value: -1 },
    { type: 'volume', value: 101 },
    { type: 'volume', value: '50' },
    { type: 'volume-step', delta: NaN },
    { type: 'volume-step', delta: 500 },
    { type: 'volume-step', delta: '5' },
  ]) {
    assert.equal(parseCommand(raw), undefined);
  }
  assert.deepEqual(parseCommand({ type: 'volume-step', delta: -5 }), {
    type: 'volume-step',
    delta: -5,
  });
  assert.deepEqual(parseCommand({ type: 'toggle', unrelated: 'discarded' }), { type: 'toggle' });
  for (const value of [0, 50, 100])
    assert.deepEqual(parseCommand({ type: 'volume', value }), { type: 'volume', value });
});

test('playback data is bounded and removes unexpected fields and unsafe covers', () => {
  for (const artwork of [
    'file:///C:/secret',
    'javascript:alert(1)',
    'https://ytimg.com.evil.test/a',
    'https://user:pass@i.ytimg.com/a',
    'https://music.youtube.com/secret',
  ]) {
    assert.equal(parsePlayback({ ...EMPTY_PLAYBACK, artwork })?.artwork, '');
  }
  const state = parsePlayback({
    ...EMPTY_PLAYBACK,
    title: 'x'.repeat(900),
    artwork: 'https://i.ytimg.com/vi/example/default.jpg',
    cookie: 'discarded',
  })!;
  assert.equal(state.title.length, 512);
  assert.equal(state.artwork, 'https://i.ytimg.com/vi/example/default.jpg');
  assert.equal('cookie' in state, false);
  assert.equal(parsePlayback({ ...EMPTY_PLAYBACK, playing: 'true' }), undefined);
  assert.equal(parsePlayback({ ...EMPTY_PLAYBACK, volume: -1 }), undefined);
});
