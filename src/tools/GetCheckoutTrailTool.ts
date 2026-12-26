import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { NotFoundError, WalletConnection, WalletFailureReason, type CheckoutTrail } from 'stablevoy';
import { z } from 'zod';
import type { StoreClient } from '../stores/StoreClient.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ANY_STORE, ERRORS, lines, NEEDS_READ_KEY } from './DescriptionParts.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** The payment page steps of one invoice; without `store` and with several stores each store is asked in turn (spec SPEC-checkout-analytics 10.1). */
export class GetCheckoutTrailTool implements Tool {
  readonly name = 'get_checkout_trail';
  readonly title = 'Read the payment page steps of an invoice';
  readonly description = lines(
    `Gets the steps one invoice went through, oldest first, each with the time it was first reached. ${NEEDS_READ_KEY}`,
    'Use it to see where a buyer stopped and why. Use get_checkout_funnel for the counts of a period and get_invoice for the payments.',
    'Steps in order: created; then what the payment page reported: opened (page or widget), option_changed, details_copied, wallet_started, wallet_rejected, wallet_failed, tx_sent, tx_failed (the transaction failed on the network); then detected (the first payment seen) and the outcome: paid, expired or cancelled.',
    `reason, on wallet_failed: ${Object.values(WalletFailureReason).join(', ')}.`,
    `network and connection, on wallet_failed and tx_failed: the network the buyer was paying on and how the wallet was connected (${Object.values(WalletConnection).join(', ')}).`,
    'These three are null on other steps and when the page did not report them. A buyer who pays from another device skips page steps.',
    ANY_STORE,
    ERRORS,
  );
  readonly input = { invoiceId: z.uuid().describe('The invoice id.'), store: storeArgument };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { invoiceId: string; store?: string }): Promise<CallToolResult> {
    try {
      const candidates = args.store === undefined && this.stores.several ? this.stores.all : [await this.stores.resolve(args.store)];
      for (const client of candidates) {
        const trail = await GetCheckoutTrailTool.find(client, args.invoiceId);
        if (trail === null) continue;
        const store = (await client.identity()).name;
        const line = `Invoice ${trail.invoiceId} of store "${store}": ${trail.steps.length} step${trail.steps.length === 1 ? '' : 's'}${GetCheckoutTrailTool.ending(trail)}.`;
        return toolResult(line, { store, invoiceId: trail.invoiceId, steps: trail.steps.map((s) => ({ ...s, at: s.at.toISOString() })) });
      }
      return { content: [{ type: 'text', text: `not_found: no connected store has invoice ${args.invoiceId}.` }], isError: true };
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }

  private static ending(trail: CheckoutTrail): string {
    const last = trail.steps.at(-1);
    if (last === undefined) return '';
    return `, last ${last.step}${last.reason === null ? '' : ` (${last.reason})`}`;
  }

  private static async find(client: StoreClient, invoiceId: string): Promise<CheckoutTrail | null> {
    try {
      return await client.api.invoices.checkoutTrail(invoiceId);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }
}
