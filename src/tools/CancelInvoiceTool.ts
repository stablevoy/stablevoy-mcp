import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ANY_STORE, ERRORS, lines, NEEDS_FULL_KEY } from './DescriptionParts.js';
import type { InvoicePresenter } from './InvoicePresenter.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/**
 * Cancels an unpaid invoice (spec SPEC-invoice-cancel 5). Writes, so it is absent in read-only mode. Without `store` and
 * with several stores each store is asked in turn: only the store that owns the invoice can cancel it, the others answer
 * not_found.
 */
export class CancelInvoiceTool implements Tool {
  readonly name = 'cancel_invoice';
  readonly title = 'Cancel an unpaid invoice';
  readonly description = lines(
    `Cancels an unpaid invoice so the buyer can no longer pay it, for example when the order was called off. ${NEEDS_FULL_KEY}`,
    'Use get_invoice first if you are not sure of its status.',
    'The answer is the store name and the invoice, now cancelled. Cancelling twice returns it unchanged. Money that still arrives later is marked paid_late.',
    'Works only while no payment has been seen; after that it gives invoice_not_cancellable and the invoice stays as it is. An invoice made by a shop plugin gives assistant_key_not_allowed with a key of the login: cancel the order in the shop.',
    ANY_STORE,
    ERRORS,
  );
  readonly input = { invoiceId: z.uuid().describe('The invoice id.'), store: storeArgument };
  readonly annotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true };

  constructor(
    private readonly stores: StoreDirectory,
    private readonly invoices: InvoicePresenter,
  ) {}

  async run(args: { invoiceId: string; store?: string }): Promise<CallToolResult> {
    try {
      const found = await inOwningStore(this.stores, args.store, (client) => client.api.invoices.cancel(args.invoiceId));
      if (found === null) return { content: [{ type: 'text', text: `not_found: no connected store has invoice ${args.invoiceId}.` }], isError: true };
      const { client, result: invoice } = found;
      const view = await this.invoices.view(client.api, invoice);
      const store = (await client.identity()).name;
      return toolResult(`Invoice ${invoice.id} of store "${store}" is ${invoice.status}.`, { store, ...view });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
