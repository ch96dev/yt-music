// A local HTTPS fixture reproduces a blank successful response at startup.
const { app, session, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.cache', 'startup-smoke-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const { DesktopApp } = require('../dist/src/desktop-app');
const output = path.join(root, 'artifacts/startup-smoke');
fs.mkdirSync(output, { recursive: true });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let desktop;
app.on('before-quit', () => desktop?.prepareToQuit());
app
  .whenReady()
  .then(async () => {
    const ses = session.fromPartition('persist:youtube-music');
    let attempts = 0,
      ready = 0;
    await ses.protocol.handle('https', (request) => {
      if (new URL(request.url).hostname !== 'music.youtube.com')
        return new Response('', { status: 404 });
      attempts++;
      const html =
        attempts === 1
          ? '<html><body style="background:black"></body></html>'
          : '<html><body><ytmusic-app style="display:block;width:600px;height:400px"><ytmusic-nav-bar style="display:block;height:60px">Fixture music UI</ytmusic-nav-bar></ytmusic-app></body></html>';
      return new Response(html, { headers: { 'content-type': 'text/html' } });
    });
    await ses.cookies.set({
      url: 'https://music.youtube.com',
      name: 'startup-fixture',
      value: 'preserve-me',
    });
    ipcMain.on('service:ready', () => ready++);
    desktop = new DesktopApp({
      chartLoader: () => Promise.reject(new Error('No chart traffic in tests')),
      startupTiming: { navigationMs: 10000, readinessMs: 1500 },
    });
    await desktop.start();
    const started = Date.now();
    while (ready === 0 && Date.now() - started < 20000) await delay(100);
    assert.equal(ready, 1, 'UI readiness was not reported after recovery');
    assert.equal(attempts, 2, 'Expected exactly one automatic recovery navigation');
    const recoveryElapsedMs = Date.now() - started;
    assert.ok(
      (await ses.cookies.get({ name: 'startup-fixture' })).some(
        (cookie) => cookie.value === 'preserve-me',
      ),
    );
    await delay(4000);
    assert.equal(attempts, 2, 'Ready player was unexpectedly refreshed again');
    const result = {
      time: new Date().toISOString(),
      blankFirstResponse: true,
      automaticRetryCount: attempts - 1,
      recoveryElapsedMs,
      uiReady: true,
      cookiePreserved: true,
      noFurtherReloadAfterReady: true,
      limitations: ['Synthetic local response, not user Google session or actual audio'],
    };
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
    desktop.prepareToQuit();
    desktop.win.destroy();
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    fs.writeFileSync(
      path.join(output, 'results.json'),
      JSON.stringify({ failure: String(error) }, null, 2),
    );
    app.exit(1);
  });
