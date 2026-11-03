import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { defaultStartupSettings, parseStartupSettings } from '../src/startup/settings';
import { StartupPreferences, type LoginBackend, type LoginState } from '../src/startup/manager';
import { FileStartupStore, type StartupStore } from '../src/startup/store';
import { loginLaunchTarget } from '../src/startup/login-target';
import { restorePipBounds } from '../src/pip/window-state';

class Login implements LoginBackend {
  available = true;
  description = 'Test login registration';
  state: LoginState = { registered: false, enabled: false };
  writes: LoginState[] = [];
  fail = false;
  read() {
    return { ...this.state };
  }
  write(state: LoginState) {
    if (this.fail && state.enabled) throw Error('Denied');
    this.state = { ...state };
    this.writes.push({ ...state });
  }
}

class Store implements StartupStore {
  saved: unknown;
  fail = false;
  async read() {
    return this.saved;
  }
  write(settings: unknown) {
    if (this.fail) throw Error('No disk space');
    this.saved = structuredClone(settings);
  }
}

async function setup() {
  const login = new Login();
  const store = new Store();
  const manager = new StartupPreferences(store, login);
  await manager.load();
  return { login, store, manager };
}

test('startup settings default to the old behavior and reject incomplete or non-boolean fields', () => {
  assert.deepEqual(defaultStartupSettings(), {
    version: 1,
    openAtLogin: false,
    startInTray: false,
    openPip: false,
    restorePipBounds: false,
  });
  assert.equal(parseStartupSettings({ version: 1 }), undefined);
  assert.equal(parseStartupSettings({ ...defaultStartupSettings(), openPip: 'true' }), undefined);
  assert.equal(parseStartupSettings({ ...defaultStartupSettings(), eval: 'discard' })?.version, 1);
  assert.equal('eval' in parseStartupSettings({ ...defaultStartupSettings(), eval: true })!, false);
});

test('loading and reading do not change Windows registration', async () => {
  const { manager, login } = await setup();
  login.state = { registered: true, enabled: false };
  assert.equal(manager.snapshot().settings.openAtLogin, false);
  assert.ok(manager.snapshot().notice);
  assert.equal(login.writes.length, 0);
});

test('saving registers the choice and persists all window settings for a new manager', async () => {
  const { manager, login, store } = await setup();
  const settings = {
    version: 1 as const,
    openAtLogin: true,
    startInTray: true,
    openPip: true,
    restorePipBounds: true,
  };
  assert.equal(manager.apply(settings).ok, true);
  assert.equal(login.state.enabled, true);
  const reopened = new StartupPreferences(store, login);
  await reopened.load();
  assert.deepEqual(reopened.snapshot().settings, settings);
  assert.equal(reopened.apply({ ...settings, openAtLogin: false }).ok, true);
  assert.equal(login.state.registered, false);
});

test('registration failure keeps the previous file and settings', async () => {
  const { manager, login, store } = await setup();
  login.fail = true;
  assert.equal(
    manager.apply({ ...defaultStartupSettings(), openAtLogin: true, startInTray: true }).ok,
    false,
  );
  assert.equal(store.saved, undefined);
  assert.equal(manager.value.startInTray, false);
  assert.equal(login.state.enabled, false);
});

test('disk failure restores the exact previous registration including a disabled entry', async () => {
  const { manager, login, store } = await setup();
  login.state = { registered: true, enabled: false };
  store.fail = true;
  assert.equal(manager.apply({ ...defaultStartupSettings(), openAtLogin: true }).ok, false);
  assert.deepEqual(login.state, { registered: true, enabled: false });
  assert.equal(manager.value.openAtLogin, false);
});

test('unsupported auto-login remains read-only while other startup choices can still be saved', async () => {
  const { manager, login } = await setup();
  login.available = false;
  assert.equal(manager.apply({ ...defaultStartupSettings(), openAtLogin: true }).ok, false);
  assert.equal(manager.apply({ ...defaultStartupSettings(), openPip: true }).ok, true);
  assert.equal(login.writes.length, 0);
  const store = new Store();
  store.saved = { ...defaultStartupSettings(), openAtLogin: true };
  const unavailable = new StartupPreferences(store, login);
  await unavailable.load();
  const snapshot = unavailable.snapshot();
  assert.equal(snapshot.settings.openAtLogin, true);
  assert.equal(unavailable.apply({ ...snapshot.settings, startInTray: true }).ok, true);
});

test('a damaged preference file falls back without overwriting the original data', async () => {
  const login = new Login();
  const store = new Store();
  store.saved = { version: 99 };
  const manager = new StartupPreferences(store, login);
  await manager.load();
  assert.deepEqual(manager.value, defaultStartupSettings());
  assert.ok(manager.snapshot().notice);
  assert.deepEqual(store.saved, { version: 99 });
});

test('atomic startup settings survive reopening without leaving a temporary file', async (context) => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'yt-music-startup-'));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const store = new FileStartupStore(path.join(folder, 'startup-settings.json'));
  assert.equal(await store.read(), undefined);
  const settings = { ...defaultStartupSettings(), startInTray: true };
  store.write(settings);
  assert.deepEqual(
    await new FileStartupStore(path.join(folder, 'startup-settings.json')).read(),
    settings,
  );
  assert.deepEqual(await readdir(folder), ['startup-settings.json']);
});

test('installed login launch paths use the Squirrel stub or updater while portable paths stay direct', () => {
  const exe = 'C:\\Apps\\Music\\app-0.2.8\\PersonalYTMusic.exe';
  const updater = 'C:\\Apps\\Music\\Update.exe';
  const stub = 'C:\\Apps\\Music\\PersonalYTMusic.exe';
  assert.deepEqual(
    loginLaunchTarget(exe, (file) => [updater, stub].includes(file)),
    { path: stub, args: [], portable: false },
  );
  assert.deepEqual(
    loginLaunchTarget(exe, (file) => file === updater),
    { path: updater, args: ['--processStart', 'PersonalYTMusic.exe'], portable: false },
  );
  assert.deepEqual(
    loginLaunchTarget(exe, () => false),
    { path: exe, args: [], portable: true },
  );
});

test('PiP restoration keeps negative-monitor coordinates and clamps lost monitors and oversized windows', () => {
  const primary = { x: 0, y: 0, width: 1920, height: 1040 };
  const left = { x: -1280, y: 0, width: 1280, height: 720 };
  assert.deepEqual(
    restorePipBounds({ x: -1100, y: 100, width: 400, height: 240 }, [primary, left]),
    { x: -1100, y: 100, width: 400, height: 240 },
  );
  assert.deepEqual(restorePipBounds({ x: -1100, y: 100, width: 400, height: 240 }, [primary]), {
    x: 0,
    y: 100,
    width: 400,
    height: 240,
  });
  assert.deepEqual(restorePipBounds({ x: 1900, y: 1030, width: 3000, height: 1000 }, [primary]), {
    x: 1280,
    y: 680,
    width: 640,
    height: 360,
  });
  assert.equal(restorePipBounds({ x: NaN }, [primary]).width, 360);
  const small = { x: 0, y: 0, width: 280, height: 200 };
  assert.deepEqual(restorePipBounds(undefined, [small]), small);
});
