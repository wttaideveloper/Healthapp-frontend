"use client";

import { useState } from "react";

import { BackfillPanel } from "@/components/admin/subscriptions/BackfillPanel";
import { BillingSummaryCards } from "@/components/admin/subscriptions/BillingSummaryCards";
import { SubscriptionsPanel } from "@/components/admin/subscriptions/SubscriptionsPanel";
import { TransactionsPanel } from "@/components/admin/subscriptions/TransactionsPanel";
import { FilterSelect } from "@/components/ui/FilterSelect";
import { Icon } from "@/components/ui/Icon";
import { useAdminRequest } from "@/hooks/useAdminRequest";
import { useLocalStorageState } from "@/hooks/useLocalStorageState";
import { buildSummaryQuery, isPeriodKey, isSandboxMode, periodOptions, sandboxOptions, type PeriodKey } from "@/lib/admin/billing";
import type { BillingFilterOptions, BillingSummary, SandboxMode } from "@/types/billing";

/**
 * Subscriptions & Purchases.
 *
 * One place to see what customers bought, across Stripe (web, Windows) and RevenueCat (iOS, Android, macOS). Records are
 * read from HealthAge's own database, which Stripe and RevenueCat webhooks and the customer's app keep current — the
 * console never calls a provider to draw a page, and no provider credential ever reaches the browser.
 */

type Tab = "subscriptions" | "transactions" | "sync";

const tabs: ReadonlyArray<{ key: Tab; label: string }> = [
  { key: "subscriptions", label: "Subscriptions" },
  { key: "transactions", label: "Transactions" },
  { key: "sync", label: "Sync & backfill" },
];

const SANDBOX_STORAGE_KEY = "healthage.admin.billing.sandbox";
const PERIOD_STORAGE_KEY = "healthage.admin.billing.period";

type Props = {
  onNotify: (type: "success" | "error", message: string) => void;
};

export function SubscriptionsView({ onNotify }: Props) {
  const [tab, setTab] = useState<Tab>("subscriptions");
  const [sandbox, setSandbox] = useLocalStorageState<SandboxMode>(SANDBOX_STORAGE_KEY, "exclude", isSandboxMode);
  const [period, setPeriod] = useLocalStorageState<PeriodKey>(PERIOD_STORAGE_KEY, "all", isPeriodKey);

  const summary = useAdminRequest<BillingSummary>(`admin/billing/summary?${buildSummaryQuery(period, sandbox)}`);
  const filterOptions = useAdminRequest<BillingFilterOptions>("admin/billing/filters");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-xs leading-relaxed text-[color:var(--text-subtle)]">
          Figures are what Stripe and RevenueCat reported to HealthAge. They are not a replacement for the providers&apos; own dashboards, and a purchase
          whose amount was never reported reads &ldquo;Unavailable&rdquo; instead of a guess.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect id="billing-period" label="Summary period" value={period} options={periodOptions} onChange={setPeriod} />
          <FilterSelect id="billing-sandbox" label="Test purchases" value={sandbox} options={sandboxOptions} onChange={setSandbox} />
        </div>
      </div>

      <BillingSummaryCards summary={summary.data} isLoading={summary.isLoading} error={summary.error} onRetry={summary.reload} />

      <div role="tablist" aria-label="Subscriptions and purchases" className="flex gap-1 border-b border-[color:var(--border)]">
        {tabs.map((item) => {
          const selected = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              id={`billing-tab-${item.key}`}
              aria-selected={selected}
              aria-controls={`billing-panel-${item.key}`}
              onClick={() => setTab(item.key)}
              className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[0.8125rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[color:var(--accent)] ${
                selected
                  ? "border-[color:var(--accent)] text-[color:var(--foreground)]"
                  : "border-transparent text-[color:var(--text-muted)] hover:text-[color:var(--foreground)]"
              }`}
            >
              {item.key === "sync" ? <Icon name="refresh" size={13} /> : null}
              {item.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`billing-panel-${tab}`} aria-labelledby={`billing-tab-${tab}`} className="space-y-5">
        {tab === "subscriptions" ? <SubscriptionsPanel sandbox={sandbox} products={filterOptions.data} onNotify={onNotify} /> : null}
        {tab === "transactions" ? <TransactionsPanel sandbox={sandbox} products={filterOptions.data} onNotify={onNotify} /> : null}
        {tab === "sync" ? (
          <BackfillPanel
            onNotify={onNotify}
            onRunFinished={() => {
              summary.reload();
              filterOptions.reload();
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
