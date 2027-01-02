import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { WalletConnection, WalletFailureReason, type CheckoutTrail } from 'stablevoy';
import { z } from 'zod';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ANY_STORE, ERRORS, lines, NEEDS_READ_KEY } from './DescriptionParts.js';
import { noStoreHas } from './NoStoreHas.js';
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
    'Steps in order: created, the page steps, detected (the first payment seen), then paid, expired or cancelled.',
    'Page steps, as the payment page reported them: opened (page or widget), option_changed, details_copied, wallet_started, wallet_rejected, wallet_failed, tx_sent, tx_failed (the transaction failed on the network). A buyer who pays from another device skips them.',
    `reason, on wallet_failed: ${Object.values(WalletFailureReason).join(', ')}.`,
    `network and connection, on wallet_failed and tx_failed: the network the buyer was paying on and how the wallet was connected (${Object.values(WalletConnection).join(', ')}).`,
    'reason, network and connection are null on other steps and when the page did not report them.',
    ANY_STORE,
    ERRORS,
  );
  readonly input = { invoiceId: z.uuid().describe('The invoice id.'), store: storeArgument };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { invoiceId: string; store?: string }): Promise<CallToolResult> {
    try {
      const found = await inOwningStore(this.stores, args.store, (client) => client.api.invoices.checkoutTrail(args.invoiceId));
      if (found === null) return noStoreHas('invoice', args.invoiceId);
      const trail = found.result;
      const store = (await found.client.identity()).name;
      const line = `Invoice ${trail.invoiceId} of store "${store}": ${trail.steps.length} step${trail.steps.length === 1 ? '' : 's'}${GetCheckoutTrailTool.ending(trail)}.`;
      return toolResult(line, { store, invoiceId: trail.invoiceId, steps: trail.steps.map((s) => ({ ...s, at: s.at.toISOString() })) });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }

  private static ending(trail: CheckoutTrail): string {
    const last = trail.steps.at(-1);
    if (last === undefined) return '';
    return `, last ${last.step}${last.reason === null ? '' : ` (${last.reason})`}`;
  }
}
