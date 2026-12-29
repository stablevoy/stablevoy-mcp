import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { ApiError, AuthenticationError, RateLimitedError, StablevoyError } from 'stablevoy';
import { NotSignedInError } from '../stores/NotSignedInError.js';
import { StoreChoiceError } from '../stores/StoreChoiceError.js';
import { ADD_CURRENCY_HINT } from './InvoicePrice.js';

/** What the model should do about an API error code (spec SPEC-mcp-server 3.4), from the error catalog. */
const HINTS: Readonly<Record<string, string>> = {
  payout_address_not_set: 'The merchant must set a payout address in the Stablevoy dashboard. Do not retry.',
  payout_address_unacknowledged: 'The merchant must review and confirm the payout address in the Stablevoy dashboard. Do not retry.',
  networks_unavailable: 'No network can take payments right now. Try again in a few minutes.',
  amount_below_minimum: 'The amount is below the minimum invoice; call get_store for the limits.',
  amount_above_store_limit: 'The amount is above the store maximum; call get_store for the limits.',
  amount_above_platform_cap: 'The amount is above the cap per invoice of this account; call get_store for the limits.',
  store_disabled: 'The store is disabled in the Stablevoy dashboard. Do not retry.',
  store_archived: 'The store is archived in the Stablevoy dashboard. Restore it there and reconnect. Do not retry.',
  invoice_not_cancellable: 'A payment has already been seen, or the invoice is no longer waiting for one; call get_invoice for its status. Do not retry.',
  invalid_invoice_lifetime: 'expiresInMinutes must be from 15 to 10080; leave it out for the store default.',
  open_invoice_limit_reached: 'The store has as many unpaid invoices as it may have open at once. Cancel the ones no longer needed with cancel_invoice (list_invoices with status awaiting_payment finds them) or let them expire, then try again.',
  invalid_invoice_filter: 'Check the filters: status and source from the tool description, days as YYYY-MM-DD with createdFrom not after createdTo. summarize_payments covers at most 92 days per call; split a year into four quarters.',
  currency_not_supported: `Use one of the currencies named in the message, or give the price as amountUsd. ${ADD_CURRENCY_HINT}`,
  invalid_price: 'Give amountUsd, or amount with currency, not both.',
  exchange_rate_unavailable: 'There is no fresh exchange rate for that currency right now. Try again later, give the price as amountUsd, or ask the merchant to set the store rate in the Stablevoy dashboard.',
  refunds_unavailable_with_plugin: 'The store is connected to a shop plugin. A WooCommerce or Easy Digital Downloads store refunds from the order screen of the shop, a WHMCS store by hand from the payout wallet. Do not retry.',
  invoice_not_refundable: 'Nothing confirmed can be refunded on this invoice, or it is on hold after screening; call get_invoice. Do not retry.',
  refund_amount_exceeds_paid: 'Call list_refunds for the amount left, then ask for at most that, or cancel an open refund with cancel_refund first.',
  refund_currency_invalid: 'Give the amount in USD or in the currency the invoice was priced in, or leave out amount and currency to refund everything left.',
  refund_network_required: 'The invoice was paid on more than one network, which this tool cannot choose between. Refund it in the Stablevoy dashboard.',
  refund_token_required: 'The invoice was paid in more than one token on that network, which this tool cannot choose between. Refund it in the Stablevoy dashboard.',
  refund_not_cancellable: 'Only a refund awaiting the address or the transfer can be cancelled; call get_refund for its status. Do not retry.',
  refund_address_already_set: 'The buyer already gave the address, so the refund has no link to replace; call get_refund. Do not retry.',
  invalid_export_period: 'Give createdFrom and createdTo as YYYY-MM-DD, at most 366 days apart.',
  export_too_large: 'The period has more than 100,000 rows. Export it in shorter parts.',
  api_key_read_only: 'The merchant approved this computer for reading only. The merchant makes the change in the dashboard, or runs npx stablevoy-mcp login again and chooses full access. Do not retry.',
  assistant_key_not_allowed: 'This is left to the merchant or the shop. Do not retry.',
  webhook_not_configured: 'The store has no webhook URL. The merchant sets it in the Stablevoy dashboard. Do not retry.',
  conflict: 'The same price and reference were used before with other parameters, or the invoice changed at the same moment; call get_invoice or list_invoices to see it, or use another reference.',
};

/**
 * Every failure becomes a tool error with its code and a hint, never an empty result (no silent fallback). The text
 * never holds a key: the SDK errors carry the API's detail only.
 */
export function toolError(error: unknown, storeLabel: string | null = null): CallToolResult {
  const where = storeLabel === null ? '' : ` (store ${storeLabel})`;
  return { content: [{ type: 'text', text: `${errorText(error)}${where}` }], isError: true };
}

/** The code and hint of a Stablevoy failure; anything else is a bug and is thrown on. */
export function errorText(error: unknown): string {
  if (error instanceof StoreChoiceError || error instanceof NotSignedInError) return error.message;
  if (error instanceof AuthenticationError) return `authentication_failed: the API key was refused. It stops working when it is revoked, or when its store is disabled or archived in the dashboard. Run npx stablevoy-mcp login again. ${error.detail}`;
  if (error instanceof RateLimitedError) return `rate_limited: ${error.detail} Retry after ${error.retryAfterSeconds ?? 60} seconds.`;
  if (error instanceof ApiError) return `${error.code}: ${error.detail}${HINTS[error.code] === undefined ? '' : ` ${HINTS[error.code]}`}`;
  if (error instanceof StablevoyError) return `${error.name}: ${error.message}`;
  throw error;
}
