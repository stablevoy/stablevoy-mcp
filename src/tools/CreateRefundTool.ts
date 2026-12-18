import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { CreateRefundInput } from 'stablevoy';
import { z } from 'zod';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { idempotencyKeyOf } from './IdempotencyKey.js';
import { inOwningStore } from './RefundLookup.js';
import { refundView } from './RefundView.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/**
 * Starts a refund of a paid invoice and returns the buyer link (spec SPEC-release-refunds-csv-integrations 3.4). Writes, so
 * it is absent in read-only mode. It never moves money: the merchant sends the refund from the payout wallet.
 */
export class CreateRefundTool implements Tool {
  readonly name = 'create_refund';
  readonly title = 'Start a refund';
  readonly description =
    'Creates a refund of a paid invoice and returns refundUrl, the page where the buyer gives the wallet for the refund. Needs a store key (npx stablevoy-mcp login). Leave out amount and currency to refund everything left. For part of it give amount with currency, in USD or in the currency the invoice was priced in. Send refundUrl to the buyer yourself. It is shown only in this answer. No tool moves money: after the buyer gives the address, the merchant sends the exact amount from a payout wallet in the Stablevoy dashboard, and the refund completes when the transfer is confirmed. Give a reference whenever you can. The same invoice, amount and reference return the first refund instead of a second one, without the link. Make a new link then with reissue_refund_link. Without a reference every call creates a new refund. A store connected to the WooCommerce or Easy Digital Downloads plugin refunds from the order screen of the shop, so here it gets refunds_unavailable_with_plugin. An invoice paid on several networks or in several tokens cannot be refunded here. Refund it in the dashboard. Up to 60 refunds a minute per store. Check the result later with get_refund or list_refunds. A failure comes back as an error with its code and what to do.';
  readonly input = {
    invoiceId: z.uuid().describe('The paid invoice to refund, from list_invoices or get_invoice.'),
    amount: z
      .string()
      .max(24)
      .regex(/^(0|[1-9]\d*)(\.\d+)?$/)
      .optional()
      .describe('Amount to refund as a decimal string, for example "12.50". Goes with currency. Leave both out to refund everything left.'),
    currency: z.string().regex(/^[A-Za-z]{3}$/).optional().describe('ISO 4217 code of amount: USD or the currency the invoice was priced in.'),
    reason: z.string().min(1).max(200).optional().describe('Why the order is refunded, kept with the refund for the merchant, 1 to 200 characters.'),
    reference: z.string().min(1).max(200).optional().describe('Your reference for this refund, for example "order-1001-refund-1", so a repeated call returns the same refund.'),
    store: storeArgument,
  };
  readonly annotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { invoiceId: string; amount?: string; currency?: string; reason?: string; reference?: string; store?: string }): Promise<CallToolResult> {
    if ((args.amount === undefined) !== (args.currency === undefined)) return { content: [{ type: 'text', text: 'invalid_amount: give amount with currency, or neither to refund everything left.' }], isError: true };
    const input: CreateRefundInput = {
      ...(args.amount === undefined || args.currency === undefined ? {} : { amount: args.amount, currency: args.currency.toUpperCase() }),
      ...(args.reason === undefined ? {} : { reason: args.reason }),
    };
    const amountKey = input.amount === undefined ? `refund ${args.invoiceId} full` : `refund ${args.invoiceId} ${input.amount} ${String(input.currency)}`;
    try {
      const found = await inOwningStore(this.stores, args.store, async (client) => {
        const options = args.reference === undefined ? {} : { idempotencyKey: idempotencyKeyOf((await client.identity()).id, amountKey, args.reference) };
        return client.api.refunds.create(args.invoiceId, input, options);
      });
      if (found === null) return { content: [{ type: 'text', text: `not_found: no connected store has invoice ${args.invoiceId}.` }], isError: true };
      const { refund, refundUrl } = found.result;
      const view = refundView(refund);
      const summary =
        refundUrl === null
          ? `This refund already existed for that amount and reference (${String(view['amount'])} ${String(view['token'])}, ${refund.status}). Its buyer link was shown only once: make a new one with reissue_refund_link.`
          : `Refund of ${String(view['amount'])} ${String(view['token'])} on ${refund.network} created. Send the buyer this link to give the wallet: ${refundUrl}`;
      return toolResult(summary, { store: (await found.client.identity()).name, ...view, refundUrl });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
