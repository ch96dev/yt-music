import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const { pruneLocales } = require('../../scripts/package-locales.cjs') as {
  pruneLocales(buildPath: string): Promise<void>;
};
const [packageHook] = require('../../forge.config.cjs').packagerConfig.afterExtract as Array<
  (options: { buildPath: string; platform: string }) => Promise<void>
>;

test('locale pruning preserves selected languages, fallback bytes and non-locale resources', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'yt-music-locales-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const directory = path.join(root, 'locales');
  await mkdir(directory);
  for (const name of ['ko.pak', 'en-US.pak', 'fr.pak', 'ja.pak', 'keep.txt'])
    await writeFile(path.join(directory, name), name);
  await writeFile(path.join(root, 'icudtl.dat'), 'Unicode data');
  await packageHook({ buildPath: root, platform: 'win32' });
  assert.deepEqual((await readdir(directory)).sort(), ['en-US.pak', 'keep.txt', 'ko.pak']);
  assert.equal(await readFile(path.join(directory, 'ko.pak'), 'utf8'), 'ko.pak');
  assert.equal(await readFile(path.join(directory, 'en-US.pak'), 'utf8'), 'en-US.pak');
  assert.equal(await readFile(path.join(root, 'icudtl.dat'), 'utf8'), 'Unicode data');
});

test('a missing or empty fallback fails before removing any other language', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'yt-music-locales-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const directory = path.join(root, 'locales');
  await mkdir(directory);
  await writeFile(path.join(directory, 'ko.pak'), 'Korean');
  await writeFile(path.join(directory, 'fr.pak'), 'French');
  await assert.rejects(pruneLocales(root));
  assert.equal(await readFile(path.join(directory, 'fr.pak'), 'utf8'), 'French');
  await writeFile(path.join(directory, 'en-US.pak'), '');
  await assert.rejects(pruneLocales(root));
  assert.equal(await readFile(path.join(directory, 'fr.pak'), 'utf8'), 'French');
});
