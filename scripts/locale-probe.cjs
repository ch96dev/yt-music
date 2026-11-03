// Invoked by locale-smoke.cjs in an isolated, reduced Electron runtime.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const requested = process.argv.find((value) => value.startsWith('--lang=')).slice(7);
const profile = fs.mkdtempSync(path.join(root, '.cache/locale-profile-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    await win.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<!doctype html><meta charset="utf-8"><p>YT Music Player · 한국어 · English</p>',
        ),
    );
    assert.equal(
      await win.webContents.executeJavaScript('document.querySelector("p").textContent'),
      'YT Music Player · 한국어 · English',
    );
    assert.equal(await win.webContents.executeJavaScript('typeof require'), 'undefined');
    const result = { requested, actual: app.getLocale(), rendered: true, sandbox: true };
    fs.writeFileSync(
      path.join(root, 'artifacts/optimization-build', `locale-${requested}.json`),
      JSON.stringify(result, null, 2),
    );
    win.destroy();
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
