/**
 * Shapes returned by the platform-admin billing API (`/admin/billing/*`).
 *
 * Every field the provider may not have reported is `null`, never a made-up default, so the console can print
 * "Unavailable" instead of a number nobody measured.
 */

export type BillingProvider = "revenuecat" | "stripe";
export type BillingPlatform = "ios" | "android" | "macos" | "web_desktop";

export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "cancelled"
  | "grace_period"
  | "billing_issue"
  | "paused"
  | "expired"
  | "refunded"
  | "revoked"
  | "pending";

export type TransactionKind = "initial_purchase" | "renewal" | "trial_start" | "purchase" | "refund";
export type TransactionStatus = "completed" | "refunded" | "reversed";

/** How test (sandbox) purchases are treated by a query. */
export type SandboxMode = "include" | "exclude" | "only";

export type BillingUserRef = {
  id: string;
  name: string | null;
  email: string | null;
};

export type SubscriptionRecord = {
  provider: BillingProvider;
  id: string;
  /** null = the purchase is not linked to any HealthAge account. */
  user: BillingUserRef | null;
  productId: string | null;
  entitlementId: string | null;
  platform: string;
  /** What the console shows. Access-aware: a cancelled subscription is still `cancelled` until the period it paid for ends. */
  status: string;
  /** The provider's own wording, kept for reference. */
  providerStatus: string | null;
  hasAccess: boolean;
  purchasedAt: string | null;
  expiresAt: string | null;
  cancelledAt: string | null;
  autoRenewing: boolean | null;
  isSandbox: boolean;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  lastSyncedAt: string | null;
  lastSyncSource: string | null;
  price: string | null;
  currency: string | null;
  recordedAt: string | null;
};

export type RefundDetail = {
  amount: string | null;
  refundedAt: string | null;
  reason: string | null;
  /** The provider transaction id of the payment this refund reverses. */
  ofTransaction: string | null;
};

export type TransactionRecord = {
  id: string;
  provider: BillingProvider;
  transactionId: string;
  kind: string;
  status: string;
  user: BillingUserRef | null;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  productId: string | null;
  platform: string | null;
  isSandbox: boolean;
  /** Gross charged, in `currency`. */
  amount: string | null;
  currency: string | null;
  /** RevenueCat's USD-normalised price. Only some events carry it. */
  amountUsd: string | null;
  /** Provider-reported take-home (USD). Never computed here. */
  proceedsUsd: string | null;
  taxPercentage: string | null;
  commissionPercentage: string | null;
  refund: RefundDetail | null;
  occurredAt: string | null;
  expiresAt: string | null;
  /** How this row was learned: webhook | api_sync | api_backfill. */
  source: string;
};

export type Paged<T> = {
  total: number;
  page: number;
  pageSize: number;
  items: T[];
};

export type ProviderEvent = {
  eventId: string;
  type: string;
  status: string;
  detail: string | null;
  processedAt: string | null;
};

export type SubscriptionDetail = {
  subscription: SubscriptionRecord;
  customer: (BillingUserRef & { accountStatus: string | null }) | null;
  transactions: TransactionRecord[];
  sync: {
    lastSyncedAt: string | null;
    lastSyncSource: string | null;
    lastWebhookAt: string | null;
    recentEvents: ProviderEvent[];
  };
};

export type CurrencyTotals = {
  currency: string | null;
  payments: number;
  gross: string | null;
  refunds: number;
  refunded: string;
  net: string | null;
};

export type BillingSummary = {
  generatedAt: string;
  sandbox: SandboxMode;
  subscriptions: {
    total: number;
    active: number;
    trialing: number;
    cancelledWithAccess: number;
    expired: number;
    refunded: number;
    revoked: number;
    billingIssue: number;
    breakdown: Array<{ provider: string; platform: string; total: number; active: number }>;
  };
  purchases: { recorded: number; trialsStarted: number; withoutAmount: number };
  refunds: { recorded: number; withoutAmount: number };
  revenue: {
    byCurrency: CurrencyTotals[];
    usd: { gross: string | null; refunded: string; net: string | null; reportedFor: number };
    providerReportedProceeds: { usd: string | null; reportedFor: number; outOf: number };
  };
};

export type BillingFilterOptions = { products: string[] };

export type BackfillRunStatus = "running" | "completed" | "partial" | "failed";
export type BackfillScope = "known_users" | "all_users";

export type BackfillRun = {
  id: string;
  status: string;
  scope: string;
  triggeredByEmail: string | null;
  startedAt: string;
  finishedAt: string | null;
  usersConsidered: number;
  customersFetched: number;
  subscriptionsApplied: number;
  transactionsRecorded: number;
  unmatchedRecorded: number;
  errorCount: number;
  lastError: string | null;
};

export type BackfillStatus = {
  /** False when the server has no RevenueCat secret key: a backfill cannot run. */
  configured: boolean;
  running: BackfillRun | null;
  latest: BackfillRun | null;
  lastSuccessful: BackfillRun | null;
  lastSuccessfulAt: string | null;
  recent: BackfillRun[];
  unmatched: { open: number; total: number };
};

export type UnmatchedStatus = "open" | "reviewed" | "ignored" | "matched";

export type UnmatchedCustomer = {
  id: string;
  rcAppUserId: string;
  reason: string;
  status: string;
  source: string;
  productId: string | null;
  eventsCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  reviewNote: string | null;
  reviewedAt: string | null;
  purchaseStatus: string | null;
  purchaseExpiresAt: string | null;
};
