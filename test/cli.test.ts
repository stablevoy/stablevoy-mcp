import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { StablevoyConnect } from 'stablevoy';
import { parseArguments, USAGE } from '../src/cli/Arguments.js';
import { Cli, type CliDeps } from '../src/cli/Cli.js';
import { configFrom, DEFAULT_API_URL } from '../src/config/Config.js';
import { CredentialStore } from '../src/credentials/CredentialStore.js';
import { ProfileLock } from '../src/credentials/ProfileLock.js';
import { LoginCommand } from '../src/login/LoginCommand.js';
import { LogoutCommand } from '../src/login/LogoutCommand.js';
import { SERVER_INSTRUCTIONS } from '../src/server/ServerFactory.js';
import { NOT_SIGNED_IN, NOT_SIGNED_IN_ERROR } from '../src/server/SignInNotice.js';
import { DocsResources } from '../src/resources/DocsResources.js';
import { InvoicePresenter } from '../src/tools/InvoicePresenter.js';
import { fakeDocs } from './support/FakeSite.js';
import { LoopbackListener } from '../src/login/LoopbackListener.js';
import { StoresCommand } from '../src/login/StoresCommand.js';
import { fakeStablevoy } from './support/FakeApi.js';
import { connectClient, textOf } from './support/McpHarness.js';
import { ACCOUNT, liveKey } from './support/keys.js';
import { example } from './support/openApi.js';
import { noPause } from './support/noPause.js';

describe('command line', () => {
  it('reads every command and refuses anything unknown', () => {
    expect(parseArguments([])).toEqual({ kind: 'serve' });
    expect(parseArguments(['login', '--name', 'laptop', '--profile', 'work'])).toEqual({ kind: 'login', profile: 'work', name: 'laptop' });
    expect(parseArguments(['logout'])).toEqual({ kind: 'logout', profile: null });
    expect(parseArguments(['stores', '--profile', 'work'])).toEqual({ kind: 'stores', profile: 'work' });
    expect(parseArguments(['stores', 'remove', 'Main'])).toEqual({ kind: 'stores-remove', profile: null, store: 'Main' });
    expect(parseArguments(['--help'])).toEqual({ kind: 'help' });
    expect(() => parseArguments(['login', '--name'])).toThrow('--name needs a value');
    expect(() => parseArguments(['login', '--name', '--profile'])).toThrow('--name needs a value');
    expect(() => parseArguments(['--verbose'])).toThrow('Unknown option --verbose');
    expect(() => parseArguments(['logout', '--name', 'x'])).toThrow('--name is only for login');
    expect(() => parseArguments(['--profile', 'work'])).toThrow('STABLEVOY_MCP_PROFILE');
    expect(() => parseArguments(['stores', 'remove'])).toThrow('Unknown command "stores remove"');
    expect(() => parseArguments(['revoke'])).toThrow('Unknown command "revoke"');
    expect(() => parseArguments(['stores', '--profile', 'BAD'])).toThrow('Profile "BAD"');
  });
});

describe('the CLI', () => {
  let credentials: CredentialStore;
  let lock: ProfileLock;
  let lines: string[];
  let served: McpServer[];
  let calls: string[];

  const deps = (env: Record<string, string> = {}): CliDeps => {
    const config = configFrom(env);
    const out = (line: string) => void lines.push(line);
    const revoke = () => Promise.resolve('revoked' as const);
    const stores = new StoresCommand({ credentials, revoke, out });
    const login = new LoginCommand({ credentials, connect: StablevoyConnect.create(), revoke, listen: () => LoopbackListener.start(config.loginDoneUrl), openBrowser: () => Promise.resolve(true), confirm: () => Promise.resolve(true), connectUrl: config.connectUrl, out, timeoutMs: 10 });
    return {
      config,
      version: '0.1.0',
      hostname: 'h'.repeat(50),
      credentials,
      lock,
      docs: fakeDocs().docs,
      docsResources: new DocsResources(fakeDocs().docs),
      login: Object.assign(login, { run: (profile: string, name: string) => Promise.resolve((calls.push(`login ${profile} ${name}`), 0)) }),
      logout: Object.assign(new LogoutCommand({ credentials, revoke, out }), { run: (profile: string) => Promise.resolve((calls.push(`logout ${profile}`), 0)) }),
      stores: Object.assign(stores, { list: (profile: string) => Promise.resolve((calls.push(`stores ${profile}`), 0)), remove: (profile: string, store: string) => Promise.resolve((calls.push(`remove ${profile} ${store}`), 0)) }),
      invoices: new InvoicePresenter(config.siteUrl),
      pause: noPause,
      sdkFor: (apiKey) => fakeStablevoy({ 'GET /v1/store': () => ({ status: 200, body: { ...example('GET', '/v1/store', 200), id: apiKey, name: `Store ${apiKey}` } }) }, apiKey).api,
      serve: (server) => {
        served.push(server);
        return Promise.resolve();
      },
      out,
    };
  };

  beforeEach(async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'svmcp-cli-'));
    credentials = new CredentialStore(dir, DEFAULT_API_URL);
    lock = new ProfileLock(dir);
    lines = [];
    served = [];
    calls = [];
  });

  it('runs each command on the profile of the environment or of --profile, the computer name defaulting to the host', async () => {
    const cli = new Cli(deps({ STABLEVOY_MCP_PROFILE: 'work' }));
    expect(await cli.run(['login'])).toBe(0);
    expect(await cli.run(['login', '--name', 'laptop', '--profile', 'home'])).toBe(0);
    expect(await cli.run(['logout'])).toBe(0);
    expect(await cli.run(['stores'])).toBe(0);
    expect(await cli.run(['stores', 'remove', 'Main'])).toBe(0);
    expect(calls).toEqual([`login work ${'h'.repeat(40)}`, 'login home laptop', 'logout work', 'stores work', 'remove work Main']);
    expect(await cli.run(['--help'])).toBe(0);
    expect(lines.pop()).toBe(USAGE);
    expect(await cli.run(['nope'])).toBe(1);
    expect(lines.pop()).toContain('Unknown command "nope"');
  });

  it('serves the stores of STABLEVOY_API_KEY, or of the login profile, and says how to connect when there is neither', async () => {
    // No key at all: every tool is listed, the store tools answer not_signed_in, said in the log and the instructions.
    expect(await new Cli(deps()).run([])).toBe(0);
    expect(lines.pop()).toBe('No Stablevoy key: the store tools answer not_signed_in, the documentation works. Run npx stablevoy-mcp login, or set STABLEVOY_API_KEY in the MCP client config.');
    const keyless = await connectClient(served.shift() as McpServer);
    expect((await keyless.client.listTools()).tools.map((t) => t.name).sort()).toEqual(['cancel_invoice', 'cancel_refund', 'create_invoice', 'create_refund', 'export_invoices', 'export_transactions', 'get_checkout_funnel', 'get_checkout_trail', 'get_doc', 'get_invoice', 'get_refund', 'get_store', 'get_subscription', 'get_webhook_event', 'list_invoices', 'list_refunds', 'list_stores', 'list_subscriptions', 'list_unmatched_transfers', 'reissue_refund_link', 'search_docs', 'summarize_payments', 'test_webhook']);
    expect(keyless.client.getInstructions()).toBe(`${SERVER_INSTRUCTIONS} ${NOT_SIGNED_IN}`);
    expect(textOf(await keyless.call('search_docs', { query: 'create store' }))).toContain(NOT_SIGNED_IN);
    expect(textOf(await keyless.call('get_doc', { path: '/mcp.md' })).endsWith(`\n${NOT_SIGNED_IN}\n`)).toBe(true);
    const refused = await keyless.call('list_stores');
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toBe(NOT_SIGNED_IN_ERROR);
    expect((await keyless.client.listPrompts()).prompts.map((p) => p.name)).toHaveLength(5);

    expect(await new Cli(deps({ STABLEVOY_API_KEY: 'sk_live_env' })).run([])).toBe(0);
    const single = await connectClient(served[0] as McpServer);
    expect((await single.call('list_stores')).structuredContent).toMatchObject({ stores: [{ name: 'Store sk_live_env' }] });

    await credentials.write('default', { label: 'laptop', loginAddress: ACCOUNT, keys: [{ storeId: 's1', storeName: 'Main', apiKey: liveKey('1') }, { storeId: 's2', storeName: 'Second', apiKey: liveKey('2') }] });
    expect(await new Cli(deps({ STABLEVOY_MCP_READ_ONLY: 'true' })).run([])).toBe(0);
    const several = await connectClient(served[1] as McpServer);
    expect((await several.client.listTools()).tools.map((t) => t.name)).not.toContain('create_invoice');
    expect((await several.call('list_stores')).structuredContent).toMatchObject({ stores: [{ name: `Store ${liveKey('1')}` }, { name: `Store ${liveKey('2')}` }] });
  });

  it('lets one command at a time change a profile, while listing works', async () => {
    const cli = new Cli(deps());
    await lock.hold('default', async () => {
      for (const command of [['login'], ['logout'], ['stores', 'remove', 'Main']]) {
        expect(await cli.run(command)).toBe(1);
        expect(lines.pop()).toContain('Another stablevoy-mcp command is working on profile default');
      }
      expect(await cli.run(['stores'])).toBe(0);
    });
    expect(calls).toEqual(['stores default']);
  });

  it('names a changed address before anything else, and keeps the saved keys from it', async () => {
    await credentials.write('default', { label: 'laptop', loginAddress: ACCOUNT, keys: [{ storeId: 's1', storeName: 'Main', apiKey: liveKey('1') }] });
    const changed = deps({ STABLEVOY_API_URL: 'https://api.example.com' });
    const folder = path.dirname(credentials.fileOf('default'));
    expect(await new Cli({ ...changed, credentials: new CredentialStore(folder, changed.config.apiUrl) }).run([])).toBe(1);
    expect(lines).toEqual(['STABLEVOY_API_URL is https://api.example.com, not https://api.stablevoy.com. Go on only if you set it yourself.', expect.stringContaining('are not sent to https://api.example.com') as unknown]);
    expect(served).toEqual([]);
  });

  it('passes on a failure that is not a setup problem', async () => {
    const broken = { ...deps(), serve: async () => Promise.reject(new Error('transport broke')) };
    await expect(new Cli({ ...broken, config: configFrom({ STABLEVOY_API_KEY: 'sk_live_x' }) }).run([])).rejects.toThrow('transport broke');
  });
});
