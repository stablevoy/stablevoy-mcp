import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { refundIdArgument } from './RefundIdArgument.js';
import { refundView } from './RefundView.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** Withdraws a refund whose transfer was not seen yet (spec SPEC-release-refunds-csv-integrations 3.4). Writes, so it is absent in read-only mode. */
export class CancelRefundTool implements Tool {
  readonly name = 'cancel_refund';
  readonly title = 'Cancel a refund';
  readonly description =
    'Cancels a refund before its transfer was seen on chain, for example when it was made by mistake or the buyer gave up. Needs a store key (npx stablevoy-mcp login). The buyer link stops working and the amount can be refunded again with create_refund. It works only while the status is awaiting_address or awaiting_transfer. A refund whose transfer was seen, or one already completed or cancelled, gives refund_not_cancellable and stays as it is. Cancelling never takes back money that was already sent. Without store every connected store is tried, and an id no store has gives not_found. Use get_refund first if you are not sure of the status. On success the answer is the store name and the refund, now cancelled with cancelledAt. Errors come with their code and what to do, such as rate_limited with the seconds to wait.';
  readonly input = { refundId: refundIdArgument, store: storeArgument };
  readonly annotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { refundId: string; store?: string }): Promise<CallToolResult> {
    try {
      const found = await inOwningStore(this.stores, args.store, (client) => client.api.refunds.cancel(args.refundId));
      if (found === null) return { content: [{ type: 'text', text: `not_found: no connected store has refund ${args.refundId}.` }], isError: true };
      const store = (await found.client.identity()).name;
      return toolResult(`Refund ${found.result.id} of store "${store}" is ${found.result.status}.`, { store, ...refundView(found.result) });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
