import type { InvoicePricing, InvoiceSource } from 'stablevoy';
import { decimalOf } from './AmountUsd.js';

/** The price in the shop currency and the rate fixed at creation; null for an invoice priced in US dollars. */
export function priceView(pricing: InvoicePricing | null): Record<string, unknown> | null {
  if (pricing === null) return null;
  return { currency: pricing.currency, amount: decimalOf(pricing.amount, pricing.exponent), usdPerUnit: pricing.usdPerUnit, rateSource: pricing.rateSource, rateAt: pricing.rateAt.toISOString() };
}

/**
 * Where the invoice came from: the kind, the plugin for a plugin invoice, and the subscription, period and attempt for a
 * period invoice of a subscription.
 */
export function sourceView(source: InvoiceSource): Record<string, unknown> {
  if (source.kind === 'subscription') return { kind: source.kind, subscriptionId: source.subscriptionId, periodIndex: source.periodIndex, periodAttempt: source.periodAttempt };
  return source.kind === 'plugin' ? { kind: source.kind, platform: source.platform } : { kind: source.kind };
}
