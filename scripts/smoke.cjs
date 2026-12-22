// Exercise the real controller with a separate test profile path. Never automate sign-in.
const { app, session } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DesktopApp } = require('../dist/src/desktop-app');
const { SESSION_PARTITION, isAllowedNavigation } = require('../dist/src/policy');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.cache', 'smoke-profile-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const output = path.join(root, 'artifacts', 'smoke');
fs.mkdirSync(output, { recursive: true });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(predicate, label, ms = 30000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > ms) throw new Error('Timed out: ' + label);
    await delay(100);
  }
}
let desktop;
const results = [];
const captureLimitations = [];
async function capture(name, contents) {
  try {
    await delay(500);
    fs.writeFileSync(path.join(output, name), (await contents.capturePage()).toPNG());
  } catch (error) {
    captureLimitations.push(`${name}: ${String(error)}`);
    console.log('SCREENSHOT_UNAVAILABLE', name, String(error));
  }
}
async function check(name, callback) {
  await callback();
  results.push({ name, status: 'passed' });
  console.log('PASS', name);
}
app.on('before-quit', () => desktop?.prepareToQuit());
app
  .whenReady()
  .then(async () => {
    const ses = session.fromPartition(SESSION_PARTITION);
    // Deterministic failure in this test session. Network emulation's offline flag
    // did not block requests in Electron 45.1.0 on this machine.
    let block = true;
    ses.webRequest.onBeforeRequest(
      { urls: ['https://music.youtube.com/*'] },
      (_details, callback) => callback({ cancel: block }),
    );
    desktop = new DesktopApp({
      chartLoader: () => Promise.reject(new Error('No chart traffic in tests')),
    });
    await desktop.start();
    const win = desktop.win,
      contents = desktop.serviceContents;
    const id = contents.id;
    await check('offline failure renders local retry page', async () => {
      await until(
        () => contents.getURL().endsWith('/assets/error.html') && !contents.isLoading(),
        'error document',
      );
      assert.match(
        await contents.executeJavaScript('document.body.innerText'),
        /연결할 수 없습니다/,
      );
      await capture('offline.png', contents);
    });
    await check('tray exists and close hides the same live renderer', async () => {
      assert.ok(desktop.tray && !desktop.tray.isDestroyed());
      win.close();
      await delay(300);
      assert.equal(win.isDestroyed(), false);
      assert.equal(win.isVisible(), false);
      assert.equal(contents.id, id);
      assert.equal(contents.getBackgroundThrottling(), false);
    });
    await check('restore retains renderer and returns a visible window', async () => {
      desktop.restore();
      await delay(300);
      assert.equal(win.isVisible(), true);
      assert.equal(contents.id, id);
    });
    await check('normal window bounds are saved', async () => {
      win.setBounds({ x: 70, y: 70, width: 1000, height: 720 });
      await delay(400);
      desktop.saveState();
      const saved = JSON.parse(fs.readFileSync(path.join(profile, 'window-state.json'), 'utf8'));
      assert.deepEqual(
        { x: saved.x, y: saved.y, width: saved.width, height: saved.height },
        win.getNormalBounds(),
      );
      assert.equal(saved.maximized, false);
    });
    await check('retry button IPC reconnects to an allowed service or sign-in page', async () => {
      block = false;
      await contents.executeJavaScript('document.getElementById("retry").click()');
      await until(
        () => isAllowedNavigation(contents.getURL()) && !contents.isLoadingMainFrame(),
        'service retry',
        45000,
      );
      // Do not export service screenshots: they can contain account/history data.
    });
    await check('app menu exposes hide, restore and explicit quit', async () => {
      const labels = desktop.chrome.commands.map((item) => item.label);
      for (const label of ['트레이로 숨기기', '설정', '앱 종료']) assert.ok(labels.includes(label));
    });
    const finished = new Promise((resolve) => win.once('closed', resolve));
    await contents.executeJavaScript(
      'window.onbeforeunload = (event) => { event.returnValue = false; return false; }; true',
    );
    desktop.prepareToQuit();
    win.close();
    await finished;
    results.push({
      name: 'explicit quit overrides renderer beforeunload and closes window',
      status: 'passed',
    });
    fs.writeFileSync(
      path.join(output, 'results.json'),
      JSON.stringify(
        {
          time: new Date().toISOString(),
          platform: process.platform,
          arch: process.arch,
          results,
          limitations: [
            'No user login or real audio assertion',
            'Synthetic request blocking applied only to isolated session; real adapter outage not tested',
            ...captureLimitations,
          ],
        },
        null,
        2,
      ),
    );
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    fs.writeFileSync(
      path.join(output, 'results.json'),
      JSON.stringify({ time: new Date().toISOString(), results, failure: String(error) }, null, 2),
    );
    app.exit(1);
  });
