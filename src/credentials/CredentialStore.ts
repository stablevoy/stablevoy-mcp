import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { checkApiKey } from 'stablevoy';
import { DEFAULT_API_URL } from '../config/Config.js';
import { McpConfigError } from '../config/McpConfigError.js';
import { preparePrivateFolder } from './PrivateFolder.js';
import type { ProfileCredentials, StoredKey } from './StoredKey.js';

const FORMAT = 1;

/**
 * The keys of a login, one file per profile in the user's config folder, readable by the user only (folder 0700, file
 * 0600 where the OS has modes). Written to a temporary file and renamed, so a crash never leaves half a file. The file
 * names the API the keys belong to, and they are never read for another one; a file without it is of the default API.
 */
export class CredentialStore {
  constructor(
    private readonly dir: string,
    private readonly apiUrl: string,
  ) {}

  fileOf(profile: string): string {
    return path.join(this.dir, `${profile}.json`);
  }

  async read(profile: string): Promise<ProfileCredentials | null> {
    let raw: string;
    try {
      raw = await readFile(this.fileOf(profile), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
    const { apiUrl, credentials } = CredentialStore.parse(raw, this.fileOf(profile));
    if (apiUrl !== this.apiUrl) throw new McpConfigError(`The keys of profile ${profile} belong to ${apiUrl} and are not sent to ${this.apiUrl}. Set STABLEVOY_API_URL to the address of the keys, or use another profile.`);
    return credentials;
  }

  /** A key read() would refuse is refused here, before the file is touched. */
  async write(profile: string, credentials: ProfileCredentials): Promise<void> {
    const unknown = credentials.keys.find((key) => checkApiKey(key.apiKey) !== 'ok');
    if (unknown !== undefined) throw new McpConfigError(`The key of store "${unknown.storeName}" has a format this version does not know, so nothing was saved. Update stablevoy-mcp and try again.`);
    await preparePrivateFolder(this.dir);
    const file = this.fileOf(profile);
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      // Opened exclusively: a file or a link planted under this name is refused, never written through.
      await writeFile(temporary, `${JSON.stringify({ format: FORMAT, apiUrl: this.apiUrl, ...credentials }, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
      await rename(temporary, file);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  async remove(profile: string): Promise<void> {
    await rm(this.fileOf(profile), { force: true });
  }

  private static parse(raw: string, file: string): { apiUrl: string; credentials: ProfileCredentials } {
    const broken = new McpConfigError(`${file} is not a stablevoy-mcp credentials file. Delete it and run npx stablevoy-mcp login again. The keys of a deleted file stay active: revoke them on the store page of the Stablevoy dashboard.`);
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      throw broken;
    }
    if (typeof data !== 'object' || data === null) throw broken;
    // The files of 0.14.1 and earlier have no apiUrl and no loginAddress.
    const { format, label, keys, apiUrl = DEFAULT_API_URL, loginAddress = null } = data as Record<string, unknown>;
    if (typeof apiUrl !== 'string' || (loginAddress !== null && typeof loginAddress !== 'string')) throw broken;
    if (format !== FORMAT || typeof label !== 'string' || !Array.isArray(keys) || keys.length === 0) throw broken;
    const parsed: StoredKey[] = [];
    for (const key of keys as unknown[]) {
      const { storeId, storeName, apiKey } = (typeof key === 'object' && key !== null ? key : {}) as Record<string, unknown>;
      if (typeof storeId !== 'string' || typeof storeName !== 'string' || typeof apiKey !== 'string' || checkApiKey(apiKey) !== 'ok') throw broken;
      parsed.push({ storeId, storeName, apiKey });
    }
    return { apiUrl, credentials: { label, loginAddress, keys: parsed } };
  }
}
