import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { csvResult } from './CsvResult.js';
import { exportDays } from './ExportDays.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';

/** The transactions of a period as CSV for accounting (spec SPEC-release-refunds-csv-integrations 3.4). */
export class ExportTransactionsTool implements Tool {
  readonly name = 'export_transactions';
  readonly title = 'Export transactions as CSV';
  readonly description =
    'Exports the money movements of one store for a period of UTC days as CSV, for accounting. Needs a store key (npx stablevoy-mcp login). It has one row per confirmed payment and per completed refund, with network, token, amounts, fees and transaction hashes, and a header row first. The file comes back as text, at most 366 days and 100,000 rows per call. A longer or larger period gives invalid_export_period or export_too_large, so split it into parts. Exports are limited to 6 a minute and 60 an hour. It only reads. Pass store when several stores are connected. For totals without rows use summarize_payments, and for invoices rather than transfers use export_invoices. A failure comes back as an error with its code and what to do.';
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
