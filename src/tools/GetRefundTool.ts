import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { refundIdArgument } from './RefundIdArgument.js';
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
    'Gets one refund by its id, while list_refunds gives all refunds of an invoice with what is left to refund. Needs a store key (npx stablevoy-mcp login). It only reads. No tool sends money. The answer is the store name and the refund. It has the status, network, token and amount as a decimal of the token. It has the reason, the buyer address and how it was given, and an address refused by sanctions screening. senders are the payout wallets the transfer must come from. transfer is the transfer once seen, with its explorer link. Then come the dates. awaiting_address means the buyer has not given a wallet yet. awaiting_transfer means the merchant now sends the exact amount from a payout wallet in the Stablevoy dashboard. confirming means the transfer was seen and waits for confirmations. Without store every connected store is asked. An id no store has gives not_found. A failure comes back as an error with its code and what to do, for example rate_limited with the seconds to wait.';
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
