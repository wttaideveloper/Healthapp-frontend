"use client";

import { Icon, type IconName } from "@/components/ui/Icon";
import { MetricCard } from "@/components/ui/MetricCard";
import { UNAVAILABLE, formatRefund, proceedsNote, revenueCoverageNote, revenueLines } from "@/lib/admin/billing";
import type { BillingSummary } from "@/types/billing";

type Props = {
  summary: BillingSummary | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
};

/**
 * The dashboard row. Counts use the shared MetricCard. The two money cards are their own layout, because a revenue
 * figure is a list of per-currency lines, not a single number: currencies are never added together or converted.
 */
export function BillingSummaryCards({ summary, isLoading, error, onRetry }: Props) {
  if (error && !summary) {
    return (
      <div role="alert" className="ha-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex items-center gap-2.5 text-[0.8125rem] text-[color:var(--danger)]">
          <Icon name="alert" size={16} />
          <span>Could not load the summary: {error}</span>
        </div>
        <button type="button" onClick={onRetry} className="ha-btn ha-btn-secondary ha-btn-sm">
          <Icon name="refresh" size={13} />
          Retry
        </button>
      </div>
    );
  }

  const state = !summary && isLoading ? "loading" : "ready";
  const subs = summary?.subscriptions;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy={isLoading}>
      <MetricCard
        label="Active subscriptions"
        value={subs?.active ?? 0}
        icon="badgeCheck"
        state={state}
        hint={subs ? `${subs.trialing.toLocaleString()} on trial · ${subs.billingIssue.toLocaleString()} with a billing issue` : undefined}
        emptyMessage="No active subscriptions"
      />

      <MetricCard
        label="Recorded purchases"
        value={summary?.purchases.recorded ?? 0}
        icon="creditCard"
        tone="info"
        state={state}
        hint="Payments on record in this period (first purchases and renewals)"
        emptyMessage="No purchases recorded in this period"
      />

      <RevenueCard summary={summary} state={state} />

      <MetricCard
        label="Cancelled, still active"
        value={subs?.cancelledWithAccess ?? 0}
        icon="calendar"
        tone="warning"
        state={state}
        hint="Auto-renew is off. Access continues to the end of the paid period."
        emptyMessage="None"
      />

      <MetricCard
        label="Expired"
        value={subs?.expired ?? 0}
        icon="history"
        tone="neutral"
        state={state}
        hint={subs ? `${subs.refunded.toLocaleString()} refunded · ${subs.revoked.toLocaleString()} revoked` : undefined}
        emptyMessage="None"
      />

      <RefundsCard summary={summary} state={state} />
    </div>
  );
}

function CardShell({ label, icon, children }: { label: string; icon: IconName; children: React.ReactNode }) {
  return (
    <article className="ha-card ha-card-interactive p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[0.8125rem] font-medium text-[color:var(--text-muted)]">{label}</p>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[color:var(--accent-soft)] text-[color:var(--accent)]">
          <Icon name={icon} size={16} />
        </span>
      </div>
      <div className="mt-4 min-h-[2.75rem]">{children}</div>
    </article>
  );
}

function RevenueCard({ summary, state }: { summary: BillingSummary | null; state: "loading" | "ready" }) {
  if (state === "loading" || !summary) {
    return (
      <CardShell label="Provider-reported revenue" icon="trendUp">
        <div className="ha-skeleton h-8 w-32" />
        <div className="ha-skeleton mt-2 h-3 w-40" />
      </CardShell>
    );
  }

  const lines = revenueLines(summary);
  const coverage = revenueCoverageNote(summary);

  return (
    <CardShell label="Provider-reported revenue" icon="trendUp">
      {lines.length === 0 ? (
        <>
          <p className="ha-metric-value text-[color:var(--text-subtle)]">{UNAVAILABLE}</p>
          <p className="mt-1.5 text-xs text-[color:var(--text-muted)]">No payment amounts have been reported by a provider in this period.</p>
        </>
      ) : (
        <ul className="space-y-1.5">
          {lines.map((line) => (
            <li key={line.currency}>
              <p className="ha-metric-value">{line.net}</p>
              <p className="text-xs text-[color:var(--text-muted)]">
                net of refunds · gross {line.gross}
                {summary.revenue.byCurrency.find((row) => row.currency === line.currency)?.refunds ? ` · refunded ${line.refunded}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-[color:var(--text-subtle)]">{proceedsNote(summary)}</p>
      {coverage ? <p className="mt-1 text-xs text-[color:var(--text-subtle)]">{coverage}</p> : null}
    </CardShell>
  );
}

function RefundsCard({ summary, state }: { summary: BillingSummary | null; state: "loading" | "ready" }) {
  if (state === "loading" || !summary) {
    return (
      <CardShell label="Refunds" icon="trendDown">
        <div className="ha-skeleton h-8 w-20" />
        <div className="ha-skeleton mt-2 h-3 w-28" />
      </CardShell>
    );
  }

  const withMoney = summary.revenue.byCurrency.filter((row) => row.refunds > 0);

  return (
    <CardShell label="Refunds" icon="trendDown">
      <p className={`ha-metric-value ${summary.refunds.recorded === 0 ? "text-[color:var(--text-subtle)]" : ""}`}>{summary.refunds.recorded.toLocaleString()}</p>
      {summary.refunds.recorded === 0 ? (
        <p className="mt-1.5 text-xs text-[color:var(--text-subtle)]">No refunds in this period</p>
      ) : (
        <ul className="mt-1.5 space-y-0.5 text-xs text-[color:var(--text-muted)]">
          {withMoney.map((row) => (
            <li key={row.currency ?? "none"}>{formatRefund(row.refunded, row.currency)}</li>
          ))}
          {summary.refunds.withoutAmount > 0 ? (
            <li className="text-[color:var(--text-subtle)]">
              {summary.refunds.withoutAmount.toLocaleString()} without an amount from the provider
            </li>
          ) : null}
        </ul>
      )}
    </CardShell>
  );
}
