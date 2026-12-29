import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ANY_STORE, ERRORS, lines, NEEDS_READ_KEY } from './DescriptionParts.js';
import { noStoreHas } from './NoStoreHas.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';
import { webhookEventView, webhookOutcome } from './WebhookEventView.js';

/** One webhook event with its delivery attempts (spec SPEC-missed-webhooks 11.3). */
export class GetWebhookEventTool implements Tool {
  readonly name = 'get_webhook_event';
  readonly title = 'Read a webhook event';
  readonly description = lines(
    `Gets one webhook event by its id, with every attempt to deliver it to the shop. ${NEEDS_READ_KEY}`,
    'Use it to see whether an event arrived and why not. To check the connection without an event use test_webhook. No tool lists the events: the list, Redeliver and Resume are in the Stablevoy dashboard.',
    'Returns the state at this moment and does not wait for the next attempt.',
    'deliveryStatus: delivered; pending, with attempts above 0 when the shop refused it and it is sent again at nextAttemptAt; failed when it is not sent again by itself.',
    'The answer also has store, eventId, type, attempts, lastError, createdAt and deliveries, each with attempt, statusCode (null when no answer was received), error, durationMs and attemptedAt. What the shop wrote in its answer is not kept.',
    ANY_STORE,
    ERRORS,
  );
  readonly input = {
    eventId: z.uuid().describe('The event id (UUID): eventId of test_webhook, id in the webhook body, or the X-Stablevoy-Event-Id header.'),
    store: storeArgument,
  };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { eventId: string; store?: string }): Promise<CallToolResult> {
    try {
      const found = await inOwningStore(this.stores, args.store, async (client) => client.api.stores.webhookEvent((await client.identity()).id, args.eventId));
      if (found === null) return noStoreHas('webhook event', args.eventId);
      const store = (await found.client.identity()).name;
      return toolResult(`Webhook event ${found.result.id} (${found.result.type}) of store "${store}": ${webhookOutcome(found.result)}`, { store, ...webhookEventView(found.result) });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
