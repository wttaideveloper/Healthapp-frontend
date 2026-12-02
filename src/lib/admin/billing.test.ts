import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { callApiText } from "./api";
import {
  UNAVAILABLE,
  accessNote,
  buildSubscriptionQuery,
  buildSummaryQuery,
  buildTransactionQuery,
  countActiveSubscriptionFilters,
  countActiveTransactionFilters,
  dateRangeError,
  defaultSubscriptionFilters,
  defaultTransactionFilters,
  describeRun,
  formatDate,
  formatDateTime,
  formatMoney,
  formatRefund,
  periodRange,
  proceedsNote,
  renewalCaption,
  revenueCoverageNote,
  revenueLines,
  subscriptionPrice,
  subscriptionStatusLabel,
  subscriptionStatusTone,
  transactionStatusTone,
  userLabel,
} from "./billing";
import type { BackfillRun, BillingSummary } from "@/types/billing";

describe("money", () => {
  it("says Unavailable for an amount nobody reported, never 0", () => {
    assert.equal(formatMoney(null, "USD"), UNAVAILABLE);
    assert.equal(formatMoney(undefined, "USD"), UNAVAILABLE);
    assert.equal(formatMoney("", "USD"), UNAVAILABLE);
    assert.equal(formatMoney("not a number", "USD"), UNAVAILABLE);
    assert.notEqual(formatMoney("0", "USD"), UNAVAILABLE, "a real zero is a real zero");
    assert.equal(formatMoney("0", "USD"), "0.00 USD");
  });

  it("always carries the currency code, so two currencies cannot be mistaken for one", () => {
    assert.equal(formatMoney("49.99", "USD"), "49.99 USD");
    assert.equal(formatMoney("45", "EUR"), "45.00 EUR");
    assert.equal(formatMoney("49.99", "usd"), "49.99 USD");
  });

  it("uses the currency's own decimal places (yen has none, dinar has three)", () => {
    assert.equal(formatMoney("5000", "JPY"), "5,000 JPY");
    assert.equal(formatMoney("1.234", "KWD"), "1.234 KWD");
    assert.equal(formatMoney("1234567.5", "USD"), "1,234,567.50 USD");
  });

  it("does not invent a currency", () => {
    assert.equal(formatMoney("49.99", null), "49.99 (currency unavailable)");
    assert.equal(formatMoney("49.99", "dollars"), "49.99 (currency unavailable)");
  });

  it("shows a refund as money going back out, and still says Unavailable when unknown", () => {
    assert.equal(formatRefund("49.99", "USD"), "-49.99 USD");
    assert.equal(formatRefund(null, "USD"), UNAVAILABLE);
  });

  it("a subscription with no recorded price says so", () => {
    assert.equal(subscriptionPrice({ price: null, currency: null }), UNAVAILABLE);
    assert.equal(subscriptionPrice({ price: "49.99", currency: "USD" }), "49.99 USD");
  });
});

describe("dates", () => {
  it("formats an instant as a plain day, in the zone asked for", () => {
    assert.equal(formatDate("2026-12-31T23:30:00.000Z", "UTC"), "31 Dec 2026");
    assert.equal(formatDate("2026-12-31T23:30:00.000Z", "Asia/Kolkata"), "1 Jan 2027", "the viewer's own day, not UTC's");
    assert.equal(formatDateTime("2026-03-04T09:05:00.000Z", "UTC"), "4 Mar 2026, 09:05");
  });

  it("says Unavailable for a missing or unreadable date", () => {
    for (const value of [null, undefined, "", "not a date"]) {
      assert.equal(formatDate(value), UNAVAILABLE);
      assert.equal(formatDateTime(value), UNAVAILABLE);
    }
  });
});

describe("status", () => {
  it("a cancelled subscription is a warning that keeps its access, not an expired one", () => {
    assert.equal(subscriptionStatusTone("cancelled", true), "warning");
    assert.equal(subscriptionStatusTone("expired", false), "danger");
    assert.notEqual(subscriptionStatusLabel("cancelled"), subscriptionStatusLabel("expired"));
  });

  it("says when access continues and until when", () => {
    const expiresAt = "2027-03-01T00:00:00.000Z";
    assert.equal(accessNote({ status: "cancelled", hasAccess: true, expiresAt }, "UTC"), "Access until 1 Mar 2027");
    assert.equal(accessNote({ status: "cancelled", hasAccess: true, expiresAt: null }), "Access continues");
    assert.equal(accessNote({ status: "active", hasAccess: true, expiresAt }), null);
    assert.equal(accessNote({ status: "expired", hasAccess: false, expiresAt }), "No access");
    assert.equal(accessNote({ status: "billing_issue", hasAccess: false, expiresAt }), "No access until payment recovers");
  });

  it("says what happens at the date: renews, will not renew, ended, or not reported", () => {
    assert.equal(renewalCaption({ status: "active", autoRenewing: true }), "Auto-renews");
    assert.equal(renewalCaption({ status: "cancelled", autoRenewing: false }), "Will not renew");
    assert.equal(renewalCaption({ status: "active", autoRenewing: null }), "Renewal not reported");
    assert.equal(renewalCaption({ status: "expired", autoRenewing: true }), "Ended");
    assert.equal(renewalCaption({ status: "refunded", autoRenewing: null }), "Ended");
  });

  it("a billing issue is only an error when access has actually been lost", () => {
    assert.equal(subscriptionStatusTone("billing_issue", true), "warning");
    assert.equal(subscriptionStatusTone("billing_issue", false), "danger");
  });

  it("unknown statuses stay visible and neutral", () => {
    assert.equal(subscriptionStatusLabel("something_new"), "something_new");
    assert.equal(subscriptionStatusTone("something_new", true), "neutral");
  });

  it("transaction status tones", () => {
    assert.equal(transactionStatusTone("initial_purchase", "completed"), "success");
    assert.equal(transactionStatusTone("initial_purchase", "refunded"), "danger");
    assert.equal(transactionStatusTone("refund", "completed"), "danger");
    assert.equal(transactionStatusTone("refund", "reversed"), "danger");
    assert.equal(transactionStatusTone("renewal", "reversed"), "warning");
  });

  it("names a customer without an account plainly", () => {
    assert.equal(userLabel(null), "No HealthAge account");
    assert.equal(userLabel({ name: "Alice", email: "a@example.com" }), "Alice");
    assert.equal(userLabel({ name: " ", email: "a@example.com" }), "a@example.com");
    assert.equal(userLabel({ name: null, email: null }), "Unnamed user");
  });
});

describe("query strings", () => {
  it("sends nothing for filters left on All, and the paging the list needs", () => {
    const query = new URLSearchParams(buildSubscriptionQuery(defaultSubscriptionFilters, "exclude", { page: 1, pageSize: 25 }));
    assert.deepEqual(Object.fromEntries(query), { sandbox: "exclude", sort: "purchased_desc", page: "1", pageSize: "25" });
  });

  it("sends every chosen subscription filter under the name the backend expects", () => {
    const query = new URLSearchParams(
      buildSubscriptionQuery(
        {
          search: "  alice@example.com ",
          provider: "revenuecat",
          platform: "ios",
          status: "cancelled",
          product: "healthage_pro_annual",
          purchasedFrom: "2026-01-01",
          purchasedTo: "2026-02-01",
          expiresFrom: "2027-01-01",
          expiresTo: "2027-02-01",
          sort: "expires_asc",
        },
        "include",
        { page: 3, pageSize: 50 },
      ),
    );
    assert.deepEqual(Object.fromEntries(query), {
      q: "alice@example.com",
      provider: "revenuecat",
      platform: "ios",
      status: "cancelled",
      product: "healthage_pro_annual",
      purchasedFrom: "2026-01-01",
      purchasedTo: "2026-02-01",
      expiresFrom: "2027-01-01",
      expiresTo: "2027-02-01",
      sandbox: "include",
      sort: "expires_asc",
      page: "3",
      pageSize: "50",
    });
  });

  it("the export query is the list query without paging or sort, so the file matches what the filters show", () => {
    const filters = { ...defaultSubscriptionFilters, status: "expired", search: "bob" };
    const list = new URLSearchParams(buildSubscriptionQuery(filters, "exclude", { page: 2, pageSize: 25 }));
    const exported = new URLSearchParams(buildSubscriptionQuery(filters, "exclude"));
    for (const key of ["page", "pageSize", "sort"]) {
      assert.ok(list.has(key));
      assert.ok(!exported.has(key));
    }
    for (const key of ["q", "status", "sandbox"]) assert.equal(exported.get(key), list.get(key));
  });

  it("encodes what an administrator types, so it cannot add parameters of its own", () => {
    const query = buildSubscriptionQuery({ ...defaultSubscriptionFilters, search: "a&status=active#x=1" }, "exclude");
    const parsed = new URLSearchParams(query);
    assert.equal(parsed.get("q"), "a&status=active#x=1");
    assert.equal(parsed.get("status"), null);
  });

  it("cuts a search at the length the backend allows", () => {
    const parsed = new URLSearchParams(buildSubscriptionQuery({ ...defaultSubscriptionFilters, search: "x".repeat(500) }, "exclude"));
    assert.equal(parsed.get("q")?.length, 120);
  });

  it("does not send a date range that ends before it starts", () => {
    assert.equal(dateRangeError("2026-02-01", "2026-01-01") !== null, true);
    assert.equal(dateRangeError("2026-01-01", "2026-01-01"), null);
    assert.equal(dateRangeError("2026-01-01", ""), null);
    const parsed = new URLSearchParams(
      buildSubscriptionQuery({ ...defaultSubscriptionFilters, purchasedFrom: "2026-02-01", purchasedTo: "2026-01-01", expiresFrom: "2027-01-01" }, "exclude"),
    );
    assert.equal(parsed.get("purchasedFrom"), null);
    assert.equal(parsed.get("purchasedTo"), null);
    assert.equal(parsed.get("expiresFrom"), "2027-01-01", "a valid range alongside it still goes");
  });

  it("builds the transaction query with its own parameter names", () => {
    const parsed = new URLSearchParams(
      buildTransactionQuery(
        { search: "tx-1", provider: "stripe", platform: "web_desktop", kind: "refund", status: "completed", product: "all", from: "2026-01-01", to: "2026-01-31", sort: "amount_desc" },
        "only",
        { page: 2, pageSize: 100 },
      ),
    );
    assert.deepEqual(Object.fromEntries(parsed), {
      q: "tx-1",
      provider: "stripe",
      platform: "web_desktop",
      kind: "refund",
      status: "completed",
      from: "2026-01-01",
      to: "2026-01-31",
      sandbox: "only",
      sort: "amount_desc",
      page: "2",
      pageSize: "100",
    });
  });

  it("counts the filters that are actually narrowing the list", () => {
    assert.equal(countActiveSubscriptionFilters(defaultSubscriptionFilters), 0);
    assert.equal(countActiveSubscriptionFilters({ ...defaultSubscriptionFilters, search: "x", status: "active", purchasedTo: "2026-01-01" }), 3);
    assert.equal(countActiveSubscriptionFilters({ ...defaultSubscriptionFilters, search: "  " }), 0);
    assert.equal(countActiveTransactionFilters(defaultTransactionFilters), 0);
    assert.equal(countActiveTransactionFilters({ ...defaultTransactionFilters, kind: "refund", from: "2026-01-01", to: "2026-02-01" }), 2);
  });

  it("summary periods are UTC days counted back from today, inclusive", () => {
    const now = new Date("2026-03-10T05:00:00Z");
    assert.deepEqual(periodRange("all", now), {});
    assert.deepEqual(periodRange("7d", now), { from: "2026-03-04" });
    assert.deepEqual(periodRange("30d", now), { from: "2026-02-09" });
    assert.equal(new URLSearchParams(buildSummaryQuery("30d", "exclude", now)).get("from"), "2026-02-09");
    assert.equal(new URLSearchParams(buildSummaryQuery("all", "include", now)).has("from"), false);
    assert.equal(new URLSearchParams(buildSummaryQuery("all", "include", now)).get("sandbox"), "include");
  });
});

const summary = (overrides: Partial<BillingSummary> = {}): BillingSummary => ({
  generatedAt: "2026-03-10T00:00:00.000Z",
  sandbox: "exclude",
  subscriptions: { total: 0, active: 0, trialing: 0, cancelledWithAccess: 0, expired: 0, refunded: 0, revoked: 0, billingIssue: 0, breakdown: [] },
  purchases: { recorded: 0, trialsStarted: 0, withoutAmount: 0 },
  refunds: { recorded: 0, withoutAmount: 0 },
  revenue: {
    byCurrency: [],
    usd: { gross: null, refunded: "0", net: null, reportedFor: 0 },
    providerReportedProceeds: { usd: null, reportedFor: 0, outOf: 0 },
  },
  ...overrides,
});

describe("summary figures", () => {
  it("keeps each currency on its own line and never adds them together", () => {
    const lines = revenueLines(
      summary({
        revenue: {
          byCurrency: [
            { currency: "EUR", payments: 1, gross: "45", refunds: 0, refunded: "0", net: "45" },
            { currency: "USD", payments: 2, gross: "99.98", refunds: 1, refunded: "49.99", net: "49.99" },
          ],
          usd: { gross: null, refunded: "0", net: null, reportedFor: 0 },
          providerReportedProceeds: { usd: null, reportedFor: 0, outOf: 3 },
        },
      }),
    );
    assert.deepEqual(lines, [
      { currency: "EUR", gross: "45.00 EUR", refunded: "0.00 EUR", net: "45.00 EUR" },
      { currency: "USD", gross: "99.98 USD", refunded: "49.99 USD", net: "49.99 USD" },
    ]);
  });

  it("leaves out a currency group that has no reported gross rather than showing zero", () => {
    const lines = revenueLines(
      summary({
        revenue: {
          byCurrency: [{ currency: null, payments: 2, gross: null, refunds: 0, refunded: "0", net: null }],
          usd: { gross: null, refunded: "0", net: null, reportedFor: 0 },
          providerReportedProceeds: { usd: null, reportedFor: 0, outOf: 2 },
        },
      }),
    );
    assert.deepEqual(lines, []);
  });

  it("says how many purchases are missing an amount", () => {
    assert.equal(revenueCoverageNote(summary()), null);
    assert.match(revenueCoverageNote(summary({ purchases: { recorded: 5, trialsStarted: 0, withoutAmount: 1 } })) ?? "", /^1 recorded purchase has no amount/);
    assert.match(revenueCoverageNote(summary({ purchases: { recorded: 5, trialsStarted: 0, withoutAmount: 3 } })) ?? "", /^3 recorded purchases have no amount/);
  });

  it("provider-reported proceeds are labelled as such, with their coverage, or Unavailable", () => {
    assert.equal(proceedsNote(summary()), "Provider-reported proceeds: Unavailable");
    const withProceeds = summary({
      revenue: {
        byCurrency: [],
        usd: { gross: null, refunded: "0", net: null, reportedFor: 0 },
        providerReportedProceeds: { usd: "34.993", reportedFor: 1, outOf: 4 },
      },
    });
    assert.equal(proceedsNote(withProceeds), "Provider-reported proceeds: 34.99 USD (reported for 1 of 4 purchases)");
  });
});

describe("backfill run text", () => {
  const run = (overrides: Partial<BackfillRun> = {}): BackfillRun => ({
    id: "r1",
    status: "completed",
    scope: "known_users",
    triggeredByEmail: null,
    startedAt: "2026-03-10T00:00:00.000Z",
    finishedAt: "2026-03-10T00:01:00.000Z",
    usersConsidered: 3,
    customersFetched: 3,
    subscriptionsApplied: 1,
    transactionsRecorded: 2,
    unmatchedRecorded: 0,
    errorCount: 0,
    lastError: null,
    ...overrides,
  });

  it("describes what the run did, and mentions problems only when there were some", () => {
    assert.equal(describeRun(run()), "3 customers read · 1 subscription updated · 2 transactions recorded");
    assert.equal(
      describeRun(run({ unmatchedRecorded: 1, errorCount: 2 })),
      "3 customers read · 1 subscription updated · 2 transactions recorded · 1 unmatched customer added for review · 2 errors",
    );
  });
});

describe("CSV download through the proxy", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it("returns the file text and sends the administrator's token", async () => {
    let seen: { url: string; auth: string | null } | null = null;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seen = { url, auth: new Headers(init.headers).get("authorization") };
      return new Response("Provider,Status\r\nstripe,active\r\n", { status: 200, headers: { "content-type": "text/csv" } });
    }) as typeof fetch;
    const text = await callApiText("admin/billing/subscriptions/export?sandbox=exclude", "token-123");
    assert.equal(text, "Provider,Status\r\nstripe,active\r\n");
    assert.deepEqual(seen, { url: "/api/proxy/admin/billing/subscriptions/export?sandbox=exclude", auth: "Bearer token-123" });
  });

  it("shows the backend's own reason when an export is refused", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { code: "BAD_REQUEST", message: "This export would contain 60000 rows; the limit is 50000. Narrow the filters and try again." } }), {
        status: 400,
        headers: { "content-type": "application/json" },
      })) as typeof fetch;
    await assert.rejects(callApiText("admin/billing/transactions/export", "t"), /limit is 50000/);
  });

  it("falls back to a plain message when the failure is not JSON", async () => {
    globalThis.fetch = (async () => new Response("<html>bad gateway</html>", { status: 502 })) as typeof fetch;
    await assert.rejects(callApiText("admin/billing/transactions/export", "t"), /Request failed/);
  });
});
