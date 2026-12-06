import type { Subscription, SubscriptionPeriod } from 'stablevoy';
import { decimalOf, usdOf } from './AmountUsd.js';

/** A subscription as the model sees it: the price as a decimal with its currency, dates as ISO text. */
export function subscriptionView(subscription: Subscription): Record<string, unknown> {
  return {
    id: subscription.id,
    status: subscription.status,
    price: { currency: subscription.price.currency, amount: decimalOf(subscription.price.amount, subscription.price.exponent) },
    interval: subscription.interval,
    intervalCount: subscription.intervalCount,
    reference: subscription.externalReference,
    paymentWindowMinutes: subscription.paymentWindowMinutes,
    startsAt: subscription.startsAt.toISOString(),
    endsAfter: subscription.endsAfter,
    endsAt: subscription.endsAt?.toISOString() ?? null,
    nextPeriodIndex: subscription.nextPeriodIndex,
    nextPeriodAt: subscription.nextPeriodAt?.toISOString() ?? null,
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    cancelledAt: subscription.cancelledAt?.toISOString() ?? null,
    cancelReason: subscription.cancelReason,
    pastDueSince: subscription.pastDueSince?.toISOString() ?? null,
    pastDueUntil: subscription.pastDueUntil?.toISOString() ?? null,
    endedAt: subscription.endedAt?.toISOString() ?? null,
    createdAt: subscription.createdAt.toISOString(),
  };
}

/** One billing period with its invoices, amounts in dollars. */
export function periodView(period: SubscriptionPeriod): Record<string, unknown> {
  return {
    index: period.index,
    start: period.start.toISOString(),
    end: period.end.toISOString(),
    status: period.status,
    failureReason: period.failureReason,
    failureMessage: period.failureMessage,
    attempts: period.attempts,
    invoices: period.invoices.map((i) => ({ id: i.id, attempt: i.attempt, status: i.status, amountUsd: usdOf(i.amountUsdCents) })),
  };
}
