import { describe, expect, it } from 'vitest';
import { problem, type Reply, type Routes } from './support/FakeApi.js';
import { textOf } from './support/McpHarness.js';
import { example } from './support/openApi.js';
import { serverWith, storeRoutes } from './support/StoreServer.js';

const STORE = '0b8f0f0e-1c55-4a52-9d0e-6f1a6b1f7a11';
const OTHER = '5d0f3c1a-7a0e-4c57-8f0b-2f6c0d9b1e22';
const EVENT = 'e1d2c3b4-a596-4877-8695-a4b3c2d1e0f9';
const NEXT = '2026-10-16T12:01:00.000Z';
const sendRoute = (store: string) => `POST /v1/stores/${store}/webhook/test`;
const readRoute = (store: string) => `GET /v1/stores/${store}/webhook-events/${EVENT}`;

const event = (over: Record<string, unknown> = {}): Reply => ({ status: 200, body: { ...example('GET', '/v1/stores/{storeId}/webhook-events/{eventId}', 200), type: 'webhook.test', ...over } });
const waiting = (): Reply => event({ deliveryStatus: 'pending', attempts: 0, deliveries: [] });
const refused = (statusCode: number | null, error: string | null, over: Record<string, unknown> = {}): Reply =>
  event({ deliveryStatus: 'pending', attempts: 1, nextAttemptAt: NEXT, lastError: error, deliveries: [{ attempt: 1, statusCode, error, durationMs: 90, attemptedAt: '2026-10-16T12:00:01.000Z' }], ...over });
const sent = (): Reply => ({ status: 202, body: example('POST', '/v1/stores/{storeId}/webhook/test', 202) });

/** The store Main, whose event answers the given replies in turn, the last one again and again. */
function mainRoutes(replies: readonly Reply[], extra: Routes = {}): Routes {
  let read = 0;
  return storeRoutes('Main', STORE, {
    [sendRoute(STORE)]: sent,
    [readRoute(STORE)]: () => {
      const reply = replies[Math.min(read, replies.length - 1)];
      read += 1;
      if (reply === undefined) throw new Error('no reply given');
      return reply;
    },
    ...extra,
  });
}

describe('test_webhook (spec SPEC-missed-webhooks 11.3)', () => {
  it('sends one event and tells that the shop answered it', async () => {
    const { call, fakes, waits } = await serverWith([{ routes: mainRoutes([event()]) }]);
    const result = await call('test_webhook');
    expect(result.isError).toBeUndefined();
    expect(textOf(result)).toMatch(/^Test webhook of store "Main": delivered, the shop answered HTTP 200\.\n/);
    expect(result.structuredContent).toEqual({
      store: 'Main',
      eventId: EVENT,
      type: 'webhook.test',
      deliveryStatus: 'delivered',
      attempts: 1,
      nextAttemptAt: '2026-10-16T12:00:00.000Z',
      lastError: null,
      createdAt: '2026-10-16T12:00:00.000Z',
      deliveries: [{ attempt: 1, statusCode: 200, error: null, durationMs: 182, attemptedAt: '2026-10-16T12:00:01.000Z' }],
    });
    expect(fakes[0]?.sent.filter((s) => s.key === sendRoute(STORE))).toHaveLength(1);
    expect(waits).toEqual([2000]);
  });

  it('reads again until the first attempt was made', async () => {
    const { call, waits } = await serverWith([{ routes: mainRoutes([waiting(), waiting(), event()]) }]);
    expect(textOf(await call('test_webhook'))).toContain('delivered, the shop answered HTTP 200.');
    expect(waits).toEqual([2000, 2000, 2000]);
  });

  it('gives a refusal as an answer with its reason and the next attempt', async () => {
    const { call, waits } = await serverWith([{ routes: mainRoutes([refused(403, 'Endpoint answered HTTP 403')]) }]);
    const result = await call('test_webhook');
    expect(result.isError).toBeUndefined();
    expect(textOf(result)).toContain(
      `not delivered: Endpoint answered HTTP 403. Usually something in front of the shop blocks it: a firewall, a security plugin, a CDN or country blocking at the hosting. Allow POST requests to the webhook URL from any country. Stablevoy sends it again at ${NEXT}.`,
    );
    expect(waits).toHaveLength(1);
  });

  it('stops after 20 seconds without an attempt and does not call it a success', async () => {
    const { call, fakes, waits } = await serverWith([{ routes: mainRoutes([waiting()]) }]);
    const result = await call('test_webhook');
    expect(textOf(result)).toContain('not delivered yet, no attempt was made so far.');
    expect(result.structuredContent).toMatchObject({ eventId: EVENT, deliveryStatus: 'pending', attempts: 0 });
    expect(waits.reduce((sum, ms) => sum + ms, 0)).toBe(20_000);
    expect(fakes[0]?.sent.filter((s) => s.key === sendRoute(STORE))).toHaveLength(1);
  });

  it('names the event when it was sent but its result could not be read', async () => {
    const { call } = await serverWith([{ routes: mainRoutes([{ status: 400, body: problem(400, 'validation_failed', 'Bad request') }]) }]);
    const result = await call('test_webhook');
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(`validation_failed: Bad request The test webhook was sent as event ${EVENT}, only its result could not be read: call get_webhook_event with this id, do not send another test.`);
  });

  it.each([
    [409, 'webhook_not_configured', 'Configure a webhook URL first', 'The store has no webhook URL. The merchant sets it in the Stablevoy dashboard.'],
    [403, 'api_key_read_only', 'This API key can only read', 'The merchant approved this computer for reading only.'],
    [429, 'rate_limited', 'Too many test events', 'Retry after'],
  ])('answers %i %s with what to do, and reads nothing', async (status, code, detail, hint) => {
    const { call, waits } = await serverWith([{ routes: mainRoutes([event()], { [sendRoute(STORE)]: () => ({ status, body: problem(status, code, detail) }) }) }]);
    const result = await call('test_webhook');
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`${code}: ${detail}`);
    expect(textOf(result)).toContain(hint);
    expect(waits).toEqual([]);
  });

  it('asks which store when several are connected, and sends only to the named one', async () => {
    const { call, fakes } = await serverWith([
      { routes: mainRoutes([event()]), known: { id: STORE, name: 'Main' } },
      { routes: storeRoutes('Shop', OTHER, { [sendRoute(OTHER)]: sent, [readRoute(OTHER)]: () => event() }), known: { id: OTHER, name: 'Shop' } },
    ]);
    const unclear = await call('test_webhook');
    expect(unclear.isError).toBe(true);
    expect(textOf(unclear)).toContain('Shop');
    expect(fakes.flatMap((f) => f.sent)).toEqual([]);
    expect((await call('test_webhook', { store: 'Shop' })).structuredContent).toMatchObject({ store: 'Shop', eventId: EVENT });
    expect(fakes[0]?.sent).toEqual([]);
  });
});

describe('get_webhook_event (spec SPEC-missed-webhooks 11.3)', () => {
  const read = async (reply: Reply) => textOf(await (await serverWith([{ routes: mainRoutes([reply]) }], true)).call('get_webhook_event', { eventId: EVENT }));

  it('reads an event in read-only mode without waiting', async () => {
    const { call, waits } = await serverWith([{ routes: mainRoutes([event({ type: 'invoice.paid' })]) }], true);
    const result = await call('get_webhook_event', { eventId: EVENT });
    expect(textOf(result)).toMatch(new RegExp(`^Webhook event ${EVENT} \\(invoice\\.paid\\) of store "Main": delivered, the shop answered HTTP 200\\.\\n`));
    expect(result.structuredContent).toMatchObject({ store: 'Main', type: 'invoice.paid', deliveryStatus: 'delivered' });
    expect(waits).toEqual([]);
  });

  it.each([
    [null, 'No answer was received.'],
    [401, 'signing secret'],
    [404, 'webhook URL is wrong'],
    [301, 'redirects are not followed'],
    [429, 'Usually a rate limit in front of the shop: leave the webhook URL out of that limit, in the CDN, at the hosting or in the security plugin.'],
    [503, 'Usually the shop is in maintenance mode, overloaded or limits requests: test again after the maintenance, or ask the hosting what answered 503.'],
    [500, 'error log of the shop'],
  ])('says what an answer of %s usually means', async (statusCode, meaning) => {
    expect(await read(refused(statusCode, 'Refused'))).toContain(meaning);
  });

  it('gives any other status without a guess', async () => {
    for (const status of [418, 600]) expect(await read(refused(status, `Endpoint answered HTTP ${status}`))).toContain(`not delivered: Endpoint answered HTTP ${status}. Stablevoy sends it again at ${NEXT}.`);
  });

  it('explains the latest attempt, whatever the order, and says when nothing is sent any more', async () => {
    const attempt = (n: number, statusCode: number) => ({ attempt: n, statusCode, error: `Endpoint answered HTTP ${statusCode}`, durationMs: 5, attemptedAt: NEXT });
    const text = await read(refused(null, 'Endpoint answered HTTP 404', { deliveryStatus: 'failed', attempts: 3, deliveries: [attempt(2, 500), attempt(3, 404), attempt(1, 403)] }));
    expect(text).toContain('not delivered: Endpoint answered HTTP 404. Usually the webhook URL is wrong, or the REST API of WordPress is switched off. It is not sent again by itself.');
  });

  it('stays exact when the attempts or the reason are no longer kept', async () => {
    expect(await read(event({ deliveries: [] }))).toContain('"Main": delivered.\n');
    expect(await read(event({ deliveryStatus: 'failed', attempts: 0, lastError: 'Endpoint paused for 30 days', deliveries: [] }))).toContain('not delivered: Endpoint paused for 30 days. It is not sent again by itself.');
    expect(await read(event({ deliveryStatus: 'failed', attempts: 2, lastError: null, deliveries: [] }))).toContain('not delivered: no reason was recorded.');
  });

  it('finds the store that has the event, and says when none has it', async () => {
    const shop = (extra: Routes) => ({ routes: storeRoutes('Shop', OTHER, extra), known: { id: OTHER, name: 'Shop' } });
    const main = { routes: storeRoutes('Main', STORE), known: { id: STORE, name: 'Main' } };
    const both = await serverWith([main, shop({ [readRoute(OTHER)]: () => event() })]);
    expect((await both.call('get_webhook_event', { eventId: EVENT })).structuredContent).toMatchObject({ store: 'Shop', eventId: EVENT });
    const none = await serverWith([main, shop({})]);
    const missing = await none.call('get_webhook_event', { eventId: EVENT });
    expect(missing.isError).toBe(true);
    expect(textOf(missing)).toBe(`not_found: no connected store has webhook event ${EVENT}.`);
  });

  it('refuses an id that is not a UUID before any request, and passes an API failure on', async () => {
    const { call, fakes } = await serverWith([{ routes: mainRoutes([event()]) }]);
    expect((await call('get_webhook_event', { eventId: '../../store' })).isError).toBe(true);
    expect(fakes[0]?.sent).toEqual([]);
    const refusedKey = await serverWith([{ routes: mainRoutes([{ status: 401, body: problem(401, 'authentication_failed', 'Invalid API key') }]) }]);
    expect(textOf(await refusedKey.call('get_webhook_event', { eventId: EVENT }))).toMatch(/^authentication_failed: .*Invalid API key$/);
    expect(textOf(await refusedKey.call('get_webhook_event', { eventId: EVENT, store: 'Main' }))).toMatch(/^authentication_failed: .* \(store Main\)$/);
  });
});
