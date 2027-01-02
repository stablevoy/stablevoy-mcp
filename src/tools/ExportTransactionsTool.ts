import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { csvResult } from './CsvResult.js';
import { ERRORS, EXPORT_LIMITS, lines, NEEDS_READ_KEY, outsideText } from './DescriptionParts.js';
import { exportDays } from './ExportDays.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';

/** The transactions of a period as CSV for accounting (spec SPEC-release-refunds-csv-integrations 3.4). */
export class ExportTransactionsTool implements Tool {
  readonly name = 'export_transactions';
  readonly title = 'Export transactions as CSV';
  readonly description = lines(
    `Exports the money movements of one store for a period of UTC days as CSV, for accounting. ${NEEDS_READ_KEY}`,
    'For totals without rows use summarize_payments, and for invoices rather than transfers use export_invoices.',
    'The CSV comes back in this same call, not as a background job or a download link: a header row, then one row per confirmed payment and per completed refund, with network, token, amounts, fees and transaction hashes.',
    'createdFrom and createdTo go by the day a payment was confirmed or a refund completed, not by the day the invoice was created. For one day pass the same date in both.',
    outsideText('every cell of the file'),
    EXPORT_LIMITS,
    ERRORS,
  );
  readonly input = { ...exportDays, store: storeArgument };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { createdFrom: string; createdTo: string; store?: string }): Promise<CallToolResult> {
    try {
      const client = await this.stores.resolve(args.store);
      const csv = await client.api.exports.transactions({ createdFrom: args.createdFrom, createdTo: args.createdTo });
      return csvResult(`Transactions of store "${(await client.identity()).name}" from ${args.createdFrom} to ${args.createdTo}, CSV with a header row:`, csv);
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
