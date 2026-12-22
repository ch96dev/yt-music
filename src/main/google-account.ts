import { net, safeStorage, shell } from 'electron';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import type { PlaylistAccount } from '../playlists/sync';
import type { ApiRequest } from '../playlists/youtube-api';

const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/youtube/v3/';
const SCOPE = 'https://www.googleapis.com/auth/youtube';
const APPROVAL_TIMEOUT = 5 * 60_000;

interface Client {
  id: string;
  secret: string;
}

export function parseClient(text: string): Client {
  const installed = JSON.parse(text)?.installed;
  if (typeof installed?.client_id !== 'string' || typeof installed?.client_secret !== 'string')
    throw new Error('Not a desktop OAuth client file');
  return { id: installed.client_id, secret: installed.client_secret };
}

/** Google's installed-app sign-in in the normal browser. The app never sees the password. */
export class GoogleAccount implements PlaylistAccount {
  private readonly clientFile: string;
  private readonly tokenFile: string;
  private access?: { token: string; expires: number };

  constructor(
    directory: string,
    private readonly chooseClientFile: () => Promise<string | undefined>,
  ) {
    this.clientFile = path.join(directory, 'google-client.json');
    this.tokenFile = path.join(directory, 'google-token.bin');
  }

  private async client(): Promise<Client | undefined> {
    return readFile(this.clientFile, 'utf8').then(parseClient, () => undefined);
  }

  async hasClient(): Promise<boolean> {
    return !!(await this.client());
  }

  async isConnected(): Promise<boolean> {
    return !!(await this.client()) && !!(await this.refreshToken());
  }

  async connect(): Promise<void> {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is unavailable');
    let client = await this.client();
    if (!client) {
      const chosen = await this.chooseClientFile();
      if (!chosen) throw new Error('No client file');
      const text = await readFile(chosen, 'utf8');
      client = parseClient(text);
      await writeFile(this.clientFile, text, { encoding: 'utf8', mode: 0o600 });
    }
    const verifier = randomBytes(48).toString('base64url');
    const { code, redirect } = await this.approve(client, verifier);
    const tokens = await this.exchange({
      client_id: client.id,
      client_secret: client.secret,
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: redirect,
    });
    if (typeof tokens.refresh_token !== 'string') throw new Error('No refresh token');
    await writeFile(this.tokenFile, safeStorage.encryptString(tokens.refresh_token));
  }

  readonly request: ApiRequest = async (method, resource, query, body) => {
    const response = await net.fetch(`${API}${resource}?${new URLSearchParams(query)}`, {
      method,
      credentials: 'omit',
      headers: {
        authorization: `Bearer ${await this.accessToken()}`,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : undefined };
  };

  private async refreshToken(): Promise<string | undefined> {
    return readFile(this.tokenFile).then(
      (data) => safeStorage.decryptString(data),
      () => undefined,
    );
  }

  private async accessToken(): Promise<string> {
    if (this.access && this.access.expires > Date.now()) return this.access.token;
    const [client, refresh] = await Promise.all([this.client(), this.refreshToken()]);
    if (!client || !refresh) throw new Error('Not connected');
    const tokens = await this.exchange({
      client_id: client.id,
      client_secret: client.secret,
      grant_type: 'refresh_token',
      refresh_token: refresh,
    });
    return tokens.access_token as string;
  }

  private async exchange(parameters: Record<string, string>): Promise<Record<string, unknown>> {
    const response = await net.fetch(TOKEN, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(parameters).toString(),
      signal: AbortSignal.timeout(20_000),
    });
    const tokens = (await response.json()) as Record<string, unknown>;
    if (!response.ok || typeof tokens.access_token !== 'string') {
      // Approval was withdrawn or expired: ask the user to connect again.
      if (tokens.error === 'invalid_grant' && parameters.refresh_token)
        await rm(this.tokenFile, { force: true });
      throw new Error('Google sign-in was rejected');
    }
    const lifetime = Number(tokens.expires_in) || 3600;
    this.access = {
      token: tokens.access_token,
      expires: Date.now() + (lifetime - 60) * 1000,
    };
    return tokens;
  }

  private approve(client: Client, verifier: string): Promise<{ code: string; redirect: string }> {
    const state = randomBytes(24).toString('base64url');
    return new Promise((resolve, reject) => {
      let redirect = '';
      const server = createServer((request, response) => {
        const url = new URL(request.url || '/', 'http://127.0.0.1');
        if (url.pathname !== '/' || url.searchParams.get('state') !== state) {
          response.writeHead(404).end();
          return;
        }
        const code = url.searchParams.get('code');
        response.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          connection: 'close',
        });
        response.end(
          `<!doctype html><title>YT Music Player</title><p>${
            code ? '연결되었습니다. 이 창을 닫아도 됩니다.' : '연결을 취소했습니다.'
          }</p>`,
        );
        finish();
        if (code) resolve({ code, redirect });
        else reject(new Error('Approval was declined'));
      });
      const timer = setTimeout(() => {
        finish();
        reject(new Error('Approval timed out'));
      }, APPROVAL_TIMEOUT);
      const finish = () => {
        clearTimeout(timer);
        server.close();
      };
      server.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        const query = new URLSearchParams({
          client_id: client.id,
          redirect_uri: redirect,
          response_type: 'code',
          scope: SCOPE,
          access_type: 'offline',
          prompt: 'consent',
          state,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256',
        });
        void shell.openExternal(`${AUTHORIZE}?${query}`);
      });
    });
  }
}
