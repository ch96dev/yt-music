// Google sign-in against a local stand-in: no account, browser or real request is used.
const { app, session, safeStorage, shell } = require('electron');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, '.cache'), { recursive: true });
const profile = fs.mkdtempSync(path.join(root, '.cache/google-smoke-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
if (process.platform === 'linux') app.commandLine.appendSwitch('password-store', 'basic');
const check = async (name, action) => {
  await action();
  console.log('PASS', name);
};
const visit = (url) =>
  new Promise((resolve, reject) => {
    http
      .get(url, (response) => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
      })
      .on('error', reject);
  });
app
  .whenReady()
  .then(async () => {
    if (process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true);
    const { GoogleAccount } = require('../dist/src/main/google-account');
    const json = (status, body) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    let challenge = '';
    let refreshes = 0;
    let revoked = false;
    const authorizations = [];
    session.defaultSession.protocol.handle('https', async (request) => {
      const url = new URL(request.url);
      if (url.hostname === 'oauth2.googleapis.com') {
        const form = new URLSearchParams(await request.text());
        assert.equal(form.get('client_secret'), 'test-secret');
        if (form.get('grant_type') === 'refresh_token') {
          refreshes++;
          if (revoked) return json(400, { error: 'invalid_grant' });
          assert.equal(form.get('refresh_token'), 'refresh-value');
          return json(200, { access_token: 'second', expires_in: 3600 });
        }
        assert.equal(form.get('code'), 'approved');
        assert.equal(
          crypto.createHash('sha256').update(form.get('code_verifier')).digest('base64url'),
          challenge,
        );
        return json(200, {
          access_token: 'first',
          refresh_token: 'refresh-value',
          expires_in: 3600,
        });
      }
      assert.equal(url.hostname, 'www.googleapis.com');
      authorizations.push(request.headers.get('authorization'));
      if (request.method === 'DELETE') return new Response(null, { status: 204 });
      return json(200, { path: url.pathname, q: url.searchParams.get('q') });
    });
    let answer = 'code=approved';
    shell.openExternal = async (value) => {
      const url = new URL(value);
      assert.equal(url.origin, 'https://accounts.google.com');
      assert.equal(url.searchParams.get('scope'), 'https://www.googleapis.com/auth/youtube');
      challenge = url.searchParams.get('code_challenge');
      const redirect = url.searchParams.get('redirect_uri');
      assert.match(redirect, /^http:\/\/127\.0\.0\.1:\d+$/);
      assert.equal(await visit(`${redirect}/?state=wrong&code=forged`), 404);
      await visit(`${redirect}/?state=${url.searchParams.get('state')}&${answer}`);
    };
    const chosen = path.join(profile, 'download.json');
    let choice;
    const account = () => new GoogleAccount(profile, async () => choice);
    await check('a missing or wrong file changes nothing', async () => {
      await assert.rejects(account().connect(), /No client file/);
      choice = chosen;
      fs.writeFileSync(chosen, '{"web":{}}');
      await assert.rejects(account().connect(), /Not a desktop/);
      assert.equal(await account().hasClient(), false);
    });
    fs.writeFileSync(
      chosen,
      JSON.stringify({ installed: { client_id: 'test-id', client_secret: 'test-secret' } }),
    );
    await check('declining approval leaves the account disconnected', async () => {
      answer = 'error=access_denied';
      await assert.rejects(account().connect(), /declined/);
      assert.equal(await account().isConnected(), false);
    });
    await check(
      'approval connects, stores an encrypted token and authorizes requests',
      async () => {
        answer = 'code=approved';
        const connected = account();
        await connected.connect();
        assert.equal(await connected.isConnected(), true);
        const token = fs.readFileSync(path.join(profile, 'google-token.bin'));
        assert.equal(token.includes('refresh-value'), false);
        assert.deepEqual(await connected.request('GET', 'search', { q: '노래 & 가수' }), {
          status: 200,
          body: { path: '/youtube/v3/search', q: '노래 & 가수' },
        });
        assert.equal((await connected.request('DELETE', 'playlistItems', { id: 'x' })).status, 204);
        assert.deepEqual(authorizations, ['Bearer first', 'Bearer first']);
      },
    );
    await check('a restart refreshes silently; a withdrawn approval disconnects', async () => {
      await account().request('GET', 'search', { q: 'x' });
      assert.equal(authorizations.at(-1), 'Bearer second');
      assert.equal(refreshes, 1);
      revoked = true;
      const expired = account();
      await assert.rejects(expired.request('GET', 'search', { q: 'x' }), /rejected/);
      assert.equal(await expired.isConnected(), false);
      assert.equal(await expired.hasClient(), true);
    });
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
