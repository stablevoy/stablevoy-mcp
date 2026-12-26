import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { StoreDirectory } from '../stores/StoreDirectory.js';
import { usdOf } from './AmountUsd.js';
import { CURRENCY_CODE_SHAPE } from './CurrencyCodeShape.js';
import { ERRORS, lines, NEEDS_FULL_KEY, REFERENCE_RULE } from './DescriptionParts.js';
import { idempotencyKeyOf } from './IdempotencyKey.js';
import { currencyPriceOf, priceFormOf } from './InvoicePrice.js';
import type { InvoicePresenter } from './InvoicePresenter.js';
import { priceView } from './InvoiceView.js';
import { storeArgument } from './StoreArgument.js';
import type { Tool } from './Tool.js';
import { toolError } from './ToolError.js';
import { toolResult } from './ToolResult.js';

/** A new invoice to receive money (spec SPEC-mcp-server 3.3, 3). Writes, so it is absent in read-only mode. */
export class CreateInvoiceTool implements Tool {
  readonly name = 'create_invoice';
  readonly title = 'Create an invoice';
  readonly description = lines(
    `Creates a Stablevoy invoice the buyer pays in USDT or USDC and returns its payment link, checkoutUrl. ${NEEDS_FULL_KEY}`,
    'Send the link to the buyer yourself; Stablevoy does not email it. Check the result later with get_invoice.',
    'Price: amountUsd, or amount with currency when the merchant prices in another currency, for example "49.99" and "EUR". It is turned into US dollars once, at creation, with the rate the merchant set or the ECB reference rate (a currency the store added itself always has the merchant\'s rate). The invoice shows both in price.',
    `Reference: give one whenever you can, for example "acme-october". The same price and reference return the same invoice instead of a second one. ${REFERENCE_RULE}`,
    'Time to pay: expiresInMinutes, or the store default. After expiresAt the payment page tells the buyer not to pay, and money that still arrives is marked paid_late.',
    'returnUrl must be on the website of the store; another domain gives return_url_off_site, a store without a website return_url_without_website.',
    'To change the price of an unpaid invoice, cancel it with cancel_invoice first.',
    'With a key of the login a store takes up to 500 new invoices in 24 hours. Pass store when several stores are connected.',
    ERRORS,
  );
  readonly input = {
    amountUsd: z.string().optional().describe('Price in US dollars as a decimal string, for example "250" or "19.99". Leave it out when you give amount and currency.'),
    amount: z.string().optional().describe('Price in currency as a decimal string, for example "49.99" for EUR or "1500" for JPY. Goes with currency, instead of amountUsd.'),
    currency: z
      .string()
      .regex(CURRENCY_CODE_SHAPE)
      .optional()
      .describe('Code of amount: a currency such as "EUR", or one the store added itself, such as "COINS". Another code gives currency_not_supported with the list of the store.'),
    reference: z.string().min(1).max(200).optional().describe('The reference of the merchant for this invoice, sent back in webhooks, 1 to 200 characters.'),
    returnUrl: z.url().max(2048).optional().describe('https address on the store website the buyer returns to after paying.'),
    expiresInMinutes: z
      .number()
      .int()
      .min(15)
      .max(10_080)
      .optional()
      .describe('How long the buyer has to pay, 15 to 10080 minutes; leave it out for the store default. Use a day or more for an invoice sent by email.'),
    store: storeArgument,
  };
  readonly annotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };

  constructor(
    private readonly stores: StoreDirectory,
    private readonly invoices: InvoicePresenter,
  ) {}

  async run(args: { amountUsd?: string; amount?: string; currency?: string; reference?: string; returnUrl?: string; expiresInMinutes?: number; store?: string }): Promise<CallToolResult> {
    const form = priceFormOf(args);
    if ('error' in form) return { content: [{ type: 'text', text: form.error }], isError: true };
    if (args.returnUrl !== undefined && !args.returnUrl.startsWith('https://')) return { content: [{ type: 'text', text: 'invalid_return_url: returnUrl must use https.' }], isError: true };
    try {
      const client = await this.stores.resolve(args.store);
      const price = 'price' in form ? form.price : currencyPriceOf(form.amount, form.currency, await client.api.currencies.forStore((await client.identity()).id));
      if (typeof price === 'string') return { content: [{ type: 'text', text: price }], isError: true };
      const options = args.reference === undefined ? {} : { idempotencyKey: idempotencyKeyOf((await client.identity()).id, price.key, args.reference) };
      const created = await client.api.invoices.create({ ...price.body, ...(args.reference === undefined ? {} : { externalReference: args.reference }), ...(args.returnUrl === undefined ? {} : { returnUrl: args.returnUrl }), ...(args.expiresInMinutes === undefined ? {} : { expiresInMinutes: args.expiresInMinutes }) }, options);
      const view = await this.invoices.view(client.api, created.invoice);
      const shown = priceView(created.invoice.pricing);
      const priced = shown === null ? '' : ` for ${String(shown['amount'])} ${String(shown['currency'])} (${usdOf(created.invoice.amountUsdCents)} USD)`;
      const summary = created.replayed ? `This invoice already existed for that price and reference: ${created.checkoutUrl}` : `Invoice created${priced}. Payment link: ${created.checkoutUrl}`;
      return toolResult(summary, { ...view, checkoutUrl: created.checkoutUrl, unavailableNetworks: created.unavailableNetworks, replayed: created.replayed });
    } catch (error) {
      return toolError(error, args.store ?? null);
    }
  }
}
