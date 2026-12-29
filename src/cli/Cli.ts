import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Stablevoy } from 'stablevoy';
import type { Config } from '../config/Config.js';
import { McpConfigError } from '../config/McpConfigError.js';
import type { CredentialStore } from '../credentials/CredentialStore.js';
import type { ProfileLock } from '../credentials/ProfileLock.js';
import type { DocsLibrary } from '../docs/DocsLibrary.js';
import type { LoginCommand } from '../login/LoginCommand.js';
import type { LogoutCommand } from '../login/LogoutCommand.js';
import type { Output } from '../login/Output.js';
import type { StoresCommand } from '../login/StoresCommand.js';
import { createServer } from '../server/ServerFactory.js';
import { promptsFor } from '../prompts/promptsFor.js';
import type { DocsResources } from '../resources/DocsResources.js';
import { toolsFor } from '../server/toolsFor.js';
import { StoreClient } from '../stores/StoreClient.js';
import { StoreClients } from '../stores/StoreClients.js';
import type { InvoicePresenter } from '../tools/InvoicePresenter.js';
import type { Pause } from '../tools/TestWebhookTool.js';
import { parseArguments, USAGE } from './Arguments.js';

export const SERVER_NAME = 'stablevoy-mcp';

/** What the CLI needs; main.ts builds the production one. */
export interface CliDeps {
  readonly config: Config;
  readonly version: string;
  readonly hostname: string;
  readonly credentials: CredentialStore;
  /** Held by every command that changes a profile. */
  readonly lock: ProfileLock;
  readonly login: LoginCommand;
  readonly logout: LogoutCommand;
  readonly stores: StoresCommand;
  /** The documentation the docs tools read; they work without a key. */
  readonly docs: DocsLibrary;
  /** The same documentation as MCP resources. */
  readonly docsResources: DocsResources;
  /** Turns invoices into tool answers. */
  readonly invoices: InvoicePresenter;
  /** How test_webhook waits between two reads. */
  readonly pause: Pause;
  /** An SDK client for one store key. */
  readonly sdkFor: (apiKey: string) => Stablevoy;
  /** Connects the server to its transport (stdio in production) and resolves when it is running. */
  readonly serve: (server: McpServer) => Promise<void>;
  readonly out: Output;
}

/** Runs one command line; returns the exit code. A setup problem is printed, never a stack trace or a key. */
export class Cli {
  constructor(private readonly deps: CliDeps) {}

  async run(argv: readonly string[]): Promise<number> {
    try {
      const command = parseArguments(argv);
      if (command.kind === 'help') {
        this.deps.out(USAGE);
        return 0;
      }
      for (const notice of this.deps.config.addressNotices) this.deps.out(notice);
      const profile = command.kind === 'serve' ? this.deps.config.profile : (command.profile ?? this.deps.config.profile);
      switch (command.kind) {
        case 'login':
          return await this.deps.lock.hold(profile, () => this.deps.login.run(profile, command.name ?? this.deps.hostname.slice(0, 40)));
        case 'logout':
          return await this.deps.lock.hold(profile, () => this.deps.logout.run(profile));
        case 'stores':
          return await this.deps.stores.list(profile);
        case 'stores-remove':
          return await this.deps.lock.hold(profile, () => this.deps.stores.remove(profile, command.store));
        case 'serve': {
          const stores = await this.storeClients();
          const signedIn = stores !== null;
          const parts = { tools: toolsFor(stores, this.deps.config.readOnly, this.deps.docs, this.deps.invoices, this.deps.pause), prompts: promptsFor(signedIn), docs: this.deps.docsResources };
          await this.deps.serve(createServer(SERVER_NAME, this.deps.version, parts, signedIn));
          return 0;
        }
      }
    } catch (error) {
      if (!(error instanceof McpConfigError)) throw error;
      this.deps.out(error.message);
      return 1;
    }
  }

  /**
   * The store keys, or null when there is no login and no STABLEVOY_API_KEY: the server then lists every tool, the store
   * tools answering not_signed_in, and says so in its instructions (spec SPEC-mcp-prompts-resources 2). A broken key
   * file still fails loudly.
   */
  private async storeClients(): Promise<StoreClients | null> {
    const { source } = this.deps.config;
    if (source.kind === 'key') return new StoreClients([new StoreClient(this.deps.sdkFor(source.apiKey), null)]);
    const saved = await this.deps.credentials.read(source.profile);
    if (saved === null) {
      this.deps.out(`No Stablevoy key: the store tools answer not_signed_in, the documentation works. Run npx stablevoy-mcp login, or set STABLEVOY_API_KEY in the MCP client config.`);
      return null;
    }
    return new StoreClients(saved.keys.map((key) => new StoreClient(this.deps.sdkFor(key.apiKey), { id: key.storeId, name: key.storeName })));
  }
}
