import type {
  BackfillRun,
  BackfillScope,
  BillingProvider,
  BillingSummary,
  CurrencyTotals,
  SandboxMode,
  SubscriptionRecord,
  TransactionRecord,
} from "@/types/billing";

/**
 * Pure helpers for the "Subscriptions & Purchases" console: labels, status tones, money and date formatting, and the
 * query strings sent to the backend.
 *
 * Two rules run through all of it:
 *  - A value the provider never reported reads "Unavailable". Never blank, never 0, never a guess.
 *  - Money is shown in the currency the customer was charged in. Currencies are never added together or converted.
 */

export const UNAVAILABLE = "Unavailable";

/* ------------------------------------------------------------------------------------------------------------- */
/* Vocabulary                                                                                                     */
/* ------------------------------------------------------------------------------------------------------------- */

export type Option<T extends string> = { value: T; label: string };

const withAll = <T extends string>(label: string, options: ReadonlyArray<Option<T>>): ReadonlyArray<Option<T | "all">> => [
  { value: "all", label },
  ...options,
];

const providerChoices: ReadonlyArray<Option<BillingProvider>> = [
  { value: "stripe", label: "Stripe" },
  { value: "revenuecat", label: "RevenueCat" },
];

const platformChoices: ReadonlyArray<Option<"ios" | "android" | "macos" | "web_desktop">> = [
  { value: "ios", label: "iOS" },
  { value: "android", label: "Android" },
  { value: "macos", label: "macOS" },
  { value: "web_desktop", label: "Web / Windows" },
];

const subscriptionStatusChoices: ReadonlyArray<Option<string>> = [
  { value: "active", label: "Active" },
  { value: "trialing", label: "Trial" },
  { value: "cancelled", label: "Cancelled (access continues)" },
  { value: "grace_period", label: "Grace period" },
  { value: "billing_issue", label: "Billing issue" },
  { value: "paused", label: "Paused" },
  { value: "expired", label: "Expired" },
  { value: "refunded", label: "Refunded" },
  { value: "revoked", label: "Revoked" },
  { value: "pending", label: "Pending" },
];

const transactionKindChoices: ReadonlyArray<Option<string>> = [
  { value: "initial_purchase", label: "First purchase" },
  { value: "renewal", label: "Renewal" },
  { value: "trial_start", label: "Trial start" },
  { value: "purchase", label: "Purchase" },
  { value: "refund", label: "Refund" },
];

const transactionStatusChoices: ReadonlyArray<Option<string>> = [
  { value: "completed", label: "Completed" },
  { value: "refunded", label: "Refunded" },
  { value: "reversed", label: "Refund reversed" },
];

export const providerOptions = withAll("All providers", providerChoices);
export const platformOptions = withAll("All platforms", platformChoices);
export const subscriptionStatusOptions = withAll("All statuses", subscriptionStatusChoices);
export const transactionKindOptions = withAll("All types", transactionKindChoices);
export const transactionStatusOptions = withAll("All statuses", transactionStatusChoices);

export const sandboxOptions: ReadonlyArray<Option<SandboxMode>> = [
  { value: "exclude", label: "Hide test purchases" },
  { value: "include", label: "Include test purchases" },
  { value: "only", label: "Only test purchases" },
];

export function isSandboxMode(value: unknown): value is SandboxMode {
  return value === "include" || value === "exclude" || value === "only";
}

export const subscriptionSortOptions: ReadonlyArray<Option<string>> = [
  { value: "purchased_desc", label: "Newest purchase" },
  { value: "purchased_asc", label: "Oldest purchase" },
  { value: "expires_asc", label: "Expires soonest" },
  { value: "expires_desc", label: "Expires latest" },
  { value: "user_asc", label: "User A–Z" },
  { value: "status_asc", label: "Status" },
];

export const transactionSortOptions: ReadonlyArray<Option<string>> = [
  { value: "occurred_desc", label: "Newest first" },
  { value: "occurred_asc", label: "Oldest first" },
  { value: "amount_desc", label: "Largest amount" },
  { value: "user_asc", label: "User A–Z" },
];

function labelFrom(options: ReadonlyArray<Option<string>>, value: string | null | undefined, fallback = UNAVAILABLE): string {
  if (!value) return fallback;
  return options.find((option) => option.value === value)?.label ?? value;
}

export const providerLabel = (value: string | null | undefined) => labelFrom(providerChoices, value);
export const platformLabel = (value: string | null | undefined) => labelFrom(platformChoices, value);
export const transactionKindLabel = (value: string | null | undefined) => labelFrom(transactionKindChoices, value);
export const transactionStatusLabel = (value: string | null | undefined) => labelFrom(transactionStatusChoices, value);

export function subscriptionStatusLabel(value: string | null | undefined): string {
  switch (value) {
    case "active":
      return "Active";
    case "trialing":
      return "Trial";
    case "cancelled":
      return "Cancelled";
    case "grace_period":
      return "Grace period";
    case "billing_issue":
      return "Billing issue";
    case "paused":
      return "Paused";
    case "expired":
      return "Expired";
    case "refunded":
      return "Refunded";
    case "revoked":
      return "Revoked";
    case "pending":
      return "Pending";
    default:
      return value ? value : UNAVAILABLE;
  }
}

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

/** A subscription that has stopped paying but still has access is a warning, not an error: the customer keeps what they paid for. */
export function subscriptionStatusTone(status: string, hasAccess: boolean): Tone {
  switch (status) {
    case "active":
      return "success";
    case "trialing":
      return "info";
    case "cancelled":
    case "grace_period":
    case "paused":
      return "warning";
    case "billing_issue":
      return hasAccess ? "warning" : "danger";
    case "expired":
    case "refunded":
    case "revoked":
      return "danger";
    default:
      return "neutral";
  }
}

export function transactionStatusTone(kind: string, status: string): Tone {
  if (kind === "refund") return "danger";
  if (status === "refunded") return "danger";
  if (status === "reversed") return "warning";
  if (status === "completed") return "success";
  return "neutral";
}

export function toneClass(tone: Tone): string {
  return `ha-badge-${tone}`;
}

export function sourceLabel(value: string | null | undefined): string {
  switch (value) {
    case "webhook":
      return "Provider webhook";
    case "api_sync":
      return "Customer's app sync";
    case "api_backfill":
      return "Historical backfill";
    case "revenuecat":
      return "RevenueCat";
    case "stripe":
      return "Stripe";
    default:
      return value ? value : UNAVAILABLE;
  }
}

/**
 * What the provider says about renewal, next to the date. "Will not renew" is auto-renew switched off — the customer may
 * well still have access until that date.
 */
export function renewalCaption(subscription: Pick<SubscriptionRecord, "status" | "autoRenewing">): string {
  if (subscription.status === "expired" || subscription.status === "refunded" || subscription.status === "revoked") return "Ended";
  if (subscription.autoRenewing === true) return "Auto-renews";
  if (subscription.autoRenewing === false) return "Will not renew";
  return "Renewal not reported";
}

/** Plain-language access line shown under a status badge. */
export function accessNote(subscription: Pick<SubscriptionRecord, "status" | "hasAccess" | "expiresAt">, timeZone?: string): string | null {
  if (subscription.status === "cancelled" && subscription.hasAccess) {
    return subscription.expiresAt ? `Access until ${formatDate(subscription.expiresAt, timeZone)}` : "Access continues";
  }
  if (subscription.hasAccess) return null;
  if (subscription.status === "billing_issue") return "No access until payment recovers";
  return "No access";
}

/* ------------------------------------------------------------------------------------------------------------- */
/* Dates and money                                                                                                */
/* ------------------------------------------------------------------------------------------------------------- */

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(kind: "date" | "datetime", timeZone: string | undefined): Intl.DateTimeFormat {
  const key = `${kind}|${timeZone ?? ""}`;
  let cached = formatterCache.get(key);
  if (!cached) {
    cached = new Intl.DateTimeFormat(
      "en-GB",
      kind === "date"
        ? { day: "numeric", month: "short", year: "numeric", ...(timeZone ? { timeZone } : {}) }
        : { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, ...(timeZone ? { timeZone } : {}) },
    );
    formatterCache.set(key, cached);
  }
  return cached;
}

function parse(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `31 Dec 2026`, or "Unavailable". `timeZone` defaults to the viewer's own. */
export function formatDate(value: string | null | undefined, timeZone?: string): string {
  const date = parse(value);
  return date ? formatter("date", timeZone).format(date) : UNAVAILABLE;
}

/** `31 Dec 2026, 14:05`, or "Unavailable". */
export function formatDateTime(value: string | null | undefined, timeZone?: string): string {
  const date = parse(value);
  return date ? formatter("datetime", timeZone).format(date) : UNAVAILABLE;
}

const ISO_CURRENCY = /^[A-Z]{3}$/;
const numberCache = new Map<string, Intl.NumberFormat>();

function digitsFor(currency: string): number {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/**
 * `49.99 USD`. The currency code always travels with the number so two currencies can never be mistaken for one, and a
 * missing amount is "Unavailable" rather than zero.
 */
export function formatMoney(amount: string | number | null | undefined, currency: string | null | undefined): string {
  if (amount === null || amount === undefined || amount === "") return UNAVAILABLE;
  const value = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(value)) return UNAVAILABLE;

  const code = currency?.trim().toUpperCase() ?? "";
  if (!ISO_CURRENCY.test(code)) return `${value} (currency unavailable)`;

  const digits = digitsFor(code);
  const key = `n|${digits}`;
  let fmt = numberCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    numberCache.set(key, fmt);
  }
  return `${fmt.format(value)} ${code}`;
}

/** A refund reads as money going back out. */
export function formatRefund(amount: string | null | undefined, currency: string | null | undefined): string {
  const text = formatMoney(amount, currency);
  return text === UNAVAILABLE ? text : `-${text}`;
}

/** Provider-reported USD figures (RevenueCat's normalised price and take-home). */
export const formatUsd = (amount: string | number | null | undefined): string => formatMoney(amount, "USD");

/** What a subscription row shows for price. A subscription whose price was never reported says so. */
export function subscriptionPrice(subscription: Pick<SubscriptionRecord, "price" | "currency">): string {
  return formatMoney(subscription.price, subscription.currency);
}

export function userLabel(user: { name: string | null; email: string | null } | null): string {
  if (!user) return "No HealthAge account";
  return user.name?.trim() || user.email || "Unnamed user";
}

/* ------------------------------------------------------------------------------------------------------------- */
/* Filters and query strings                                                                                      */
/* ------------------------------------------------------------------------------------------------------------- */

export type SubscriptionFilterState = {
  search: string;
  provider: string;
  platform: string;
  status: string;
  product: string;
  purchasedFrom: string;
  purchasedTo: string;
  expiresFrom: string;
  expiresTo: string;
  sort: string;
};

export const defaultSubscriptionFilters: SubscriptionFilterState = {
  search: "",
  provider: "all",
  platform: "all",
  status: "all",
  product: "all",
  purchasedFrom: "",
  purchasedTo: "",
  expiresFrom: "",
  expiresTo: "",
  sort: "purchased_desc",
};

export type TransactionFilterState = {
  search: string;
  provider: string;
  platform: string;
  kind: string;
  status: string;
  product: string;
  from: string;
  to: string;
  sort: string;
};

export const defaultTransactionFilters: TransactionFilterState = {
  search: "",
  provider: "all",
  platform: "all",
  kind: "all",
  status: "all",
  product: "all",
  from: "",
  to: "",
  sort: "occurred_desc",
};

/** The longest search the backend accepts. */
export const MAX_SEARCH_LENGTH = 120;

function put(params: URLSearchParams, key: string, value: string): void {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "all") return;
  params.set(key, trimmed);
}

/** `from` after `to` would silently match nothing; the screen says so instead of sending it. */
export function dateRangeError(from: string, to: string): string | null {
  if (from && to && from > to) return "The start date is after the end date.";
  return null;
}

function rangeIsSendable(from: string, to: string): boolean {
  return dateRangeError(from, to) === null;
}

export function buildSubscriptionQuery(
  filters: SubscriptionFilterState,
  sandbox: SandboxMode,
  paging?: { page: number; pageSize: number },
): string {
  const params = new URLSearchParams();
  put(params, "q", filters.search.slice(0, MAX_SEARCH_LENGTH));
  put(params, "provider", filters.provider);
  put(params, "platform", filters.platform);
  put(params, "status", filters.status);
  put(params, "product", filters.product);
  if (rangeIsSendable(filters.purchasedFrom, filters.purchasedTo)) {
    put(params, "purchasedFrom", filters.purchasedFrom);
    put(params, "purchasedTo", filters.purchasedTo);
  }
  if (rangeIsSendable(filters.expiresFrom, filters.expiresTo)) {
    put(params, "expiresFrom", filters.expiresFrom);
    put(params, "expiresTo", filters.expiresTo);
  }
  params.set("sandbox", sandbox);
  if (paging) {
    put(params, "sort", filters.sort);
    params.set("page", String(paging.page));
    params.set("pageSize", String(paging.pageSize));
  }
  return params.toString();
}

export function buildTransactionQuery(
  filters: TransactionFilterState,
  sandbox: SandboxMode,
  paging?: { page: number; pageSize: number },
): string {
  const params = new URLSearchParams();
  put(params, "q", filters.search.slice(0, MAX_SEARCH_LENGTH));
  put(params, "provider", filters.provider);
  put(params, "platform", filters.platform);
  put(params, "kind", filters.kind);
  put(params, "status", filters.status);
  put(params, "product", filters.product);
  if (rangeIsSendable(filters.from, filters.to)) {
    put(params, "from", filters.from);
    put(params, "to", filters.to);
  }
  params.set("sandbox", sandbox);
  if (paging) {
    put(params, "sort", filters.sort);
    params.set("page", String(paging.page));
    params.set("pageSize", String(paging.pageSize));
  }
  return params.toString();
}

export function countActiveSubscriptionFilters(filters: SubscriptionFilterState): number {
  let count = 0;
  if (filters.search.trim()) count += 1;
  if (filters.provider !== "all") count += 1;
  if (filters.platform !== "all") count += 1;
  if (filters.status !== "all") count += 1;
  if (filters.product !== "all") count += 1;
  if (filters.purchasedFrom || filters.purchasedTo) count += 1;
  if (filters.expiresFrom || filters.expiresTo) count += 1;
  return count;
}

export function countActiveTransactionFilters(filters: TransactionFilterState): number {
  let count = 0;
  if (filters.search.trim()) count += 1;
  if (filters.provider !== "all") count += 1;
  if (filters.platform !== "all") count += 1;
  if (filters.kind !== "all") count += 1;
  if (filters.status !== "all") count += 1;
  if (filters.product !== "all") count += 1;
  if (filters.from || filters.to) count += 1;
  return count;
}

/* ------------------------------------------------------------------------------------------------------------- */
/* Summary period                                                                                                 */
/* ------------------------------------------------------------------------------------------------------------- */

export type PeriodKey = "all" | "7d" | "30d" | "90d" | "365d";

export const periodOptions: ReadonlyArray<Option<PeriodKey>> = [
  { value: "all", label: "All time" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "365d", label: "Last 12 months" },
];

export function isPeriodKey(value: unknown): value is PeriodKey {
  return periodOptions.some((option) => option.value === value);
}

const PERIOD_DAYS: Record<Exclude<PeriodKey, "all">, number> = { "7d": 7, "30d": 30, "90d": 90, "365d": 365 };

/** UTC calendar days, the same way the backend reads a date-only bound. */
export function periodRange(period: PeriodKey, now: Date = new Date()): { from?: string; to?: string } {
  if (period === "all") return {};
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (PERIOD_DAYS[period] - 1) * 86_400_000);
  return { from: start.toISOString().slice(0, 10) };
}

export function buildSummaryQuery(period: PeriodKey, sandbox: SandboxMode, now: Date = new Date()): string {
  const params = new URLSearchParams();
  const range = periodRange(period, now);
  if (range.from) params.set("from", range.from);
  if (range.to) params.set("to", range.to);
  params.set("sandbox", sandbox);
  return params.toString();
}

/* ------------------------------------------------------------------------------------------------------------- */
/* Summary figures                                                                                                */
/* ------------------------------------------------------------------------------------------------------------- */

export type RevenueLine = { currency: string; gross: string; refunded: string; net: string };

/** One line per currency, formatted. Amounts the provider never reported are left out, not shown as zero. */
export function revenueLines(summary: Pick<BillingSummary, "revenue">): RevenueLine[] {
  return summary.revenue.byCurrency
    .filter((row: CurrencyTotals) => row.currency !== null && row.gross !== null)
    .map((row: CurrencyTotals) => ({
      currency: row.currency as string,
      gross: formatMoney(row.gross, row.currency),
      refunded: formatMoney(row.refunded, row.currency),
      net: formatMoney(row.net, row.currency),
    }));
}

/** Honest coverage line for the revenue card: purchases whose amount the provider never reported are not in the totals. */
export function revenueCoverageNote(summary: Pick<BillingSummary, "purchases">): string | null {
  const missing = summary.purchases.withoutAmount;
  if (missing <= 0) return null;
  const noun = missing === 1 ? "purchase has" : "purchases have";
  return `${missing.toLocaleString()} recorded ${noun} no amount from the provider and ${missing === 1 ? "is" : "are"} not in these totals.`;
}

export function proceedsNote(summary: Pick<BillingSummary, "revenue">): string {
  const { usd, reportedFor, outOf } = summary.revenue.providerReportedProceeds;
  if (usd === null || reportedFor === 0) return "Provider-reported proceeds: Unavailable";
  return `Provider-reported proceeds: ${formatUsd(usd)} (reported for ${reportedFor.toLocaleString()} of ${outOf.toLocaleString()} purchases)`;
}

/* ------------------------------------------------------------------------------------------------------------- */
/* Backfill                                                                                                       */
/* ------------------------------------------------------------------------------------------------------------- */

export const backfillScopeOptions: ReadonlyArray<Option<BackfillScope>> = [
  { value: "known_users", label: "Accounts with a RevenueCat record (recommended)" },
  { value: "all_users", label: "Every HealthAge account" },
];

export function backfillStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "running":
      return "Running";
    case "completed":
      return "Completed";
    case "partial":
      return "Completed with errors";
    case "failed":
      return "Failed";
    default:
      return status ? status : UNAVAILABLE;
  }
}

export function backfillTone(status: string): Tone {
  switch (status) {
    case "completed":
      return "success";
    case "running":
      return "info";
    case "partial":
      return "warning";
    case "failed":
      return "danger";
    default:
      return "neutral";
  }
}

export function isRunning(run: Pick<BackfillRun, "status"> | null | undefined): boolean {
  return run?.status === "running";
}

const plural = (count: number, noun: string) => `${count.toLocaleString()} ${noun}${count === 1 ? "" : "s"}`;

/** One sentence of what a run did. */
export function describeRun(run: BackfillRun): string {
  const parts = [
    `${plural(run.customersFetched, "customer")} read`,
    `${plural(run.subscriptionsApplied, "subscription")} updated`,
    `${plural(run.transactionsRecorded, "transaction")} recorded`,
  ];
  if (run.unmatchedRecorded > 0) parts.push(`${plural(run.unmatchedRecorded, "unmatched customer")} added for review`);
  if (run.errorCount > 0) parts.push(`${plural(run.errorCount, "error")}`);
  return parts.join(" · ");
}

export function unmatchedReasonLabel(reason: string): string {
  switch (reason) {
    case "anonymous_id":
      return "Bought while signed out";
    case "unknown_account":
      return "Account not found";
    case "anonymous_origin":
      return "Signed-out purchase found under an account";
    default:
      return reason;
  }
}

export function unmatchedStatusLabel(status: string): string {
  switch (status) {
    case "open":
      return "Needs review";
    case "reviewed":
      return "Reviewed";
    case "ignored":
      return "Ignored";
    case "matched":
      return "Matched";
    default:
      return status;
  }
}

export function unmatchedTone(status: string): Tone {
  switch (status) {
    case "open":
      return "warning";
    case "matched":
      return "success";
    default:
      return "neutral";
  }
}

/** Transactions that belong to no account, for a drawer or row note. */
export function isUnlinked(record: Pick<SubscriptionRecord | TransactionRecord, "user">): boolean {
  return record.user === null;
}
