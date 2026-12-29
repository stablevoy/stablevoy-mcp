import type { DocsLibrary } from '../docs/DocsLibrary.js';
import { SignedOutStores } from '../stores/SignedOutStores.js';
import type { StoreClients } from '../stores/StoreClients.js';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { CancelInvoiceTool } from '../tools/CancelInvoiceTool.js';
import { CancelRefundTool } from '../tools/CancelRefundTool.js';
import { CreateInvoiceTool } from '../tools/CreateInvoiceTool.js';
import { CreateRefundTool } from '../tools/CreateRefundTool.js';
import { ExportInvoicesTool } from '../tools/ExportInvoicesTool.js';
import { ExportTransactionsTool } from '../tools/ExportTransactionsTool.js';
import { GetCheckoutFunnelTool } from '../tools/GetCheckoutFunnelTool.js';
import { GetCheckoutTrailTool } from '../tools/GetCheckoutTrailTool.js';
import { GetDocTool } from '../tools/GetDocTool.js';
import { GetInvoiceTool } from '../tools/GetInvoiceTool.js';
import { GetRefundTool } from '../tools/GetRefundTool.js';
import { GetStoreTool } from '../tools/GetStoreTool.js';
import { GetSubscriptionTool } from '../tools/GetSubscriptionTool.js';
import { GetWebhookEventTool } from '../tools/GetWebhookEventTool.js';
import type { InvoicePresenter } from '../tools/InvoicePresenter.js';
import { ListInvoicesTool } from '../tools/ListInvoicesTool.js';
import { ListRefundsTool } from '../tools/ListRefundsTool.js';
import { ListStoresTool } from '../tools/ListStoresTool.js';
import { ListSubscriptionsTool } from '../tools/ListSubscriptionsTool.js';
import { ListUnmatchedTransfersTool } from '../tools/ListUnmatchedTransfersTool.js';
import { ReissueRefundLinkTool } from '../tools/ReissueRefundLinkTool.js';
import { SearchDocsTool } from '../tools/SearchDocsTool.js';
import { SummarizePaymentsTool } from '../tools/SummarizePaymentsTool.js';
import { SignedOutTool } from '../tools/SignedOutTool.js';
import { TestWebhookTool, type Pause } from '../tools/TestWebhookTool.js';
import type { Tool } from '../tools/Tool.js';
import { NOT_SIGNED_IN } from './SignInNotice.js';

/**
 * Every tool (spec SPEC-mcp-prompts-resources 2). With a store key (stores set) the store tools work on its stores.
 * Without one they are still listed, wrapped in SignedOutTool, so they answer not_signed_in instead of calling the API;
 * the docs tools work either way and then say under each result how to sign in. Read-only mode
 * (STABLEVOY_MCP_READ_ONLY=true) does not register the tools that write at all.
 */
export function toolsFor(stores: StoreClients | null, readOnly: boolean, docs: DocsLibrary, invoices: InvoicePresenter, pause: Pause): Tool[] {
  const directory: StoreDirectory = stores ?? new SignedOutStores();
  const reads: Tool[] = [
    new ListStoresTool(directory),
    new GetStoreTool(directory),
    new GetInvoiceTool(directory, invoices),
    new ListInvoicesTool(directory, invoices),
    new SummarizePaymentsTool(directory),
    new GetCheckoutFunnelTool(directory),
    new GetCheckoutTrailTool(directory),
    new ListUnmatchedTransfersTool(directory),
    new ListSubscriptionsTool(directory),
    new GetSubscriptionTool(directory),
    new ListRefundsTool(directory),
    new GetRefundTool(directory),
    new ExportTransactionsTool(directory),
    new ExportInvoicesTool(directory),
    new GetWebhookEventTool(directory),
  ];
  const writes: Tool[] = [new CreateInvoiceTool(directory, invoices), new CancelInvoiceTool(directory, invoices), new CreateRefundTool(directory), new ReissueRefundLinkTool(directory), new CancelRefundTool(directory), new TestWebhookTool(directory, pause)];
  const storeTools = readOnly ? reads : [...reads, ...writes];
  const footer = stores === null ? NOT_SIGNED_IN : null;
  const docsTools: Tool[] = [new SearchDocsTool(docs, footer), new GetDocTool(docs, footer)];
  return [...(stores === null ? storeTools.map((tool) => new SignedOutTool(tool)) : storeTools), ...docsTools];
}
