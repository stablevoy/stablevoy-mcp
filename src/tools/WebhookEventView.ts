import { WEBHOOK_DELIVERY_STATUS, type WebhookEventRecord } from 'stablevoy';
import { webhookAnswerMeaning } from './WebhookAnswerMeaning.js';

/** A webhook event with its delivery attempts as the model sees it, dates as ISO text. */
export function webhookEventView(event: WebhookEventRecord): Record<string, unknown> {
  return {
    eventId: event.id,
    type: event.type,
    deliveryStatus: event.deliveryStatus,
    attempts: event.attempts,
    nextAttemptAt: event.nextAttemptAt.toISOString(),
    lastError: event.lastError,
    createdAt: event.createdAt.toISOString(),
    deliveries: event.deliveries.map((d) => ({ ...d, attemptedAt: d.attemptedAt.toISOString() })),
  };
}

/** What happened to the event, in words: delivered, not sent yet, or refused with the reason and what comes next. */
export function webhookOutcome(event: WebhookEventRecord): string {
  const last = event.deliveries.reduce<WebhookEventRecord['deliveries'][number] | null>((latest, d) => (latest === null || d.attempt > latest.attempt ? d : latest), null);
  if (event.deliveryStatus === WEBHOOK_DELIVERY_STATUS.DELIVERED) return `delivered${last === null ? '' : `, the shop answered HTTP ${last.statusCode}`}.`;
  const waiting = event.deliveryStatus === WEBHOOK_DELIVERY_STATUS.PENDING;
  if (waiting && event.attempts === 0) return 'not delivered yet, no attempt was made so far.';
  const meaning = last === null ? null : webhookAnswerMeaning(last.statusCode);
  const next = waiting ? `Stablevoy sends it again at ${event.nextAttemptAt.toISOString()}.` : 'It is not sent again by itself.';
  return [`not delivered: ${event.lastError ?? 'no reason was recorded'}.`, ...(meaning === null ? [] : [meaning]), next].join(' ');
}
