import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ANY_STORE, ERRORS, lines, NEEDS_READ_KEY, outsideText } from './DescriptionParts.js';
import type { InvoicePresenter } from './InvoicePresenter.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** One invoice by id; without `store` and with several stores, each store is asked in turn (spec SPEC-mcp-server 3.3, 4). */
export class GetInvoiceTool implements Tool {
  readonly name = 'get_invoice';
  readonly title = 'Read an invoice';
  readonly description = lines(
    `Gets one invoice by its id, with every payment received. ${NEEDS_READ_KEY}`,
    'To find invoices by status, reference or date, use list_invoices.',
    'The answer has status, amountUsd, price, reference, checkoutUrl, source, networks, holdReason, shortfallUsd, createdAt, expiresAt, paidAt and payments, all at once with no paging.',
    'price: currency, amount and the rate that gave amountUsd; null for a dollar invoice.',
    'checkoutUrl: the link to send the buyer while the invoice is awaiting_payment, null in every other status.',
    'source: how it was made; for a subscription period also subscriptionId, periodIndex and periodAttempt.',
    'shortfallUsd: how much less than amountUsd a paid invoice was accepted with under the underpayment tolerance, 0.00 when it was paid in full.',
    'payments: network, token, amount as a decimal of the token, txHash and status.',
    outsideText('reference'),
    ANY_STORE,
    ERRORS,
  );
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
