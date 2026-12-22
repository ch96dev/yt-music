// Controlled dependency gates prove that service navigation overlaps local UI work.
const { app, session, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const root = path.resolve(__dirname, '..');
const modules = path.join(root, 'dist/src');
fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.cache/startup-performance-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const { DesktopApp } = require(path.join(modules, 'desktop-app'));
const { WindowChrome } = require(path.join(modules, 'main/window-chrome'));
const { GlobalShortcuts } = require(path.join(modules, 'shortcuts/manager'));
const { defaultSettings } = require(path.join(modules, 'shortcuts/settings'));
fs.writeFileSync(
  path.join(profile, 'global-shortcuts.json'),
  JSON.stringify({ ...defaultSettings(), enabled: false }),
);
const output = path.join(root, 'artifacts/optimization-build');
fs.mkdirSync(output, { recursive: true });
const music = 'https://music.youtube.com/';
const html =
  '<!doctype html><html><body><ytmusic-app style="display:block;width:600px;height:400px"><ytmusic-nav-bar style="display:block;height:60px">Fixture</ytmusic-nav-bar></ytmusic-app></body></html>';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
let desktop, starting, gates, marks, clock, requests, ready, mode;
const checks = [];
const stamp = () => Math.round((performance.now() - clock) * 1000) / 1000;
const originalChromeLoad = WindowChrome.prototype.load;
WindowChrome.prototype.load = async function () {
  marks.chromeEnteredMs = stamp();
  await gates.chrome.promise;
  await originalChromeLoad.call(this);
  marks.chromeFinishedMs = stamp();
};
const originalShortcutStart = GlobalShortcuts.prototype.start;
GlobalShortcuts.prototype.start = async function () {
  marks.shortcutsEnteredMs = stamp();
  await gates.shortcuts.promise;
  await originalShortcutStart.call(this);
  marks.shortcutsFinishedMs = stamp();
};
const until = async (predicate, label) => {
  const began = Date.now();
  while (!(await predicate())) {
    if (Date.now() - began > 10000) throw new Error('Timed out: ' + label);
    await delay(25);
  }
};
const start = (options = {}, offline = false) => {
  gates = { chrome: deferred(), shortcuts: deferred() };
  marks = {};
  requests = 0;
  ready = 0;
  mode = offline ? 'offline' : 'ready';
  fs.writeFileSync(
    path.join(profile, 'startup-settings.json'),
    JSON.stringify({
      version: 1,
      openAtLogin: false,
      startInTray: false,
      openPip: true,
      restorePipBounds: false,
      ...options,
    }),
  );
  desktop = new DesktopApp({
    chartLoader: () => Promise.reject(new Error('No chart traffic in tests')),
  });
  clock = performance.now();
  starting = desktop.start().then(() => {
    marks.startFinishedMs = stamp();
  });
  // Attach the failure handler now, including while tests are waiting at a gate.
  void starting.catch(() => {});
};
const release = () => {
  gates?.chrome.resolve();
  gates?.shortcuts.resolve();
};
const stop = async () => {
  desktop?.prepareToQuit();
  desktop?.win?.destroy();
  release();
  await starting;
  desktop = undefined;
  await delay(100);
};
const record = (failure) =>
  fs.writeFileSync(
    path.join(output, 'startup-performance.json'),
    JSON.stringify(
      {
        time: new Date().toISOString(),
        checks,
        failure,
        limitations: [
          'Controlled local fixture with held chrome/shortcut dependencies; timings are not real YouTube cold-start benchmarks',
        ],
      },
      null,
      2,
    ),
  );
const check = async (name, action) => {
  await action();
  checks.push({ name, status: 'passed', timings: { ...marks } });
  console.log('PASS', name, JSON.stringify(marks));
};
app.on('window-all-closed', () => {});
app.on('before-quit', () => desktop?.prepareToQuit());
app
  .whenReady()
  .then(async () => {
    await session.fromPartition('persist:youtube-music').protocol.handle('https', (request) => {
      if (request.url !== music) return new Response('', { status: 404 });
      requests++;
      marks.firstServiceRequestMs ??= stamp();
      return mode === 'offline'
        ? Response.error()
        : new Response(html, { headers: { 'content-type': 'text/html' } });
    });
    ipcMain.on('service:ready', (event) => {
      if (event.sender !== desktop?.serviceContents) return;
      ready++;
      marks.serviceReadyMs = stamp();
    });
    for (const hidden of [false, true])
      await check(
        `service starts with local dependencies pending; main visibility follows tray setting (${hidden})`,
        async () => {
          start({ startInTray: hidden });
          await until(
            () => marks.chromeEnteredMs !== undefined && marks.shortcutsEnteredMs !== undefined,
            'both dependencies pending',
          );
          await until(() => ready === 1, 'service ready before dependencies');
          assert.equal(requests, 1);
          assert.equal(desktop.win.isVisible(), false);
          assert.equal(desktop.pip.win, undefined);
          assert.equal(desktop.win.webContents.getURL(), '');
          // The real idle notification may wait for a hidden frame. Exercise it explicitly.
          ipcMain.emit('service:idle', {
            sender: desktop.serviceContents,
            senderFrame: desktop.serviceContents.mainFrame,
          });
          assert.equal(desktop.pip.win, undefined, 'optional PiP work waits for local readiness');
          gates.chrome.resolve();
          await until(() => marks.chromeFinishedMs !== undefined, 'chrome finished');
          assert.equal(desktop.win.isVisible(), false, 'shortcut initialization remains pending');
          assert.equal(desktop.pip.win, undefined);
          gates.shortcuts.resolve();
          await starting;
          assert.equal(desktop.win.isVisible(), !hidden);
          await until(() => desktop.pip.win?.isVisible(), 'automatic PiP after local readiness');
          assert.equal(requests, 1);
          await stop();
        },
      );
    await check(
      'quit while chrome and shortcuts are pending releases the service without reopening windows',
      async () => {
        start();
        await until(() => requests === 1, 'early navigation');
        const source = desktop.serviceContents;
        const chrome = desktop.chromeContents;
        await stop();
        assert.equal(source.isDestroyed(), true);
        assert.equal(chrome.isDestroyed(), true);
        await delay(1200);
      },
    );
    await check(
      'an early service error retains chrome and recovers through the existing retry button',
      async () => {
        start({ openPip: false }, true);
        await until(
          () =>
            desktop.serviceContents?.getURL().endsWith('/assets/error.html') &&
            !desktop.serviceContents.isLoading(),
          'early local error',
        );
        assert.equal(desktop.win.isVisible(), false);
        release();
        await starting;
        assert.equal(desktop.win.isVisible(), true);
        const chromeId = desktop.chromeContents.id;
        mode = 'ready';
        await desktop.serviceContents.executeJavaScript('document.getElementById("retry").click()');
        await until(() => ready === 1, 'error recovery');
        assert.equal(desktop.chromeContents.id, chromeId);
        assert.equal(requests, 2);
        await stop();
      },
    );
    record();
    app.exit(0);
  })
  .catch(async (error) => {
    console.error(error);
    record(String(error));
    try {
      await stop();
    } catch {}
    app.exit(1);
  });
