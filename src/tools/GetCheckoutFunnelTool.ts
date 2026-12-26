import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { CheckoutFunnel, InvoiceSummaryInput } from 'stablevoy';
import type { StoreClient } from '../stores/StoreClient.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ERRORS, lines, NEEDS_READ_KEY, PERIOD_RULE } from './DescriptionParts.js';
import { periodArguments, periodInputOf, periodRefusal, type PeriodArgs } from './PeriodArguments.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

interface FunnelArgs extends PeriodArgs {
  store?: string;
}

interface Counts {
  invoices: number;
  steps: Record<string, number>;
  openedOn: Record<string, number>;
  detected: number;
  paid: number;
}

/** Where buyers stop on the payment page, per store and in total (spec SPEC-checkout-analytics 10.1). */
export class GetCheckoutFunnelTool implements Tool {
  readonly name = 'get_checkout_funnel';
  readonly title = 'Read where buyers stop on the payment page';
  readonly description = lines(
    `Gets where buyers stop on the payment page for the invoices created in a period. ${NEEDS_READ_KEY}`,
    'Use get_checkout_trail for the steps of one invoice and summarize_payments for the money.',
    PERIOD_RULE,
    'With one store the answer has store, createdFrom, createdTo and the counts. With several stores and no store argument it has stores, one such entry per store, and total with createdFrom, createdTo and the counts of all.',
    'The counts are invoices, not visits: invoices (created), steps (how many reached each step: opened, option_changed, details_copied, wallet_started, wallet_rejected, wallet_failed, tx_sent, tx_failed), openedOn (page or widget), detected (a payment was seen) and paid.',
    'A buyer who pays from another device skips page steps, so read it as a guide. Nothing about the buyer is kept.',
    'Up to 30 calls a minute per store.',
    ERRORS,
  );
  readonly input = {
    ...periodArguments,
    store: storeArgument,
  };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: FunnelArgs): Promise<CallToolResult> {
    const input = periodInputOf(args);
    if (input === null) return periodRefusal();
    try {
      const [head, ...others] = await this.stores.targets(args.store);
      const [first, ...rest] = await Promise.all([GetCheckoutFunnelTool.funnelOf(head, input), ...others.map((client) => GetCheckoutFunnelTool.funnelOf(client, input))]);
      const funnels = [first, ...rest];
      const total = GetCheckoutFunnelTool.add(funnels.map((f) => f.funnel));
      const line = `${total.invoices} invoice${total.invoices === 1 ? '' : 's'} from ${first.funnel.createdFrom} to ${first.funnel.createdTo}: ${total.detected} saw a payment, ${total.paid} paid.`;
      const range = { createdFrom: first.funnel.createdFrom, createdTo: first.funnel.createdTo };
      if (rest.length === 0) return toolResult(line, { store: first.store, ...range, ...total });
      return toolResult(line, { stores: funnels.map((f) => ({ store: f.store, ...range, ...GetCheckoutFunnelTool.add([f.funnel]) })), total: { ...range, ...total } });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }

  private static async funnelOf(client: StoreClient, input: InvoiceSummaryInput): Promise<{ store: string; funnel: CheckoutFunnel }> {
    const funnel = await client.api.stores.checkoutFunnel(input);
    return { store: (await client.identity()).name, funnel };
  }

  private static add(funnels: readonly CheckoutFunnel[]): Counts {
    const sum = (into: Record<string, number>, from: Readonly<Record<string, number>>): void => {
      for (const [name, count] of Object.entries(from)) into[name] = (into[name] ?? 0) + count;
    };
    const counts: Counts = { invoices: 0, steps: {}, openedOn: {}, detected: 0, paid: 0 };
    for (const f of funnels) {
      counts.invoices += f.invoices;
      sum(counts.steps, f.steps);
      sum(counts.openedOn, f.openedOn);
      counts.detected += f.detected;
      counts.paid += f.paid;
    }
    return counts;
  }
}
