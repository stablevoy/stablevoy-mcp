import { NotFoundError } from 'stablevoy';
import type { StoreClient } from '../stores/StoreClient.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';

/**
 * Runs `work` on the store that owns a refund or invoice. Without `store` and with several stores each store is asked in
 * turn: only the owner answers, the others answer not_found. Null when no connected store has it.
 */
export async function inOwningStore<T>(stores: StoreDirectory, store: string | undefined, work: (client: StoreClient) => Promise<T>): Promise<{ client: StoreClient; result: T } | null> {
  const candidates = store === undefined && stores.several ? stores.all : [await stores.resolve(store)];
  for (const client of candidates) {
    try {
      return { client, result: await work(client) };
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
    }
  }
  return null;
}
