import type { ConnectedApp, StablevoyConnect } from 'stablevoy';
import type { CredentialStore } from '../credentials/CredentialStore.js';
import type { ProfileCredentials } from '../credentials/StoredKey.js';
import type { BrowserOpener } from './BrowserOpener.js';
import type { Confirm } from './Confirm.js';
import type { KeyRevoker } from './KeyRevoker.js';
import type { Output } from './Output.js';
import type { LoopbackListener } from './LoopbackListener.js';
import { pkcePair, randomState } from './Pkce.js';
import { revokeKeys } from './RevokeKeys.js';

const LABEL = /^[\x20-\x7e]{1,40}$/;
export const LOGIN_TIMEOUT_MS = 5 * 60_000;

/**
 * npx stablevoy-mcp login (spec SPEC-mcp-server 10.2): the merchant approves this computer for a set of stores in the
 * dashboard, the browser brings the code back to the loopback listener, and the code becomes one key per store. The
 * selection replaces what the profile held: the new keys are saved first, then every old key of the profile is revoked.
 * New keys that cannot be saved are revoked at once, and the old ones stay. The same happens when the person does not
 * recognise the account: another program on the computer can read the address of the approval page and approve it first
 * with an account of its own, so an account or a set of stores that is new to the profile is shown and confirmed.
 */
export class LoginCommand {
  constructor(
    private readonly deps: {
      readonly credentials: CredentialStore;
      readonly connect: StablevoyConnect;
      readonly revoke: KeyRevoker;
      readonly listen: () => Promise<LoopbackListener>;
      readonly openBrowser: BrowserOpener;
      readonly confirm: Confirm;
      readonly connectUrl: string;
      readonly out: Output;
      readonly timeoutMs: number;
    },
  ) {}

  /** Exit code: 0 when everything worked, 1 when the login failed or an old key could not be revoked. */
  async run(profile: string, label: string): Promise<number> {
    const { out } = this.deps;
    const name = label.trim();
    if (!LABEL.test(name)) {
      out('The computer name (--name) must be 1 to 40 plain characters.');
      return 1;
    }
    const before = await this.deps.credentials.read(profile);
    const listener = await this.deps.listen();
    try {
      const pkce = pkcePair();
      const state = randomState();
      const link = new URL(this.deps.connectUrl);
      link.search = new URLSearchParams({
        return: listener.returnUrl,
        state,
        code_challenge: pkce.challenge,
        code_challenge_method: 'S256',
        label: name,
        ...(before === null ? {} : { stores: before.keys.map((k) => k.storeId).join(',') }),
      }).toString();
      out(`Approve this computer in your browser: ${link.toString()}`);
      if (!(await this.deps.openBrowser(link.toString()))) out('The browser did not open by itself: open the address above.');
      out('Then come back here: a new account or a new set of stores is confirmed in this window before anything is saved.');
      const code = await listener.waitForCode(state, this.deps.timeoutMs);
      const connected = await this.deps.connect.exchangeApp({ code, codeVerifier: pkce.verifier });
      const received: ProfileCredentials = { label: name, loginAddress: connected.loginAddress, keys: connected.stores.map((s) => ({ storeId: s.storeId, storeName: s.storeName, apiKey: s.apiKey })) };
      if (!LoginCommand.isKnown(before, received) && !(await this.isRecognised(connected))) {
        out('Nothing is saved, and the new keys are being revoked. If you approved with another account than the one above, another program on this computer may have answered first.');
        await revokeKeys(received.keys, this.deps.revoke, out);
        return 1;
      }
      await this.save(profile, received);
      // Only once the keys are saved; any failure before this reaches the browser as "failed" through close().
      listener.finish('connected');
      out(`Connected ${connected.stores.map((s) => `"${s.storeName}"`).join(', ')} of account ${connected.loginAddress} as "${name}" (profile ${profile}).`);
      if (before === null) return 0;
      return (await revokeKeys(before.keys, this.deps.revoke, out)).failed.length === 0 ? 0 : 1;
    } finally {
      listener.close();
    }
  }

  /** The account and the stores the profile already held. */
  private static isKnown(before: ProfileCredentials | null, received: ProfileCredentials): boolean {
    if (before?.loginAddress !== received.loginAddress) return false;
    const held = new Set(before.keys.map((k) => k.storeId));
    return held.size === received.keys.length && received.keys.every((k) => held.has(k.storeId));
  }

  private async isRecognised(connected: ConnectedApp): Promise<boolean> {
    this.deps.out(`Account: ${connected.loginAddress}`);
    this.deps.out(`Access: ${connected.access === 'read' ? 'read only' : connected.access}`);
    // JSON quoting: a store name comes from the account and must not control the terminal.
    for (const store of connected.stores) this.deps.out(`Store: ${JSON.stringify(store.storeName)}  ${store.storeId}`);
    return await this.deps.confirm('Is this your account?');
  }

  private async save(profile: string, received: ProfileCredentials): Promise<void> {
    try {
      await this.deps.credentials.write(profile, received);
    } catch (error) {
      this.deps.out('The new keys could not be saved, so they are being revoked.');
      await revokeKeys(received.keys, this.deps.revoke, this.deps.out);
      throw error;
    }
  }
}
