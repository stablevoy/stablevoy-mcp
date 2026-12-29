import { describe, expect, it } from 'vitest';
import { createServer } from '../src/server/ServerFactory.js';
import { NOT_SIGNED_IN_ERROR } from '../src/server/SignInNotice.js';
import { toolsFor } from '../src/server/toolsFor.js';
import { DocsResources } from '../src/resources/DocsResources.js';
import { argText } from '../src/prompts/PromptText.js';
import { InvoicePresenter } from '../src/tools/InvoicePresenter.js';
import { StoreClient } from '../src/stores/StoreClient.js';
import { StoreClients } from '../src/stores/StoreClients.js';
import { SignedOutStores } from '../src/stores/SignedOutStores.js';
import { NotSignedInError } from '../src/stores/NotSignedInError.js';
import { fakeStablevoy, type Routes } from './support/FakeApi.js';
import { defaultFiles, fakeDocs, LLMS_TXT, SITE } from './support/FakeSite.js';
import { connectClient, partsWith, textOf } from './support/McpHarness.js';
import { example } from './support/openApi.js';
import { noPause } from './support/noPause.js';

async function keyed(readOnly = false, routes: Routes = {}) {
  const { api, sent } = fakeStablevoy(routes);
  const stores = new StoreClients([new StoreClient(api, { id: 's1', name: 'Main' })]);
  const { client, call } = await connectClient(createServer('stablevoy-mcp', '0.4.0', partsWith(toolsFor(stores, readOnly, fakeDocs().docs, new InvoicePresenter(SITE), noPause), true), true));
  return { client, call, sent };
}

async function keyless(readOnly = false, docs = fakeDocs().docs) {
  return connectClient(createServer('stablevoy-mcp', '0.4.0', partsWith(toolsFor(null, readOnly, docs, new InvoicePresenter(SITE), noPause), false, docs), false));
}

const promptText = async (client: Awaited<ReturnType<typeof keyed>>['client'], name: string, args: Record<string, string> = {}) => {
  const result = await client.getPrompt({ name, arguments: args });
  const [message] = result.messages;
  return message?.content.type === 'text' ? message.content.text : '';
};

describe('prompt arguments', () => {
  it('take a checked string or nothing, and fail loudly on anything else', () => {
    expect(argText({ store: 'Main' }, 'store')).toBe('Main');
    expect(argText({}, 'store')).toBeUndefined();
    expect(() => argText({ store: 7 }, 'store')).toThrow('Prompt argument store is not a string');
  });
});

describe('keyless server (spec SPEC-mcp-prompts-resources 2)', () => {
  it('lists every tool, and each store tool answers not_signed_in without calling the API', async () => {
    const { client, call } = await keyless();
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toHaveLength(23);
    const ID = '00000000-0000-4000-8000-000000000000';
    const argsOf: Record<string, Record<string, unknown>> = {
      get_invoice: { invoiceId: ID },
      cancel_invoice: { invoiceId: ID },
      get_checkout_trail: { invoiceId: ID },
      get_subscription: { subscriptionId: ID },
      create_invoice: { amountUsd: '10' },
      list_refunds: { invoiceId: ID },
      create_refund: { invoiceId: ID },
      get_refund: { refundId: ID },
      reissue_refund_link: { refundId: ID },
      cancel_refund: { refundId: ID },
      get_webhook_event: { eventId: ID },
      export_transactions: { createdFrom: '2026-11-01', createdTo: '2026-11-30' },
      export_invoices: { createdFrom: '2026-11-01', createdTo: '2026-11-30' },
    };
    for (const name of names.filter((n) => n !== 'search_docs' && n !== 'get_doc')) {
      const result = await call(name, argsOf[name] ?? {});
      expect(result.isError, name).toBe(true);
      expect(textOf(result), name).toBe(NOT_SIGNED_IN_ERROR);
    }
  });

  it('keeps the write tools out in read-only mode, with or without a key', async () => {
    for (const { client } of [await keyless(true), await keyed(true)]) {
      const names = (await client.listTools()).tools.map((t) => t.name);
      for (const write of ['create_invoice', 'cancel_invoice', 'create_refund', 'reissue_refund_link', 'cancel_refund', 'test_webhook']) expect(names).not.toContain(write);
      expect(names).toHaveLength(17);
    }
  });

  it('fails loudly if anything reaches the store directory without a key', async () => {
    const stores = new SignedOutStores();
    expect(() => stores.all).toThrow(NotSignedInError);
    expect(() => stores.several).toThrow(NotSignedInError);
    await expect(stores.targets()).rejects.toThrow(NOT_SIGNED_IN_ERROR);
    await expect(stores.resolve()).rejects.toThrow(NOT_SIGNED_IN_ERROR);
  });

  it('says in every tool description whether a key is needed, right after the first sentence', async () => {
    const { client } = await keyed();
    for (const tool of (await client.listTools()).tools) {
      const second = (tool.description ?? '').split('. ')[1];
      expect(second, tool.name).toMatch(tool.name === 'search_docs' || tool.name === 'get_doc' ? /^Needs no key/ : /^Needs a store key \(npx stablevoy-mcp login\)/);
    }
  });
});

describe('prompts (spec SPEC-mcp-prompts-resources 5)', () => {
  it('lists the five prompts in every mode', async () => {
    for (const { client } of [await keyed(), await keyed(true), await keyless(), await keyless(true)]) {
      expect((await client.listPrompts()).prompts.map((p) => p.name)).toEqual(['payments_summary', 'unpaid_invoices', 'client_payments', 'review_unmatched_transfers', 'getting_started']);
    }
  });

  it('turns each prompt into the tool calls it needs, with the store when one is given', async () => {
    const { client, sent } = await keyed();
    const summary = await promptText(client, 'payments_summary', { period: 'last_month', store: 'Main' });
    expect(summary).toContain('Call summarize_payments with period "last_month" with store "Main"');
    expect(summary).toContain('the change against the previous period');
    expect(await promptText(client, 'unpaid_invoices')).toMatch(/list_invoices with status "awaiting_payment" and limit 100\..*checkoutUrl/s);
    const order = await promptText(client, 'client_payments', { reference: 'order-42' });
    expect(order).toContain('list_invoices with search "order-42"');
    expect(order).toContain('get_invoice');
    const unmatched = await promptText(client, 'review_unmatched_transfers', { store: 'Main' });
    expect(unmatched).toContain('list_unmatched_transfers with store "Main"');
    expect(unmatched).toContain('the tools cannot assign a transfer');
    for (const name of ['payments_summary', 'unpaid_invoices', 'client_payments', 'review_unmatched_transfers']) {
      const args: Record<string, string> = name === 'payments_summary' ? { period: 'last_7_days' } : name === 'client_payments' ? { reference: 'x' } : {};
      expect(await promptText(client, name, args), name).toContain('do not create or cancel anything');
    }
    expect(sent).toEqual([]);
  });

  it('asks only for fields the tools it names take or return', async () => {
    const ID = '7c3360b5-e8cc-4775-8a13-7324d4f1296e';
    const payment = { id: 'p1', network: 'base', amountDueUsdCents: 1999, token: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', amount: '19990000', txHash: `0x${'ab'.repeat(32)}`, status: 'confirmed', screeningStatus: 'clear', detectedAt: '2026-11-05T10:00:00.000Z' };
    const invoice = { ...example('GET', '/v1/invoices/{invoiceId}', 200), id: ID, payments: [payment] };
    const ok = (body: unknown) => () => ({ status: 200, body });
    const { client, call } = await keyed(false, {
      'GET /v1/invoices': ok({ items: [invoice], nextCursor: null }),
      [`GET /v1/invoices/${ID}`]: ok(invoice),
      'GET /v1/networks': ok(example('GET', '/v1/networks', 200)),
      'GET /v1/invoices/summary': ok(example('GET', '/v1/invoices/summary', 200)),
      'GET /v1/unmatched-transfers': ok(example('GET', '/v1/unmatched-transfers', 200)),
    });
    const tools = (await client.listTools()).tools;
    const argsOf: Record<string, Record<string, unknown>> = { get_invoice: { invoiceId: ID }, summarize_payments: { period: 'last_7_days' } };
    for (const [name, args] of [['payments_summary', { period: 'last_7_days' }], ['unpaid_invoices', {}], ['client_payments', { reference: 'x' }], ['review_unmatched_transfers', {}]] as const) {
      const text = await promptText(client, name, args);
      const named = tools.filter((tool) => text.includes(tool.name));
      let known = '';
      for (const tool of named) {
        const answer = await call(tool.name, argsOf[tool.name] ?? {});
        expect(answer.isError, `${name} ${tool.name} ${textOf(answer)}`).toBeUndefined();
        known += JSON.stringify([tool.inputSchema.properties, answer.structuredContent]);
      }
      const fields = text.match(/\b[a-z]+(?:[A-Z][a-z]+)+\b/g) ?? [];
      expect(fields.length, name).toBeGreaterThan(0);
      for (const field of fields) expect(known, `${name}: ${field}`).toContain(`"${field}":`);
      expect(text, name).not.toContain('explorer');
    }
  });

  it('refuses an argument outside the allowed values, and a missing required one, never guessing', async () => {
    const { client } = await keyed();
    await expect(client.getPrompt({ name: 'payments_summary', arguments: { period: 'last_year' } })).rejects.toThrow(/last_7_days/);
    await expect(client.getPrompt({ name: 'payments_summary', arguments: {} })).rejects.toThrow();
    await expect(client.getPrompt({ name: 'client_payments', arguments: { reference: '' } })).rejects.toThrow();
  });

  it('tells a server without a key how to connect, and one with a key to check its stores', async () => {
    const without = await promptText((await keyless()).client, 'getting_started');
    expect(without).toContain('npx stablevoy-mcp login');
    expect(without).toContain('not_signed_in');
    const withKey = await promptText((await keyed()).client, 'getting_started');
    expect(withKey).toContain('already connected');
    expect(withKey).toContain('get_store');
    expect(withKey).not.toContain('npx stablevoy-mcp login');
  });
});

describe('docs resources (spec SPEC-mcp-prompts-resources 4)', () => {
  it('refuses a template match that is not exactly one page', async () => {
    const resources = new DocsResources(fakeDocs().docs);
    await expect(resources.readPage(['a', 'b'])).rejects.toThrow('exactly one page');
    await expect(resources.readPage(undefined)).rejects.toThrow('exactly one page');
  });

  it('names a page by its path without the docs folder and the extension', () => {
    expect(['/docs/webhooks.md', '/mcp.md', '/docs/api/errors.md', '/docs.md'].map((p) => DocsResources.pageOf(p))).toEqual(['webhooks', 'mcp', 'api/errors', 'docs']);
  });

  it('lists every page of llms.txt and reads it, plus the fixed openapi and errors, without a key', async () => {
    const { client } = await keyless();
    const listed = (await client.listResources()).resources;
    expect(listed.map((r) => r.uri)).toEqual(expect.arrayContaining(['stablevoy://docs/openapi', 'stablevoy://docs/errors', 'stablevoy://docs/webhooks', 'stablevoy://docs/mcp']));
    expect(listed.find((r) => r.uri === 'stablevoy://docs/webhooks')).toMatchObject({ title: 'Webhooks', mimeType: 'text/markdown' });
    const [page] = (await client.readResource({ uri: 'stablevoy://docs/webhooks' })).contents;
    expect(page).toMatchObject({ uri: 'stablevoy://docs/webhooks', mimeType: 'text/markdown' });
    expect((page as { text: string }).text).toContain('# Webhooks');
    const [errors] = (await client.readResource({ uri: 'stablevoy://docs/errors' })).contents;
    expect((errors as { text: string }).text).toContain('invalid_invoice_filter');
    const [openapi] = (await client.readResource({ uri: 'stablevoy://docs/openapi' })).contents;
    expect((openapi as { text: string }).text.length).toBeGreaterThan(100);
  });

  it('refuses a page llms.txt does not list, and fails loudly when the site cannot be read', async () => {
    const { client } = await keyless();
    await expect(client.readResource({ uri: 'stablevoy://docs/secret' })).rejects.toThrow(/not a Stablevoy docs resource/);
    const files = defaultFiles();
    files[`${SITE}/llms.txt`] = () => new Response('down', { status: 503 });
    const down = await keyless(false, fakeDocs(files).docs);
    await expect(down.client.listResources()).rejects.toThrow();
    await expect(down.client.readResource({ uri: 'stablevoy://docs/webhooks' })).rejects.toThrow();
  });

  it('refuses an llms.txt whose pages would share a resource name', async () => {
    const files = defaultFiles();
    files[`${SITE}/llms.txt`] = `${LLMS_TXT}\n- [Again](${SITE}/webhooks.md): The same name.\n`;
    const { client } = await keyless(false, fakeDocs(files).docs);
    await expect(client.listResources()).rejects.toThrow(/would both be stablevoy:\/\/docs\/webhooks/);
  });
});
