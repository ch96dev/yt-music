import test from 'node:test';
import assert from 'node:assert/strict';
import { chromeLayout } from '../src/window-chrome/layout';
import { createMenuModel } from '../src/window-chrome/menu-model';
import { menuMnemonic, shortcutAction } from '../src/window-chrome/shortcuts';

const key = (key: string, modifiers = {}) => ({
  key,
  control: false,
  meta: false,
  alt: false,
  shift: false,
  ...modifiers,
});

test('custom chrome reserves its own space and overlays menus without resizing the service', () => {
  const closed = chromeLayout(1000, 720, false, false);
  const open = chromeLayout(1000, 720, false, true);
  assert.deepEqual(closed.service, { x: 0, y: 62, width: 1000, height: 658 });
  assert.deepEqual(open.service, closed.service);
  assert.equal(closed.chrome.height, 62);
  assert.equal(open.chrome.height, 720);
  assert.equal(chromeLayout(1000, 720, true, false).service.y, 30);
  assert.equal(chromeLayout(1000, 20, false, true).service.height, 0);
});

test('existing app and standard editing/zoom shortcuts keep their modifier distinctions', () => {
  assert.equal(shortcutAction(key('h', { control: true })), 'home');
  assert.equal(shortcutAction(key('H', { control: true, shift: true })), 'hide');
  assert.equal(shortcutAction(key('P', { control: true, shift: true })), 'pip');
  assert.equal(shortcutAction(key('p', { control: true })), undefined);
  assert.equal(shortcutAction(key('r')), undefined);
  assert.equal(shortcutAction(key('r', { control: true, alt: true })), undefined);
  assert.equal(shortcutAction(key('+', { control: true, shift: true })), 'zoomIn');
  assert.equal(shortcutAction(key('0', { control: true })), 'resetZoom');
  assert.equal(shortcutAction(key('z', { control: true, shift: true })), 'redo');
  assert.equal(shortcutAction(key('F11')), 'fullscreen');
  assert.equal(menuMnemonic(key('e', { alt: true })), 'edit');
  assert.equal(menuMnemonic(key('e', { control: true, alt: true })), undefined);
});

test('menu action IDs are unique and hiding is unavailable when the tray failed', () => {
  const model = createMenuModel(false);
  const items = model.flatMap((group) => group.items).filter((item) => 'id' in item);
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  assert.equal(items.find((item) => item.id === 'hide')?.enabled, false);
  assert.deepEqual(
    model.map((group) => group.label),
    ['앱', '편집', '보기', '도움말'],
  );
});
