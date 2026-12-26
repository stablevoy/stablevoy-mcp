import { errorText } from '../tools/ToolError.js';
import type { StoredKey } from '../credentials/StoredKey.js';
import type { KeyRevoker } from './KeyRevoker.js';
import { keyPrefix, type Output } from './Output.js';

/** The keys that were not revoked: `failed` may still work, `refused` are ones the API no longer accepts. */
export interface RevokeResult {
  readonly failed: readonly StoredKey[];
  readonly refused: readonly StoredKey[];
}

/** Revokes each key and says which could not be, so the merchant looks at those in the dashboard; never hides one. */
export async function revokeKeys(keys: readonly StoredKey[], revoke: KeyRevoker, out: Output): Promise<RevokeResult> {
  const failed: StoredKey[] = [];
  const refused: StoredKey[] = [];
  for (const key of keys) {
    const name = `the key ${keyPrefix(key.apiKey)}... of store "${key.storeName}"`;
    try {
      if ((await revoke(key.apiKey)) === 'revoked') continue;
      refused.push(key);
      out(`The API refused ${name}, so it was not revoked here. Check on the store page of the Stablevoy dashboard that it is gone.`);
    } catch (error) {
      failed.push(key);
      out(`Could not revoke ${name}: ${errorText(error)} Revoke it on the store page of the Stablevoy dashboard.`);
    }
  }
  return { failed, refused };
}
