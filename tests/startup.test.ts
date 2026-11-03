import test from 'node:test';
import assert from 'node:assert/strict';
import { StartupRecovery } from '../src/startup-recovery';

const timing = { navigationMs: 10000, readinessMs: 1000 };

test('network loading gets its full deadline, retries once, then fails without looping', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let retries = 0,
    failures = 0;
  const recovery = new StartupRecovery(
    () => retries++,
    () => failures++,
    timing,
  );
  recovery.start(false);
  context.mock.timers.tick(6000);
  assert.equal(retries, 0, 'the old six-second deadline must not interrupt a slow response');
  context.mock.timers.tick(4000);
  assert.equal(retries, 1);
  context.mock.timers.tick(10000);
  assert.equal(failures, 1);
  context.mock.timers.tick(100000);
  assert.equal(retries, 1);
  assert.equal(failures, 1);
});

test('a hidden loaded document can wait indefinitely for layout, then succeeds on restore', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let actions = 0;
  const recovery = new StartupRecovery(
    () => actions++,
    () => actions++,
    timing,
  );
  recovery.start(false);
  recovery.documentLoaded();
  context.mock.timers.tick(100000);
  assert.equal(actions, 0);
  recovery.setVisible(true);
  context.mock.timers.tick(999);
  recovery.stop();
  context.mock.timers.tick(100000);
  assert.equal(actions, 0);
});

test('visible blank documents retry once; hiding pauses readiness but preserves the retry budget', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let retries = 0,
    failures = 0;
  const recovery = new StartupRecovery(
    () => retries++,
    () => failures++,
    timing,
  );
  recovery.start();
  recovery.documentLoaded();
  context.mock.timers.tick(900);
  recovery.setVisible(false);
  context.mock.timers.tick(100000);
  assert.equal(retries, 0);
  recovery.setVisible(true);
  context.mock.timers.tick(1000);
  assert.equal(retries, 1);
  recovery.documentLoaded();
  context.mock.timers.tick(1000);
  assert.equal(failures, 1);
  recovery.setVisible(false);
  recovery.setVisible(true);
  recovery.documentLoaded();
  context.mock.timers.tick(100000);
  assert.equal(retries, 1);
  assert.equal(failures, 1);
});

test('successful navigation gets a fresh readiness deadline instead of the remaining network time', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let retries = 0;
  const recovery = new StartupRecovery(
    () => retries++,
    () => {},
    timing,
  );
  recovery.start();
  context.mock.timers.tick(9999);
  recovery.documentLoaded();
  context.mock.timers.tick(999);
  assert.equal(retries, 0);
  recovery.stop();
});

test('ready UI, playback, login navigation or quit cancel both phases and later visibility events', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let actions = 0;
  const recovery = new StartupRecovery(
    () => actions++,
    () => actions++,
    timing,
  );
  for (const loaded of [false, true]) {
    recovery.start();
    if (loaded) recovery.documentLoaded();
    recovery.stop();
    recovery.documentLoaded();
    recovery.setVisible(false);
    recovery.setVisible(true);
    context.mock.timers.tick(100000);
  }
  assert.equal(actions, 0);
});

test('synchronous success during automatic retry cancels the already armed network deadline', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let reloads = 0,
    failures = 0;
  const recovery = new StartupRecovery(
    () => {
      reloads++;
      recovery.stop();
    },
    () => failures++,
    timing,
  );
  recovery.start();
  context.mock.timers.tick(100000);
  assert.equal(reloads, 1);
  assert.equal(failures, 0);
});

test('a new explicit attempt gets its own bounded retry budget', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let retries = 0;
  const recovery = new StartupRecovery(
    () => retries++,
    () => {},
    timing,
  );
  recovery.start();
  context.mock.timers.tick(10000);
  recovery.stop();
  recovery.start();
  context.mock.timers.tick(10000);
  assert.equal(retries, 2);
  recovery.stop();
});
