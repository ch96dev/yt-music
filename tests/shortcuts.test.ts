import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, access, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { combinationFromKey, normalizeCombination } from '../src/shortcuts/key-combination';
import {
  defaultSettings,
  validateSettings,
  type ShortcutSettings,
} from '../src/shortcuts/settings';
import { GlobalShortcuts, type ShortcutBackend } from '../src/shortcuts/manager';
import { FileShortcutStore, type ShortcutStore } from '../src/shortcuts/store';

class Backend implements ShortcutBackend {
  callbacks = new Map<string, () => void>();
  occupied = new Set<string>();
  suspended = false;
  register(key: string, callback: () => void): boolean {
    if (this.suspended || this.occupied.has(key) || this.callbacks.has(key)) return false;
    this.callbacks.set(key, callback);
    return true;
  }
  unregister(key: string): void {
    this.callbacks.delete(key);
  }
  isRegistered(key: string): boolean {
    return this.callbacks.has(key);
  }
  setSuspended(value: boolean): void {
    this.suspended = value;
  }
  fire(key: string): void {
    if (!this.suspended) this.callbacks.get(key)?.();
  }
}

class Store implements ShortcutStore {
  saved: unknown;
  fail = false;
  writes = 0;
  async read(): Promise<unknown> {
    return this.saved;
  }
  async write(settings: ShortcutSettings): Promise<void> {
    if (this.fail) throw new Error('Disk unavailable');
    this.saved = structuredClone(settings);
    this.writes++;
  }
}

async function setup() {
  const backend = new Backend();
  const store = new Store();
  const calls: string[] = [];
  const manager = new GlobalShortcuts(backend, store, (action) => calls.push(action));
  await manager.start();
  return { backend, store, calls, manager };
}

test('binding validation canonicalizes modifiers, rejects duplicate/reserved keys and supports physical codes', () => {
  assert.equal(normalizeCombination('alt+ctrl+p'), 'Control+Alt+P');
  for (const key of ['P', 'Shift+P', 'Control+Control+P', 'Control+Alt+run(code)', 'Control++P'])
    assert.equal(normalizeCombination(key), undefined);
  assert.equal(
    combinationFromKey({
      code: 'KeyP',
      ctrlKey: true,
      altKey: true,
      shiftKey: false,
      metaKey: false,
    }),
    'Control+Alt+P',
  );
  const duplicate = defaultSettings();
  duplicate.bindings.next = 'alt+ctrl+space';
  assert.ok(validateSettings(duplicate).errors.next);
  assert.ok(validateSettings(duplicate).errors.toggle);
  const reserved = defaultSettings();
  reserved.bindings.toggle = 'Control+R';
  assert.ok(validateSettings(reserved).errors.toggle);
  assert.equal(validateSettings({}).settings, undefined);
});

test('startup registers defaults and disposal releases owned shortcuts', async () => {
  const { manager, backend, calls } = await setup();
  backend.fire('Control+Alt+Space');
  assert.deepEqual(calls, ['toggle']);
  assert.equal(backend.callbacks.size, 5);
  manager.dispose();
  assert.equal(backend.callbacks.size, 0);
});

test('swapping existing keys changes routing without losing either registration', async () => {
  const { manager, backend, calls, store } = await setup();
  const next = defaultSettings();
  [next.bindings.toggle, next.bindings.previous] = [next.bindings.previous, next.bindings.toggle];
  assert.equal((await manager.apply(next)).ok, true);
  backend.fire('Control+Alt+Space');
  backend.fire('Control+Alt+Left');
  assert.deepEqual(calls, ['previous', 'toggle']);
  assert.equal(backend.callbacks.size, 5);
  assert.equal(store.writes, 1);
  manager.dispose();
});

test('a late conflict rolls back staged keys and keeps old settings and callbacks', async () => {
  const { manager, backend, calls, store } = await setup();
  backend.occupied.add('Control+Alt+F18');
  const next = defaultSettings();
  next.bindings.toggle = 'Control+Alt+F17';
  next.bindings.next = 'Control+Alt+F18';
  const result = await manager.apply(next);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.errors?.next);
  assert.equal(backend.callbacks.has('Control+Alt+F17'), false);
  assert.equal(backend.callbacks.size, 5);
  backend.fire('Control+Alt+Space');
  assert.deepEqual(calls, ['toggle']);
  assert.deepEqual(manager.snapshot().settings, defaultSettings());
  assert.equal(store.writes, 0);
  manager.dispose();
});

test('disk write failure leaves working keys unchanged and releases proposed keys', async () => {
  const { manager, backend, store } = await setup();
  store.fail = true;
  const next = defaultSettings();
  next.bindings.toggle = 'Control+Alt+F17';
  assert.equal((await manager.apply(next)).ok, false);
  assert.equal(backend.callbacks.has('Control+Alt+F17'), false);
  assert.equal(backend.callbacks.has('Control+Alt+Space'), true);
  manager.dispose();
});

test('capture suspends callbacks, and disable persists across a fresh manager', async () => {
  const { manager, backend, calls, store } = await setup();
  manager.capture(true);
  backend.fire('Control+Alt+Space');
  assert.equal(calls.length, 0);
  assert.equal((await manager.apply({ ...defaultSettings(), enabled: false })).ok, true);
  assert.equal(backend.suspended, false);
  assert.equal(backend.callbacks.size, 0);
  manager.dispose();
  const reopened = new GlobalShortcuts(backend, store, (action) => calls.push(action));
  await reopened.start();
  assert.equal(reopened.snapshot().settings.enabled, false);
  assert.equal(backend.callbacks.size, 0);
  reopened.dispose();
});

test('a startup conflict is reported and can be retried after the key becomes available', async () => {
  const backend = new Backend();
  backend.occupied.add('Control+Alt+Space');
  const manager = new GlobalShortcuts(backend, new Store(), () => {});
  await manager.start();
  assert.equal(manager.snapshot().status.toggle, 'unavailable');
  assert.equal(manager.snapshot().status.next, 'active');
  backend.occupied.clear();
  assert.equal((await manager.apply(defaultSettings())).ok, true);
  assert.equal(manager.snapshot().status.toggle, 'active');
  manager.dispose();
});

test('corrupt settings recover without overwriting the unreadable file', async () => {
  const backend = new Backend();
  const store = new Store();
  store.saved = { version: 1, enabled: true, bindings: 'corrupt' };
  const manager = new GlobalShortcuts(backend, store, () => {});
  await manager.start();
  assert.deepEqual(manager.snapshot().settings, defaultSettings());
  assert.ok(manager.snapshot().notice);
  assert.equal(store.writes, 0);
  manager.dispose();
});

test('shutdown during a pending save releases staged keys immediately and blocks a concurrent save', async () => {
  const backend = new Backend();
  let complete!: () => void;
  const store: ShortcutStore = {
    read: async () => undefined,
    write: () =>
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
  };
  const manager = new GlobalShortcuts(backend, store, () => {});
  await manager.start();
  const next = defaultSettings();
  next.bindings.toggle = 'Control+Alt+F17';
  const pending = manager.apply(next);
  assert.equal((await manager.apply(next)).ok, false);
  manager.dispose();
  assert.equal(backend.callbacks.size, 0);
  complete();
  assert.equal((await pending).ok, false);
  assert.equal(backend.callbacks.size, 0);
});

test('file settings survive reopening and leave no temporary file after an atomic save', async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'yt-music-shortcuts-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'global-shortcuts.json');
  const store = new FileShortcutStore(file);
  assert.equal(await store.read(), undefined);
  const next = defaultSettings();
  next.bindings.toggle = '';
  await store.write(next);
  assert.deepEqual(await new FileShortcutStore(file).read(), next);
  await assert.rejects(access(file + '.tmp'));
});
