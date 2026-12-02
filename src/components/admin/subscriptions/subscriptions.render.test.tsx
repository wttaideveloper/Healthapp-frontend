import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { BillingSummaryCards } from "./BillingSummaryCards";
import { ProviderCell, SubscriptionStatusBadge } from "./shared";
import { TransactionAmount, TransactionAmountDetail, TransactionRefundNote } from "./TransactionCells";
import type { BillingSummary, TransactionRecord } from "@/types/billing";

const noop = () => undefined;

const summary = (overrides: Partial<BillingSummary> = {}): BillingSummary => ({
  generatedAt: "2026-03-10T00:00:00.000Z",
  sandbox: "exclude",
  subscriptions: { total: 9, active: 5, trialing: 1, cancelledWithAccess: 2, expired: 3, refunded: 1, revoked: 0, billingIssue: 1, breakdown: [] },
  purchases: { recorded: 12, trialsStarted: 1, withoutAmount: 2 },
  refunds: { recorded: 1, withoutAmount: 0 },
  revenue: {
    byCurrency: [
      { currency: "EUR", payments: 1, gross: "45", refunds: 0, refunded: "0", net: "45" },
      { currency: "USD", payments: 9, gross: "449.91", refunds: 1, refunded: "49.99", net: "399.92" },
    ],
    usd: { gross: "500", refunded: "49.99", net: "450.01", reportedFor: 10 },
    providerReportedProceeds: { usd: "300.5", reportedFor: 6, outOf: 12 },
  },
  ...overrides,
});

const transaction = (overrides: Partial<TransactionRecord> = {}): TransactionRecord => ({
  id: "t1",
  provider: "revenuecat",
  transactionId: "tx-1",
  kind: "initial_purchase",
  status: "completed",
  user: null,
  providerCustomerId: null,
  providerSubscriptionId: null,
  productId: "healthage_pro_annual",
  platform: "ios",
  isSandbox: false,
  amount: "49.99",
  currency: "USD",
  amountUsd: "49.99",
  proceedsUsd: null,
  taxPercentage: null,
  commissionPercentage: null,
  refund: null,
  occurredAt: "2026-03-01T00:00:00.000Z",
  expiresAt: null,
  source: "webhook",
  ...overrides,
});

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe("summary cards", () => {
  it("shows each currency on its own line, with the coverage and proceeds notes", () => {
    const out = html(<BillingSummaryCards summary={summary()} isLoading={false} error={null} onRetry={noop} />);
    assert.match(out, /399\.92 USD/);
    assert.match(out, /45\.00 EUR/);
    assert.ok(!/444\.92/.test(out), "currencies are never added together");
    assert.match(out, /gross 449\.91 USD/);
    assert.match(out, /refunded 49\.99 USD/);
    assert.match(out, /2 recorded purchases have no amount from the provider/);
    assert.match(out, /Provider-reported proceeds: 300\.50 USD \(reported for 6 of 12 purchases\)/);
  });

  it("labels the cancelled card as still having access, apart from expired", () => {
    const out = html(<BillingSummaryCards summary={summary()} isLoading={false} error={null} onRetry={noop} />);
    assert.match(out, /Cancelled, still active/);
    assert.match(out, /Access continues to the end of the paid period/);
    assert.match(out, />Expired</);
  });

  it("says Unavailable when no provider reported any amount, rather than $0", () => {
    const out = html(
      <BillingSummaryCards
        summary={summary({
          revenue: { byCurrency: [], usd: { gross: null, refunded: "0", net: null, reportedFor: 0 }, providerReportedProceeds: { usd: null, reportedFor: 0, outOf: 12 } },
        })}
        isLoading={false}
        error={null}
        onRetry={noop}
      />,
    );
    assert.match(out, /Unavailable/);
    assert.match(out, /Provider-reported proceeds: Unavailable/);
  });

  it("shows a retry when the summary cannot load, and skeletons while it loads", () => {
    assert.match(html(<BillingSummaryCards summary={null} isLoading={false} error="boom" onRetry={noop} />), /Could not load the summary: boom/);
    assert.match(html(<BillingSummaryCards summary={null} isLoading error={null} onRetry={noop} />), /aria-busy="true"/);
  });
});

describe("transaction cells", () => {
  it("shows a payment's gross and, separately, provider-reported USD and proceeds", () => {
    const tx = transaction({ amount: "45", currency: "EUR", amountUsd: "49", proceedsUsd: "34.3" });
    assert.match(html(<TransactionAmount transaction={tx} />), /45\.00 EUR/);
    const detail = html(<TransactionAmountDetail transaction={tx} />);
    assert.match(detail, /≈ 49\.00 USD \(provider-reported\)/);
    assert.match(detail, /Proceeds 34\.30 USD \(provider-reported\)/);
  });

  it("says Unavailable for a payment with no reported amount", () => {
    assert.match(html(<TransactionAmount transaction={transaction({ amount: null, currency: null, amountUsd: null })} />), /Unavailable/);
    assert.equal(html(<TransactionAmountDetail transaction={transaction({ amount: null, currency: null, amountUsd: null })} />), "");
  });

  it("shows a refund as money out, with the payment it reverses and why", () => {
    const refund = transaction({
      kind: "refund",
      amount: null,
      refund: { amount: "49.99", refundedAt: "2026-03-05T00:00:00.000Z", reason: "CUSTOMER_SUPPORT", ofTransaction: "tx-1" },
    });
    assert.match(html(<TransactionAmount transaction={refund} />), /-49\.99 USD/);
    const note = html(<TransactionRefundNote transaction={refund} />);
    assert.match(note, /Refunds tx-1/);
    assert.match(note, /customer support/);
  });

  it("a refunded payment points at its refund row, and a normal payment has no refund note", () => {
    assert.match(html(<TransactionRefundNote transaction={transaction({ status: "refunded" })} />), /refund is its own transaction row/);
    assert.equal(html(<TransactionRefundNote transaction={transaction()} />), "");
  });
});

describe("status and provider cells", () => {
  it("a cancelled subscription shows Cancelled with the date access runs to — not Expired", () => {
    const out = html(<SubscriptionStatusBadge subscription={{ status: "cancelled", hasAccess: true, expiresAt: "2099-01-15T00:00:00.000Z" }} />);
    assert.match(out, />Cancelled</);
    assert.match(out, /Access until/);
    assert.ok(!/Expired/.test(out));
  });

  it("an expired subscription says it has no access", () => {
    const out = html(<SubscriptionStatusBadge subscription={{ status: "expired", hasAccess: false, expiresAt: "2020-01-01T00:00:00.000Z" }} />);
    assert.match(out, />Expired</);
    assert.match(out, /No access/);
  });

  it("keeps the provider and the test flag visible", () => {
    const out = html(<ProviderCell provider="stripe" platform="web_desktop" isSandbox />);
    assert.match(out, /Stripe/);
    assert.match(out, /Web \/ Windows/);
    assert.match(out, />Test</);
    assert.match(html(<ProviderCell provider="revenuecat" platform={null} isSandbox={false} />), /Unavailable/);
  });
});
