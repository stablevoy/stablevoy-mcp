import { InvoiceStatus, type Invoice, type Network, type Payment, type Stablevoy } from 'stablevoy';
import { tokenAmountOf, usdOf } from './AmountUsd.js';
import { priceView, sourceView } from './InvoiceView.js';

/**
 * Invoices as the model sees them: dollars and token amounts as decimal strings, dates as ISO text, the link to send the
 * buyer while the invoice can be paid.
 */
export class InvoicePresenter {
  /** `siteUrl`: the site with the payment page; the link is built from it, never taken from anywhere else. */
  constructor(private readonly siteUrl: string) {}

  async view(api: Stablevoy, invoice: Invoice): Promise<Record<string, unknown>> {
    return this.viewWith(await InvoicePresenter.networksFor(api, [invoice]), invoice);
  }

  async views(api: Stablevoy, invoices: readonly Invoice[]): Promise<Record<string, unknown>[]> {
    const networks = await InvoicePresenter.networksFor(api, invoices);
    return invoices.map((invoice) => this.viewWith(networks, invoice));
  }

  /** The networks with their token symbols and decimals, asked for only when one of the invoices has a payment. */
  private static async networksFor(api: Stablevoy, invoices: readonly Invoice[]): Promise<readonly Network[]> {
    return invoices.some((invoice) => invoice.payments.length > 0) ? api.platform.networks() : [];
  }

  private viewWith(networks: readonly Network[], invoice: Invoice): Record<string, unknown> {
    return {
      id: invoice.id,
      status: invoice.status,
      amountUsd: usdOf(invoice.amountUsdCents),
      price: priceView(invoice.pricing),
      reference: invoice.externalReference,
      checkoutUrl: invoice.status === InvoiceStatus.AWAITING_PAYMENT ? `${this.siteUrl}/pay/?i=${encodeURIComponent(invoice.id)}` : null,
      source: sourceView(invoice.source),
      createdAt: invoice.createdAt.toISOString(),
      expiresAt: invoice.expiresAt.toISOString(),
      paidAt: invoice.paidAt?.toISOString() ?? null,
      shortfallUsd: usdOf(invoice.shortfallUsdCents),
      holdReason: invoice.holdReason,
      networks: invoice.depositAddresses.map((d) => d.network),
      payments: invoice.payments.map((payment) => InvoicePresenter.paymentView(payment, networks)),
    };
  }

  /** A token the network list does not have keeps its raw amount under amountBaseUnits: its decimals are never guessed. */
  private static paymentView(payment: Payment, networks: readonly Network[]): Record<string, unknown> {
    const network = networks.find((n) => n.key === payment.network);
    // Hex addresses of EVM networks come in either letter case; a Tron address is case-sensitive.
    const plain = (address: string): string => (network?.family === 'evm' ? address.toLowerCase() : address);
    const token = network?.tokens.find((t) => plain(t.address) === plain(payment.token));
    return {
      network: payment.network,
      token: token?.symbol ?? null,
      tokenAddress: payment.token,
      ...(token === undefined ? { amount: null, amountBaseUnits: payment.amount } : { amount: tokenAmountOf(payment.amount, token.decimals) }),
      txHash: payment.txHash,
      status: payment.status,
      detectedAt: payment.detectedAt.toISOString(),
    };
  }
}
