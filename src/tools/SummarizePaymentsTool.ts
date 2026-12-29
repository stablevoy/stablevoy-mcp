import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { InvoiceSummary, InvoiceSummaryInput } from 'stablevoy';
import type { StoreClient } from '../stores/StoreClient.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { usdOf, usdOfMicros } from './AmountUsd.js';
import { ERRORS, lines, NEEDS_READ_KEY, PERIOD_RULE } from './DescriptionParts.js';
import { periodArguments, periodInputOf, periodRefusal, type PeriodArgs } from './PeriodArguments.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

interface SummaryArgs extends PeriodArgs {
  store?: string;
}

interface Totals {
  invoiceCount: number;
  byStatus: Record<string, number>;
  invoicedCents: number;
  receivedMicros: bigint;
  shortfallMicros: bigint;
  shortfallInvoices: number;
  byNetwork: Map<string, { network: string; token: string; payments: number; micros: bigint }>;
}

/** Counts and money of the invoices of a period, per store and in total (spec SPEC-mcp-docs-summary-unmatched 3.3). */
export class SummarizePaymentsTool implements Tool {
  readonly name = 'summarize_payments';
  readonly title = 'Sum up invoices and payments for a period';
  readonly description = lines(
    `Sums up the invoices created in a period, instead of paging through list_invoices. ${NEEDS_READ_KEY}`,
    'Use list_invoices to see the invoices themselves.',
    `${PERIOD_RULE} Ask for a year in four quarters.`,
    'The answer has createdFrom, createdTo, invoices (count, byStatus), invoicedUsd, receivedUsd, shortfallUsd, shortfallInvoices and byNetwork; with several stores and no store argument, the same per store under stores and added up under total.',
    'invoicedUsd leaves out cancelled and expired invoices. receivedUsd counts confirmed payments that passed sanctions screening.',
    'shortfallInvoices and shortfallUsd: how many paid invoices were accepted below their amount under the underpayment tolerance, and by how much in total.',
    ERRORS,
  );
  readonly input = {
    ...periodArguments,
    store: storeArgument,
  };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: SummaryArgs): Promise<CallToolResult> {
    const input = periodInputOf(args);
    if (input === null) return periodRefusal();
    try {
      const [head, ...others] = await this.stores.targets(args.store);
      const [first, ...rest] = await Promise.all([SummarizePaymentsTool.summaryOf(head, input), ...others.map((client) => SummarizePaymentsTool.summaryOf(client, input))]);
      const summaries = [first, ...rest];
      const total = SummarizePaymentsTool.add(summaries.map((s) => s.summary));
      const range = `${first.summary.createdFrom} to ${first.summary.createdTo}`;
      const line = `${total.invoiceCount} invoice${total.invoiceCount === 1 ? '' : 's'} from ${range}, ${usdOfMicros(total.receivedMicros)} USD received.`;
      const stores = summaries.map((s) => ({ store: s.store, ...SummarizePaymentsTool.view(SummarizePaymentsTool.add([s.summary]), s.summary) }));
      if (rest.length === 0) return toolResult(line, { store: first.store, ...SummarizePaymentsTool.view(total, first.summary) });
      return toolResult(line, { stores, total: SummarizePaymentsTool.view(total, first.summary) });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }

  private static async summaryOf(client: StoreClient, input: InvoiceSummaryInput): Promise<{ store: string; summary: InvoiceSummary }> {
    const summary = await client.api.invoices.summary(input);
    return { store: (await client.identity()).name, summary };
  }

  private static add(summaries: readonly InvoiceSummary[]): Totals {
    const totals: Totals = { invoiceCount: 0, byStatus: {}, invoicedCents: 0, receivedMicros: 0n, shortfallMicros: 0n, shortfallInvoices: 0, byNetwork: new Map() };
    for (const s of summaries) {
      totals.invoiceCount += s.invoiceCount;
      for (const [status, count] of Object.entries(s.invoicesByStatus)) totals.byStatus[status] = (totals.byStatus[status] ?? 0) + count;
      totals.invoicedCents += s.invoicedUsdCents;
      totals.receivedMicros += BigInt(s.receivedUsdMicros);
      totals.shortfallMicros += BigInt(s.shortfallUsdMicros);
      totals.shortfallInvoices += s.shortfallInvoiceCount;
      for (const n of s.byNetwork) {
        const key = `${n.network} ${n.token}`;
        const sum = totals.byNetwork.get(key) ?? { network: n.network, token: n.token, payments: 0, micros: 0n };
        totals.byNetwork.set(key, { ...sum, payments: sum.payments + n.payments, micros: sum.micros + BigInt(n.receivedUsdMicros) });
      }
    }
    return totals;
  }

  private static view(totals: Totals, range: InvoiceSummary): Record<string, unknown> {
    return {
      createdFrom: range.createdFrom,
      createdTo: range.createdTo,
      invoices: { count: totals.invoiceCount, byStatus: totals.byStatus },
      invoicedUsd: usdOf(totals.invoicedCents),
      receivedUsd: usdOfMicros(totals.receivedMicros),
      shortfallUsd: usdOfMicros(totals.shortfallMicros),
      shortfallInvoices: totals.shortfallInvoices,
      byNetwork: [...totals.byNetwork.values()].map((n) => ({ network: n.network, token: n.token, payments: n.payments, receivedUsd: usdOfMicros(n.micros) })),
    };
  }
}
