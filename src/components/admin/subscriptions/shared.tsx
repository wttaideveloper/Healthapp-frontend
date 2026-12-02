"use client";

import type { ReactNode } from "react";

import { DateField } from "@/components/ui/DateField";
import { Icon } from "@/components/ui/Icon";
import {
  UNAVAILABLE,
  accessNote,
  dateRangeError,
  platformLabel,
  providerLabel,
  subscriptionStatusLabel,
  subscriptionStatusTone,
  toneClass,
  type Tone,
} from "@/lib/admin/billing";
import type { SubscriptionRecord } from "@/types/billing";

/** A coloured chip using the console's existing badge styles. */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`ha-badge ${toneClass(tone)}`}>{children}</span>;
}

export function SubscriptionStatusBadge({ subscription }: { subscription: Pick<SubscriptionRecord, "status" | "hasAccess" | "expiresAt"> }) {
  const note = accessNote(subscription);
  return (
    <span className="flex flex-col items-start gap-1">
      <Badge tone={subscriptionStatusTone(subscription.status, subscription.hasAccess)}>{subscriptionStatusLabel(subscription.status)}</Badge>
      {note ? <span className="text-xs text-[color:var(--text-subtle)]">{note}</span> : null}
    </span>
  );
}

/** Provider and platform kept visibly apart: Stripe and RevenueCat records are different things. */
export function ProviderCell({ provider, platform, isSandbox }: { provider: string; platform: string | null; isSandbox: boolean }) {
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="flex flex-wrap items-center gap-1.5">
        <Badge tone={provider === "stripe" ? "info" : "neutral"}>{providerLabel(provider)}</Badge>
        {isSandbox ? <Badge tone="warning">Test</Badge> : null}
      </span>
      <span className="text-xs text-[color:var(--text-subtle)]">{platform ? platformLabel(platform) : UNAVAILABLE}</span>
    </span>
  );
}

/** A label above a value, for the detail drawer. */
export function DetailRow({ label, children, mono = false }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-start gap-3 py-2 text-[0.8125rem]">
      <dt className="text-[color:var(--text-muted)]">{label}</dt>
      <dd className={`min-w-0 break-words text-[color:var(--foreground)] ${mono ? "ha-mono text-xs" : ""}`}>{children}</dd>
    </div>
  );
}

export function DetailGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6">
      <h3 className="ha-eyebrow mb-1">{title}</h3>
      <dl className="divide-y divide-[color:var(--border)] border-y border-[color:var(--border)]">{children}</dl>
    </section>
  );
}

/** An id with a copy button; "Unavailable" when the provider gave none. */
export function CopyableValue({ value, label, onCopy }: { value: string | null; label: string; onCopy: (value: string, label: string) => void }) {
  if (!value) return <span className="text-[color:var(--text-subtle)]">{UNAVAILABLE}</span>;
  return (
    <span className="flex items-start gap-1.5">
      <span className="ha-mono min-w-0 break-all text-xs">{value}</span>
      <button
        type="button"
        onClick={() => onCopy(value, label)}
        aria-label={`Copy ${label}`}
        className="ha-btn ha-btn-ghost ha-btn-icon ha-btn-sm -mt-1 shrink-0"
      >
        <Icon name="copy" size={13} />
      </button>
    </span>
  );
}

/** Two calendar-date pickers that explain themselves when the range is backwards. */
export function DateRangeFilter({
  idPrefix,
  label,
  from,
  to,
  onChange,
}: {
  idPrefix: string;
  label: string;
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
}) {
  const error = dateRangeError(from, to);
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      <span className="text-xs text-[color:var(--text-muted)]">{label}</span>
      <div className="w-[9.5rem]">
        <DateField id={`${idPrefix}-from`} label={`${label} from`} value={from} placeholder="From" clearable invalid={Boolean(error)} onChange={(value) => onChange({ from: value, to })} />
      </div>
      <span aria-hidden="true" className="text-xs text-[color:var(--text-subtle)]">
        –
      </span>
      <div className="w-[9.5rem]">
        <DateField id={`${idPrefix}-to`} label={`${label} to`} value={to} placeholder="To" clearable invalid={Boolean(error)} onChange={(value) => onChange({ from, to: value })} />
      </div>
      {error ? (
        <span role="alert" className="ha-error-text text-xs">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** Pulse placeholder rows while a list loads for the first time. */
export function LoadingRows({ label }: { label: string }) {
  return (
    <ul className="divide-y divide-[color:var(--border)]" aria-busy="true">
      {[0, 1, 2, 3, 4].map((row) => (
        <li key={row} className="flex items-center gap-3 px-5 py-3.5">
          <div className="ha-skeleton h-8 w-8 rounded-lg" />
          <div className="min-w-0 flex-1">
            <div className="ha-skeleton h-3.5 w-1/3" />
            <div className="ha-skeleton mt-2 h-3 w-1/4" />
          </div>
        </li>
      ))}
      <li className="sr-only">{label}</li>
    </ul>
  );
}
