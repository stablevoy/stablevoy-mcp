import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

/** The answer when inOwningStore() found no owner, for example noStoreHas('invoice', id). */
export function noStoreHas(what: 'invoice' | 'refund' | 'subscription' | 'webhook event', id: string): CallToolResult {
  return { content: [{ type: 'text', text: `not_found: no connected store has ${what} ${id}.` }], isError: true };
}
