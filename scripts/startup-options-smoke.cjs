// Startup/window preferences use a disposable profile; native login testing owns one unique entry.
const { app, session, screen, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.cache/startup-options-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const { DesktopApp } = require('../dist/src/desktop-app');
const { StartupPreferences } = require('../dist/src/startup/manager');
const { FileStartupStore } = require('../dist/src/startup/store');
const { defaultStartupSettings } = require('../dist/src/startup/settings');
const { defaultSettings } = require('../dist/src/shortcuts/settings');
const { WindowsLoginItem } = require('../dist/src/main/login-item');
const output = path.join(root, 'artifacts/startup-options-smoke');
fs.mkdirSync(output, { recursive: true });
const file = (name) => path.join(profile, name + '.json');
const write = (name, value) => fs.writeFileSync(file(name), JSON.stringify(value));
const read = (name) => JSON.parse(fs.readFileSync(file(name), 'utf8'));
write('global-shortcuts', { ...defaultSettings(), enabled: false });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const checks = [];
let desktop,
  offline = false,
  nativeLogin;
let state = { registered: false, enabled: false };
const fakeLogin = {
  available: true,
  description: '자동 실행 테스트',
  read: () => ({ ...state }),
  write: (next) => {
    state = { ...next };
  },
};
const until = async (predicate, label) => {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > 15000) {
      console.error(
        'WINDOWS',
        BrowserWindow.getAllWindows().map((w) => ({
          visible: w.isVisible(),
          enabled: w.isEnabled(),
          url: w.webContents.getURL(),
          loading: w.webContents.isLoading(),
        })),
      );
      throw new Error('Timed out: ' + label);
    }
    await delay(40);
  }
};
const check = async (name, action) => {
  await action();
  checks.push({ name, status: 'passed' });
  console.log('PASS', name);
};
const stop = async () => {
  if (!desktop) return;
  desktop.prepareToQuit();
  desktop.win?.destroy();
  desktop = undefined;
  await delay(100);
};
const start = async (options = {}, extra = {}) => {
  write('startup-settings', { ...defaultStartupSettings(), ...options });
  write('window-state', { x: 100, y: 100, width: 1000, height: 720, maximized: false });
  desktop = new DesktopApp({
    chartLoader: () => Promise.reject(new Error('No chart traffic in tests')),
    startup: new StartupPreferences(new FileStartupStore(file('startup-settings')), fakeLogin),
    ...extra,
  });
  await desktop.start();
  return desktop;
};
const ui = (code) => desktop.settings.win.webContents.executeJavaScript(code, true);
const click = (selector) => ui(`document.querySelector(${JSON.stringify(selector)}).click()`);
const openSettings = async () => {
  desktop.chrome.execute('settings');
  await until(() => desktop.settings.win?.isVisible(), 'modal visible');
  desktop.settings.win.webContents.setBackgroundThrottling(false);
  await until(() => ui('!document.getElementById("startup-save").disabled'), 'startup UI ready');
};
const record = (failure) =>
  fs.writeFileSync(
    path.join(output, 'results.json'),
    JSON.stringify(
      {
        time: new Date().toISOString(),
        checks,
        failure,
        limitations: [
          'Disposable profile and local media; Windows logoff/reboot and live account not tested',
        ],
      },
      null,
      2,
    ),
  );
app.on('window-all-closed', () => {});
app.on('before-quit', () => desktop?.prepareToQuit());
app
  .whenReady()
  .then(async () => {
    await session.fromPartition('persist:youtube-music').protocol.handle('https', (request) => {
      if (new URL(request.url).hostname !== 'music.youtube.com')
        return new Response('', { status: 404 });
      return offline
        ? new Response('Offline fixture', { status: 503 })
        : new Response(require('./pip-fixture.cjs'), { headers: { 'content-type': 'text/html' } });
    });
    await check(
      'all options default off; save, draft reset, cancellation and separate shortcut footer',
      async () => {
        await start();
        await openSettings();
        assert.deepEqual(
          await ui('Array.from(document.querySelectorAll(".startup-option input"),i=>i.checked)'),
          [false, false, false, false],
        );
        for (const key of ['openAtLogin', 'startInTray', 'openPip', 'restorePipBounds'])
          await click('#startup-' + key);
        await click('#startup-save');
        await until(
          () =>
            ui('document.getElementById("startup-message").textContent.includes("저장했습니다")'),
          'saved',
        );
        assert.deepEqual(read('startup-settings'), {
          version: 1,
          openAtLogin: true,
          startInTray: true,
          openPip: true,
          restorePipBounds: true,
        });
        assert.deepEqual(state, { registered: true, enabled: true });
        assert.equal(desktop.win.isVisible(), true);
        assert.equal(!!desktop.pip.win?.isVisible(), false);
        await click('#startup-reset');
        assert.equal(read('startup-settings').startInTray, true);
        await click('#modal-close');
        await until(() => !desktop.settings.win, 'close draft');
        await openSettings();
        assert.equal(await ui('document.getElementById("startup-startInTray").checked'), true);
        await ui('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
        fs.writeFileSync(
          path.join(output, 'settings.png'),
          (await desktop.settings.win.webContents.capturePage()).toPNG(),
        );
        await click('[data-tab="shortcuts"]');
        assert.equal(await ui('document.getElementById("startup-save").hidden'), true);
        await stop();
      },
    );
    const area = screen.getPrimaryDisplay().workArea;
    const expected = { x: area.x + 40, y: area.y + 40, width: 420, height: 260 };
    await check(
      'hidden startup never shows maximized main; auto PiP restores bounds; tray restoration maximizes',
      async () => {
        write('pip-window-state', { version: 1, bounds: expected });
        let shown = 0;
        const track = (_event, win) =>
          win.on('show', () => {
            if (win === desktop?.win) shown++;
          });
        app.on('browser-window-created', track);
        try {
          write('startup-settings', {
            ...defaultStartupSettings(),
            startInTray: true,
            openPip: true,
            restorePipBounds: true,
          });
          write('window-state', {
            x: area.x + 80,
            y: area.y + 80,
            width: 1000,
            height: 720,
            maximized: true,
          });
          desktop = new DesktopApp({
            chartLoader: () => Promise.reject(new Error('No chart traffic in tests')),
            startup: new StartupPreferences(
              new FileStartupStore(file('startup-settings')),
              fakeLogin,
            ),
          });
          await desktop.start();
          assert.ok(desktop.tray, 'native tray must exist for hidden startup test');
          await until(() => desktop.pip.win?.isVisible(), 'automatic PiP');
          assert.equal(desktop.win.isVisible(), false);
          assert.equal(shown, 0);
          assert.deepEqual(desktop.pip.win.getBounds(), expected);
          desktop.saveState();
          assert.equal(read('window-state').maximized, true);
          desktop.restore();
          await until(
            () => desktop.win.isVisible() && desktop.win.isMaximized(),
            'restore maximized',
          );
        } finally {
          app.removeListener('browser-window-created', track);
        }
        await stop();
      },
    );
    await check(
      'hidden prefetch preserves saved PiP; restore off uses defaults; move/resize persists on close',
      async () => {
        write('pip-window-state', { version: 1, bounds: expected });
        const original = fs.readFileSync(file('pip-window-state'), 'utf8');
        await start();
        await until(
          () => desktop.pip.win && !desktop.pip.win.webContents.isLoading(),
          'hidden prefetch',
        );
        await delay(1200);
        assert.equal(desktop.pip.win.isVisible(), false);
        assert.equal(fs.readFileSync(file('pip-window-state'), 'utf8'), original);
        desktop.pip.open();
        await until(() => desktop.pip.win.isVisible(), 'manual PiP');
        assert.deepEqual(desktop.pip.win.getSize(), [360, 224]);
        desktop.pip.win.setBounds(expected);
        desktop.pip.win.close();
        assert.deepEqual(read('pip-window-state').bounds, expected);
        await stop();
        await start({ openPip: true, restorePipBounds: true });
        await until(() => desktop.pip.win?.isVisible(), 'PiP reopened');
        assert.deepEqual(desktop.pip.win.getBounds(), expected);
        await stop();
      },
    );
    await check(
      'missing tray shows main; early second-instance restore request shows main',
      async () => {
        await start({ startInTray: true }, { trayFactory: () => undefined });
        assert.equal(desktop.win.isVisible(), true);
        await stop();
        write('startup-settings', { ...defaultStartupSettings(), startInTray: true });
        desktop = new DesktopApp({
          chartLoader: () => Promise.reject(new Error('No chart traffic in tests')),
          startup: new StartupPreferences(
            new FileStartupStore(file('startup-settings')),
            fakeLogin,
          ),
        });
        desktop.restore();
        await desktop.start();
        assert.equal(desktop.win.isVisible(), true);
        await stop();
      },
    );
    await check(
      'offline startup still opens PiP; manual open cancels pending automatic reopen',
      async () => {
        offline = true;
        await start({ startInTray: true, openPip: true });
        await until(() => desktop.pip.win?.isVisible(), 'offline auto PiP');
        assert.equal(desktop.win.isVisible(), false);
        await stop();
        await start({ openPip: true });
        desktop.chrome.execute('pip');
        await until(() => desktop.pip.win?.isVisible(), 'manual PiP before timer');
        desktop.pip.win.close();
        await delay(1600);
        assert.equal(desktop.pip.win.isVisible(), false);
        await stop();
        offline = false;
      },
    );
    await check(
      'unavailable login backend locks only its checkbox; unauthorized settings renderer is rejected',
      async () => {
        await start(
          {},
          {
            startup: new StartupPreferences(new FileStartupStore(file('startup-settings')), {
              ...fakeLogin,
              available: false,
            }),
          },
        );
        await openSettings();
        assert.equal(await ui('document.getElementById("startup-openAtLogin").disabled'), true);
        await click('#startup-startInTray');
        await click('#startup-save');
        await until(
          () =>
            ui('document.getElementById("startup-message").textContent.includes("저장했습니다")'),
          'other options saved',
        );
        assert.equal(read('startup-settings').startInTray, true);
        const rogue = new BrowserWindow({
          show: false,
          webPreferences: {
            preload: path.join(root, 'dist/src/settings-preload.js'),
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
          },
        });
        try {
          await rogue.loadFile(path.join(root, 'assets/settings.html'));
          await until(
            () =>
              rogue.webContents.executeJavaScript(
                'document.getElementById("startup-message").textContent.includes("불러오지 못했습니다")',
              ),
            'unauthorized read denied',
          );
          assert.equal(
            await rogue.webContents.executeJavaScript(
              'document.getElementById("startup-save").disabled',
            ),
            true,
          );
        } finally {
          rogue.destroy();
        }
        await stop();
      },
    );
    if (process.platform === 'win32')
      await check(
        'native Windows registration enables, disables and removes only a unique test entry',
        async () => {
          const name = 'YTMusicPlayerTest-' + process.pid + '-' + Date.now();
          nativeLogin = new WindowsLoginItem({ name, available: true });
          try {
            nativeLogin.write({ registered: true, enabled: true });
            assert.deepEqual(nativeLogin.read(), { registered: true, enabled: true });
            nativeLogin.write({ registered: true, enabled: false });
            assert.deepEqual(nativeLogin.read(), { registered: true, enabled: false });
            nativeLogin.write({ registered: false, enabled: false });
            assert.deepEqual(nativeLogin.read(), { registered: false, enabled: false });
          } finally {
            nativeLogin.write({ registered: false, enabled: false });
            for (const key of [
              'Software\\Microsoft\\Windows\\CurrentVersion\\Run',
              'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run',
            ]) {
              spawnSync('reg.exe', ['delete', 'HKCU\\' + key, '/v', name, '/f'], {
                windowsHide: true,
              });
              const query = spawnSync('reg.exe', ['query', 'HKCU\\' + key, '/v', name], {
                windowsHide: true,
              });
              assert.notEqual(query.status, 0, 'temporary registry value must be absent');
            }
            nativeLogin = undefined;
          }
        },
      );
    record();
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    record(String(error));
    desktop?.prepareToQuit();
    try {
      nativeLogin?.write({ registered: false, enabled: false });
    } catch {}
    app.exit(1);
  });
