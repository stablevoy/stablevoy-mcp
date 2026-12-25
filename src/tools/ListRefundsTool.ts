import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { refundableView, refundView } from './RefundView.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** The refunds of one invoice and what is left to refund (spec SPEC-release-refunds-csv-integrations 3.4). */
export class ListRefundsTool implements Tool {
  readonly name = 'list_refunds';
  readonly title = 'List the refunds of an invoice';
  readonly description =
    'Lists every refund of one invoice, oldest first, and what can still be refunded on each network and token. Needs a store key (npx stablevoy-mcp login). Each refund has its status, amount in token units as a decimal, the buyer address once given, the transfer once seen, and its dates. A status is awaiting_address, awaiting_transfer, confirming, completed or cancelled. The remaining amount already leaves out completed and open refunds. All refunds come back at once, there is no paging. It only reads. Without store every connected store is asked, and an invoice no store has gives not_found. Use get_refund for one refund by its id and create_refund to start a new one. A failure comes back as an error with its code and what to do, for example rate_limited with the seconds to wait.';
  readonly input = { invoiceId: z.uuid().describe('The invoice id, from list_invoices or get_invoice.'), store: storeArgument };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { invoiceId: string; store?: string }): Promise<CallToolResult> {
    try {
      const found = await inOwningStore(this.stores, args.store, (client) => client.api.refunds.list(args.invoiceId));
      if (found === null) return { content: [{ type: 'text', text: `not_found: no connected store has invoice ${args.invoiceId}.` }], isError: true };
      const store = (await found.client.identity()).name;
      const count = found.result.refunds.length;
      return toolResult(`Invoice ${args.invoiceId} of store "${store}" has ${count} refund${count === 1 ? '' : 's'}.`, {
        store,
        invoiceId: args.invoiceId,
        refunds: found.result.refunds.map(refundView),
        refundable: found.result.refundable.map(refundableView),
      });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
