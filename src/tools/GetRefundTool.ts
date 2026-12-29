import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { inOwningStore } from '../stores/OwningStore.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { ANY_STORE, ERRORS, lines, NEEDS_READ_KEY, outsideText } from './DescriptionParts.js';
import { noStoreHas } from './NoStoreHas.js';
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
    'Use it to see how far a refund is. For all refunds of an invoice and what is left to refund use list_refunds. No tool sends the money: the merchant does it in the Stablevoy dashboard.',
    'Returns the state at this moment and does not wait for the buyer or for confirmations; call it again later. One refund, no paging.',
    'Status: awaiting_address (the buyer has not given a wallet yet), awaiting_transfer (the merchant now sends the exact amount), confirming (the transfer was seen on chain), then completed or cancelled.',
    'What to send and where: network, token, amount as a decimal of the token, refundAddress with addressSource (who gave it), and senders, the payout wallets it must come from. addressRefusal is an address refused by sanctions screening.',
    'Who paid: paidFrom, the wallets that paid the invoice. Tell the merchant when refundAddress is not one of them, or when linkReplacement shows that the buyer link was replaced.',
    'The transfer: sent is the last transaction sent from the dashboard, transfer the one seen on chain, with its explorer link.',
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
      if (found === null) return noStoreHas('refund', args.refundId);
      const store = (await found.client.identity()).name;
      return toolResult(`Refund ${found.result.id} of store "${store}" is ${found.result.status}.`, { store, ...refundView(found.result) });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
