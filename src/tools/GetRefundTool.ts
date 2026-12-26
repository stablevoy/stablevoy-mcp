import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ANY_STORE, ERRORS, lines, NEEDS_READ_KEY, outsideText } from './DescriptionParts.js';
import { refundIdArgument } from './RefundIdArgument.js';
import { refundView } from './RefundView.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** One refund by its id (spec SPEC-release-refunds-csv-integrations 3.4). */
export class GetRefundTool implements Tool {
  readonly name = 'get_refund';
  readonly title = 'Read a refund';
  readonly description = lines(
    `Gets one refund by its id, with its status, amount and addresses. ${NEEDS_READ_KEY}`,
    'For all refunds of an invoice and what is left to refund use list_refunds. No tool sends money: the merchant does it in the Stablevoy dashboard.',
    'Statuses while it is open: awaiting_address, the buyer has not given a wallet yet; awaiting_transfer, the merchant now sends the exact amount from a payout wallet; confirming, the transfer was seen and waits for confirmations. Then completed or cancelled.',
    'network, token, amount: what to send, the amount as a decimal of the token.',
    'refundAddress and addressSource: the wallet for the refund and who gave it. addressRefusal: an address refused by sanctions screening.',
    'paidFrom: the wallets that paid the invoice. Tell the merchant when refundAddress is not one of them.',
    'linkReplacement: when the buyer link was last replaced and by which key.',
    'senders: the payout wallets the transfer must come from. sent: the last transaction sent from the dashboard. transfer: the one seen on chain, with its explorer link.',
    outsideText('reason'),
    ANY_STORE,
    ERRORS,
  );
  readonly input = { refundId: refundIdArgument, store: storeArgument };
  readonly annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

  constructor(private readonly stores: StoreDirectory) {}

  async run(args: { refundId: string; store?: string }): Promise<CallToolResult> {
    try {
      const found = await inOwningStore(this.stores, args.store, (client) => client.api.refunds.get(args.refundId));
      if (found === null) return { content: [{ type: 'text', text: `not_found: no connected store has refund ${args.refundId}.` }], isError: true };
      const store = (await found.client.identity()).name;
      return toolResult(`Refund ${found.result.id} of store "${store}" is ${found.result.status}.`, { store, ...refundView(found.result) });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
