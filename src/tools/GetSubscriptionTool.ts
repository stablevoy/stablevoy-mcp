import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { NotFoundError, type SubscriptionDetail } from 'stablevoy';
import { z } from 'zod';
import type { StoreClient } from '../stores/StoreClient.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { storeArgument } from './StoreArgument.js';
import { periodView, subscriptionView } from './SubscriptionView.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** One subscription with its periods; without `store` and with several stores, each store is asked in turn (spec SPEC-sdk-mcp-subscriptions 3.2). */
export class GetSubscriptionTool implements Tool {
  readonly name = 'get_subscription';
  readonly title = 'Read a subscription';
  readonly description =
    'Gets one subscription by its id, with its last 24 billing periods, newest first. Needs a store key (npx stablevoy-mcp login). It only reads. The shop creates and cancels subscriptions through the API or in the dashboard. The answer has the status, price, interval, reference, schedule dates and past-due state. Each period has its status, the reason its invoice was refused if it was, and its invoices. past_due means a period went unpaid: its invoice expired, or none could be made within 24 hours. The shop then gets a second invoice for that period (attempt 2). A payment before pastDueUntil makes the subscription active again. When that window closes unpaid, it is cancelled with cancelReason payment_failed. Older periods are not returned and there is no paging. Without store every connected store is asked. An id no store has gives not_found. A store name that is not connected is refused with the connected names. Use list_subscriptions to find a subscription by status or reference. Use get_invoice for the payments of a period invoice. The API takes up to 300 requests a minute from one address. A failure comes back as an error with its code and what to do, for example rate_limited with the seconds to wait.';
  readonly input = { subscriptionId: z.uuid().describe('The subscription id.'), store: storeArgument };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { subscriptionId: string; store?: string }): Promise<CallToolResult> {
    try {
      const candidates = args.store === undefined && this.stores.several ? this.stores.all : [await this.stores.resolve(args.store)];
      for (const client of candidates) {
        const detail = await GetSubscriptionTool.find(client, args.subscriptionId);
        if (detail === null) continue;
        const store = (await client.identity()).name;
        return toolResult(`Subscription ${detail.id} of store "${store}" is ${detail.status}.`, {
          store,
          ...subscriptionView(detail),
          periods: detail.periods.map(periodView),
        });
      }
      return { content: [{ type: 'text', text: `not_found: no connected store has subscription ${args.subscriptionId}.` }], isError: true };
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }

  private static async find(client: StoreClient, subscriptionId: string): Promise<SubscriptionDetail | null> {
    try {
      return await client.api.subscriptions.get(subscriptionId);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }
}
