import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { WEBHOOK_DELIVERY_STATUS, type WebhookEventRecord } from 'stablevoy';
import type { StoreClient } from '../stores/StoreClient.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ERRORS, lines, NEEDS_FULL_KEY } from './DescriptionParts.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { errorText, toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';
import { webhookEventView, webhookOutcome } from './WebhookEventView.js';

/** Waits the given number of milliseconds. */
export type Pause = (ms: number) => Promise<void>;

const READ_EVERY_MS = 2_000;
const MOST_READS = 10;

/**
 * Sends a test webhook and waits for the answer of the shop (spec SPEC-missed-webhooks 11.3). Writes, so it is absent in
 * read-only mode: a delivered test resumes a paused endpoint.
 */
export class TestWebhookTool implements Tool {
  readonly name = 'test_webhook';
  readonly title = 'Send a test webhook';
  readonly description = lines(
    `Sends a webhook.test event to the webhook URL of a store and tells what the shop answered. ${NEEDS_FULL_KEY}`,
    'Use it when orders stay unpaid in the shop or after its webhook URL changed. For an event that was already sent use get_webhook_event, and for the URL itself get_store.',
    'It waits up to 20 seconds for the first attempt. A refusal is a normal answer with the reason, for example "Endpoint answered HTTP 403", and what it usually means. When no attempt was made in that time the answer says "not delivered yet": read it later with get_webhook_event instead of sending another one.',
    'The answer has store, eventId, deliveryStatus (pending, delivered or failed), attempts, nextAttemptAt, lastError and deliveries, each with attempt, statusCode, error, durationMs and attemptedAt.',
    'The event says it is a test and changes no order. A refused one is sent again on the usual schedule. A delivered one resumes a paused endpoint, and the events that waited go out.',
    'Limits: 10 test events an hour per store, shared with the dashboard and the shop plugin. Without store it works only with one connected store; with several the error lists their names and ids.',
    ERRORS,
  );
  readonly input = { store: storeArgument };
  readonly annotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };

  constructor(
    private readonly stores: StoreDirectory,
    private readonly pause: Pause,
  ) {}

  async run(args: { store?: string }): Promise<CallToolResult> {
    try {
      const client = await this.stores.resolve(args.store);
      const { id, name } = await client.identity();
      const eventId = await client.api.stores.sendTestWebhook(id);
      return await this.answerOf(client, id, name, eventId);
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }

  /** The event is out at this point, so a failed read names its id: the test must not be sent a second time. */
  private async answerOf(client: StoreClient, storeId: string, name: string, eventId: string): Promise<CallToolResult> {
    try {
      const event = await this.firstAttempt(client, storeId, eventId);
      return toolResult(`Test webhook of store "${name}": ${webhookOutcome(event)}`, { store: name, ...webhookEventView(event) });
    } catch (error) {
      return { content: [{ type: 'text', text: `${errorText(error)} The test webhook was sent as event ${eventId}, only its result could not be read: call get_webhook_event with this id, do not send another test.` }], isError: true };
    }
  }

  private async firstAttempt(client: StoreClient, storeId: string, eventId: string): Promise<WebhookEventRecord> {
    for (let read = 1; ; read += 1) {
      await this.pause(READ_EVERY_MS);
      const event = await client.api.stores.webhookEvent(storeId, eventId);
      if (event.attempts > 0 || event.deliveryStatus !== WEBHOOK_DELIVERY_STATUS.PENDING || read === MOST_READS) return event;
    }
  }
}
