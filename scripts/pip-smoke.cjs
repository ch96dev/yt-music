const electron = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { app, session } = electron;
// Keep local fixture animation frames running when another app covers the test window.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.cache', 'pip-smoke-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
let desktop;
app.on('before-quit', () => desktop?.prepareToQuit());
app
  .whenReady()
  .then(async () => {
    // Install protocol before DesktopApp starts, so no service requests escape.
    await session
      .fromPartition('persist:youtube-music')
      .protocol.handle('https', () => new Response('', { status: 503 }));
    desktop = new (require('../dist/src/desktop-app').DesktopApp)({
      chartLoader: () => Promise.reject(new Error('No chart traffic in tests')),
    });
    await desktop.start();
    await session.fromPartition('persist:youtube-music').protocol.unhandle('https');
    const result = await require('./pip-scenarios.cjs')({
      electron,
      win: desktop.win,
      contents: desktop.serviceContents,
      runMenu: (label) => {
        const item = desktop.chrome.commands.find((item) => item.label === label);
        desktop.chrome.execute(item.id);
      },
      output: path.join(root, 'artifacts/pip-smoke'),
    });
    console.log(JSON.stringify(result));
    desktop.prepareToQuit();
    desktop.win.destroy();
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
