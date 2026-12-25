import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import type { InvoicePresenter } from './InvoicePresenter.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** One invoice by id; without `store` and with several stores, each store is asked in turn (spec SPEC-mcp-server 3.3, 4). */
export class GetInvoiceTool implements Tool {
  readonly name = 'get_invoice';
  readonly title = 'Read an invoice';
  readonly description =
    'Gets one invoice by its id: status, amountUsd, price, reference, checkoutUrl, source, dates (createdAt, expiresAt, paidAt), holdReason, shortfallUsd, networks and every payment received, with no paging. Needs a store key (npx stablevoy-mcp login). price is null for a dollar invoice; otherwise it holds the currency, amount and the rate that gave amountUsd. checkoutUrl is the link to send the buyer while the invoice is awaiting_payment, and null in every other status. A payment has its network, token, amount as a decimal of the token and txHash. source says how it was made; for a subscription period it names the subscriptionId, periodIndex and periodAttempt. shortfallUsd is how much less than amountUsd a paid invoice was accepted with under the underpayment tolerance of the store, 0.00 when it was paid in full. The id comes from create_invoice, list_invoices or the merchant. Without store every connected store is asked; an id no store has gives not_found. To find invoices by status, reference or date, use list_invoices. A failure comes back as an error with its code and what to do, for example rate_limited with the seconds to wait.';
  readonly input = { invoiceId: z.uuid().describe('The invoice id.'), store: storeArgument };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(
    private readonly stores: StoreDirectory,
    private readonly invoices: InvoicePresenter,
  ) {}

  async run(args: { invoiceId: string; store?: string }): Promise<CallToolResult> {
    try {
      const found = await inOwningStore(this.stores, args.store, (client) => client.api.invoices.get(args.invoiceId));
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
