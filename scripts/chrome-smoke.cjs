// Isolated local media: title actions, native modal ownership and settings IPC.
const electron = require('electron');
const { app, session, Menu, ipcMain, BrowserWindow, shell } = electron;
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.cache/chrome-smoke-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const { defaultSettings } = require('../dist/src/shortcuts/settings');
fs.writeFileSync(
  path.join(profile, 'global-shortcuts.json'),
  JSON.stringify({ ...defaultSettings(), enabled: false }),
);
const output = path.join(root, 'artifacts/chrome-smoke');
fs.mkdirSync(output, { recursive: true });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const checks = [];
let desktop;
const chartCalls = [];
let chartsOffline = false;
let googleConnected = false;
let apiCalls = 0;
let playlists = 0;
app.on('window-all-closed', () => {});
app.on('before-quit', () => desktop?.prepareToQuit());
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
const record = (failure) =>
  fs.writeFileSync(
    path.join(output, 'results.json'),
    JSON.stringify(
      {
        time: new Date().toISOString(),
        checks,
        failure,
        limitations: ['Local fixture; no live account or audible output assertion'],
      },
      null,
      2,
    ),
  );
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
    desktop = new (require('../dist/src/desktop-app').DesktopApp)({
      google: {
        hasClient: async () => true,
        isConnected: async () => googleConnected,
        connect: async () => {
          googleConnected = true;
        },
        request: async (method, resource, query) => {
          apiCalls++;
          if (resource === 'search')
            return { status: 200, body: { items: [{ id: { videoId: query.q }, snippet: {} }] } };
          if (resource === 'playlists') return { status: 200, body: { id: `PL-${++playlists}` } };
          return { status: 200, body: { id: `item-${apiCalls}`, items: [] } };
        },
      },
      chartLoader: async (genre) => {
        chartCalls.push({ genre, loading: desktop.serviceContents.isLoading() });
        await delay(300);
        if (chartsOffline) throw new Error('offline');
        return {
          resultData: {
            items: Array.from({ length: 100 }, (_, i) => ({
              rank: String(i + 1),
              indexTitle: `곡 ${genre}-${i + 1}(부제)`,
              indexSong: '가수(Feat.손님)',
            })),
          },
        };
      },
    });
    await desktop.start();
    assert.deepEqual(chartCalls, [], 'charts must not run during startup');
    const { win, chromeContents: chrome, serviceContents: service } = desktop;
    chrome.setBackgroundThrottling(false);
    const serviceView = win.contentView.children.find((view) => view.webContents === service);
    const chromeView = win.contentView.children.find((view) => view.webContents === chrome);
    const local = (code) => chrome.executeJavaScript(code, true);
    const page = (code) => service.executeJavaScript(code, true);
    const click = (selector) =>
      local(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const keys = (contents, keyCode, modifiers = []) => {
      contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
      contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    };
    const openSettings = async () => {
      await click('[data-command="settings"]');
      const modal = desktop.settings.win;
      await until(() => modal.isVisible() && !modal.webContents.isLoading(), 'settings visible');
      modal.webContents.setBackgroundThrottling(false);
      await until(
        () => modal.webContents.executeJavaScript('!document.getElementById("save").disabled'),
        'settings loaded',
      );
      return modal;
    };
    const ui = (code) => desktop.settings.win.webContents.executeJavaScript(code, true);
    const settingClick = (selector) =>
      ui(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await until(() => desktop.playback.state.available, 'local media');

    await check(
      'four ordered title actions replace the menu row and fit beside native caption buttons',
      async () => {
        assert.equal(Menu.getApplicationMenu(), null);
        assert.equal(win.isMenuBarVisible(), false);
        assert.equal(await local('document.getElementById("menubar")'), null);
        assert.deepEqual(
          await local(
            'Array.from(document.querySelectorAll("#title-actions button"), b=>b.dataset.command)',
          ),
          ['home', 'reload', 'settings', 'pip'],
        );
        assert.equal(serviceView.getBounds().y, 76);
        assert.equal(chromeView.getBounds().height, 76);
        assert.equal(
          await local(
            'getComputedStyle(document.getElementById("titlebar")).getPropertyValue("app-region")',
          ),
          'drag',
        );
        assert.equal(
          await local(
            'getComputedStyle(document.querySelector("#title-actions button")).getPropertyValue("app-region")',
          ),
          'no-drag',
        );
        for (const width of [640, 1000, 1200]) {
          win.setSize(width, 800);
          await until(
            () => chromeView.getBounds().width === win.getContentSize()[0],
            'resized title view',
          );
          const bounds = await local(
            'Array.from(document.querySelectorAll("#title-actions button"),b=>{const r=b.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}})',
          );
          assert.ok(
            bounds.every(
              (b) =>
                b.left > 0 &&
                b.right <= win.getContentSize()[0] - 148 &&
                b.top >= 0 &&
                b.bottom <= 32,
            ),
          );
        }
        await local(
          'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))',
        );
        fs.writeFileSync(path.join(output, 'titlebar.png'), (await chrome.capturePage()).toPNG());
      },
    );
    await check(
      'Home and refresh operate on the service and preserve the title renderer',
      async () => {
        const id = chrome.id;
        await service.loadFile(path.join(root, 'assets/error.html'));
        await click('[data-command="home"]');
        await until(() => desktop.playback.state.available, 'home recovery');
        await page('window.refreshMarker=true;true');
        await click('[data-command="reload"]');
        await until(
          async () => !service.isLoading() && !(await page('window.refreshMarker')),
          'refresh',
        );
        assert.equal(chrome.id, id);
        assert.equal(await local('typeof require'), 'undefined');
        assert.equal(await page('typeof require'), 'undefined');
      },
    );
    await check(
      'shortcuts and search use in-page navigation, falling back to a page load',
      async () => {
        await page(
          "window.kept=true;document.querySelector('ytmusic-app').addEventListener('yt-navigate',e=>{const q=e.detail.endpoint.searchEndpoint?.query;const b=e.detail.endpoint.browseEndpoint?.browseId;if(q)history.pushState({},'','/search?q='+encodeURIComponent(q));if(b?.startsWith('VLPL'))history.pushState({},'','/playlist?list='+b.slice(2))});true",
        );
        await click('[data-shortcut="korea"]');
        await until(
          () => local("document.querySelector('[aria-current]')?.dataset.shortcut==='korea'"),
          'active shortcut',
        );
        assert.equal(await page('window.kept'), true);
        service.focus();
        keys(service, 'F', ['control']);
        await until(() => local("document.activeElement.id==='search'"), 'search focus');
        await chrome.insertText('아이유 & 밤편지');
        keys(chrome, 'A', ['control']);
        await until(
          () =>
            local(
              "(()=>{const s=document.getElementById('search');return s.selectionEnd-s.selectionStart===s.value.length})()",
            ),
          'select all stays in the search box',
        );
        keys(chrome, 'Enter');
        await until(
          () => new URL(service.getURL()).searchParams.get('q') === '아이유 & 밤편지',
          'search page',
        );
        assert.equal(await page('window.kept'), true);
        for (const width of [640, 1200]) {
          win.setSize(width, 800);
          await until(() => local(`innerWidth===${win.getContentSize()[0]}`), 'bar width');
          assert.equal(
            await local(
              "[...document.querySelectorAll('#shortcuts-bar>*')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})",
            ),
            true,
          );
          await local(
            'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))',
          );
          fs.writeFileSync(
            path.join(output, `shortcuts-${width}.png`),
            (await chrome.capturePage()).toPNG(),
          );
        }
        // The fixture ignores playlist endpoints and vetoes unloading, like a playing site.
        await page('window.onbeforeunload=event=>{event.returnValue=false;return false};true');
        await click('[data-shortcut="mix"]');
        await until(
          () => new URL(service.getURL()).pathname === '/playlist' && !service.isLoading(),
          'fallback load',
        );
        assert.equal(await page('window.kept'), undefined);
        await until(() => desktop.playback.state.available, 'media after fallback');
      },
    );
    await check(
      'charts wait for the loaded page and open without touching the player',
      async () => {
        await until(() => chartCalls.length === 2, 'background charts');
        assert.deepEqual(chartCalls.map((call) => call.genre).sort(), ['1', '10']);
        assert.ok(chartCalls.every((call) => !call.loading));
        await until(() => desktop.charts.view('kayo').songs.length === 100, 'charts stored');
        // The list renderer exists only after the first click.
        assert.equal(win.contentView.children.length, 2);
        await page(
          "window.chartKept=true;document.querySelector('ytmusic-app').addEventListener('yt-navigate',e=>{const q=e.detail.endpoint.searchEndpoint?.query;if(q)history.pushState({},'','/search?q='+encodeURIComponent(q))});document.getElementById('media').loop=true;document.getElementById('media').play();true",
        );
        await until(() => page("!document.getElementById('media').paused"), 'music playing');
        const before = service.getURL();
        await click('[data-shortcut="hiphop"]');
        const view = win.contentView.children[2];
        const chart = (code) => view.webContents.executeJavaScript(code, true);
        await until(
          async () =>
            !view.webContents.isLoading() &&
            (await chart("document.querySelectorAll('#songs li').length")) === 100,
          'chart list',
        );
        assert.equal(chartCalls.length, 2);
        assert.equal(service.getURL(), before);
        assert.deepEqual(view.getBounds(), serviceView.getBounds());
        assert.equal(
          await local("document.querySelector('[aria-current]').dataset.shortcut"),
          'hiphop',
        );
        await chart('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
        fs.writeFileSync(
          path.join(output, 'charts.png'),
          (await view.webContents.capturePage()).toPNG(),
        );
        await click('[data-shortcut="kayo"]');
        await until(
          () => chart("document.querySelector('.song').textContent.startsWith('곡 1-1(')"),
          'other chart',
        );
        ipcMain.emit('charts:play', { sender: service, senderFrame: service.mainFrame }, 0);
        assert.equal(view.getVisible(), true);
        await chart("document.querySelectorAll('#songs button')[1].click()");
        await until(
          () => new URL(service.getURL()).searchParams.get('q') === '곡 1-2 가수',
          'song search',
        );
        assert.equal(view.getVisible(), false);
        assert.equal(await page('window.chartKept'), true);
        assert.equal(await page("document.getElementById('media').paused"), false);
        await click('[data-shortcut="kayo"]');
        view.webContents.focus();
        keys(view.webContents, 'Escape');
        await until(() => !view.getVisible() && service.isFocused(), 'Escape closes the chart');
      },
    );
    await check('connecting makes playlists that the bar buttons then open directly', async () => {
      assert.equal(apiCalls, 0);
      await click('[data-shortcut="hiphop"]');
      const view = win.contentView.children[2];
      const chart = (code) => view.webContents.executeJavaScript(code, true);
      await until(() => chart("!document.getElementById('connect').hidden"), 'connect button');
      assert.equal(await chart("document.getElementById('playlist').hidden"), true);
      await chart('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
      fs.writeFileSync(
        path.join(output, 'charts-connect.png'),
        (await view.webContents.capturePage()).toPNG(),
      );
      await chart("document.getElementById('connect').click()");
      await until(() => desktop.playlists.view('kayo').status === 'ready', 'playlists synced');
      assert.equal(playlists, 2);
      assert.equal(desktop.playlists.view('hiphop').songs, 100);
      await page(
        "document.querySelector('ytmusic-app').addEventListener('yt-navigate',e=>{const b=e.detail.endpoint.browseEndpoint?.browseId;if(b)history.pushState({},'','/playlist?list='+b.slice(2))});true",
      );
      await click('[data-shortcut="kayo"]');
      await until(
        () => new URL(service.getURL()).searchParams.get('list') === 'PL-2',
        'own playlist opened',
      );
      assert.equal(view.getVisible(), false);
      assert.equal(await page('window.chartKept'), true);
    });
    await check(
      'F10 and arrow keys reach each title action and Escape returns player focus',
      async () => {
        service.focus();
        keys(service, 'F10');
        await until(
          () => local('document.activeElement.dataset.command === "home"'),
          'toolbar focus',
        );
        keys(chrome, 'Right');
        await until(
          () => local('document.activeElement.dataset.command === "reload"'),
          'next toolbar action',
        );
        keys(chrome, 'End');
        await until(
          () => local('document.activeElement.dataset.command === "pip"'),
          'last toolbar action',
        );
        keys(chrome, 'Escape');
        await until(() => service.isFocused(), 'player focus restored');
      },
    );
    await check(
      'settings is one parent-owned modal with startup, shortcut and help categories and reachable close controls',
      async () => {
        const bounds = serviceView.getBounds();
        const modal = await openSettings();
        assert.equal(modal.getParentWindow(), win);
        assert.equal(modal.isModal(), true);
        assert.equal(win.isEnabled(), false);
        assert.deepEqual(serviceView.getBounds(), bounds);
        await click('[data-command="settings"]');
        assert.equal(desktop.settings.win, modal);
        assert.deepEqual(
          await ui('Array.from(document.querySelectorAll("[data-tab]"),b=>b.dataset.tab)'),
          ['startup', 'shortcuts', 'help'],
        );
        assert.equal(await ui('document.getElementById("panel-startup").hidden'), false);
        assert.equal(
          await ui('document.getElementById("tab-startup").getAttribute("aria-selected")'),
          'true',
        );
        assert.equal(
          await ui(
            'document.querySelectorAll("#tab-general,#tab-display,#panel-general,#panel-display").length',
          ),
          0,
        );
        assert.equal(
          await ui(
            'document.querySelectorAll("[data-setting-command]:not([data-setting-command=browser])").length',
          ),
          0,
        );
        for (const tab of ['startup', 'shortcuts', 'help']) {
          await settingClick(`[data-tab="${tab}"]`);
          assert.equal(await ui(`document.getElementById('panel-${tab}').hidden`), false);
          assert.equal(
            await ui(
              '(()=>{const r=document.getElementById("close").getBoundingClientRect();return r.height>0 && r.bottom<=innerHeight})()',
            ),
            true,
          );
          await ui(
            'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))',
          );
          fs.writeFileSync(
            path.join(output, `settings-${tab}.png`),
            (await modal.webContents.capturePage()).toPNG(),
          );
        }
      },
    );
    await check('small modals retain their footer and scroll to every shortcut field', async () => {
      const modal = desktop.settings.win;
      modal.setSize(660, 520);
      await until(() => ui('innerWidth===660 && innerHeight===520'), 'small modal viewport');
      for (const tab of ['startup', 'shortcuts', 'help']) {
        await settingClick(`[data-tab="${tab}"]`);
        assert.equal(
          await ui(
            '(()=>{const r=document.getElementById("close").getBoundingClientRect();return r.right<=innerWidth && r.bottom<=innerHeight && r.height>0})()',
          ),
          true,
        );
      }
      await settingClick('[data-tab="shortcuts"]');
      await ui('document.getElementById("binding-volumeDown").focus()');
      assert.equal(
        await ui(
          '(()=>{const r=document.getElementById("binding-volumeDown").getBoundingClientRect();const b=document.getElementById("bindings").getBoundingClientRect();return r.top>=b.top && r.bottom<=b.bottom})()',
        ),
        true,
      );
      await settingClick('[data-tab="help"]');
      await until(() => !electron.globalShortcut.isSuspended(), 'category switch resumes capture');
      modal.setSize(820, 740);
    });
    await check(
      'existing zoom shortcuts work in the player and in the simplified modal',
      async () => {
        await settingClick('#modal-close');
        await until(() => !desktop.settings.win, 'close before player shortcuts');
        service.focus();
        keys(service, '=', ['control']);
        await until(() => service.getZoomLevel() === 1, 'player zoom in');
        keys(service, '-', ['control']);
        await until(() => service.getZoomLevel() === 0, 'player zoom out');
        keys(service, '=', ['control']);
        await until(() => service.getZoomLevel() === 1, 'player zoom in again');
        keys(service, '0', ['control']);
        await until(() => service.getZoomLevel() === 0, 'player zoom reset');
        const modal = await openSettings();
        await settingClick('[data-tab="help"]');
        keys(modal.webContents, '=', ['control']);
        await until(() => service.getZoomLevel() === 1, 'modal zoom in');
        assert.equal(chrome.getZoomLevel(), 0);
        assert.equal(modal.webContents.getZoomLevel(), 0);
        keys(modal.webContents, '-', ['control']);
        await until(() => service.getZoomLevel() === 0, 'modal zoom out');
        keys(modal.webContents, '=', ['control']);
        await until(() => service.getZoomLevel() === 1, 'modal zoom in again');
        keys(modal.webContents, '0', ['control']);
        await until(() => service.getZoomLevel() === 0, 'modal zoom reset');
      },
    );
    await check(
      'shortcut drafts survive category changes but closing discards unsaved changes',
      async () => {
        await settingClick('[data-tab="shortcuts"]');
        await settingClick('#enabled');
        assert.equal(await ui('document.getElementById("enabled").checked'), true);
        await settingClick('[data-tab="help"]');
        await settingClick('[data-tab="shortcuts"]');
        assert.equal(await ui('document.getElementById("enabled").checked'), true);
        keys(desktop.settings.win.webContents, 'Escape');
        await until(() => !desktop.settings.win, 'Escape modal close');
        assert.equal(win.isEnabled(), true);
        assert.equal(desktop.shortcuts.snapshot().settings.enabled, false);
        service.focus();
        keys(service, ',', ['control']);
        await until(() => desktop.settings.win?.isVisible(), 'Ctrl comma settings');
        await until(
          () => ui('!document.getElementById("save").disabled'),
          'reopened settings ready',
        );
        await settingClick('[data-tab="shortcuts"]');
        assert.equal(await ui('document.getElementById("enabled").checked'), false);
      },
    );
    await check(
      'help exposes the app version and browser action without embedding remote content',
      async () => {
        await settingClick('[data-tab="help"]');
        assert.ok(
          (await ui('document.getElementById("version").textContent')).includes(app.getVersion()),
        );
        let opened;
        const original = shell.openExternal;
        try {
          shell.openExternal = async (url) => {
            opened = url;
          };
          await settingClick('[data-setting-command="browser"]');
          await until(() => opened === 'https://music.youtube.com/', 'external browser URL');
        } finally {
          shell.openExternal = original;
        }
        await settingClick('#modal-close');
        await until(() => !desktop.settings.win, 'header close');
      },
    );
    await check('standard editing shortcuts still target player inputs', async () => {
      await page(
        "(()=>{const input=document.createElement('input');input.id='edit-fixture';input.value='editable value';document.body.append(input);input.focus();input.setSelectionRange(4,4);return true})()",
      );
      keys(service, 'A', ['control']);
      await until(
        () =>
          page(
            "(()=>{const input=document.getElementById('edit-fixture');return input.selectionStart===0 && input.selectionEnd===14})()",
          ),
        'select all',
      );
    });
    await check('PiP title button and fullscreen remain available without a menu row', async () => {
      await click('[data-command="pip"]');
      await until(() => desktop.pip.win?.isVisible(), 'PiP button');
      desktop.pip.win.close();
      await openSettings();
      keys(desktop.settings.win.webContents, 'F11');
      await until(() => !desktop.settings.win && win.isFullScreen(), 'modal fullscreen action');
      assert.equal(serviceView.getBounds().y, 76);
      assert.equal(chromeView.getBounds().height, 76);
      assert.equal(
        await local('getComputedStyle(document.getElementById("titlebar")).display'),
        'flex',
      );
      keys(service, 'F11');
      await until(() => !win.isFullScreen(), 'exit fullscreen');
    });
    await check('untrusted service frames cannot execute chrome or settings commands', async () => {
      const zoom = service.getZoomLevel();
      ipcMain.emit(
        'chrome:command',
        { sender: service, senderFrame: service.mainFrame },
        'settings',
      );
      ipcMain.emit('chrome:command', { sender: chrome, senderFrame: null }, 'settings');
      ipcMain.emit('chrome:command', { sender: chrome, senderFrame: chrome.mainFrame }, 'zoomIn');
      assert.equal(desktop.settings.win, undefined);
      assert.equal(service.getZoomLevel(), zoom);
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
              'document.getElementById("settings-message").textContent.includes("불러오지 못했습니다")',
            ),
          'rogue rejected',
        );
        keys(rogue.webContents, '=', ['control']);
        await delay(100);
        assert.equal(service.getZoomLevel(), zoom);
        assert.equal(chromeView.getBounds().height, 76);
      } finally {
        rogue.destroy();
      }
      desktop.chrome.execute('__proto__');
    });
    await check(
      'the existing hide shortcut closes the modal and permits tray restoration',
      async () => {
        await openSettings();
        keys(desktop.settings.win.webContents, 'H', ['control', 'shift']);
        await until(() => !desktop.settings.win && !win.isVisible(), 'hide from modal');
        desktop.restore();
        await until(() => win.isVisible() && win.isEnabled(), 'restore');
      },
    );
    await check(
      'the existing quit shortcut releases every renderer despite a service unload veto',
      async () => {
        const modal = await openSettings();
        const contents = modal.webContents;
        await page('window.onbeforeunload=event=>{event.returnValue=false;return false};true');
        // Keep the test process alive long enough to record the real quit action cleanup.
        const onQuit = (event) => event.preventDefault();
        app.on('will-quit', onQuit);
        keys(modal.webContents, 'Q', ['control']);
        await until(
          () =>
            win.isDestroyed() &&
            chrome.isDestroyed() &&
            service.isDestroyed() &&
            contents.isDestroyed(),
          'quit disposal',
        );
        app.removeListener('will-quit', onQuit);
      },
    );
    record();
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    record(String(error));
    desktop?.prepareToQuit();
    app.exit(1);
  });
