import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { CredentialStore } from '../src/credentials/CredentialStore.js';
import { liveKey } from './support/keys.js';

describe('credentials of a login', () => {
  let dir: string;
  let store: CredentialStore;
  const saved = { label: 'laptop', keys: [{ storeId: 's1', storeName: 'Main', apiKey: liveKey('a') }, { storeId: 's2', storeName: 'Older', apiKey: 'sk_live_b' }] };

  beforeEach(async () => {
    dir = path.join(await mkdtemp(path.join(tmpdir(), 'svmcp-')), 'nested');
    store = new CredentialStore(dir);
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
    for (const bad of ['not json', 'null', JSON.stringify({ ...good, format: 2 }), JSON.stringify({ ...good, keys: [] }), JSON.stringify({ ...good, keys: [{ storeId: 's1', storeName: 'Main', apiKey: 'pk_x' }] }), JSON.stringify({ ...good, keys: [null] }), ...['sk_live_a b', liveKey('a').slice(0, -1), 7].map((apiKey) => JSON.stringify({ ...good, keys: [{ storeId: 's1', storeName: 'Main', apiKey }] }))]) {
      await writeFile(file, bad);
      await expect(store.read('default')).rejects.toThrow(/is not a stablevoy-mcp credentials file\. Delete it .* The keys of a deleted file stay active: revoke them/);
    }
  });

  it('reads the file 0.13.0 wrote with a key of the current format', async () => {
    await store.write('default', saved);
    await writeFile(store.fileOf('default'), `{\n  "format": 1,\n  "label": "laptop",\n  "keys": [\n    {\n      "storeId": "s1",\n      "storeName": "Main",\n      "apiKey": "${liveKey('a')}"\n    }\n  ]\n}\n`);
    expect(await store.read('default')).toEqual({ label: 'laptop', keys: [saved.keys[0]] });
  });

  it('refuses to write a key it could not read back, and leaves the file as it was', async () => {
    await store.write('default', saved);
    await expect(store.write('default', { label: 'new', keys: [{ storeId: 's9', storeName: 'Bad', apiKey: `${liveKey('a')}x` }] })).rejects.toThrow('The key of store "Bad" has a format this version does not know');
    expect(await store.read('default')).toEqual(saved);
  });

  it('passes on a read error other than a missing file', async () => {
    await writeFile(path.join(path.dirname(dir), 'nested'), 'a file where the folder should be');
    await expect(new CredentialStore(path.join(path.dirname(dir), 'nested')).read('default')).rejects.toMatchObject({ code: 'ENOTDIR' });
  });
});
