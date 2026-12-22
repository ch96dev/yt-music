import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';

function loadPreload(filename: string): Record<string, unknown> {
  const context: Record<string, unknown> = {
    require: (module: string) => {
      assert.equal(module, 'electron', 'Sandboxed preloads must not require local or Node modules');
      return { ipcRenderer: {}, webFrame: {} };
    },
    window: { addEventListener: (event: string) => assert.equal(event, 'DOMContentLoaded') },
  };
  const source = readFileSync(path.join(__dirname, '../src', filename), 'utf8');
  runInNewContext(source, context, { timeout: 1000 });
  return context;
}

test('all bundled preloads initialize with only the sandbox-supported Electron import', () => {
  loadPreload('preload.js');
  loadPreload('pip-preload.js');
  loadPreload('chrome-preload.js');
  loadPreload('settings-preload.js');
  loadPreload('charts-preload.js');
});

test('bundled player command runs after serialization without its preload scope', async () => {
  const preload = loadPreload('preload.js');
  const command = preload.runPlayerCommand as Function;
  assert.equal(typeof command, 'function');

  const media = { currentSrc: 'fixture.wav', error: null, volume: 0.5, muted: true };
  const normalSlider = { step: '1', value: '50' };
  const expandedSlider = { step: '5', value: '50' };
  const page = {
    document: {
      querySelector: (selector: string) => (selector === '#movie_player' ? null : media),
      querySelectorAll: () => [normalSlider, expandedSlider],
    },
  };
  const result = await runInNewContext(
    `(${command.toString()})({ type: 'volume', value: 1 })`,
    page,
    { timeout: 1000 },
  );
  assert.equal(result, true);
  assert.equal(media.volume, 0.01);
  assert.equal(media.muted, false);
  assert.equal(normalSlider.value, '1');
  assert.equal(expandedSlider.value, '5');
});

test('relative volume commands use actual gain, unmute and clamp repeated steps', async () => {
  const command = loadPreload('preload.js').runPlayerCommand as Function;
  const media = { currentSrc: 'fixture.wav', error: null, volume: 0.8, muted: true };
  const page = {
    document: {
      querySelector: (selector: string) => (selector === '#movie_player' ? null : media),
      querySelectorAll: () => [],
    },
  };
  const step = (delta: number) =>
    runInNewContext(`(${command.toString()})({ type: 'volume-step', delta: ${delta} })`, page, {
      timeout: 1000,
    });
  await step(5);
  assert.equal(media.volume, 0.05);
  assert.equal(media.muted, false);
  await step(5);
  assert.equal(media.volume, 0.1);
  for (let index = 0; index < 25; index++) await step(5);
  assert.equal(media.volume, 1);
  for (let index = 0; index < 25; index++) await step(-5);
  assert.equal(media.volume, 0);
});
