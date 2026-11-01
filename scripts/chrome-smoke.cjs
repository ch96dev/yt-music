// Local fixtures only: exercise the custom bars without opening a Google session.
const electron = require('electron');
const { app, session, Menu, ipcMain } = electron;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.cache/chrome-smoke-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const output = path.join(root, 'artifacts/chrome-smoke');
fs.mkdirSync(output, { recursive: true });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const checks = [];
app.on('window-all-closed', () => {});
let desktop;
const until = async (predicate, label) => {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > 10000) throw new Error('Timed out: ' + label);
    await delay(40);
  }
};
const check = async (name, action) => {
  await action();
  checks.push({ name, status: 'passed' });
  console.log('PASS', name);
};
app.on('before-quit', () => desktop?.prepareToQuit());
app
  .whenReady()
  .then(async () => {
    await session.fromPartition('persist:youtube-music').protocol.handle('https', (request) => {
      if (new URL(request.url).hostname !== 'music.youtube.com')
        return new Response('', { status: 404 });
      return new Response(require('./pip-fixture.cjs'), {
        headers: { 'content-type': 'text/html' },
      });
    });
    desktop = new (require('../dist/src/desktop-app').DesktopApp)();
    await desktop.start();
    const { win, chromeContents: chrome, serviceContents: service } = desktop;
    const chromeView = win.contentView.children.find((view) => view.webContents === chrome);
    const serviceView = win.contentView.children.find((view) => view.webContents === service);
    const local = (code) => chrome.executeJavaScript(code, true);
    const page = (code) => service.executeJavaScript(code, true);
    const click = (selector) =>
      local(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const keys = (contents, keyCode, modifiers = []) => {
      contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
      contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    };
    await until(
      () => service.getURL().startsWith('https://music.youtube.com/') && !service.isLoading(),
      'service fixture',
    );
    await until(
      () => local('document.querySelectorAll("#menubar button").length === 4'),
      'custom menu',
    );

    await check(
      'title and menu bars share the service dark color, with a draggable native caption area',
      async () => {
        assert.equal(Menu.getApplicationMenu(), null);
        assert.equal(win.isMenuBarVisible(), false);
        assert.notEqual(chrome.id, service.id);
        assert.ok(chrome.getURL().endsWith('/assets/chrome.html'));
        assert.equal(serviceView.getBounds().y, 62);
        assert.equal(chromeView.getBounds().height, 62);
        assert.deepEqual(
          await local(
            `['titlebar','menubar'].map(id => getComputedStyle(document.getElementById(id)).backgroundColor)`,
          ),
          ['rgb(3, 3, 3)', 'rgb(3, 3, 3)'],
        );
        assert.equal(
          await local(
            'getComputedStyle(document.getElementById("titlebar")).getPropertyValue("app-region")',
          ),
          'drag',
        );
        assert.equal(await page('typeof require'), 'undefined');
        assert.equal(await local('typeof require'), 'undefined');
      },
    );
    await check(
      'custom dropdown overlays the service without resizing or reloading it',
      async () => {
        const bounds = serviceView.getBounds();
        const sourceID = service.id;
        await click('#menu-app');
        await until(
          () => chromeView.getBounds().height === win.getContentSize()[1],
          'menu overlay bounds',
        );
        assert.deepEqual(serviceView.getBounds(), bounds);
        assert.equal(service.id, sourceID);
        assert.equal(await local('document.getElementById("menu-popup").hidden'), false);
        assert.ok(
          await local('document.getElementById("menu-popup").getBoundingClientRect().height > 100'),
        );
        await delay(150);
        fs.writeFileSync(path.join(output, 'menu.png'), (await chrome.capturePage()).toPNG());
        const capture = (
          await electron.desktopCapturer.getSources({
            types: ['window'],
            thumbnailSize: { width: 1200, height: 820 },
          })
        ).find((source) => source.id === win.getMediaSourceId());
        if (capture && !capture.thumbnail.isEmpty()) {
          fs.writeFileSync(path.join(output, 'window.png'), capture.thumbnail.toPNG());
        }
        await local(
          "document.getElementById('menu-scrim').dispatchEvent(new Event('pointerdown'))",
        );
        await until(() => chromeView.getBounds().height === 62, 'menu dismissed');
      },
    );
    await check(
      'Alt mnemonics, arrows and Escape navigate menus and return focus to the player',
      async () => {
        service.focus();
        keys(service, 'E', ['alt']);
        await until(
          () =>
            local('document.getElementById("menu-edit").getAttribute("aria-expanded") === "true"'),
          'Alt+E',
        );
        keys(chrome, 'End');
        await until(
          () => local('document.activeElement.dataset.command === "selectAll"'),
          'End menu navigation',
        );
        keys(chrome, 'Right');
        await until(
          () =>
            local('document.getElementById("menu-view").getAttribute("aria-expanded") === "true"'),
          'next menu',
        );
        keys(chrome, 'Escape');
        await until(
          () => chromeView.getBounds().height === 62 && service.isFocused(),
          'Escape focus restore',
        );
        keys(service, 'F10');
        await until(
          () => local('document.activeElement.dataset.menu === "app"'),
          'F10 menubar focus',
        );
        keys(chrome, 'Down');
        await until(
          () => local('document.activeElement.dataset.command === "home"'),
          'open focused menu',
        );
        keys(chrome, 'Escape');
        await until(
          () => chromeView.getBounds().height === 62 && service.isFocused(),
          'F10 focus restore',
        );
      },
    );
    await check(
      'editing actions target the service input, while zoom affects only the service',
      async () => {
        await page(
          `const input=document.createElement('input');input.id='edit-fixture';input.value='editable value';document.body.append(input);input.focus();input.setSelectionRange(4,4);true`,
        );
        await click('#menu-edit');
        await click('[data-command="selectAll"]');
        await until(
          () =>
            page(
              `(()=>{const input=document.getElementById('edit-fixture');return input.selectionStart===0 && input.selectionEnd===14})()`,
            ),
          'service select all',
        );
        await click('#menu-view');
        await click('[data-command="zoomIn"]');
        await until(() => service.getZoomLevel() === 1, 'service zoom');
        assert.equal(chrome.getZoomLevel(), 0);
        keys(service, '0', ['control']);
        await until(() => service.getZoomLevel() === 0, 'reset zoom shortcut');
      },
    );
    await check(
      'PiP keyboard shortcut and full-screen/window layout remain operational',
      async () => {
        keys(service, 'P', ['control', 'shift']);
        await until(
          () => electron.BrowserWindow.getAllWindows().length === 2 && desktop.pip.win?.isVisible(),
          'PiP shortcut',
        );
        desktop.pip.win.close();
        keys(service, 'F11');
        await until(() => win.isFullScreen() && serviceView.getBounds().y === 30, 'full screen');
        keys(service, 'F11');
        await until(
          () => !win.isFullScreen() && serviceView.getBounds().y === 62,
          'leave full screen',
        );
        win.setSize(1000, 720);
        await until(
          () => serviceView.getBounds().width === win.getContentSize()[0],
          'resized service',
        );
        assert.equal(chromeView.getBounds().height, 62);
      },
    );
    await check(
      'service pages cannot spoof local chrome commands or change overlay bounds',
      async () => {
        const zoom = service.getZoomLevel();
        ipcMain.emit(
          'chrome:command',
          { sender: service, senderFrame: service.mainFrame },
          'zoomIn',
        );
        ipcMain.emit('chrome:menu-open', { sender: service, senderFrame: service.mainFrame }, true);
        ipcMain.emit('chrome:command', { sender: chrome, senderFrame: null }, 'zoomIn');
        assert.equal(service.getZoomLevel(), zoom);
        assert.equal(chromeView.getBounds().height, 62);
        desktop.chrome.execute('__proto__');
        assert.equal(service.getZoomLevel(), zoom);
      },
    );
    await check(
      'chrome persists through error navigation and Home restores only the service',
      async () => {
        const id = chrome.id;
        await service.loadFile(path.join(root, 'assets/error.html'));
        assert.ok(chrome.getURL().endsWith('/assets/chrome.html'));
        await click('#menu-app');
        await click('[data-command="home"]');
        await until(
          () => service.getURL().startsWith('https://music.youtube.com/') && !service.isLoading(),
          'Home from error',
        );
        assert.equal(chrome.id, id);
      },
    );
    await check(
      'closing the owner releases both local and service renderers despite a page unload veto',
      async () => {
        await page('window.onbeforeunload=event=>{event.returnValue=false;return false};true');
        desktop.prepareToQuit();
        win.destroy();
        await until(() => chrome.isDestroyed() && service.isDestroyed(), 'renderer disposal');
      },
    );
    fs.writeFileSync(
      path.join(output, 'results.json'),
      JSON.stringify(
        {
          time: new Date().toISOString(),
          checks,
          limitations: [
            'Local fixture; no live Google authentication or audible playback assertion',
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
      JSON.stringify({ checks, failure: String(error) }, null, 2),
    );
    desktop?.prepareToQuit();
    app.exit(1);
  });
