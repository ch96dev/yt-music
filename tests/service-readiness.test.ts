import test from 'node:test';
import assert from 'node:assert/strict';
import { isServiceShellReady } from '../src/preload/service/shell-readiness';

function shell(visibilityState: DocumentVisibilityState, connected = true) {
  const navigation = {
    isConnected: connected,
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
  };
  const app = {
    isConnected: connected,
    querySelector: () => navigation,
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
  };
  const doc = { visibilityState, querySelector: () => app } as unknown as Document;
  return { doc, app, navigation };
}

test('a connected hidden shell is ready before its first layout without reading paint geometry', () => {
  const { doc, app, navigation } = shell('hidden');
  const noLayout = () => {
    throw Error('Hidden readiness must not require layout');
  };
  app.getBoundingClientRect = noLayout;
  navigation.getBoundingClientRect = noLayout;
  assert.equal(isServiceShellReady(doc), true);
});

test('blank, disconnected and navigation-free hidden documents are not a ready service', () => {
  assert.equal(isServiceShellReady({ querySelector: () => null } as unknown as Document), false);
  assert.equal(isServiceShellReady(shell('hidden', false).doc), false);
  const { doc, app } = shell('hidden');
  app.querySelector = () => null as never;
  assert.equal(isServiceShellReady(doc), false);
});

test('visible shell readiness requires both layout and visible styling', (context) => {
  let display = 'block';
  let visibility = 'visible';
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'getComputedStyle');
  Object.defineProperty(globalThis, 'getComputedStyle', {
    configurable: true,
    value: () => ({ display, visibility }),
  });
  context.after(() => {
    if (previous) Object.defineProperty(globalThis, 'getComputedStyle', previous);
    else Reflect.deleteProperty(globalThis, 'getComputedStyle');
  });
  const { doc, app, navigation } = shell('visible');
  assert.equal(isServiceShellReady(doc), false);
  app.getBoundingClientRect = () => ({ width: 600, height: 400 });
  assert.equal(isServiceShellReady(doc), false);
  navigation.getBoundingClientRect = () => ({ width: 600, height: 60 });
  assert.equal(isServiceShellReady(doc), true);
  display = 'none';
  assert.equal(isServiceShellReady(doc), false);
  display = 'block';
  visibility = 'hidden';
  assert.equal(isServiceShellReady(doc), false);
});
