// Uses real hidden Windows windows and the default Chromium occlusion policy.
// No user profile, startup registration, live service or OS key input is used.
const { app, session, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const modules = path.join(root, 'dist/src');
fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.cache/tray-startup-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const { DesktopApp } = require(path.join(modules, 'desktop-app'));
const { defaultSettings } = require(path.join(modules, 'shortcuts/settings'));
fs.writeFileSync(
  path.join(profile, 'global-shortcuts.json'),
  JSON.stringify({ ...defaultSettings(), enabled: false }),
);
const output = path.join(root, 'artifacts/tray-startup-fix');
fs.mkdirSync(output, { recursive: true });
const MUSIC = 'https://music.youtube.com/';
const readyHtml =
  '<!doctype html><html><body><ytmusic-app style="display:block;width:600px;height:400px"><ytmusic-nav-bar style="display:block;height:60px">Music fixture</ytmusic-nav-bar></ytmusic-app></body></html>';
const lazyHtml = `<!doctype html><html><body><script>
window.initializeFixture = () => { document.body.innerHTML = ${JSON.stringify(readyHtml.match(/<body>(.*)<\/body>/)[1])} };
</script></body></html>`;
const html = (body) => new Response(body, { headers: { 'content-type': 'text/html' } });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const timing = { navigationMs: 4000, readinessMs: 1500 };
let desktop,
  mode,
  attempts = 0,
  ready = 0;
const checks = [];
const until = async (predicate, label, timeout = 15000) => {
  const started = Date.now();
  while (!(await predicate())) {
    if (Date.now() - started > timeout) throw new Error('Timed out: ' + label);
    await delay(40);
  }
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
          'Local HTTPS fixture and disposable profile; real Google session and Windows logon not tested',
        ],
      },
      null,
      2,
    ),
  );
const check = async (name, action) => {
  await action();
  checks.push({ name, status: 'passed' });
  console.log('PASS', name);
};
const stop = async () => {
  desktop?.prepareToQuit();
  desktop?.win.destroy();
  desktop = undefined;
  await delay(100);
};
const chartCalls = [];
const start = async (nextMode, options = {}, startupTiming = timing) => {
  mode = nextMode;
  attempts = 0;
  ready = 0;
  fs.writeFileSync(
    path.join(profile, 'startup-settings.json'),
    JSON.stringify({
      version: 1,
      openAtLogin: false,
      startInTray: true,
      openPip: false,
      restorePipBounds: false,
      ...options,
    }),
  );
  desktop = new DesktopApp({
    chartLoader: async (genre) => {
      chartCalls.push({ genre, loading: desktop.serviceContents.isLoading() });
      throw new Error('No chart traffic in tests');
    },
    startupTiming: startupTiming || undefined,
  });
  await desktop.start();
};
const assertServiceHost = () => {
  assert.ok(desktop.serviceContents.getURL().startsWith(MUSIC));
  assert.equal(
    desktop.win.webContents.getURL(),
    '',
    'remote navigation must never replace the native window owner',
  );
  assert.ok(desktop.chromeContents.getURL().endsWith('/assets/chrome.html'));
};
app.on('window-all-closed', () => {});
app.on('before-quit', () => desktop?.prepareToQuit());
app
  .whenReady()
  .then(async () => {
    const ses = session.fromPartition('persist:youtube-music');
    ipcMain.on('service:ready', (event) => {
      if (event.sender === desktop?.serviceContents) ready++;
    });
    await ses.protocol.handle('https', async (request) => {
      const url = new URL(request.url);
      if (url.hostname === 'accounts.google.com')
        return html('<!doctype html><html><body>Login fixture</body></html>');
      if (request.url !== MUSIC) return new Response('', { status: 404 });
      const currentMode = mode,
        attempt = ++attempts;
      if (currentMode === 'slow') await delay(9000);
      if (currentMode === 'stalled-first' && attempt === 1) await delay(6000);
      if (currentMode === 'offline') return Response.error();
      if (currentMode === 'login')
        return Response.redirect('https://accounts.google.com/login-fixture');
      if (currentMode === 'blank' || (currentMode === 'blank-first' && attempt === 1))
        return html('<!doctype html><html><body></body></html>');
      return html(currentMode === 'lazy' ? lazyHtml : readyHtml);
    });
    await ses.cookies.set({ url: MUSIC, name: 'tray-startup-fixture', value: 'preserve-me' });
    await check(
      'hidden healthy nine-second navigation survives the old six-second cutoff, with automatic PiP',
      async () => {
        await start('slow', { openPip: true }, null);
        assert.ok(desktop.tray);
        await until(() => desktop.pip.win?.isVisible(), 'automatic PiP');
        await until(() => ready === 1, 'delayed service ready');
        assert.equal(attempts, 1);
        assert.equal(desktop.win.isVisible(), false);
        assertServiceHost();
        desktop.restore();
        assert.equal(desktop.win.isVisible(), true);
        await delay(1800);
        assert.equal(attempts, 1);
        await stop();
      },
    );
    await check('charts update after loading even while the window stays in the tray', async () => {
      chartCalls.length = 0;
      await start('ready');
      await until(() => ready === 1 && !desktop.serviceContents.isLoading(), 'hidden page loaded');
      assert.deepEqual(chartCalls, []);
      await until(() => chartCalls.length === 2, 'background charts');
      assert.ok(chartCalls.every((call) => !call.loading));
      assert.equal(desktop.win.isVisible(), false);
      await stop();
    });
    await check(
      'hidden loaded shell can wait for visible initialization without timeout or reload',
      async () => {
        await start('lazy');
        await until(
          () => desktop.serviceContents.getURL() === MUSIC && !desktop.serviceContents.isLoading(),
          'hidden document loaded',
        );
        await delay(4000);
        assert.equal(ready, 0);
        assert.equal(attempts, 1);
        assert.equal(desktop.win.isVisible(), false);
        assertServiceHost();
        desktop.restore();
        // Simulate delayed app initialization after native restoration.
        // The user's foreground app can still occlude this test window.
        await desktop.serviceContents.executeJavaScript('window.initializeFixture();true');
        await until(() => ready === 1, 'visible shell initialized');
        await delay(1800);
        assert.equal(attempts, 1);
        await stop();
      },
    );
    await check(
      'blank visible startup retries once in the service view and preserves session cookies',
      async () => {
        await start('blank-first', { startInTray: false });
        await until(() => ready === 1, 'blank response recovery');
        assert.equal(attempts, 2);
        assertServiceHost();
        assert.ok(
          (await ses.cookies.get({ name: 'tray-startup-fixture' })).some(
            (c) => c.value === 'preserve-me',
          ),
        );
        await delay(1800);
        assert.equal(attempts, 2);
        await stop();
      },
    );
    await check(
      'uncommitted navigation retries in the service view instead of the native window owner',
      async () => {
        await start('stalled-first', {}, { navigationMs: 1500, readinessMs: 1500 });
        await until(() => ready === 1, 'stalled navigation recovery');
        assert.equal(attempts, 2);
        assert.equal(desktop.win.isVisible(), false);
        assertServiceHost();
        await stop();
      },
    );
    await check(
      'persistent visible blank response fails once; explicit retry recovers without replacing chrome',
      async () => {
        await start('blank', { startInTray: false });
        const chromeId = desktop.chromeContents.id;
        await until(
          () =>
            desktop.serviceContents.getURL().endsWith('/assets/error.html') &&
            !desktop.serviceContents.isLoading(),
          'bounded failure',
        );
        assert.equal(attempts, 2);
        await delay(1800);
        assert.equal(attempts, 2);
        mode = 'ready';
        await desktop.serviceContents.executeJavaScript('document.getElementById("retry").click()');
        await until(() => ready === 1, 'explicit retry');
        assert.equal(attempts, 3);
        assert.equal(desktop.chromeContents.id, chromeId);
        assertServiceHost();
        await stop();
      },
    );
    await check('real navigation failure still shows the local error while hidden', async () => {
      await start('offline');
      await until(
        () => desktop.serviceContents.getURL().endsWith('/assets/error.html'),
        'offline error',
      );
      assert.equal(desktop.win.isVisible(), false);
      await stop();
    });
    await check('login navigation and quit cancel pending recovery deadlines', async () => {
      await start('login', {}, { navigationMs: 1000, readinessMs: 1000 });
      await until(
        () => desktop.serviceContents.getURL().startsWith('https://accounts.google.com/'),
        'login redirect',
      );
      await delay(2500);
      assert.equal(attempts, 1);
      assert.ok(desktop.serviceContents.getURL().startsWith('https://accounts.google.com/'));
      await stop();
      await start('stalled-first', {}, { navigationMs: 1000, readinessMs: 1000 });
      await until(() => attempts === 1, 'pending initial load');
      await stop();
      await delay(2500);
      assert.equal(attempts, 1);
    });
    record();
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    record(String(error));
    desktop?.prepareToQuit();
    app.exit(1);
  });
