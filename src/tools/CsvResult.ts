import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

/** A CSV file as the API sent it: a short line for the model, then the file as its own text block, unchanged. */
export function csvResult(summary: string, csv: string): CallToolResult {
  return { content: [{ type: 'text', text: summary }, { type: 'text', text: csv }] };
}
