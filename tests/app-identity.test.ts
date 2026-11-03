import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import * as identity from '../src/app-identity';

test('renaming the app retains the existing profile before requesting its instance lock', () => {
  const base = path.join(path.parse(process.cwd()).root, 'fixture-app-data');
  const legacy = path.join(base, 'Personal YT Music');
  const paths: Record<string, string> = {};
  let name = '';
  let directory = '';
  const app = {
    setName: (value: string) => {
      name = value;
    },
    getPath: () => base,
    setPath: (key: string, value: string) => {
      paths[key] = value;
    },
    requestSingleInstanceLock: () => {
      assert.equal(paths.userData, legacy);
      assert.equal(paths.sessionData, legacy);
      return false;
    },
    quit: () => {},
  };
  runInNewContext(
    readFileSync(path.join(__dirname, '../src/main.js'), 'utf8'),
    {
      exports: {},
      process: { platform: 'win32', argv: [] },
      require: (module: string) => {
        if (module === 'electron') return { app };
        if (module === 'electron-squirrel-startup') return false;
        if (module === 'node:fs')
          return {
            mkdirSync: (value: string) => {
              directory = value;
            },
          };
        if (module === 'node:path') return path;
        if (module === './app-identity') return identity;
        if (module === './desktop-app') return {};
        if (module === './main/login-item') return {};
        throw new Error('Unexpected bootstrap import: ' + module);
      },
    },
    { timeout: 1000 },
  );
  assert.equal(name, 'YT Music Player');
  assert.equal(directory, legacy);
  const metadata = JSON.parse(readFileSync(path.join(__dirname, '../../package.json'), 'utf8'));
  assert.equal(metadata.productName, name);
});
