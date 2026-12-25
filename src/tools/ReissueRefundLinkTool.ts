import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { refundIdArgument } from './RefundIdArgument.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** A new buyer link for a refund that waits for the address (spec SPEC-release-refunds-csv-integrations 3.4). Writes, so it is absent in read-only mode. */
export class ReissueRefundLinkTool implements Tool {
  readonly name = 'reissue_refund_link';
  readonly title = 'Reissue the buyer link of a refund';
  readonly description =
    'Makes a new buyer link for a refund still waiting for the buyer address, when the first link was lost or create_refund returned none. Needs a store key (npx stablevoy-mcp login). The previous link stops working at once. Send the new link to the buyer yourself. It works only while the status is awaiting_address. Once the address is given it fails, because the address can be given only once. Without store every connected store is tried, and an id no store has gives not_found. Use get_refund first if you are not sure of the status. A failure comes back as an error with its code and what to do, for example rate_limited with the seconds to wait.';
  readonly input = { refundId: refundIdArgument, store: storeArgument };
  readonly annotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { refundId: string; store?: string }): Promise<CallToolResult> {
    try {
      const found = await inOwningStore(this.stores, args.store, (client) => client.api.refunds.newLink(args.refundId));
      if (found === null) return { content: [{ type: 'text', text: `not_found: no connected store has refund ${args.refundId}.` }], isError: true };
      return toolResult(`New buyer link for refund ${args.refundId}, the previous one no longer works: ${found.result}`, { store: (await found.client.identity()).name, refundId: args.refundId, refundUrl: found.result });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
