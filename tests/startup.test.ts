import test from 'node:test';
import assert from 'node:assert/strict';
import { StartupRecovery } from '../src/startup-recovery';

test('a stalled startup retries once, then presents failure without looping', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let retries = 0,
    failures = 0;
  const recovery = new StartupRecovery(
    () => retries++,
    () => failures++,
  );
  recovery.start();
  context.mock.timers.tick(2999);
  assert.equal(retries, 0);
  context.mock.timers.tick(1);
  assert.equal(retries, 1);
  assert.equal(failures, 0);
  context.mock.timers.tick(3000);
  assert.equal(failures, 1);
  context.mock.timers.tick(10000);
  assert.equal(retries, 1);
  assert.equal(failures, 1);
});
test('ready UI, playback, login navigation or quit can cancel startup recovery', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let reloads = 0;
  const recovery = new StartupRecovery(
    () => reloads++,
    () => reloads++,
    1000,
  );
  recovery.start();
  recovery.stop();
  context.mock.timers.tick(10000);
  assert.equal(reloads, 0);
});
test('successful automatic retry does not reload a player again', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let reloads = 0,
    failures = 0;
  const recovery = new StartupRecovery(
    () => {
      reloads++;
      recovery.stop();
    },
    () => failures++,
    1000,
  );
  recovery.start();
  context.mock.timers.tick(10000);
  assert.equal(reloads, 1);
  assert.equal(failures, 0);
});
test('a new explicit attempt gets its own bounded retry budget', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let retries = 0;
  const recovery = new StartupRecovery(
    () => retries++,
    () => {},
    1000,
  );
  recovery.start();
  context.mock.timers.tick(1000);
  recovery.stop();
  recovery.start();
  context.mock.timers.tick(1000);
  assert.equal(retries, 2);
  recovery.stop();
});
