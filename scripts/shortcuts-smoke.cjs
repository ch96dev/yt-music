// Windows global key injection is restricted to a foreground fixture window.
const electron = require('electron');
const { app, BrowserWindow, session, globalShortcut, ipcMain } = electron;
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.cache/shortcuts-smoke-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const output = path.join(root, 'artifacts/shortcuts-smoke');
fs.mkdirSync(output, { recursive: true });
const file = path.join(profile, 'global-shortcuts.json');
const { defaultSettings } = require('../dist/src/shortcuts/settings');
fs.writeFileSync(file, JSON.stringify({ ...defaultSettings(), enabled: false }));
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (predicate, label) => {
  const started = Date.now();
  while (!(await predicate())) {
    if (Date.now() - started > 10000) throw new Error('Timed out: ' + label);
    await delay(40);
  }
};
const checks = [];
let desktop;
let target;
let nativeInputReason = '';
const write = (failure) =>
  fs.writeFileSync(
    path.join(output, 'results.json'),
    JSON.stringify(
      {
        time: new Date().toISOString(),
        checks,
        failure,
        nativeInputReason,
        limitations: [
          'Windows local fixture; OS hotkey injection is reported separately from registration and controller checks; no live Google login or audible output assertion',
        ],
      },
      null,
      2,
    ),
  );
const check = async (name, action) => {
  await action();
  checks.push({ name, status: 'passed' });
  write();
  console.log('PASS', name);
};
app.on('before-quit', () => desktop?.prepareToQuit());
app.on('window-all-closed', () => {});
app
  .whenReady()
  .then(async () => {
    assert.equal(process.platform, 'win32');
    await session.fromPartition('persist:youtube-music').protocol.handle('https', (request) => {
      if (new URL(request.url).hostname !== 'music.youtube.com')
        return new Response('', { status: 404 });
      return new Response(require('./pip-fixture.cjs'), {
        headers: { 'content-type': 'text/html' },
      });
    });
    desktop = new (require('../dist/src/desktop-app').DesktopApp)({
      chartLoader: () => Promise.reject(new Error('No chart traffic in tests')),
    });
    await desktop.start();
    const service = desktop.serviceContents;
    const page = (code) => service.executeJavaScript(code, true);
    await until(() => desktop.playback.state.available, 'available media');
    desktop.chrome.execute('settings');
    const settings = desktop.settings.win;
    // Keep the fixture paintable when another window occludes it during capture.
    settings.webContents.setBackgroundThrottling(false);
    const ui = (code) => settings.webContents.executeJavaScript(code, true);
    const click = (selector) => ui(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await until(() => settings.isVisible() && !settings.webContents.isLoading(), 'settings window');
    await until(() => ui('!document.getElementById("save").disabled'), 'settings ready');
    await click('[data-tab="shortcuts"]');
    const capture = async (action, number) => {
      settings.show();
      settings.focus();
      await until(() => settings.isFocused(), 'settings capture foreground');
      await ui(
        `(()=>{const input=document.getElementById('binding-${action}');input.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));input.focus();return true;})()`,
      );
      await until(() => globalShortcut.isSuspended(), 'suspended during key capture');
      await ui(
        `document.getElementById('binding-${action}').dispatchEvent(new KeyboardEvent('keydown', { key:'F${number}',code:'F${number}',ctrlKey:true,altKey:true,shiftKey:true,bubbles:true,cancelable:true }))`,
      );
      await until(() => !globalShortcut.isSuspended(), 'capture resumed');
    };
    const save = async () => {
      await click('#save');
      await until(() => ui('!document.getElementById("save").disabled'), 'save completed');
    };
    const key = (number) => `Control+Alt+Shift+F${number}`;

    await check(
      'settings capture custom keys and save five active bindings without restarting',
      async () => {
        await click('#enabled');
        for (const [action, number] of [
          ['toggle', 17],
          ['previous', 18],
          ['next', 19],
          ['volumeUp', 20],
          ['volumeDown', 21],
        ])
          await capture(action, number);
        await save();
        assert.equal(desktop.shortcuts.snapshot().settings.bindings.toggle, key(17));
        for (const number of [17, 18, 19, 20, 21])
          assert.equal(globalShortcut.isRegistered(key(number)), true);
        assert.equal(JSON.parse(fs.readFileSync(file)).enabled, true);
        const footerVisible = await ui(
          '(()=>{const r=document.getElementById("save").getBoundingClientRect();return r.height>0 && r.top>0 && r.bottom<=innerHeight})()',
        );
        assert.equal(footerVisible, true);
        await delay(250);
        fs.writeFileSync(
          path.join(output, 'settings.png'),
          (await settings.webContents.capturePage()).toPNG(),
        );
      },
    );
    await check(
      'duplicate keys are rejected, preserving saved settings and active keys',
      async () => {
        const saved = fs.readFileSync(file, 'utf8');
        await capture('next', 17);
        await save();
        assert.ok(
          await ui('document.getElementById("status-next").textContent.includes("같은 키")'),
        );
        assert.equal(fs.readFileSync(file, 'utf8'), saved);
        assert.equal(globalShortcut.isRegistered(key(19)), true);
        await capture('next', 19);
      },
    );
    await check(
      'OS registration conflicts roll back staged bindings and display an actionable error',
      async () => {
        const saved = fs.readFileSync(file, 'utf8');
        assert.equal(
          globalShortcut.register(key(22), () => {}),
          true,
        );
        await capture('toggle', 23);
        await capture('previous', 22);
        await save();
        assert.ok(
          await ui(
            'document.getElementById("status-previous").textContent.includes("등록할 수 없는")',
          ),
        );
        assert.equal(globalShortcut.isRegistered(key(23)), false);
        assert.equal(globalShortcut.isRegistered(key(17)), true);
        assert.equal(fs.readFileSync(file, 'utf8'), saved);
        globalShortcut.unregister(key(22));
        await capture('toggle', 17);
        await capture('previous', 18);
        await save();
      },
    );
    target = new BrowserWindow({
      width: 420,
      height: 220,
      title: 'Shortcut foreground fixture',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    target.setMenu(null);
    await target.loadURL('data:text/html,<html><body>Global shortcut test target</body></html>');
    const invokeInput = async (numbers, probe = false) => {
      target.show();
      target.focus();
      await until(() => target.isFocused(), 'foreground fixture focus');
      const handle = target.getNativeWindowHandle().readBigUInt64LE().toString();
      await promisify(execFile)(
        path.join(
          process.env.SystemRoot || 'C:\\Windows',
          'System32/WindowsPowerShell/v1.0/powershell.exe',
        ),
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          path.join(__dirname, 'send-test-hotkey.ps1'),
          '-WindowHandle',
          handle,
          '-FixtureProcessId',
          String(process.pid),
          '-Keys',
          numbers.map((number) => String(0x70 + number - 1)).join(','),
          ...(probe ? ['-Probe'] : []),
        ],
        { windowsHide: true },
      );
    };
    await check(
      'losing settings focus resumes global shortcuts after an unfinished capture',
      async () => {
        settings.show();
        settings.focus();
        await until(() => settings.isFocused(), 'settings foreground');
        await ui(
          `(()=>{const input=document.getElementById('binding-toggle');input.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));input.focus();input.dispatchEvent(new KeyboardEvent('keydown',{key:'r',code:'KeyR',ctrlKey:true,bubbles:true,cancelable:true}));return true;})()`,
        );
        await until(
          () => ui('document.getElementById("status-toggle").classList.contains("error")'),
          'reserved key warning',
        );
        await ui(
          'document.getElementById("binding-toggle").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))',
        );
        await until(() => !globalShortcut.isSuspended(), 'Escape resumes capture');
        assert.equal(
          await ui('document.getElementById("binding-toggle").value'),
          'Ctrl+Alt+Shift+F17',
        );
        assert.equal(
          await ui('document.getElementById("status-toggle").classList.contains("error")'),
          false,
        );
        await ui(
          'document.getElementById("binding-toggle").dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));document.getElementById("binding-toggle").focus()',
        );
        await until(() => globalShortcut.isSuspended(), 'capture focus');
        target.focus();
        await until(() => !globalShortcut.isSuspended(), 'blur resumes');
        ipcMain.emit(
          'shortcuts:capture',
          { sender: settings.webContents, senderFrame: settings.webContents.mainFrame },
          true,
        );
        assert.equal(
          globalShortcut.isSuspended(),
          false,
          'Background settings cannot suspend global shortcuts',
        );
      },
    );
    const send = (...numbers) => invokeInput(numbers);
    try {
      await invokeInput([17], true);
    } catch (error) {
      if (!String(error.stderr || error.message).includes('FOREGROUND_REQUIRED')) throw error;
      nativeInputReason =
        'Another app retains the Windows foreground; no keys were sent outside the fixture.';
      if (process.argv.includes('--require-global-input')) throw error;
    }
    const checkNative = async (name, action) => {
      if (nativeInputReason) {
        checks.push({ name, status: 'skipped', reason: nativeInputReason });
        write();
        console.log('SKIP', name);
        return;
      }
      await check(name, action);
    };
    const issueVolume = async (...numbers) => {
      if (!nativeInputReason) return send(...numbers);
      for (const number of numbers)
        assert.equal(
          desktop.playback.command({ type: 'volume-step', delta: number === 20 ? 5 : -5 }),
          true,
        );
    };
    desktop.win.hide();
    target.focus();
    await checkNative(
      'real Windows global keys control hidden playback without taking focus from another window',
      async () => {
        desktop.win.hide();
        await page('media.pause();true');
        await send(17);
        await until(async () => !(await page('media.paused')), 'global play');
        assert.equal(target.isFocused(), true);
        assert.equal(desktop.win.isVisible(), false);
        await send(17);
        await until(() => page('media.paused'), 'global pause');
        const before = await page('fixture.index');
        await send(19);
        await until(async () => (await page('fixture.index')) === (before + 1) % 3, 'global next');
        await send(18);
        await until(async () => (await page('fixture.index')) === before, 'global previous');
        assert.equal(target.isFocused(), true);
      },
    );
    await check(
      'queued relative volume commands accumulate 5% steps on real media, clamp bounds and unmute',
      async () => {
        await page('media.volume=.5;media.muted=false;true');
        await issueVolume(20, 20, 20, 20, 20);
        await until(
          async () => Math.abs((await page('media.volume')) - 0.75) < 0.001,
          'five volume increments',
        );
        await issueVolume(...Array(21).fill(21));
        await until(async () => (await page('media.volume')) === 0, 'lower volume clamp');
        await page('media.volume=.8;media.muted=true;true');
        await issueVolume(20);
        await until(
          async () => await page('!media.muted && Math.abs(media.volume-.05)<.001'),
          'unmute from zero',
        );
        assert.equal(target.isFocused(), true);
        assert.equal(desktop.win.isVisible(), false);
      },
    );
    await check(
      'service and other local renderers cannot read, save or suspend shortcut settings',
      async () => {
        ipcMain.emit(
          'shortcuts:capture',
          { sender: service, senderFrame: service.mainFrame },
          true,
        );
        assert.equal(globalShortcut.isSuspended(), false);
        const rogue = new BrowserWindow({
          show: false,
          webPreferences: {
            preload: path.join(root, 'dist/src/settings-preload.js'),
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
          },
        });
        const saved = fs.readFileSync(file, 'utf8');
        await rogue.loadFile(path.join(root, 'assets/settings.html'));
        await until(
          () =>
            rogue.webContents.executeJavaScript(
              'document.getElementById("message").textContent.includes("불러오지 못했습니다")',
            ),
          'unauthorized settings read',
        );
        ipcMain.emit(
          'shortcuts:capture',
          { sender: rogue.webContents, senderFrame: rogue.webContents.mainFrame },
          true,
        );
        assert.equal(globalShortcut.isSuspended(), false);
        await rogue.webContents.executeJavaScript(
          'document.getElementById("save").disabled=false;document.getElementById("save").click();true',
        );
        await delay(100);
        assert.equal(fs.readFileSync(file, 'utf8'), saved);
        rogue.destroy();
      },
    );
    await check(
      'unavailable service rejects shared playback commands before forwarding',
      async () => {
        await service.loadFile(path.join(root, 'assets/error.html'));
        assert.equal(desktop.playback.state.available, false);
        let sends = 0;
        const original = service.send;
        service.send = function (channel, ...args) {
          if (channel === 'playback:command') sends++;
          return original.call(this, channel, ...args);
        };
        for (const command of [
          { type: 'toggle' },
          { type: 'next' },
          { type: 'volume-step', delta: 5 },
        ])
          assert.equal(desktop.playback.command(command), false);
        await delay(150);
        assert.equal(sends, 0);
        service.send = original;
      },
    );
    await check(
      'individual release, master disable and default restoration work through the settings UI',
      async () => {
        settings.show();
        settings.focus();
        await click('[aria-label="음량 5% 낮추기 단축키 해제"]');
        await save();
        assert.equal(globalShortcut.isRegistered(key(21)), false);
        await click('#enabled');
        await save();
        for (const number of [17, 18, 19, 20, 21])
          assert.equal(globalShortcut.isRegistered(key(number)), false);
        await click('#enabled');
        await save();
        assert.equal(globalShortcut.isRegistered(key(17)), true);
        await click('#reset');
        assert.equal(await ui('document.getElementById("binding-toggle").value'), 'Ctrl+Alt+Space');
        assert.equal(
          globalShortcut.isRegistered(key(17)),
          true,
          'Defaults must not apply before Save',
        );
        settings.close();
      },
    );
    await check(
      'saved bindings survive a new manager and quitting releases all owned keys',
      async () => {
        desktop.settings.dispose();
        desktop.shortcuts.dispose();
        const { GlobalShortcuts } = require('../dist/src/shortcuts/manager');
        const { FileShortcutStore } = require('../dist/src/shortcuts/store');
        const calls = [];
        const reopened = new GlobalShortcuts(
          globalShortcut,
          new FileShortcutStore(file),
          (action) => calls.push(action),
        );
        await reopened.start();
        assert.equal(reopened.snapshot().settings.bindings.toggle, key(17));
        assert.equal(reopened.snapshot().settings.bindings.volumeDown, '');
        assert.equal(reopened.snapshot().status.toggle, 'active');
        if (!nativeInputReason) {
          await send(17);
          await until(() => calls.length === 1, 'restored global binding');
          assert.equal(calls[0], 'toggle');
        }
        reopened.dispose();
        for (const number of [17, 18, 19, 20, 21])
          assert.equal(globalShortcut.isRegistered(key(number)), false);
      },
    );
    desktop.prepareToQuit();
    target.destroy();
    desktop.win.destroy();
    write();
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    write(String(error));
    desktop?.prepareToQuit();
    globalShortcut.unregisterAll();
    app.exit(1);
  });
