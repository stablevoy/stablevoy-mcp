import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { canAcceptPayments } from 'stablevoy';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ERRORS, lines, NEEDS_READ_KEY } from './DescriptionParts.js';
import type { Tool } from './Tool.js';
import { errorText } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** The connected stores. A store whose key fails is listed with its error, the others still are. */
export class ListStoresTool implements Tool {
  readonly name = 'list_stores';
  readonly title = 'List connected stores';
  readonly description = lines(
    `Lists every Stablevoy store this server has a key for, all at once with no paging. ${NEEDS_READ_KEY}`,
    'Call it first to learn the names for the store argument of the other tools. For the full settings of one store use get_store.',
    'Each entry has id, name, status, enabledNetworks, canAcceptPayments, evmPayoutStatus, and the payout addresses: those the store uses, whether each is its own or the account one, and the account ones. They change only in the dashboard.',
    'A store whose key no longer works, for example an archived one, shows its error instead.',
    ERRORS,
  );
  readonly input = {};
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(): Promise<CallToolResult> {
    const rows = await Promise.all(
      this.stores.all.map(async (client) => {
        try {
          const store = await client.api.stores.current();
          return {
            id: store.id,
            name: store.name,
            status: store.status,
            enabledNetworks: store.enabledNetworks,
            canAcceptPayments: canAcceptPayments(store),
            evmPayoutStatus: store.evmPayoutStatus,
            payoutAddresses: store.payoutAddresses,
            payoutSources: store.payoutSources,
            accountPayoutAddresses: store.accountPayoutAddresses,
          };
        } catch (error) {
          return { error: errorText(error) };
        }
      }),
    );
    return toolResult(`${rows.length} store${rows.length === 1 ? '' : 's'} connected.`, { stores: rows });
  }
}
