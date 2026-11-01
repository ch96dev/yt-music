import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedNavigation, shouldShowLoadError } from '../src/policy';
import { restoreWindowState } from '../src/window-state';

const primary = { x: 0, y: 0, width: 1920, height: 1040 };
test('normal bounds and maximized state survive restoration', () => {
  const saved = { x: 120, y: 80, width: 1100, height: 800, maximized: true };
  assert.deepEqual(restoreWindowState(saved, [primary]), saved);
});
test('disconnected display is restored entirely inside primary work area', () => {
  assert.deepEqual(restoreWindowState({ x: 3000, y: -500, width: 1300, height: 900 }, [primary]), {
    x: 620,
    y: 0,
    width: 1300,
    height: 900,
    maximized: false,
  });
});
test('negative monitor coordinates remain valid', () => {
  const secondary = { x: -1600, y: 0, width: 1600, height: 900 };
  const saved = { x: -1500, y: 30, width: 1000, height: 750, maximized: false };
  assert.deepEqual(restoreWindowState(saved, [primary, secondary]), saved);
});
test('corrupt state and small work areas never put the window off screen', () => {
  const area = { x: 10, y: 20, width: 600, height: 400 };
  for (const value of [
    undefined,
    null,
    {},
    'invalid',
    { x: NaN, y: 0, width: Infinity, height: -1 },
  ]) {
    assert.deepEqual(restoreWindowState(value, [area]), { ...area, maximized: false });
  }
});
test('oversized and undersized saved bounds are clamped', () => {
  assert.equal(
    restoreWindowState({ x: 0, y: 0, width: 9000, height: 9000 }, [primary]).width,
    1920,
  );
  assert.equal(restoreWindowState({ x: 0, y: 0, width: -2, height: -2 }, [primary]).width, 640);
});
test('service and Google login origins may navigate', () => {
  for (const url of [
    'https://music.youtube.com/search?q=test',
    'https://accounts.google.com/ServiceLogin',
    'https://consent.youtube.com/',
  ])
    assert.ok(isAllowedNavigation(url));
});
test('lookalike hosts, credentials, local resources and unsafe schemes are denied', () => {
  for (const url of [
    'https://music.youtube.com.evil.test/',
    'https://evil.test/?next=music.youtube.com',
    'http://music.youtube.com/',
    'https://user:password@music.youtube.com/',
    'https://music.youtube.com:8443/',
    'file:///C:/Windows/',
    'javascript:alert(1)',
    'not a url',
  ])
    assert.equal(isAllowedNavigation(url), false, url);
});
test('only actual top-level failures present retry, never redirects or shutdown', () => {
  assert.ok(shouldShowLoadError(-105, true, false));
  assert.equal(shouldShowLoadError(-3, true, false), false);
  assert.equal(shouldShowLoadError(-105, false, false), false);
  assert.equal(shouldShowLoadError(-105, true, true), false);
});
