import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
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
  readonly description =
    'Cancels an unpaid invoice so the buyer can no longer pay it, for example when the order was called off. Needs a store key (npx stablevoy-mcp login). Pass the invoiceId from create_invoice, list_invoices or get_invoice. Without store every connected store is tried and only the one that owns the invoice cancels it. It works only while no payment has been seen; otherwise it returns invoice_not_cancellable and the invoice stays as it is. Money that still arrives later is marked paid_late, and cancelling twice returns the invoice unchanged. Use get_invoice first if you are not sure of its status. A failure comes back as an error with its code and what to do, for example rate_limited with the seconds to wait.';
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
