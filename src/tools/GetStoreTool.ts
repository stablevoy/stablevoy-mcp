import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { canAcceptPayments, type UnderpaymentTolerance, type WebhookHealth } from 'stablevoy';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { decimalOf, usdOf } from './AmountUsd.js';
import { ERRORS, lines, NEEDS_READ_KEY } from './DescriptionParts.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** The store and its settings, read only (spec SPEC-mcp-server 3.3, 2). */
export class GetStoreTool implements Tool {
  readonly name = 'get_store';
  readonly title = 'Read a store and its settings';
  readonly description = lines(
    `Gets one store with its settings, read live. ${NEEDS_READ_KEY}`,
    'Call it first when create_invoice fails or a store cannot accept payments. For the short view of all stores use list_stores. Settings are changed in the Stablevoy dashboard, no tool changes them.',
    'Status: status, canAcceptPayments, archivedAt, connectedPlatform.',
    'Payout: enabledNetworks, networksWithoutPayout, payoutAddresses this store uses, payoutSources (its own address or the account one), accountPayoutAddresses, evmPayoutStatus, evmNetworksBlocked.',
    'Invoice range and fee: invoiceRangeUsd is the range in effect, storeLimitsUsd and platformLimitsUsd are what it comes from. An account can have its own cap instead of the platform one. feeBps is the fee in hundredths of a percent.',
    'underpaymentTolerance: how much less than the amount due a new EVM invoice accepts, percent or maxUsd, whichever is smaller. Tron invoices always need the exact amount.',
    'Addresses: websiteUrl, defaultReturnUrl, webhookUrl.',
    'webhookHealth: null without a webhook URL, else its status: active; failing after 10 failed attempts, with pausesAt; paused after 24 hours of failures, and new events wait until the merchant resumes it in the dashboard. To see whether deliveries arrive and why not, use test_webhook.',
    'Without store it works only with one connected store; with several the error lists their names and ids. Each call makes three API requests, of 300 a minute from one address.',
    ERRORS,
  );
  readonly input = { store: storeArgument };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { store?: string }): Promise<CallToolResult> {
    try {
      const { api } = await this.stores.resolve(args.store);
      const [store, limits, pricing] = await Promise.all([api.stores.current(), api.platform.limits(), api.platform.pricing()]);
      // The range comes from the API (spec SPEC-account-invoice-limit 3.6.7): an account can have its own cap.
      const min = store.invoiceRange.minUsdCents;
      const max = store.invoiceRange.maxUsdCents;
      return toolResult(`Store "${store.name}" is ${store.status}; invoices from ${usdOf(min)} to ${usdOf(max)} USD.`, {
        id: store.id,
        name: store.name,
        status: store.status,
        canAcceptPayments: canAcceptPayments(store),
        enabledNetworks: store.enabledNetworks,
        networksWithoutPayout: store.networksWithoutPayout,
        payoutAddresses: store.payoutAddresses,
        payoutSources: store.payoutSources,
        accountPayoutAddresses: store.accountPayoutAddresses,
        evmPayoutStatus: store.evmPayoutStatus,
        evmNetworksBlocked: store.evmNetworksBlocked,
        invoiceRangeUsd: { min: usdOf(min), max: usdOf(max) },
        storeLimitsUsd: { min: store.minInvoiceUsdCents === null ? null : usdOf(store.minInvoiceUsdCents), max: store.maxInvoiceUsdCents === null ? null : usdOf(store.maxInvoiceUsdCents) },
        platformLimitsUsd: { min: usdOf(limits.minInvoiceUsdCents), max: usdOf(limits.maxInvoiceUsdCents) },
        feeBps: pricing.feeBps,
        underpaymentTolerance: underpaymentToleranceOf(store.underpaymentTolerance),
        websiteUrl: store.websiteUrl,
        defaultReturnUrl: store.defaultReturnUrl,
        webhookUrl: store.webhookUrl,
        webhookHealth: webhookHealthOf(store.webhookHealth),
        connectedPlatform: store.connectedPlatform,
        archivedAt: store.archivedAt === null ? null : store.archivedAt.toISOString(),
      });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}

/** The percent and the dollar ceiling; the platform caps only feed the dashboard form and are left out. */
function underpaymentToleranceOf(t: UnderpaymentTolerance): Record<string, string> {
  return { percent: decimalOf(t.percentBps, 2), maxUsd: usdOf(t.maxUsdCents) };
}

/** Dates as ISO strings, like the other dates of the answer. */
function webhookHealthOf(h: WebhookHealth | null): Record<string, unknown> | null {
  if (h === null) return null;
  const iso = (d: Date | null) => (d === null ? null : d.toISOString());
  return { status: h.status, failingSince: iso(h.failingSince), failedAttempts: h.failedAttempts, pausesAt: iso(h.pausesAt), pausedAt: iso(h.pausedAt), pauseReason: h.pauseReason };
}
