const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
module.exports = async function run({
  electron,
  win,
  contents = win.webContents,
  runMenu,
  output,
  packaged = false,
}) {
  const { BrowserWindow, Menu, ipcMain, session } = electron;
  const checks = [];
  const openTimings = [];
  fs.mkdirSync(output, { recursive: true });
  const write = (failure) =>
    fs.writeFileSync(
      path.join(output, 'results.json'),
      JSON.stringify(
        {
          time: new Date().toISOString(),
          version: require('../package.json').version,
          platform: process.platform,
          arch: process.arch,
          packaged,
          checks,
          openTimings,
          failure,
          limitations: [
            'Local service fixture with real HTMLMediaElement and silent PCM; does not prove live YouTube playback, audible output, Google authentication or real service DOM compatibility.',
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
    write();
  };
  const until = async (fn, name, timeout = 7000) => {
    const start = Date.now();
    while (!(await fn())) {
      if (Date.now() - start > timeout) throw new Error('Timeout: ' + name);
      await delay(35);
    }
  };
  const main = (code) => contents.executeJavaScript(code, true);
  const menu = (label) =>
    runMenu
      ? runMenu(label)
      : Menu.getApplicationMenu()
          .items[0].submenu.items.find((item) => item.label === label)
          .click();
  let pip;
  const mini = (code) => pip.webContents.executeJavaScript(code, true);
  const open = async () => {
    const start = performance.now();
    menu('PiP 미니 플레이어');
    const immediate = BrowserWindow.getAllWindows().find((w) => w !== win);
    assert.ok(
      immediate?.isVisible(),
      'Opening must show the native window without waiting for page paint or covers',
    );
    const visibleMs = performance.now() - start;
    await until(
      () =>
        BrowserWindow.getAllWindows().some(
          (w) => w !== win && w.webContents.getURL().endsWith('/assets/pip.html'),
        ),
      'PiP document',
    );
    pip = BrowserWindow.getAllWindows().find((w) => w !== win);
    await until(
      async () =>
        !pip.webContents.isLoading() && (await mini('Boolean(document.getElementById("toggle"))')),
      'PiP ready',
    );
    openTimings.push({ windowId: pip.id, visibleMs, documentReadyMs: performance.now() - start });
  };
  const playing = async (value) =>
    until(
      async () =>
        (await mini('document.getElementById("toggle").getAttribute("aria-label")')) ===
        (value ? '일시정지' : '재생'),
      'actual play icon',
    );
  try {
    assert.equal(process.platform, 'win32');
    assert.equal(electron.app.isPackaged, packaged);
    const ses = session.fromPartition('persist:youtube-music');
    // Both windows share this initialized context. All HTTPS traffic stays local.
    await ses.protocol.handle('https', (request) => {
      if (new URL(request.url).hostname === 'music.youtube.com')
        return new Response(require('./pip-fixture.cjs'), {
          headers: { 'content-type': 'text/html' },
        });
      if (request.url === 'https://i.ytimg.com/fixture.png')
        return new Response(
          Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1cAAAAASUVORK5CYII=',
            'base64',
          ),
          { headers: { 'content-type': 'image/png' } },
        );
      return new Response('', { status: 404 });
    });
    await contents.loadURL('https://music.youtube.com/');
    await until(() => main('document.getElementById("media").readyState >= 2'), 'fixture media');
    await main(
      'document.querySelector("ytmusic-player-bar img").src="https://i.ytimg.com/fixture.png"',
    );
    await check('PiP prepares invisibly before the first open', async () => {
      await until(() => BrowserWindow.getAllWindows().some((w) => w !== win), 'hidden preparation');
      const hidden = BrowserWindow.getAllWindows().find((w) => w !== win);
      assert.equal(hidden.isVisible(), false);
      assert.equal(
        hidden.webContents.session,
        contents.session,
        'Do not initialize another disk session at startup',
      );
      assert.equal(
        hidden.webContents.getBackgroundThrottling(),
        true,
        'Hidden PiP should not compete with foreground startup',
      );
      await until(
        async () =>
          !hidden.webContents.isLoading() &&
          (await hidden.webContents.executeJavaScript('Boolean(document.getElementById("cover"))')),
        'hidden local document',
      );
      assert.equal(
        await hidden.webContents.executeJavaScript(
          'document.getElementById("cover").getAttribute("src")',
        ),
        null,
        'Only preload local UI; defer remote artwork until an explicit open',
      );
    });
    await check('single independent always-on-top PiP and immediate current state', async () => {
      await open();
      await until(
        async () => (await mini('document.getElementById("title").textContent')) === 'First song',
        'initial title',
      );
      const id = pip.id;
      for (let i = 0; i < 8; i++) menu('PiP 미니 플레이어');
      assert.equal(BrowserWindow.getAllWindows().length, 2);
      assert.equal(pip.id, id);
      assert.equal(pip.isAlwaysOnTop(), true);
      assert.equal(pip.getParentWindow(), null);
      assert.equal(await mini('document.querySelectorAll("audio,video,iframe,webview").length'), 0);
      assert.equal(await mini('typeof require'), 'undefined');
      assert.equal(contents.getBackgroundThrottling(), false);
      await playing(false);
    });
    await check(
      'an explicit open racing asynchronous preparation never creates duplicate windows',
      async () => {
        pip.destroy();
        ipcMain.emit('service:idle', {
          sender: contents,
          senderFrame: contents.mainFrame,
        });
        await open();
        await delay(150);
        assert.equal(BrowserWindow.getAllWindows().length, 2);
        assert.equal(pip.webContents.getBackgroundThrottling(), false);
      },
    );
    await check('original play/pause and PiP play/pause agree with real media', async () => {
      await main('media.play()');
      await playing(true);
      await main('media.pause()');
      await playing(false);
      await mini('document.getElementById("toggle").click()');
      await playing(true);
      assert.equal(await main('media.paused'), false);
      await mini('document.getElementById("toggle").click()');
      await playing(false);
      assert.equal(await main('media.paused'), true);
    });
    await check('previous/next from both windows; long metadata fits minimum width', async () => {
      await mini('document.getElementById("next").click()');
      await until(
        async () =>
          (await mini('document.getElementById("title").textContent')).startsWith('Second song'),
        'next metadata',
      );
      pip.setSize(300, 224);
      assert.equal(
        await mini(
          'document.documentElement.scrollWidth <= innerWidth && getComputedStyle(document.getElementById("title")).textOverflow === "ellipsis"',
        ),
        true,
      );
      await mini('document.getElementById("previous").click()');
      await until(async () => (await main('fixture.index')) === 0, 'previous track');
      await main('document.querySelector(".next-button").click()');
      await until(
        async () =>
          (await mini('document.getElementById("artist").textContent')).startsWith('Second artist'),
        'original next',
      );
      await main('document.querySelector(".previous-button").click()');
      await until(
        async () => (await mini('document.getElementById("title").textContent')) === 'First song',
        'original previous',
      );
    });
    await check(
      'volume and mute changes synchronize in both directions, including 0 and 100',
      async () => {
        await main('slider.value=27;slider.dispatchEvent(new Event("input"))');
        await until(
          async () => (await mini('document.getElementById("volume").value')) === '27',
          'main volume',
        );
        const inputsBefore = await main('fixture.volumeInputs');
        for (const [value, expanded] of [
          [0, 0],
          [1, 5],
          [4, 5],
          [37, 35],
          [100, 100],
          [46, 45],
        ]) {
          await mini(
            `document.getElementById('volume').value=${value};document.getElementById('volume').dispatchEvent(new Event('input'));document.getElementById('volume').dispatchEvent(new Event('change'))`,
          );
          await until(
            async () =>
              (await main('Math.round(media.volume*100)')) === value &&
              (await main('Number(slider.value)')) === value,
            'PiP volume',
          );
          assert.equal(
            await main('Number(document.getElementById("expand-volume-slider").value)'),
            expanded,
            'Expanded native slider must repaint too',
          );
        }
        assert.equal(
          await main('fixture.volumeInputs'),
          inputsBefore,
          'UI repaint must not redispatch input and apply volume twice',
        );
        await main('media.muted=true');
        await until(
          async () => (await mini('document.getElementById("volume").value')) === '0',
          'mute',
        );
        await mini(
          'document.getElementById("volume").value=61;document.getElementById("volume").dispatchEvent(new Event("input"));document.getElementById("volume").dispatchEvent(new Event("change"))',
        );
        await until(
          async () => await main('!media.muted && Math.round(media.volume*100)===61'),
          'unmute',
        );
      },
    );
    await check(
      'rapid volume input sends one final value without feedback or duplicate commands',
      async () => {
        const before = await main('fixture.volumeApiCalls');
        await mini(
          'for(let value=0;value<=100;value++){document.getElementById("volume").value=value;document.getElementById("volume").dispatchEvent(new Event("input"))}document.getElementById("volume").dispatchEvent(new Event("change"))',
        );
        await until(
          async () =>
            (await main('Math.round(media.volume*100)')) === 100 &&
            (await main('Number(slider.value)')) === 100,
          'last drag value',
        );
        await delay(100);
        assert.equal(await main('fixture.volumeApiCalls'), before + 1);
      },
    );
    await check(
      'album cover updates, failed images fall back, and page text stays literal',
      async () => {
        await main(
          'document.querySelector("ytmusic-player-bar img").src="https://i.ytimg.com/fixture.png"',
        );
        await until(
          async () =>
            await mini(
              '!document.getElementById("cover").hidden && document.getElementById("cover").naturalWidth > 0',
            ),
          'cover load',
        );
        await main('document.querySelector(".title").textContent="<script>bad()</script>"');
        await until(
          async () =>
            (await mini('document.getElementById("title").textContent')) ===
            '<script>bad()</script>',
          'literal title',
        );
        assert.equal(await mini('document.querySelectorAll("script").length'), 0);
        await main(
          'document.querySelector("ytmusic-player-bar img").src="https://i.ytimg.com/missing.png"',
        );
        await until(
          async () => await mini('document.getElementById("cover").hidden'),
          'failed cover placeholder',
        );
        await main('metadata()');
      },
    );
    await check(
      'actual ended event and automatic next track refresh metadata and icon',
      async () => {
        await main('fixture.auto=true; media.currentTime=media.duration-.12;media.play()');
        await until(async () => (await main('fixture.automatic')) === 1, 'automatic next');
        await playing(true);
        await until(
          async () =>
            (await mini('document.getElementById("title").textContent')).startsWith('Second song'),
          'automatic metadata',
        );
        await main('fixture.auto=false;media.currentTime=media.duration-.12');
        await until(() => main('media.ended'), 'ended');
        await playing(false);
      },
    );
    await check('closing/reopening preserves same media and refreshes latest state', async () => {
      await main('media.currentTime=0;media.play()');
      await playing(true);
      const sourceID = contents.id;
      const pipID = pip.id;
      // Allow executeJavaScript's reply to leave the renderer before it closes.
      await mini('setTimeout(()=>document.getElementById("close").click(),50);true');
      await until(() => !pip.isVisible(), 'PiP close');
      assert.equal(pip.isDestroyed(), false, 'Keep the renderer warm for reopening');
      assert.equal(await main('media.paused'), false);
      await main('media.pause();document.querySelector(".next-button").click();media.volume=.34');
      await open();
      await playing(false);
      await until(
        async () =>
          (await mini('document.getElementById("title").textContent')) === 'Third song' &&
          (await mini('document.getElementById("volume").value')) === '34',
        'reopen snapshot',
      );
      assert.equal(contents.id, sourceID);
      assert.equal(pip.id, pipID, 'Reopen must reuse the same warm window');
    });
    await check(
      'minimized and tray-hidden original retains working PiP; restore button works',
      async () => {
        win.minimize();
        assert.equal(pip.isVisible(), true);
        await mini('document.getElementById("toggle").click()');
        await playing(true);
        menu('트레이로 숨기기');
        assert.equal(win.isVisible(), false);
        assert.equal(pip.isVisible(), true);
        await mini('document.getElementById("toggle").click()');
        await playing(false);
        await mini('document.getElementById("next").click()');
        await until(
          async () => (await mini('document.getElementById("title").textContent')) === 'First song',
          'hidden skip',
        );
        await mini('document.getElementById("restore").click()');
        await until(() => win.isVisible() && !win.isMinimized(), 'restore');
      },
    );
    await check(
      'all button effects last 200ms and restart cleanly during rapid input',
      async () => {
        // Close effect cannot finish in a closed window. Intercept its IPC only during this assertion.
        const closeHandlers = ipcMain.listeners('pip:close');
        closeHandlers.forEach((fn) => ipcMain.removeListener('pip:close', fn));
        try {
          for (const id of ['previous', 'toggle', 'next', 'restore', 'close']) {
            const duration = await mini(
              `(()=>{const b=document.getElementById('${id}');b.click();return b.getAnimations()[0]?.effect.getTiming().duration})()`,
            );
            assert.equal(duration, 200, id);
            await delay(300);
            assert.equal(
              await mini(`document.getElementById('${id}').getAnimations().length`),
              0,
              id,
            );
          }
        } finally {
          closeHandlers.forEach((fn) => ipcMain.on('pip:close', fn));
        }
        await main('media.pause();media.currentTime=0');
        await playing(false);
        await mini('for(let i=0;i<10;i++)document.getElementById("toggle").click()');
        await delay(700);
        await playing(false);
        assert.equal(await main('media.paused'), true);
        assert.equal(await mini('document.getElementById("toggle").getAnimations().length'), 0);
        const before = await main('fixture.next');
        await mini('for(let i=0;i<12;i++)document.getElementById("next").click()');
        await until(async () => (await main('fixture.next')) === before + 12, 'one skip per click');
        await delay(400);
        assert.equal(await main('fixture.next'), before + 12);
      },
    );
    await check('slider drag feedback clears on release and cancellation', async () => {
      const box = await mini(
        '(()=>{const r=document.getElementById("volume").getBoundingClientRect();return {x:Math.round(r.x+r.width*.4),y:Math.round(r.y+r.height/2)}})()',
      );
      pip.webContents.sendInputEvent({ type: 'mouseDown', ...box, button: 'left', clickCount: 1 });
      await until(
        async () =>
          await mini('document.getElementById("volume-row").classList.contains("dragging")'),
        'native drag',
      );
      assert.equal(
        await mini('document.getElementById("volume-row").classList.contains("dragging")'),
        true,
      );
      pip.webContents.sendInputEvent({ type: 'mouseUp', ...box, button: 'left', clickCount: 1 });
      await until(
        async () =>
          !(await mini('document.getElementById("volume-row").classList.contains("dragging")')),
        'native release',
      );
      pip.webContents.sendInputEvent({ type: 'mouseDown', ...box, button: 'left', clickCount: 1 });
      await until(
        async () =>
          await mini('document.getElementById("volume-row").classList.contains("dragging")'),
        'native drag cancel',
      );
      await mini(
        'document.getElementById("volume").dispatchEvent(new PointerEvent("pointercancel",{pointerId:1}))',
      );
      pip.webContents.sendInputEvent({ type: 'mouseUp', ...box, button: 'left', clickCount: 1 });
      assert.equal(
        await mini('document.getElementById("volume-row").classList.contains("dragging")'),
        false,
      );
    });
    await check('rejected play retains actual paused icon and reports failure', async () => {
      await main(
        'media.pause();media.play=()=>Promise.reject(new Error("fixture rejection"));true',
      );
      await playing(false);
      await mini('document.getElementById("toggle").click()');
      await until(
        async () =>
          (await mini('document.getElementById("notice").textContent')).includes(
            '조작하지 못했습니다',
          ),
        'failure notice',
      );
      await playing(false);
      assert.equal(await main('media.paused'), true);
      await main('delete media.play');
    });
    await check(
      'source navigation resets stale metadata; empty and replaced player recover',
      async () => {
        await main(
          'document.querySelector("#movie_player").remove();document.querySelector("ytmusic-player-bar").remove()',
        );
        await until(
          async () => await mini('document.getElementById("toggle").disabled'),
          'unavailable',
        );
        await contents.loadURL('https://music.youtube.com/');
        await until(
          async () =>
            (await mini('document.getElementById("title").textContent')) === 'First song' &&
            !(await mini('document.getElementById("toggle").disabled')),
          'replaced document',
        );
        const before = await main('fixture.next');
        await mini('document.getElementById("next").click()');
        await until(
          async () => (await main('fixture.next')) === before + 1,
          'no duplicate navigation handlers',
        );
        await delay(400);
        assert.equal(await main('fixture.next'), before + 1);
      },
    );
    await check('remote page cannot issue PiP commands or spoof local readiness', async () => {
      // Try the exact PiP channel from a different sender/preload.
      const foreign = new BrowserWindow({
        show: false,
        webPreferences: {
          preload: contents.getLastWebPreferences().preload,
          sandbox: true,
          contextIsolation: true,
        },
      });
      await foreign.loadURL('data:text/html,<html>foreign</html>');
      const before = await main('fixture.next');
      ipcMain.emit(
        'pip:command',
        { sender: foreign.webContents, senderFrame: foreign.webContents.mainFrame },
        { type: 'next' },
      );
      ipcMain.emit(
        'playback:state',
        { sender: foreign.webContents, senderFrame: foreign.webContents.mainFrame },
        { title: 'spoof' },
      );
      await delay(150);
      assert.equal(await main('fixture.next'), before);
      foreign.destroy();
    });
    await until(
      async () => (await mini('document.getElementById("notice").textContent')) === '',
      'notice expires',
    );
    await fs.promises.writeFile(
      path.join(output, 'pip-fixture.png'),
      (await pip.webContents.capturePage()).toPNG(),
    );
    write();
    return { checks: checks.length, output };
  } catch (error) {
    write(String(error));
    throw error;
  }
};
