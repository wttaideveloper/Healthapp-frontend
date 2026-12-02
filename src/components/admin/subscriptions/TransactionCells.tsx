"use client";

import { UNAVAILABLE, formatDate, formatMoney, formatRefund, formatUsd, providerLabel } from "@/lib/admin/billing";
import type { TransactionRecord } from "@/types/billing";

/**
 * The money in one transaction row.
 *
 * Gross (what the customer was charged), the provider's USD-normalised price and the provider-reported proceeds are three
 * different numbers, so they are labelled and never merged. A refund row shows the money going back out.
 */
export function TransactionAmount({ transaction }: { transaction: TransactionRecord }) {
  if (transaction.kind === "refund") {
    return <span className="font-medium text-[color:var(--danger)]">{formatRefund(transaction.refund?.amount ?? null, transaction.currency)}</span>;
  }
  return <span className="font-medium">{formatMoney(transaction.amount, transaction.currency)}</span>;
}

/** The small print under an amount: the USD price and proceeds when the provider reported them. */
export function TransactionAmountDetail({ transaction }: { transaction: TransactionRecord }) {
  if (transaction.kind === "refund" || transaction.kind === "trial_start") return null;
  const showUsd = transaction.amountUsd !== null && (transaction.currency ?? "").toUpperCase() !== "USD";
  if (!showUsd && transaction.proceedsUsd === null) return null;
  return (
    <span className="block text-xs text-[color:var(--text-subtle)]">
      {showUsd ? <span className="block">≈ {formatUsd(transaction.amountUsd)} (provider-reported)</span> : null}
      {transaction.proceedsUsd !== null ? <span className="block">Proceeds {formatUsd(transaction.proceedsUsd)} (provider-reported)</span> : null}
    </span>
  );
}

/** Refund details: which payment, when, why. Shown on a refund row and on a payment that has been refunded. */
export function TransactionRefundNote({ transaction }: { transaction: TransactionRecord }) {
  const refund = transaction.refund;
  if (transaction.kind !== "refund" && transaction.status !== "refunded") return null;
  if (!refund) {
    // A refunded payment points at its refund row; only a refund row with no detail means the provider sent none.
    return (
      <p className="mt-1 text-xs text-[color:var(--text-subtle)]">
        {transaction.kind === "refund" ? "The provider did not report refund details." : "Refunded. The refund is its own transaction row."}
      </p>
    );
  }
  const parts = [
    refund.ofTransaction ? `Refunds ${refund.ofTransaction}` : null,
    `on ${formatDate(refund.refundedAt)}`,
    refund.reason ? `reason: ${refund.reason.toLowerCase().replace(/_/g, " ")}` : null,
    transaction.kind !== "refund" ? `${formatRefund(refund.amount, transaction.currency)} ${providerLabel(transaction.provider)}` : null,
  ].filter((part): part is string => part !== null);
  return <p className="mt-1 text-xs text-[color:var(--text-subtle)]">{parts.join(" · ") || UNAVAILABLE}</p>;
}
