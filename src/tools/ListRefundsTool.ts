import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ANY_STORE, ERRORS, lines, NEEDS_READ_KEY, outsideText } from './DescriptionParts.js';
import { refundableView, refundView } from './RefundView.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** The refunds of one invoice and what is left to refund (spec SPEC-release-refunds-csv-integrations 3.4). */
export class ListRefundsTool implements Tool {
  readonly name = 'list_refunds';
  readonly title = 'List the refunds of an invoice';
  readonly description = lines(
    `Lists every refund of one invoice, oldest first, and what can still be refunded on each network and token. ${NEEDS_READ_KEY}`,
    'Use get_refund for one refund by its id and create_refund to start a new one.',
    'Each refund has the fields of get_refund. A status is awaiting_address, awaiting_transfer, confirming, completed or cancelled.',
    'remaining is what is left after the completed and the open refunds. All refunds come back at once, there is no paging.',
    outsideText('reason'),
    ANY_STORE,
    ERRORS,
  );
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
