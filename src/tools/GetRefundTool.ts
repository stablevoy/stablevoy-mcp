import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { refundIdArgument } from './RefundIdArgument.js';
import { inOwningStore } from './RefundLookup.js';
import { refundView } from './RefundView.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** One refund by its id (spec SPEC-release-refunds-csv-integrations 3.4). */
export class GetRefundTool implements Tool {
  readonly name = 'get_refund';
  readonly title = 'Read a refund';
  readonly description =
    'Gets one refund by its id. Needs a store key (npx stablevoy-mcp login). It returns the status, network, token, amount as a decimal of the token, reason, the buyer address and how it was given, an address refused by sanctions screening, the payout wallets the transfer must come from (senders), the transfer once seen with its explorer link, and the dates. awaiting_transfer means the buyer gave the address and the merchant now sends the exact amount from a payout wallet in the Stablevoy dashboard. No tool sends money. It only reads. Without store every connected store is asked, and an id no store has gives not_found. Use list_refunds to see all refunds of an invoice. A failure comes back as an error with its code and what to do, for example rate_limited with the seconds to wait.';
  readonly input = { refundId: refundIdArgument, store: storeArgument };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { refundId: string; store?: string }): Promise<CallToolResult> {
    try {
      const found = await inOwningStore(this.stores, args.store, (client) => client.api.refunds.get(args.refundId));
      if (found === null) return { content: [{ type: 'text', text: `not_found: no connected store has refund ${args.refundId}.` }], isError: true };
      const store = (await found.client.identity()).name;
      return toolResult(`Refund ${found.result.id} of store "${store}" is ${found.result.status}.`, { store, ...refundView(found.result) });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
