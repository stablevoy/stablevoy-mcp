import { createServer } from '../../src/server/ServerFactory.js';
import { toolsFor } from '../../src/server/toolsFor.js';
import { StoreClient } from '../../src/stores/StoreClient.js';
import { StoreClients } from '../../src/stores/StoreClients.js';
import { InvoicePresenter } from '../../src/tools/InvoicePresenter.js';
import { fakeStablevoy, type Routes } from './FakeApi.js';
import { fakeDocs } from './FakeSite.js';
import { connectClient, partsWith } from './McpHarness.js';
import { example } from './openApi.js';

/** The routes every store tool may read, for a store with this name and id. */
export function storeRoutes(name: string, id: string, extra: Routes = {}): Routes {
  return {
    'GET /v1/store': () => ({ status: 200, body: { ...example('GET', '/v1/store', 200), id, name } }),
    'GET /v1/limits': () => ({ status: 200, body: example('GET', '/v1/limits', 200) }),
    'GET /v1/pricing': () => ({ status: 200, body: example('GET', '/v1/pricing', 200) }),
    ...extra,
  };
}

/** A signed-in server with one key per store. `waits` has every pause a tool asked for; no test really waits. */
export async function serverWith(stores: { routes: Routes; known?: { id: string; name: string } }[], readOnly = false) {
  const fakes = stores.map((s) => fakeStablevoy(s.routes));
  const clients = new StoreClients(fakes.map((f, i) => new StoreClient(f.api, stores[i]?.known ?? null)));
  const waits: number[] = [];
  const pause = (ms: number) => Promise.resolve(void waits.push(ms));
  const { client, call } = await connectClient(createServer('stablevoy-mcp', '0.1.0', partsWith(toolsFor(clients, readOnly, fakeDocs().docs, new InvoicePresenter('https://stablevoy.com'), pause), true), true));
  return { client, call, fakes, waits };
}
