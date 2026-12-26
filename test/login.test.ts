import { EventEmitter } from 'node:events';
import { mkdtemp } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { beforeEach, describe, expect, it } from 'vitest';
import { StablevoyConnect, TransportError } from 'stablevoy';
import { DEFAULT_API_URL } from '../src/config/Config.js';
import { CredentialStore } from '../src/credentials/CredentialStore.js';
import { systemBrowserOpener, type Spawn } from '../src/login/BrowserOpener.js';
import { terminalConfirm } from '../src/login/Confirm.js';
import { sdkKeyRevoker, type KeyRevoker } from '../src/login/KeyRevoker.js';
import { LoginCommand } from '../src/login/LoginCommand.js';
import { LoginTimeout } from '../src/login/LoginTimeout.js';
import { LogoutCommand } from '../src/login/LogoutCommand.js';
import { LoopbackListener } from '../src/login/LoopbackListener.js';
import { pkcePair, randomState } from '../src/login/Pkce.js';
import { StoresCommand } from '../src/login/StoresCommand.js';
import { problem } from './support/FakeApi.js';
import { ACCOUNT, liveKey } from './support/keys.js';

const CONNECT = 'https://stablevoy.com/app/connect-app/';
const DONE = 'https://stablevoy.com/app/connect-app/done/';

function exchangeWith(stores: { id: string; name: string; apiKey: string }[], seen: unknown[] = [], account = { loginAddress: ACCOUNT, access: 'full' }): StablevoyConnect {
  const fetchFn = ((_url: string, init?: RequestInit) => {
    seen.push(JSON.parse(init?.body as string) as unknown);
    return Promise.resolve(new Response(JSON.stringify({ ...account, stores }), { status: 200, headers: { 'content-type': 'application/json' } }));
  }) as typeof fetch;
  return StablevoyConnect.create({ fetch: fetchFn });
}

/** The loopback answer as the browser gets it, without following the redirect to the site. */
async function visit(url: string): Promise<{ status: number; location: string | null }> {
  const response = await fetch(url, { redirect: 'manual' });
  return { status: response.status, location: response.headers.get('location') };
}

const goodCallback = (link: URL) => `${link.searchParams.get('return') ?? ''}?stablevoy_code=${'k'.repeat(43)}&state=${link.searchParams.get('state') ?? ''}`;

/** A browser that follows the approval: the dashboard would redirect it to the loopback address with a code. */
function browser(opened: URL[], answer: (link: URL) => Promise<void> | void = async (link) => {
  await visit(goodCallback(link));
}) {
  return (url: string) => {
    const link = new URL(url);
    opened.push(link);
    setTimeout(() => void answer(link), 0);
    return Promise.resolve(true);
  };
}

describe('npx stablevoy-mcp login (spec SPEC-mcp-server 10.2)', () => {
  let credentials: CredentialStore;
  let lines: string[];
  let revoked: string[];
  let asked: string[];
  let answer: boolean;
  const confirm = (question: string) => {
    asked.push(question);
    return Promise.resolve(answer);
  };
  const revoke: KeyRevoker = (key) => {
    revoked.push(key);
    return Promise.resolve('revoked');
  };
  const out = (line: string) => void lines.push(line);
  const login = (connect: StablevoyConnect, openBrowser: (url: string) => Promise<boolean>, revoker: KeyRevoker = revoke, timeoutMs = 5000) =>
    new LoginCommand({ credentials, connect, revoke: revoker, listen: () => LoopbackListener.start(DONE), openBrowser, confirm, connectUrl: CONNECT, out, timeoutMs });

  beforeEach(async () => {
    credentials = new CredentialStore(await mkdtemp(path.join(tmpdir(), 'svmcp-login-')), DEFAULT_API_URL);
    lines = [];
    revoked = [];
    asked = [];
    answer = true;
  });

  it('opens the approval page with PKCE and the loopback address, and saves one key per approved store', async () => {
    const opened: URL[] = [];
    const seen: unknown[] = [];
    const landed: { status: number; location: string | null; saved: boolean }[] = [];
    const follow = browser(opened, async (link) => {
      const answer = await visit(goodCallback(link));
      landed.push({ ...answer, saved: (await credentials.read('default')) !== null });
    });
    const code = await login(exchangeWith([{ id: 's1', name: 'Main', apiKey: liveKey('a') }, { id: 's2', name: 'Second', apiKey: liveKey('b') }], seen), follow).run('default', 'work laptop');
    expect(code).toBe(0);
    // The browser is sent to the result page only once the keys are saved (spec SPEC-mcp-login-done-page 2.2).
    await expect.poll(() => landed).toEqual([{ status: 302, location: `${DONE}?result=connected`, saved: true }]);
    const link = opened[0] as URL;
    expect(`${link.origin}${link.pathname}`).toBe(CONNECT);
    expect(link.searchParams.get('return')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    expect([link.searchParams.get('code_challenge_method'), link.searchParams.get('label'), link.searchParams.get('stores')]).toEqual(['S256', 'work laptop', null]);
    expect(seen).toEqual([{ code: 'k'.repeat(43), codeVerifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as unknown }]);
    expect(await credentials.read('default')).toEqual({ label: 'work laptop', loginAddress: ACCOUNT, keys: [{ storeId: 's1', storeName: 'Main', apiKey: liveKey('a') }, { storeId: 's2', storeName: 'Second', apiKey: liveKey('b') }] });
    expect(lines.at(-1)).toBe(`Connected "Main", "Second" of account ${ACCOUNT} as "work laptop" (profile default).`);
    expect(lines.join('\n')).not.toContain(liveKey('a'));
  });

  it('a later login ticks the stores it holds, then revokes every old key once the new ones are saved', async () => {
    await credentials.write('default', { label: 'old', loginAddress: ACCOUNT, keys: [{ storeId: 's1', storeName: 'Main', apiKey: liveKey('old1') }, { storeId: 's3', storeName: 'Third', apiKey: liveKey('old3') }] });
    const opened: URL[] = [];
    expect(await login(exchangeWith([{ id: 's1', name: 'Main', apiKey: liveKey('new1') }]), browser(opened)).run('default', 'laptop')).toBe(0);
    expect(opened[0]?.searchParams.get('stores')).toBe('s1,s3');
    expect(revoked).toEqual([liveKey('old1'), liveKey('old3')]);
    expect((await credentials.read('default'))?.keys.map((k) => k.apiKey)).toEqual([liveKey('new1')]);
  });

  it('says loudly which old key it could not revoke, and keeps the new ones', async () => {
    await credentials.write('default', { label: 'old', loginAddress: ACCOUNT, keys: [{ storeId: 's3', storeName: 'Third', apiKey: liveKey('old3xyz') }] });
    const failing: KeyRevoker = () => Promise.reject(new TransportError('Cannot reach the Stablevoy API'));
    expect(await login(exchangeWith([{ id: 's1', name: 'Main', apiKey: liveKey('new1') }]), browser([]), failing).run('default', 'laptop')).toBe(1);
    expect(lines.at(-1)).toBe('Could not revoke the key svk_live_old3... of store "Third": TransportError: Cannot reach the Stablevoy API Revoke it on the store page of the Stablevoy dashboard.');
    expect((await credentials.read('default'))?.keys.map((k) => k.apiKey)).toEqual([liveKey('new1')]);
  });

  it('revokes the new keys when they cannot be saved, and keeps the earlier login', async () => {
    const earlier = { label: 'old', loginAddress: ACCOUNT, keys: [{ storeId: 's3', storeName: 'Third', apiKey: liveKey('old3') }] };
    await credentials.write('default', earlier);
    const landed: (string | null)[] = [];
    const follow = browser([], async (link) => void landed.push((await visit(goodCallback(link))).location));
    const full = Object.assign(new CredentialStore(path.dirname(credentials.fileOf('default')), DEFAULT_API_URL), { write: () => Promise.reject(new Error('ENOSPC: no space left on device')) });
    const command = new LoginCommand({ credentials: full, connect: exchangeWith([{ id: 's1', name: 'Main', apiKey: liveKey('new1') }, { id: 's2', name: 'Second', apiKey: liveKey('new2') }]), revoke, listen: () => LoopbackListener.start(DONE), openBrowser: follow, confirm, connectUrl: CONNECT, out, timeoutMs: 5000 });
    await expect(command.run('default', 'laptop')).rejects.toThrow('ENOSPC');
    expect(revoked).toEqual([liveKey('new1'), liveKey('new2')]);
    expect(lines.at(-1)).toBe('The new keys could not be saved, so they are being revoked.');
    await expect.poll(() => landed).toEqual([`${DONE}?result=failed`]);
    expect(await credentials.read('default')).toEqual(earlier);
  });

  it('names by its prefix the new key it could not revoke after a failed save', async () => {
    const failing: KeyRevoker = () => Promise.reject(new TransportError('Cannot reach the Stablevoy API'));
    const full = Object.assign(new CredentialStore(path.dirname(credentials.fileOf('default')), DEFAULT_API_URL), { write: () => Promise.reject(new Error('ENOSPC: no space left on device')) });
    const command = new LoginCommand({ credentials: full, connect: exchangeWith([{ id: 's1', name: 'Main', apiKey: 'sk_live_abcdsecret' }]), revoke: failing, listen: () => LoopbackListener.start(DONE), openBrowser: browser([]), confirm, connectUrl: CONNECT, out, timeoutMs: 5000 });
    await expect(command.run('default', 'laptop')).rejects.toThrow('ENOSPC');
    expect(lines.at(-1)).toContain('Could not revoke the key sk_live_abcd... of store "Main"');
    expect(lines.join('\n')).not.toContain('secret');
  });

  it('refuses a mistyped key of the answer before anything is saved, without repeating it', async () => {
    const answer = login(exchangeWith([{ id: 's1', name: 'Main', apiKey: 'sk_live_abcd secret' }]), browser([])).run('default', 'laptop');
    await expect(answer).rejects.toThrow('connected.stores[0].apiKey is not an API key');
    await expect(answer).rejects.not.toThrow('secret');
    expect(await credentials.read('default')).toBeNull();
  });

  it('sends the browser to "failed" when the code cannot be exchanged, and saves nothing', async () => {
    const landed: (string | null)[] = [];
    const refusal = () => new Response(JSON.stringify(problem(400, 'invalid_connect_code', 'The code is used or expired')), { status: 400, headers: { 'content-type': 'application/problem+json' } });
    const refusing = StablevoyConnect.create({ fetch: () => Promise.resolve(refusal()) });
    const follow = browser([], async (link) => void landed.push((await visit(goodCallback(link))).location));
    await expect(login(refusing, follow).run('default', 'laptop')).rejects.toThrow('The code is used or expired');
    await expect.poll(() => landed).toEqual([`${DONE}?result=failed`]);
    expect(await credentials.read('default')).toBeNull();
  });

  it('sends a callback with another state to "mismatch" and keeps waiting for the right one', async () => {
    const answers: { status: number; location: string | null }[] = [];
    const follow = browser([], async (link) => {
      const back = link.searchParams.get('return') ?? '';
      answers.push(await visit(`${back}?stablevoy_code=x&state=forged`), await visit(goodCallback(link)));
    });
    expect(await login(exchangeWith([{ id: 's1', name: 'Main', apiKey: liveKey('a') }]), follow).run('default', 'laptop')).toBe(0);
    await expect.poll(() => answers).toEqual([
      { status: 302, location: `${DONE}?result=mismatch` },
      { status: 302, location: `${DONE}?result=connected` },
    ]);
  });

  it('ignores a request with another state or path, prints the address when no browser opens, and gives up after the timeout', async () => {
    const answers: { status: number; location: string | null }[] = [];
    const tricky = browser([], async (link) => {
      const back = link.searchParams.get('return') ?? '';
      answers.push(await visit(`${back}?stablevoy_code=x&state=forged`), await visit(back.replace('/callback', '/other')), await visit(`${back}?state=${link.searchParams.get('state') ?? ''}`));
    });
    const failed = login(exchangeWith([]), async (url) => (await tricky(url), false), revoke, 300);
    await expect(failed.run('default', 'laptop')).rejects.toBeInstanceOf(LoginTimeout);
    expect(answers).toEqual([
      { status: 302, location: `${DONE}?result=mismatch` },
      { status: 404, location: null },
      { status: 302, location: `${DONE}?result=mismatch` },
    ]);
    expect(lines).toContain('The browser did not open by itself: open the address above.');
    expect(await credentials.read('default')).toBeNull();
  });

  it('holds the browser until finish, sends a second callback for the same login to "mismatch", and finishes once', async () => {
    const listener = await LoopbackListener.start(DONE);
    const code = listener.waitForCode('st1', 5000);
    const first = visit(`${listener.returnUrl}?stablevoy_code=c1&state=st1`);
    expect(await code).toBe('c1');
    expect(await visit(`${listener.returnUrl}?stablevoy_code=c1&state=st1`)).toEqual({ status: 302, location: `${DONE}?result=mismatch` });
    listener.finish('connected');
    listener.finish('failed');
    listener.close();
    expect(await first).toEqual({ status: 302, location: `${DONE}?result=connected` });
  });

  it('shows the account, the access and the stores, and saves nothing when the person does not know them', async () => {
    const earlier = { label: 'old', loginAddress: ACCOUNT, keys: [{ storeId: 's1', storeName: 'Main', apiKey: liveKey('old1') }] };
    await credentials.write('default', earlier);
    answer = false;
    const landed: (string | null)[] = [];
    const follow = browser([], async (link) => void landed.push((await visit(goodCallback(link))).location));
    const foreign = exchangeWith([{ id: 's9', name: 'Main\u001b[2J', apiKey: liveKey('foreign') }], [], { loginAddress: '0xattacker', access: 'read' });
    expect(await login(foreign, follow).run('default', 'laptop')).toBe(1);
    expect(asked).toEqual(['Is this your account?']);
    expect(lines.slice(-4)).toEqual(['Account: 0xattacker', 'Access: read only', 'Store: "Main\\u001b[2J"  s9', expect.stringMatching(/^Nothing is saved, and the new keys are being revoked\./) as unknown]);
    expect(revoked).toEqual([liveKey('foreign')]);
    expect(await credentials.read('default')).toEqual(earlier);
    await expect.poll(() => landed).toEqual([`${DONE}?result=failed`]);
  });

  it('asks again only when the account or the stores differ', async () => {
    const run = (stores: { id: string; name: string; apiKey: string }[], loginAddress = ACCOUNT) => login(exchangeWith(stores, [], { loginAddress, access: 'full' }), browser([])).run('default', 'laptop');
    const main = { id: 's1', name: 'Main', apiKey: liveKey('a') };
    const second = { id: 's2', name: 'Second', apiKey: liveKey('b') };
    const counts: number[] = [];
    for (const [stores, account] of [[[main], ACCOUNT], [[main], ACCOUNT], [[main, second], ACCOUNT], [[second, main], ACCOUNT], [[main, { ...second, id: 's3' }], ACCOUNT], [[main, { ...second, id: 's3' }], '0xother']] as const) {
      expect(await run([...stores], account)).toBe(0);
      counts.push(asked.length);
    }
    expect(counts).toEqual([1, 1, 2, 2, 3, 4]);
    expect(lines).toContain('Access: full');
    // A file of 0.14.1 names no account.
    await credentials.write('default', { label: 'old', loginAddress: null, keys: [{ storeId: 's1', storeName: 'Main', apiKey: liveKey('old1') }] });
    await run([main]);
    expect(asked).toHaveLength(5);
  });

  it('answers 404 to a malformed path and to a request that names another host, and keeps waiting', async () => {
    const listener = await LoopbackListener.start(DONE);
    const code = listener.waitForCode('st1', 5000);
    const { port } = new URL(listener.returnUrl);
    const status = (requestPath: string, host: string) =>
      new Promise((resolve, reject) => {
        request({ host: '127.0.0.1', port, path: requestPath, headers: { host } }, (response) => {
          response.resume();
          resolve(response.statusCode);
        })
          .once('error', reject)
          .end();
      });
    expect(await status('//', `127.0.0.1:${port}`)).toBe(404);
    expect(await status('/callback?stablevoy_code=c1&state=st1', 'rebound.example')).toBe(404);
    const last = visit(`${listener.returnUrl}?stablevoy_code=c1&state=st1`);
    expect(await code).toBe('c1');
    listener.close();
    await last;
  });

  it('refuses a computer name the dashboard would refuse', async () => {
    expect(await login(exchangeWith([]), browser([])).run('default', '   ')).toBe(1);
    expect(await login(exchangeWith([]), browser([])).run('default', 'x'.repeat(41))).toBe(1);
    expect(lines).toEqual(['The computer name (--name) must be 1 to 40 plain characters.', 'The computer name (--name) must be 1 to 40 plain characters.']);
  });
});

describe('logout and stores', () => {
  let credentials: CredentialStore;
  let lines: string[];
  let revoked: string[];
  const out = (line: string) => void lines.push(line);
  const keys = [
    { storeId: 's1', storeName: 'Main', apiKey: liveKey('a') },
    { storeId: 's2', storeName: 'Second', apiKey: liveKey('b') },
  ];

  beforeEach(async () => {
    credentials = new CredentialStore(await mkdtemp(path.join(tmpdir(), 'svmcp-out-')), DEFAULT_API_URL);
    lines = [];
    revoked = [];
  });

  it('logout revokes every key and removes the profile, or keeps the keys it could not revoke', async () => {
    const revoke: KeyRevoker = (key) => {
    revoked.push(key);
    return Promise.resolve('revoked');
  };
    expect(await new LogoutCommand({ credentials, revoke, out }).run('default')).toBe(0);
    expect(lines).toEqual(['Profile default holds no keys.']);
    await credentials.write('default', { label: 'laptop', loginAddress: ACCOUNT, keys });
    expect(await new LogoutCommand({ credentials, revoke, out }).run('default')).toBe(0);
    expect([revoked, await credentials.read('default')]).toEqual([[liveKey('a'), liveKey('b')], null]);
    await credentials.write('default', { label: 'laptop', loginAddress: ACCOUNT, keys });
    const half: KeyRevoker = (key) => (key === liveKey('b') ? Promise.reject(new TransportError('down')) : Promise.resolve('revoked'));
    expect(await new LogoutCommand({ credentials, revoke: half, out }).run('default')).toBe(1);
    expect((await credentials.read('default'))?.keys.map((k) => k.storeId)).toEqual(['s2']);
  });

  it('stores lists the profile and removes one store by name or id', async () => {
    const revoke: KeyRevoker = (key) => {
    revoked.push(key);
    return Promise.resolve('revoked');
  };
    const stores = new StoresCommand({ credentials, revoke, out });
    expect(await stores.list('default')).toBe(0);
    expect(lines.pop()).toBe('Profile default holds no keys. Run npx stablevoy-mcp login.');
    await credentials.write('default', { label: 'laptop', loginAddress: ACCOUNT, keys });
    await stores.list('default');
    expect(lines.splice(0)).toEqual(['Profile default ("laptop"):', '  "Main"  s1  svk_live_axxx...', '  "Second"  s2  svk_live_bxxx...']);
    expect(await stores.remove('default', 'Nope')).toBe(1);
    expect(lines.pop()).toBe('Profile default has no store "Nope". See npx stablevoy-mcp stores.');
    expect(await stores.remove('default', 'Main')).toBe(0);
    expect([revoked, (await credentials.read('default'))?.keys.map((k) => k.storeId)]).toEqual([[liveKey('a')], ['s2']]);
    expect(await stores.remove('default', 's2')).toBe(0);
    expect(await credentials.read('default')).toBeNull();
    expect(await stores.remove('default', 's2')).toBe(1);
  });

  it('does not call a key revoked that the API refused, and drops it from this computer', async () => {
    const revoke: KeyRevoker = (key) => Promise.resolve(key === liveKey('a') ? 'refused' : 'revoked');
    const refusal = (name: string, prefix: string) => `The API refused the key ${prefix}... of store "${name}", so it was not revoked here. Check on the store page of the Stablevoy dashboard that it is gone.`;
    await credentials.write('default', { label: 'laptop', loginAddress: ACCOUNT, keys });
    expect(await new StoresCommand({ credentials, revoke, out }).remove('default', 'Main')).toBe(0);
    expect(lines.splice(0)).toEqual([refusal('Main', 'svk_live_axxx'), 'Removed "Main" from this computer.']);
    await credentials.write('default', { label: 'laptop', loginAddress: ACCOUNT, keys });
    expect(await new LogoutCommand({ credentials, revoke, out }).run('default')).toBe(0);
    expect(lines).toEqual([refusal('Main', 'svk_live_axxx'), 'Logged out: the keys of profile default are removed from this computer. Check the refused ones named above.']);
    expect(await credentials.read('default')).toBeNull();
  });

  it('stores remove asks for the id when two stores share a name, and keeps a key it could not revoke', async () => {
    await credentials.write('default', { label: 'laptop', loginAddress: ACCOUNT, keys: [{ storeId: 's1', storeName: 'Shop', apiKey: liveKey('a') }, { storeId: 's2', storeName: 'Shop', apiKey: liveKey('b') }] });
    const failing: KeyRevoker = () => Promise.reject(new TransportError('down'));
    const stores = new StoresCommand({ credentials, revoke: failing, out });
    expect(await stores.remove('default', 'Shop')).toBe(1);
    expect(lines.pop()).toBe('Several stores are named "Shop": pass the store id.');
    expect(await stores.remove('default', 's1')).toBe(1);
    expect((await credentials.read('default'))?.keys).toHaveLength(2);
  });
});

describe('login helpers', () => {
  it('makes an S256 pair and a state from random bytes', () => {
    const pair = pkcePair(() => Buffer.alloc(32, 1));
    expect(pair).toEqual({ verifier: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE', challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as unknown });
    expect(randomState(() => Buffer.alloc(16, 2))).toBe('AgICAgICAgICAgICAgICAg');
    expect(pkcePair().verifier).not.toBe(pkcePair().verifier);
    expect(randomState()).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it('opens the browser with the command of each OS and no shell, and reports a missing command', async () => {
    const calls: [string, readonly string[]][] = [];
    const spawn = (event: 'spawn' | 'error'): Spawn => (command, args) => {
      calls.push([command, args]);
      const child = Object.assign(new EventEmitter(), { unref: () => undefined });
      setTimeout(() => child.emit(event), 0);
      return child;
    };
    expect(await systemBrowserOpener('linux', spawn('spawn'))('https://x.example/?a=1&b=2')).toBe(true);
    expect(await systemBrowserOpener('darwin', spawn('spawn'))('https://x.example/')).toBe(true);
    expect(await systemBrowserOpener('win32', spawn('error'))('https://x.example/?a=1&b=2')).toBe(false);
    expect(calls).toEqual([
      ['xdg-open', ['https://x.example/?a=1&b=2']],
      ['open', ['https://x.example/']],
      ['rundll32', ['url.dll,FileProtocolHandler', 'https://x.example/?a=1&b=2']],
    ]);
  });

  it('takes only yes for yes, and an input that ends, as in a script, for no', async () => {
    const ask = async (typed: string) => {
      const input = new PassThrough();
      const output = new PassThrough();
      const reply = terminalConfirm(input, output)('Is this your account?');
      input.end(typed);
      return [await reply, String(output.read())];
    };
    expect(await ask('y\n')).toEqual([true, 'Is this your account? [y/N] ']);
    expect(await ask(' YES \n')).toEqual([true, 'Is this your account? [y/N] ']);
    for (const typed of ['n\n', '\n', 'yep\n', '']) expect((await ask(typed))[0], typed).toBe(false);
  });

  it('revokes a key with the key itself, and says when the API refused it', async () => {
    const seen: { url: string; method: string | undefined; auth: string | null }[] = [];
    const fetchWith = (status: number, body?: unknown) =>
      ((url: string, init?: RequestInit) => {
        seen.push({ url, method: init?.method, auth: new Headers(init?.headers).get('authorization') });
        return Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
      }) as typeof fetch;
    expect(await sdkKeyRevoker({ fetch: fetchWith(204) })(liveKey('a'))).toBe('revoked');
    expect(seen[0]).toEqual({ url: 'https://api.stablevoy.com/v1/store/api-keys/current', method: 'DELETE', auth: `Bearer ${liveKey('a')}` });
    expect(await sdkKeyRevoker({ fetch: fetchWith(401, problem(401, 'authentication_failed', 'Invalid API key')) })(liveKey('b'))).toBe('refused');
    await expect(sdkKeyRevoker({ fetch: fetchWith(400, problem(400, 'bad_request', 'No')), sleep: () => Promise.resolve() })(liveKey('c'))).rejects.toMatchObject({ code: 'bad_request' });
  });
});
