import type { Refund, RefundableAmount } from 'stablevoy';
import { tokenAmountOf } from './AmountUsd.js';

/** A refund as the model sees it: the amount as a decimal of its token, dates as ISO text. */
export function refundView(refund: Refund): Record<string, unknown> {
  return {
    id: refund.id,
    invoiceId: refund.invoiceId,
    status: refund.status,
    network: refund.network,
    token: refund.token.symbol,
    tokenAddress: refund.token.address,
    amount: tokenAmountOf(refund.amount, refund.token.decimals),
    refundAddress: refund.refundAddress,
    addressSource: refund.addressSource,
    addressRefusal: refund.addressRefusal === null ? null : { code: refund.addressRefusal.code, at: refund.addressRefusal.at.toISOString() },
    reason: refund.reason,
    createdVia: refund.createdVia,
    paidFrom: refund.paidFrom ?? null,
    linkReplacement: refund.linkReplacement ? { at: refund.linkReplacement.at.toISOString(), apiKeyName: refund.linkReplacement.apiKeyName } : null,
    senders: refund.senders,
    sent: refund.sent ? { txHash: refund.sent.txHash, at: refund.sent.at.toISOString(), explorerUrl: refund.sent.explorerUrl } : null,
    transfer: refund.transfer === null ? null : { txHash: refund.transfer.txHash, from: refund.transfer.from, blockNumber: refund.transfer.blockNumber, explorerUrl: refund.transfer.explorerUrl },
    createdAt: refund.createdAt.toISOString(),
    addressSetAt: refund.addressSetAt?.toISOString() ?? null,
    transferSeenAt: refund.transferSeenAt?.toISOString() ?? null,
    completedAt: refund.completedAt?.toISOString() ?? null,
    cancelledAt: refund.cancelledAt?.toISOString() ?? null,
  };
}

/** What was confirmed and what is left to refund on one network and token, as token decimals. */
export function refundableView(amount: RefundableAmount): Record<string, unknown> {
  return {
    network: amount.network,
    tokenAddress: amount.token,
    confirmed: tokenAmountOf(amount.confirmed, amount.tokenDecimals),
    remaining: tokenAmountOf(amount.remaining, amount.tokenDecimals),
  };
}
