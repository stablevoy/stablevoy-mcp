import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { csvResult } from './CsvResult.js';
import { ERRORS, EXPORT_LIMITS, lines, NEEDS_READ_KEY, outsideText } from './DescriptionParts.js';
import { exportDays } from './ExportDays.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';

const FILTER = /^[a-z_]{1,32}$/;

/** The invoices of a period as CSV for accounting (spec SPEC-release-refunds-csv-integrations 3.4). */
export class ExportInvoicesTool implements Tool {
  readonly name = 'export_invoices';
  readonly title = 'Export invoices as CSV';
  readonly description = lines(
    `Exports the invoices one store created in a period of UTC days as CSV, for accounting. ${NEEDS_READ_KEY}`,
    'To browse a few invoices use list_invoices, and for the payments and refunds themselves use export_transactions.',
    'The answer is the file as text: a header row, then one row per invoice with its status, price, amounts received and refunded. status and source narrow it as in list_invoices.',
    outsideText('every cell of the file'),
    EXPORT_LIMITS,
    'Pass store when several stores are connected.',
    ERRORS,
  );
  readonly input = {
    ...exportDays,
    status: z.string().regex(FILTER).optional().describe('Only invoices in this status, as in list_invoices.'),
    source: z.string().regex(FILTER).optional().describe('Only invoices made this way, as in list_invoices.'),
    store: storeArgument,
  };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { createdFrom: string; createdTo: string; status?: string; source?: string; store?: string }): Promise<CallToolResult> {
    try {
      const client = await this.stores.resolve(args.store);
      const csv = await client.api.exports.invoices({
        createdFrom: args.createdFrom,
        createdTo: args.createdTo,
        ...(args.status === undefined ? {} : { status: args.status }),
        ...(args.source === undefined ? {} : { source: args.source }),
      });
      return csvResult(`Invoices of store "${(await client.identity()).name}" from ${args.createdFrom} to ${args.createdTo}, CSV with a header row:`, csv);
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
