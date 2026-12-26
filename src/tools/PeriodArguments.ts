import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { SummaryPeriod, type InvoiceSummaryInput, type SummaryPeriodName } from 'stablevoy';
import { z } from 'zod';

export const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The period arguments of the tools that count over a period: a ready-made one, or both days. */
export const periodArguments = {
  period: z
    .enum(Object.values(SummaryPeriod) as [SummaryPeriodName, ...SummaryPeriodName[]])
    .optional()
    .describe('A ready-made range of UTC days ending today. Leave out when giving dates.'),
  createdFrom: z.string().regex(DAY).optional().describe('First UTC day, YYYY-MM-DD, with createdTo.'),
  createdTo: z.string().regex(DAY).optional().describe('Last UTC day, YYYY-MM-DD, included.'),
};

export interface PeriodArgs {
  period?: SummaryPeriodName;
  createdFrom?: string;
  createdTo?: string;
}

/** A period alone or both days; null for any other mix, which is refused before the API is called. */
export function periodInputOf({ period, createdFrom, createdTo }: PeriodArgs): InvoiceSummaryInput | null {
  if (period !== undefined && createdFrom === undefined && createdTo === undefined) return { period };
  if (period === undefined && createdFrom !== undefined && createdTo !== undefined) return { createdFrom, createdTo };
  return null;
}

export function periodRefusal(): CallToolResult {
  return { content: [{ type: 'text', text: 'Pass either period or both createdFrom and createdTo.' }], isError: true };
}
