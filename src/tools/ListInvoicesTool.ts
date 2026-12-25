import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { StoreClient } from '../stores/StoreClient.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import type { InvoicePresenter } from './InvoicePresenter.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

interface ListArgs {
  status?: string;
  source?: string;
  search?: string;
  createdFrom?: string;
  createdTo?: string;
  limit?: number;
  cursor?: string;
  store?: string;
}

/** A page of invoices, newest first; without `store` and with several stores, one page per store (spec SPEC-mcp-server 3.3, 5). */
export class ListInvoicesTool implements Tool {
  readonly name = 'list_invoices';
  readonly title = 'List invoices';
  readonly description =
    'Lists invoices newest first, to find invoices when you have no id. Needs a store key (npx stablevoy-mcp login). All filters are optional and combine: status, source, search (an invoice id or the start of the reference), createdFrom and createdTo (UTC days, both included) and limit (1 to 100, 20 by default). Each call returns one page per store: its name, invoices with the fields of get_invoice (checkoutUrl, the link for the buyer, only while an invoice is awaiting_payment), and nextCursor. For the next page pass nextCursor as cursor with the same store. No match is an empty list. For one invoice by id use get_invoice; for totals of a period use summarize_payments. A failure comes back as an error with its code and what to do, for example rate_limited with the seconds to wait.';
  readonly input = {
    status: z.string().min(1).max(40).optional().describe('awaiting_payment, confirming, paid, overpaid, underpaid, paid_late, expired, on_hold or cancelled.'),
    source: z.string().min(1).max(40).optional().describe('How the invoice was made: payment_link, woocommerce, edd, whmcs, api_key, subscription (a billing period) or not_recorded.'),
    search: z.string().min(1).max(200).optional().describe('Invoice id or the start of the reference.'),
    createdFrom: z.string().regex(DAY).optional().describe('First UTC day, YYYY-MM-DD.'),
    createdTo: z.string().regex(DAY).optional().describe('Last UTC day, YYYY-MM-DD.'),
    limit: z.number().int().min(1).max(100).optional().describe('Invoices per page, 20 by default.'),
    cursor: z.string().min(1).max(500).optional().describe('nextCursor of the previous page, with the same store.'),
    store: storeArgument,
  };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(
    private readonly stores: StoreDirectory,
    private readonly invoices: InvoicePresenter,
  ) {}

  async run(args: ListArgs): Promise<CallToolResult> {
    try {
      if (args.cursor !== undefined && args.store === undefined && this.stores.several) {
        return { content: [{ type: 'text', text: 'cursor needs the store it came from: pass store too.' }], isError: true };
      }
      const clients = args.store === undefined && this.stores.several ? this.stores.all : [await this.stores.resolve(args.store)];
      const pages = await Promise.all(clients.map((client) => this.page(client, args)));
      const count = pages.reduce((sum, p) => sum + p.invoices.length, 0);
      return toolResult(`${count} invoice${count === 1 ? '' : 's'}${pages.some((p) => p.nextCursor !== null) ? ', more on the next page' : ''}.`, { pages });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }

  private async page(client: StoreClient, args: ListArgs): Promise<{ store: string; invoices: Record<string, unknown>[]; nextCursor: string | null }> {
    const options = Object.fromEntries(Object.entries({ ...args, limit: args.limit ?? 20, store: undefined }).filter(([, v]) => v !== undefined));
    const page = await client.api.invoices.list(options);
    return { store: (await client.identity()).name, invoices: await this.invoices.views(client.api, page.items), nextCursor: page.nextCursor };
  }
}
