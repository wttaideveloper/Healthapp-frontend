"use client";

import { useCallback } from "react";

import {
  Badge,
  CopyableValue,
  DetailGroup,
  DetailRow,
  ProviderCell,
  SubscriptionStatusBadge,
} from "@/components/admin/subscriptions/shared";
import { TransactionAmount, TransactionRefundNote } from "@/components/admin/subscriptions/TransactionCells";
import { Drawer } from "@/components/ui/Drawer";
import { Icon } from "@/components/ui/Icon";
import { useAdminRequest } from "@/hooks/useAdminRequest";
import {
  UNAVAILABLE,
  formatDate,
  formatDateTime,
  platformLabel,
  providerLabel,
  renewalCaption,
  sourceLabel,
  subscriptionPrice,
  toneClass,
  transactionKindLabel,
  transactionStatusLabel,
  transactionStatusTone,
  userLabel,
} from "@/lib/admin/billing";
import { copyToClipboard } from "@/lib/admin/clipboard";
import type { SubscriptionDetail } from "@/types/billing";

type Props = {
  selected: { provider: string; id: string } | null;
  onClose: () => void;
  onNotify: (type: "success" | "error", message: string) => void;
};

/**
 * One subscription in full: who it belongs to, what was bought, the provider's own identifiers, the payments recorded
 * against it, and how fresh our copy is (last sync, last webhook).
 */
export function SubscriptionDetailDrawer({ selected, onClose, onNotify }: Props) {
  const request = useAdminRequest<SubscriptionDetail>(
    selected ? `admin/billing/subscriptions/${encodeURIComponent(selected.provider)}/${encodeURIComponent(selected.id)}` : null,
  );

  const copy = useCallback(
    async (value: string, label: string) => {
      const copied = await copyToClipboard(value);
      onNotify(copied ? "success" : "error", copied ? `${label} copied to clipboard.` : `Could not copy ${label}.`);
    },
    [onNotify],
  );

  // The previous record's data must not show under a new selection while it loads.
  const detail = request.data && selected && request.data.subscription.id === selected.id ? request.data : null;
  const subscription = detail?.subscription ?? null;

  return (
    <Drawer
      open={selected !== null}
      onClose={onClose}
      size="lg"
      title={subscription ? userLabel(subscription.user) : "Subscription"}
      subtitle={subscription ? `${providerLabel(subscription.provider)} · ${subscription.productId ?? UNAVAILABLE}` : undefined}
      eyebrow={subscription ? <SubscriptionStatusBadge subscription={subscription} /> : undefined}
    >
      {request.error && !detail ? (
        <div role="alert" className="flex flex-col items-start gap-3 text-[0.8125rem] text-[color:var(--danger)]">
          <span className="flex items-center gap-2">
            <Icon name="alert" size={15} />
            Could not load this subscription: {request.error}
          </span>
          <button type="button" onClick={request.reload} className="ha-btn ha-btn-secondary ha-btn-sm">
            <Icon name="refresh" size={13} />
            Retry
          </button>
        </div>
      ) : !detail || !subscription ? (
        <div aria-busy="true" className="space-y-3">
          <div className="ha-skeleton h-5 w-1/2" />
          <div className="ha-skeleton h-24 w-full" />
          <div className="ha-skeleton h-24 w-full" />
          <span className="sr-only">Loading subscription</span>
        </div>
      ) : (
        <>
          <DetailGroup title="Customer">
            {detail.customer ? (
              <>
                <DetailRow label="Name">{detail.customer.name ?? UNAVAILABLE}</DetailRow>
                <DetailRow label="Email">{detail.customer.email ?? UNAVAILABLE}</DetailRow>
                <DetailRow label="User ID">
                  <CopyableValue value={detail.customer.id} label="user ID" onCopy={copy} />
                </DetailRow>
                <DetailRow label="Account status">{detail.customer.accountStatus ?? UNAVAILABLE}</DetailRow>
              </>
            ) : (
              <div className="py-3 text-[0.8125rem] text-[color:var(--text-muted)]">
                <Badge tone="warning">No HealthAge account</Badge>
                <p className="mt-2">
                  This purchase is not linked to a HealthAge account — for example, it was bought while signed out. It is shown here for review and is
                  never assigned to an account automatically. See the Sync tab for unmatched RevenueCat customers.
                </p>
              </div>
            )}
          </DetailGroup>

          <DetailGroup title="Subscription">
            <DetailRow label="Provider / platform">
              <ProviderCell provider={subscription.provider} platform={subscription.platform} isSandbox={subscription.isSandbox} />
            </DetailRow>
            <DetailRow label="Product">{subscription.productId ?? UNAVAILABLE}</DetailRow>
            <DetailRow label="Entitlement">{subscription.entitlementId ?? UNAVAILABLE}</DetailRow>
            <DetailRow label="Status">
              <SubscriptionStatusBadge subscription={subscription} />
              {subscription.providerStatus && subscription.providerStatus !== subscription.status ? (
                <span className="mt-1 block text-xs text-[color:var(--text-subtle)]">Provider reports: {subscription.providerStatus}</span>
              ) : null}
            </DetailRow>
            <DetailRow label="Has access">{subscription.hasAccess ? "Yes" : "No"}</DetailRow>
            <DetailRow label="Auto-renewal">
              {subscription.autoRenewing === null ? UNAVAILABLE : subscription.autoRenewing ? "On" : "Off"}
              <span className="ml-2 text-xs text-[color:var(--text-subtle)]">{renewalCaption(subscription)}</span>
            </DetailRow>
            <DetailRow label="Price">{subscriptionPrice(subscription)}</DetailRow>
          </DetailGroup>

          <DetailGroup title="Dates">
            <DetailRow label="Purchased">{formatDateTime(subscription.purchasedAt)}</DetailRow>
            <DetailRow label="Renews / expires">{formatDateTime(subscription.expiresAt)}</DetailRow>
            <DetailRow label="Cancelled">{subscription.cancelledAt ? formatDateTime(subscription.cancelledAt) : "Not cancelled"}</DetailRow>
            <DetailRow label="First recorded">{formatDateTime(subscription.recordedAt)}</DetailRow>
          </DetailGroup>

          <DetailGroup title="Provider identifiers">
            <DetailRow label="Customer / subscriber ID">
              <CopyableValue value={subscription.providerCustomerId} label="provider customer ID" onCopy={copy} />
            </DetailRow>
            <DetailRow label="Subscription / original transaction ID">
              <CopyableValue value={subscription.providerSubscriptionId} label="provider subscription ID" onCopy={copy} />
            </DetailRow>
          </DetailGroup>

          <section className="mb-6">
            <h3 className="ha-eyebrow mb-1">Transactions</h3>
            {detail.transactions.length === 0 ? (
              <p className="border-y border-[color:var(--border)] py-3 text-[0.8125rem] text-[color:var(--text-muted)]">
                No payments are recorded for this subscription. Payments are recorded from provider webhooks; a purchase made before webhooks were
                connected shows its dates but no amounts.
              </p>
            ) : (
              <ul className="divide-y divide-[color:var(--border)] border-y border-[color:var(--border)]">
                {detail.transactions.map((tx) => (
                  <li key={tx.id} className="py-2.5 text-[0.8125rem]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{transactionKindLabel(tx.kind)}</span>
                        <span className={`ha-badge ${toneClass(transactionStatusTone(tx.kind, tx.status))}`}>{transactionStatusLabel(tx.status)}</span>
                      </span>
                      <span className="tabular-nums">
                        <TransactionAmount transaction={tx} />
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[color:var(--text-subtle)]">
                      <span className="ha-mono break-all">{tx.transactionId}</span>
                      <time dateTime={tx.occurredAt ?? undefined}>{formatDateTime(tx.occurredAt)}</time>
                    </div>
                    <TransactionRefundNote transaction={tx} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <DetailGroup title="Sync and webhooks">
            <DetailRow label="Last synced">{formatDateTime(detail.sync.lastSyncedAt)}</DetailRow>
            <DetailRow label="Last sync source">{sourceLabel(detail.sync.lastSyncSource)}</DetailRow>
            <DetailRow label="Last webhook">
              {detail.sync.lastWebhookAt ? formatDateTime(detail.sync.lastWebhookAt) : "No webhook recorded for this subscription"}
            </DetailRow>
          </DetailGroup>

          {detail.sync.recentEvents.length > 0 ? (
            <section className="mb-2">
              <h3 className="ha-eyebrow mb-1">Recent provider events</h3>
              <ul className="divide-y divide-[color:var(--border)] border-y border-[color:var(--border)]">
                {detail.sync.recentEvents.map((event) => (
                  <li key={event.eventId} className="py-2 text-[0.8125rem]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{event.type}</span>
                      <span className="text-xs text-[color:var(--text-subtle)]">{formatDateTime(event.processedAt)}</span>
                    </div>
                    <div className="text-xs text-[color:var(--text-subtle)]">
                      {event.status}
                      {event.detail ? ` · ${event.detail}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <p className="mt-4 text-xs text-[color:var(--text-subtle)]">
            {platformLabel(subscription.platform)} · {formatDate(subscription.recordedAt)} first recorded. {subscription.isSandbox ? "This is a test (sandbox) purchase." : ""}
          </p>
        </>
      )}
    </Drawer>
  );
}
