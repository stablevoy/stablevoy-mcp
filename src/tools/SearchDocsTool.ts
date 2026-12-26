import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { DocsLibrary } from '../docs/DocsLibrary.js';
import { MAX_HITS, MAX_SECTION_CHARS } from '../docs/SectionSearch.js';
import { lines } from './DescriptionParts.js';
import { docsToolError } from './DocsToolError.js';
import type { Tool } from './Tool.js';
import { toolResult } from './ToolResult.js';

/** The best matching sections of the Stablevoy docs (spec SPEC-mcp-docs-summary-unmatched 3.2). Needs no API key. */
export class SearchDocsTool implements Tool {
  readonly name = 'search_docs';
  readonly title = 'Search the Stablevoy documentation';
  readonly description = lines(
    'Searches the Stablevoy documentation for how-to questions. Needs no key.',
    'Topics: connecting a shop, stores, webhooks and their signatures, networks and fees, the payment widget, the plugins, recovery.',
    'Two to four specific words work best, for example "webhook signature" or "Tron fee". A section ranks by how many of the words it has, higher when they are in its heading or page title.',
    `The answer has at most ${MAX_HITS} sections, each with the page title, path, page address, heading and up to ${MAX_SECTION_CHARS} characters. There is no paging: use other words to reach other sections. An empty list means no word matched.`,
    'Call get_doc with a path to read the whole page.',
  );
  readonly input = { query: z.string().min(2).max(200).describe('2 to 200 characters: the words to look for, for example "webhook retries". Case is ignored. Words shorter than 2 letters and common words such as "the", "how" and "to" are dropped, so a query of only those matches nothing.') };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(
    private readonly docs: DocsLibrary,
    private readonly footer: string | null,
  ) {}

  async run(args: { query: string }): Promise<CallToolResult> {
    try {
      const sections = await this.docs.search(args.query);
      const summary = sections.length === 0 ? `No section matches "${args.query}"; try other words, or get_doc with a path from llms.txt.` : `${sections.length} section${sections.length === 1 ? '' : 's'} for "${args.query}".`;
      return toolResult(this.footer === null ? summary : `${summary} ${this.footer}`, { sections });
    } catch (error) {
      return docsToolError(error);
    }
  }
}
