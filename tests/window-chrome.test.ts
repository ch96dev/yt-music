import test from 'node:test';
import assert from 'node:assert/strict';
import { chromeLayout } from '../src/window-chrome/layout';
import { createCommands, TITLE_ACTIONS } from '../src/window-chrome/commands';
import { shortcutAction } from '../src/window-chrome/shortcuts';
import { isSettingsCommand, SETTINGS_TABS } from '../src/settings/model';

const key = (key: string, modifiers = {}) => ({
  key,
  control: false,
  meta: false,
  alt: false,
  shift: false,
  ...modifiers,
});

test('one title bar reserves 32px and keeps the service within small window bounds', () => {
  const layout = chromeLayout(1000, 720);
  assert.deepEqual(layout.service, { x: 0, y: 32, width: 1000, height: 688 });
  assert.equal(layout.chrome.height, 32);
  assert.equal(chromeLayout(640, 20).service.height, 0);
  assert.equal(chromeLayout(640, 20).chrome.height, 20);
});

test('app and standard editing/zoom shortcuts keep their modifier distinctions', () => {
  assert.equal(shortcutAction(key('h', { control: true })), 'home');
  assert.equal(shortcutAction(key('H', { control: true, shift: true })), 'hide');
  assert.equal(shortcutAction(key('P', { control: true, shift: true })), 'pip');
  assert.equal(shortcutAction(key(',', { control: true })), 'settings');
  assert.equal(shortcutAction(key('p', { control: true })), undefined);
  assert.equal(shortcutAction(key('r')), undefined);
  assert.equal(shortcutAction(key('r', { control: true, alt: true })), undefined);
  assert.equal(shortcutAction(key('+', { control: true, shift: true })), 'zoomIn');
  assert.equal(shortcutAction(key('0', { control: true })), 'resetZoom');
  assert.equal(shortcutAction(key('z', { control: true, shift: true })), 'redo');
  assert.equal(shortcutAction(key('F11')), 'fullscreen');
});

test('title actions have the requested order and settings expose only classified commands', () => {
  assert.deepEqual(SETTINGS_TABS, ['startup', 'shortcuts', 'help']);
  assert.deepEqual(TITLE_ACTIONS, ['home', 'reload', 'settings', 'pip']);
  const commands = createCommands(false);
  assert.equal(new Set(commands.map((command) => command.id)).size, commands.length);
  assert.equal(commands.find((command) => command.id === 'hide')?.enabled, false);
  for (const action of ['hide', 'quit', 'zoomIn', 'zoomOut', 'resetZoom', 'fullscreen', 'browser'])
    assert.equal(isSettingsCommand(action), true);
  for (const action of ['home', 'settings', 'pip', 'copy', '__proto__', {}, null])
    assert.equal(isSettingsCommand(action), false);
});
