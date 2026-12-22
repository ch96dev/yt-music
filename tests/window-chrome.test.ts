import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromeLayout } from '../src/window-chrome/layout';
import { createCommands, TITLE_ACTIONS } from '../src/window-chrome/commands';
import { shortcutAction } from '../src/window-chrome/shortcuts';
import {
  activeShortcut,
  BAR_SHORTCUTS,
  isAtDestination,
  parseSearchQuery,
  searchDestination,
} from '../src/window-chrome/shortcuts-bar';
import { CHART_IDS } from '../src/charts/model';
import { isAllowedNavigation } from '../src/policy';
import { isSettingsCommand, SETTINGS_TABS } from '../src/settings/model';

const key = (key: string, modifiers = {}) => ({
  key,
  control: false,
  meta: false,
  alt: false,
  shift: false,
  ...modifiers,
});

test('the title and shortcuts bars reserve 76px and keep the service within small window bounds', () => {
  const layout = chromeLayout(1000, 720);
  assert.deepEqual(layout.service, { x: 0, y: 76, width: 1000, height: 644 });
  assert.equal(layout.chrome.height, 76);
  assert.equal(chromeLayout(640, 20).service.height, 0);
  assert.equal(chromeLayout(640, 20).chrome.height, 20);
});

test('app and standard editing/zoom shortcuts keep their modifier distinctions', () => {
  assert.equal(shortcutAction(key('h', { control: true })), 'home');
  assert.equal(shortcutAction(key('H', { control: true, shift: true })), 'hide');
  assert.equal(shortcutAction(key('P', { control: true, shift: true })), 'pip');
  assert.equal(shortcutAction(key(',', { control: true })), 'settings');
  assert.equal(shortcutAction(key('p', { control: true })), undefined);
  assert.equal(shortcutAction(key('f', { control: true })), 'search');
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

test('bar shortcuts stay on the service and are recognised at their own address', () => {
  for (const [id, destination] of BAR_SHORTCUTS) {
    assert.equal(isAllowedNavigation(destination.url), true);
    assert.equal(activeShortcut(destination.url), id);
  }
  assert.equal(activeShortcut('https://music.youtube.com/library'), undefined);
  assert.equal(activeShortcut(''), undefined);
});

test('search text is bounded, encoded and matched regardless of space encoding', () => {
  assert.equal(parseSearchQuery('  아이유 '), '아이유');
  for (const value of ['', '   ', 'a'.repeat(201), null, {}])
    assert.equal(parseSearchQuery(value), undefined);
  const destination = searchDestination('a&b #1');
  assert.equal(new URL(destination.url).searchParams.get('q'), 'a&b #1');
  assert.equal(
    isAtDestination('https://music.youtube.com/search?q=a%26b+%231&x=1', destination),
    true,
  );
  assert.equal(isAtDestination('https://music.youtube.com/search?q=a', destination), false);
});

test('every bar button has a destination and every destination has a button', () => {
  const html = readFileSync('assets/chrome.html', 'utf8');
  const buttons = Array.from(html.matchAll(/data-shortcut="([^"]+)"/g), (match) => match[1]);
  assert.deepEqual(buttons.sort(), [...BAR_SHORTCUTS.keys(), ...CHART_IDS].sort());
});
