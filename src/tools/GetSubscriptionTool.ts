import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ANY_STORE, ERRORS, lines, NEEDS_READ_KEY, outsideText } from './DescriptionParts.js';
import { noStoreHas } from './NoStoreHas.js';
import { storeArgument } from './StoreArgument.js';
import { periodView, subscriptionView } from './SubscriptionView.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** One subscription with its periods; without `store` and with several stores, each store is asked in turn (spec SPEC-sdk-mcp-subscriptions 3.2). */
export class GetSubscriptionTool implements Tool {
  readonly name = 'get_subscription';
  readonly title = 'Read a subscription';
  readonly description = lines(
    `Gets one subscription by its id, with its last 24 billing periods, newest first. ${NEEDS_READ_KEY}`,
    'Use list_subscriptions to find a subscription by status or reference, and get_invoice for the payments of a period invoice. The shop creates and cancels subscriptions through the API or in the dashboard.',
    'The answer has the status, price, interval, reference, schedule dates and past-due dates. Each period has its status, its invoices and, when its invoice was refused, the reason.',
    'past_due means a period went unpaid, because its invoice expired or none could be made within 24 hours. The shop then gets a second invoice for it (attempt 2). A payment before pastDueUntil makes the subscription active again; without one it is cancelled with cancelReason payment_failed.',
    'Limits: older periods are not returned, there is no paging, and the API takes up to 300 requests a minute from one address.',
    outsideText('reference'),
    ANY_STORE,
    ERRORS,
  );
  readonly input = { subscriptionId: z.uuid().describe('The subscription id (UUID): id in list_subscriptions, subscriptionId in get_invoice for the invoice of a billing period, or the id the API gave the shop.'), store: storeArgument };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { subscriptionId: string; store?: string }): Promise<CallToolResult> {
    try {
      const found = await inOwningStore(this.stores, args.store, (client) => client.api.subscriptions.get(args.subscriptionId));
      if (found === null) return noStoreHas('subscription', args.subscriptionId);
      const { client, result: detail } = found;
      const store = (await client.identity()).name;
      return toolResult(`Subscription ${detail.id} of store "${store}" is ${detail.status}.`, {
        store,
        ...subscriptionView(detail),
        periods: detail.periods.map(periodView),
      });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
