import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { StoreClient } from '../stores/StoreClient.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ERRORS, lines, NEEDS_READ_KEY, outsideText } from './DescriptionParts.js';
import { storeArgument } from './StoreArgument.js';
import { subscriptionView } from './SubscriptionView.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

interface ListArgs {
  status?: string;
  externalReference?: string;
  limit?: number;
  cursor?: string;
  store?: string;
}

/** A page of subscriptions, newest first; without `store` and with several stores, one page per store (spec SPEC-sdk-mcp-subscriptions 3.2). */
export class ListSubscriptionsTool implements Tool {
  readonly name = 'list_subscriptions';
  readonly title = 'List subscriptions';
  readonly description = lines(
    `Lists subscriptions newest first, to find one when you have no id. ${NEEDS_READ_KEY}`,
    'Use get_subscription for the billing periods of one subscription. The shop creates and cancels subscriptions through the API or in the dashboard.',
    'Without filters it lists every subscription; status and externalReference narrow the list and can be used together. Without store every connected store is read and gives its own page.',
    'Each page has the name of the store, its subscriptions and nextCursor. To read on, pass nextCursor as cursor together with the same store. When nothing matches, the list is empty.',
    outsideText('reference'),
    ERRORS,
  );
  readonly input = {
    status: z.enum(['active', 'past_due', 'cancelled', 'ended']).optional().describe('active, past_due (a period went unpaid), cancelled or ended.'),
    externalReference: z.string().min(1).max(200).optional().describe('The reference the shop gave the subscription, matched exactly.'),
    limit: z.number().int().min(1).max(100).optional().describe('Subscriptions per page, 20 by default.'),
    cursor: z.uuid().optional().describe('nextCursor of the previous page, with the same store.'),
    store: storeArgument,
  };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: ListArgs): Promise<CallToolResult> {
    try {
      if (args.cursor !== undefined && args.store === undefined && this.stores.several) {
        return { content: [{ type: 'text', text: 'cursor needs the store it came from: pass store too.' }], isError: true };
      }
      const clients = args.store === undefined && this.stores.several ? this.stores.all : [await this.stores.resolve(args.store)];
      const pages = await Promise.all(clients.map((client) => ListSubscriptionsTool.page(client, args)));
      const count = pages.reduce((sum, p) => sum + p.subscriptions.length, 0);
      return toolResult(`${count} subscription${count === 1 ? '' : 's'}${pages.some((p) => p.nextCursor !== null) ? ', more on the next page' : ''}.`, { pages });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }

  private static async page(client: StoreClient, args: ListArgs): Promise<{ store: string; subscriptions: Record<string, unknown>[]; nextCursor: string | null }> {
    const options = Object.fromEntries(Object.entries({ ...args, limit: args.limit ?? 20, store: undefined }).filter(([, v]) => v !== undefined));
    const page = await client.api.subscriptions.list(options);
    return { store: (await client.identity()).name, subscriptions: page.items.map(subscriptionView), nextCursor: page.nextCursor };
  }
}
