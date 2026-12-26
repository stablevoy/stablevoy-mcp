import { spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_API_URL } from '../src/config/Config.js';
import { CredentialStore } from '../src/credentials/CredentialStore.js';
import { ProfileLock } from '../src/credentials/ProfileLock.js';
import { ACCOUNT, liveKey } from './support/keys.js';

describe('credentials of a login', () => {
  let dir: string;
  let store: CredentialStore;
  const saved = { label: 'laptop', loginAddress: ACCOUNT, keys: [{ storeId: 's1', storeName: 'Main', apiKey: liveKey('a') }, { storeId: 's2', storeName: 'Older', apiKey: 'sk_live_b' }] };

  beforeEach(async () => {
    dir = path.join(await mkdtemp(path.join(tmpdir(), 'svmcp-')), 'nested');
    store = new CredentialStore(dir, DEFAULT_API_URL);
  });

  it('writes a profile readable by the user only, reads it back and removes it', async () => {
    expect(await store.read('default')).toBeNull();
    await store.write('default', saved);
    expect(await store.read('default')).toEqual(saved);
    expect((await stat(store.fileOf('default'))).mode & 0o777).toBe(0o600);
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
    await store.remove('default');
    expect(await store.read('default')).toBeNull();
    await store.remove('default');
  });

  it('refuses a file it did not write instead of guessing', async () => {
    await store.write('default', saved);
    const file = store.fileOf('default');
    const good = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
    for (const bad of ['not json', 'null', JSON.stringify({ ...good, format: 2 }), JSON.stringify({ ...good, apiUrl: 7 }), JSON.stringify({ ...good, loginAddress: 7 }), JSON.stringify({ ...good, keys: [] }), JSON.stringify({ ...good, keys: [{ storeId: 's1', storeName: 'Main', apiKey: 'pk_x' }] }), JSON.stringify({ ...good, keys: [null] }), ...['sk_live_a b', liveKey('a').slice(0, -1), 7].map((apiKey) => JSON.stringify({ ...good, keys: [{ storeId: 's1', storeName: 'Main', apiKey }] }))]) {
      await writeFile(file, bad);
      await expect(store.read('default')).rejects.toThrow(/is not a stablevoy-mcp credentials file\. Delete it .* The keys of a deleted file stay active: revoke them/);
    }
  });

  it('reads the file 0.13.0 wrote with a key of the current format', async () => {
    await store.write('default', saved);
    await writeFile(store.fileOf('default'), `{\n  "format": 1,\n  "label": "laptop",\n  "keys": [\n    {\n      "storeId": "s1",\n      "storeName": "Main",\n      "apiKey": "${liveKey('a')}"\n    }\n  ]\n}\n`);
    expect(await store.read('default')).toEqual({ label: 'laptop', loginAddress: null, keys: [saved.keys[0]] });
  });

  it('refuses to write a key it could not read back, and leaves the file as it was', async () => {
    await store.write('default', saved);
    await expect(store.write('default', { label: 'new', loginAddress: ACCOUNT, keys: [{ storeId: 's9', storeName: 'Bad', apiKey: `${liveKey('a')}x` }] })).rejects.toThrow('The key of store "Bad" has a format this version does not know');
    expect(await store.read('default')).toEqual(saved);
  });

  it('takes the rights of others off a folder that is there already, and leaves nothing behind when a write fails', async () => {
    await mkdir(dir, { recursive: true });
    await chmod(dir, 0o755);
    await store.write('default', saved);
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
    // A folder where the file should be: the last step, the rename, fails.
    await mkdir(store.fileOf('work'));
    await expect(store.write('work', saved)).rejects.toMatchObject({ code: 'EISDIR' });
    expect((await readdir(dir)).sort()).toEqual(['default.json', 'work.json']);
  });

  it('never gives the keys to another API address than the one they were made for', async () => {
    const other = new CredentialStore(dir, 'https://api.example.com');
    await store.write('default', saved);
    await expect(other.read('default')).rejects.toThrow('The keys of profile default belong to https://api.stablevoy.com and are not sent to https://api.example.com.');
    await other.write('work', saved);
    expect(await other.read('work')).toEqual(saved);
    await expect(store.read('work')).rejects.toThrow('belong to https://api.example.com');
  });

  it('passes on a read error other than a missing file', async () => {
    await writeFile(path.join(path.dirname(dir), 'nested'), 'a file where the folder should be');
    await expect(new CredentialStore(path.join(path.dirname(dir), 'nested'), DEFAULT_API_URL).read('default')).rejects.toMatchObject({ code: 'ENOTDIR' });
  });
});

describe('the lock of a profile', () => {
  let dir: string;
  let lock: ProfileLock;
  const file = () => path.join(dir, 'default.lock');

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'svmcp-lock-'));
    lock = new ProfileLock(dir);
  });

  it('lets one command at a time change a profile, and is gone after it, also when the command fails', async () => {
    await lock.hold('default', async () => {
      expect(await readFile(file(), 'utf8')).toBe(String(process.pid));
      await expect(lock.hold('default', () => Promise.resolve())).rejects.toThrow(`Another stablevoy-mcp command is working on profile default. Finish it first. If none is running, delete ${file()}.`);
      expect(await lock.hold('work', () => Promise.resolve('other profile'))).toBe('other profile');
    });
    await expect(lock.hold('default', () => Promise.reject(new Error('stopped')))).rejects.toThrow('stopped');
    expect(await readdir(dir)).toEqual([]);
  });

  it('takes over the lock of a process that is gone, and not one it cannot read or of a process it may not signal', async () => {
    const { pid } = spawnSync(process.execPath, ['--version']);
    await writeFile(file(), String(pid));
    expect(await lock.hold('default', () => Promise.resolve('taken over'))).toBe('taken over');
    for (const held of ['', 'x', '1']) {
      await writeFile(file(), held);
      await expect(lock.hold('default', () => Promise.resolve())).rejects.toThrow('Another stablevoy-mcp command');
    }
  });

  it('gives way when another command takes over a stale lock first', async () => {
    const { pid } = spawnSync(process.execPath, ['--version']);
    await writeFile(file(), String(pid));
    const results = await Promise.allSettled([1, 2, 3, 4].map(() => lock.hold('default', () => new Promise((resolve) => setTimeout(resolve, 50)))));
    expect(results.some((r) => r.status === 'fulfilled')).toBe(true);
  });

  it('passes on an error other than a lock that is there', async () => {
    await expect(lock.hold('no/such/folder', () => Promise.resolve())).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
