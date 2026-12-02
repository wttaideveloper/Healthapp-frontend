"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Badge, LoadingRows } from "@/components/admin/subscriptions/shared";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FilterSelect, type FilterOption } from "@/components/ui/FilterSelect";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, SectionCard } from "@/components/ui/Section";
import { useAdminRequest } from "@/hooks/useAdminRequest";
import { callApi } from "@/lib/admin/api";
import {
  UNAVAILABLE,
  backfillScopeOptions,
  backfillStatusLabel,
  backfillTone,
  describeRun,
  formatDateTime,
  isRunning,
  unmatchedReasonLabel,
  unmatchedStatusLabel,
  unmatchedTone,
} from "@/lib/admin/billing";
import { copyToClipboard } from "@/lib/admin/clipboard";
import { tokenStorageKey } from "@/lib/admin/storage";
import { isPageSize, type PageSize } from "@/lib/admin/users";
import type { BackfillRun, BackfillScope, BackfillStatus, Paged, UnmatchedCustomer } from "@/types/billing";

const POLL_MS = 4000;

type Props = {
  onNotify: (type: "success" | "error", message: string) => void;
  /** Called when a run ends, so figures elsewhere on the page can refresh. */
  onRunFinished: () => void;
};

const unmatchedFilterOptions: ReadonlyArray<FilterOption<string>> = [
  { value: "open", label: "Needs review" },
  { value: "reviewed", label: "Reviewed" },
  { value: "ignored", label: "Ignored" },
  { value: "matched", label: "Matched" },
  { value: "all", label: "All" },
];

export function BackfillPanel({ onNotify, onRunFinished }: Props) {
  const status = useAdminRequest<BackfillStatus>("admin/billing/revenuecat/backfill");
  const [scope, setScope] = useState<BackfillScope>("known_users");
  const [confirmAllUsers, setConfirmAllUsers] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isStarting, setIsStarting] = useState(false);

  const [unmatchedFilter, setUnmatchedFilter] = useState("open");
  const [unmatchedPage, setUnmatchedPage] = useState(1);
  const [unmatchedPageSize, setUnmatchedPageSize] = useState<PageSize>(25);
  const unmatchedQuery = new URLSearchParams({ page: String(unmatchedPage), pageSize: String(unmatchedPageSize) });
  if (unmatchedFilter !== "all") unmatchedQuery.set("status", unmatchedFilter);
  const unmatched = useAdminRequest<Paged<UnmatchedCustomer>>(`admin/billing/revenuecat/unmatched?${unmatchedQuery.toString()}`);

  const [reviewing, setReviewing] = useState<{ customer: UnmatchedCustomer; next: "open" | "reviewed" | "ignored" } | null>(null);
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const wasRunning = useRef(false);
  const running = status.data?.running ?? null;
  const reloadStatus = status.reload;
  const reloadUnmatched = unmatched.reload;

  // While a run is going, check on it. Stops by itself when the run ends.
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(reloadStatus, POLL_MS);
    return () => window.clearInterval(timer);
  }, [running, reloadStatus]);

  // The moment a run finishes: say how it went and refresh what depends on it.
  useEffect(() => {
    if (running) {
      wasRunning.current = true;
      return;
    }
    if (wasRunning.current && status.data) {
      wasRunning.current = false;
      const latest = status.data.latest;
      if (latest) {
        onNotify(latest.status === "failed" ? "error" : "success", `Backfill ${backfillStatusLabel(latest.status).toLowerCase()}. ${describeRun(latest)}`);
      }
      reloadUnmatched();
      onRunFinished();
    }
  }, [running, status.data, onNotify, onRunFinished, reloadUnmatched]);

  const start = useCallback(async () => {
    const token = window.localStorage.getItem(tokenStorageKey);
    if (!token) {
      onNotify("error", "Session token unavailable. Sign in again.");
      return;
    }
    setIsStarting(true);
    try {
      await callApi(
        "admin/billing/revenuecat/backfill",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(scope === "all_users" ? { scope, confirmAllUsers: true } : { scope }),
        },
        token,
      );
      setConfirmOpen(false);
      // A short run can end before the next status check sees it running; remember it started so its end is still reported.
      wasRunning.current = true;
      onNotify("success", "Backfill started. It runs in the background; you can leave this page.");
    } catch (failure) {
      setConfirmOpen(false);
      onNotify("error", failure instanceof Error ? failure.message : "Could not start the backfill");
    } finally {
      setIsStarting(false);
      reloadStatus();
    }
  }, [scope, onNotify, reloadStatus]);

  const saveReview = useCallback(async () => {
    if (!reviewing) return;
    const token = window.localStorage.getItem(tokenStorageKey);
    if (!token) {
      onNotify("error", "Session token unavailable. Sign in again.");
      return;
    }
    setIsSaving(true);
    try {
      await callApi(
        `admin/billing/revenuecat/unmatched/${encodeURIComponent(reviewing.customer.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: reviewing.next, ...(note.trim() ? { note: note.trim() } : {}) }),
        },
        token,
      );
      onNotify("success", "Saved.");
      setReviewing(null);
      setNote("");
      reloadUnmatched();
      reloadStatus();
    } catch (failure) {
      onNotify("error", failure instanceof Error ? failure.message : "Could not save");
    } finally {
      setIsSaving(false);
    }
  }, [reviewing, note, onNotify, reloadUnmatched, reloadStatus]);

  const copyId = useCallback(
    async (value: string) => {
      const copied = await copyToClipboard(value);
      onNotify(copied ? "success" : "error", copied ? "RevenueCat customer ID copied to clipboard." : "Could not copy the ID.");
    },
    [onNotify],
  );

  const data = status.data;
  const startDisabled = !data || !data.configured || Boolean(running) || isStarting || (scope === "all_users" && !confirmAllUsers);

  return (
    <div className="space-y-5">
      <SectionCard
        title="RevenueCat historical sync"
        description="Reads each customer's purchase history from RevenueCat and fills in what is missing. Safe to run again: it never duplicates a transaction and never overwrites newer webhook data."
        icon="refresh"
        action={
          <button type="button" onClick={status.reload} disabled={status.isLoading} className="ha-btn ha-btn-secondary ha-btn-sm">
            <Icon name="refresh" size={13} className={status.isLoading ? "animate-spin" : undefined} />
            Refresh
          </button>
        }
      >
        {status.error && !data ? (
          <p role="alert" className="text-[0.8125rem] text-[color:var(--danger)]">
            Could not load the sync status: {status.error}
          </p>
        ) : !data ? (
          <div className="ha-skeleton h-20 w-full" aria-busy="true" />
        ) : (
          <div className="space-y-5">
            <dl className="grid gap-4 sm:grid-cols-3">
              <Fact label="RevenueCat connection">
                {data.configured ? <Badge tone="success">Configured</Badge> : <Badge tone="danger">Not configured</Badge>}
                {!data.configured ? (
                  <span className="mt-1 block text-xs text-[color:var(--text-subtle)]">The server has no RevenueCat secret key, so a backfill cannot run.</span>
                ) : null}
              </Fact>
              <Fact label="Last successful sync">
                {data.lastSuccessfulAt ? formatDateTime(data.lastSuccessfulAt) : "Never"}
                {data.lastSuccessful ? <span className="mt-1 block text-xs text-[color:var(--text-subtle)]">{describeRun(data.lastSuccessful)}</span> : null}
              </Fact>
              <Fact label="Latest run">
                {data.latest ? (
                  <>
                    <Badge tone={backfillTone(data.latest.status)}>{backfillStatusLabel(data.latest.status)}</Badge>
                    <span className="mt-1 block text-xs text-[color:var(--text-subtle)]">Started {formatDateTime(data.latest.startedAt)}</span>
                  </>
                ) : (
                  "No run yet"
                )}
              </Fact>
            </dl>

            {running ? (
              <div role="status" className="flex items-start gap-3 rounded-[var(--radius-md)] bg-[color:var(--info-soft)] p-3 text-[0.8125rem] text-[color:var(--info)]">
                <Icon name="refresh" size={15} className="mt-0.5 animate-spin" />
                <div>
                  <p className="font-medium">A backfill is running.</p>
                  <p className="text-xs">
                    Started {formatDateTime(running.startedAt)} · {describeRun(running)}. This page updates by itself.
                  </p>
                </div>
              </div>
            ) : null}

            {data.latest?.lastError && !running ? (
              <p role="alert" className="rounded-[var(--radius-md)] bg-[color:var(--danger-soft)] p-3 text-[0.8125rem] text-[color:var(--danger)]">
                {data.latest.lastError}
              </p>
            ) : null}

            <div className="space-y-3 border-t border-[color:var(--border)] pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <FilterSelect
                  id="backfill-scope"
                  label="Which accounts to read"
                  value={scope}
                  options={backfillScopeOptions}
                  onChange={(value) => {
                    setScope(value);
                    setConfirmAllUsers(false);
                  }}
                />
                <button type="button" onClick={() => setConfirmOpen(true)} disabled={startDisabled} className="ha-btn ha-btn-primary ha-btn-sm">
                  <Icon name="refresh" size={13} />
                  Start backfill
                </button>
              </div>

              {scope === "all_users" ? (
                <label className="flex items-start gap-2 text-xs text-[color:var(--text-muted)]">
                  <input type="checkbox" checked={confirmAllUsers} onChange={(event) => setConfirmAllUsers(event.target.checked)} className="mt-0.5" />
                  <span>I understand that reading every account makes RevenueCat create an empty customer record for each account it has not seen before.</span>
                </label>
              ) : null}
            </div>

            <div className="rounded-[var(--radius-md)] bg-[color:var(--muted)] p-3 text-xs leading-relaxed text-[color:var(--text-muted)]">
              <p className="mb-1 font-medium text-[color:var(--foreground)]">What a backfill can and cannot recover</p>
              <ul className="list-disc space-y-0.5 pl-4">
                <li>It asks RevenueCat about HealthAge accounts we already know of. RevenueCat's API cannot list all of its customers.</li>
                <li>It brings in each customer&apos;s purchase and renewal dates, status and store transaction ID, and the latest payment of each subscription.</li>
                <li>RevenueCat&apos;s API does not return prices. Amounts exist only for payments delivered by webhook, so older payments show &ldquo;{UNAVAILABLE}&rdquo; for the amount.</li>
                <li>A purchase made while signed out is never attached to an account automatically. It is listed below for review.</li>
              </ul>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Recent runs" icon="history" flush>
        {!data ? (
          <LoadingRows label="Loading runs" />
        ) : data.recent.length === 0 ? (
          <EmptyState icon="history" title="No backfill has been run" description="Runs are listed here, newest first, with what each one did." />
        ) : (
          <ul className="divide-y divide-[color:var(--border)]">
            {data.recent.map((run: BackfillRun) => (
              <li key={run.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3 text-[0.8125rem]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={backfillTone(run.status)}>{backfillStatusLabel(run.status)}</Badge>
                    <span className="text-xs text-[color:var(--text-muted)]">{run.scope === "all_users" ? "Every account" : "Known accounts"}</span>
                  </div>
                  <p className="mt-1 text-xs text-[color:var(--text-subtle)]">{describeRun(run)}</p>
                  {run.lastError ? <p className="mt-0.5 text-xs text-[color:var(--danger)]">{run.lastError}</p> : null}
                </div>
                <div className="shrink-0 text-right text-xs text-[color:var(--text-subtle)]">
                  <p>{formatDateTime(run.startedAt)}</p>
                  <p>{run.triggeredByEmail ?? "System"}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        title="Unmatched RevenueCat customers"
        description="Purchases RevenueCat reported that could not be tied to a HealthAge account. They are kept here, never guessed at."
        icon="users"
        flush
        action={
          <FilterSelect
            id="unmatched-status"
            label="Filter unmatched customers by status"
            value={unmatchedFilter}
            options={unmatchedFilterOptions}
            onChange={(value) => {
              setUnmatchedFilter(value);
              setUnmatchedPage(1);
            }}
          />
        }
      >
        {unmatched.error && !unmatched.data ? (
          <EmptyState
            icon="alert"
            title="Could not load unmatched customers"
            description={unmatched.error}
            action={
              <button type="button" onClick={unmatched.reload} className="ha-btn ha-btn-secondary ha-btn-sm">
                <Icon name="refresh" size={13} />
                Retry
              </button>
            }
          />
        ) : !unmatched.data ? (
          <LoadingRows label="Loading unmatched customers" />
        ) : unmatched.data.total === 0 ? (
          <EmptyState
            icon="badgeCheck"
            title={unmatchedFilter === "open" ? "Nothing needs review" : "No customers in this list"}
            description="Customers appear here when RevenueCat reports a purchase for an ID that is not a HealthAge account."
          />
        ) : (
          <>
            <ul className="divide-y divide-[color:var(--border)]">
              {unmatched.data.items.map((customer) => (
                <li key={customer.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3 text-[0.8125rem]">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={unmatchedTone(customer.status)}>{unmatchedStatusLabel(customer.status)}</Badge>
                      <span className="text-xs text-[color:var(--text-muted)]">{unmatchedReasonLabel(customer.reason)}</span>
                    </div>
                    <p className="mt-1 flex items-start gap-1.5">
                      <span className="ha-mono min-w-0 break-all text-xs">{customer.rcAppUserId}</span>
                      <button type="button" onClick={() => void copyId(customer.rcAppUserId)} aria-label="Copy RevenueCat customer ID" className="ha-btn ha-btn-ghost ha-btn-icon ha-btn-sm -mt-1 shrink-0">
                        <Icon name="copy" size={13} />
                      </button>
                    </p>
                    <p className="mt-0.5 text-xs text-[color:var(--text-subtle)]">
                      {customer.productId ?? UNAVAILABLE} · {customer.eventsCount.toLocaleString()} event{customer.eventsCount === 1 ? "" : "s"} · first seen{" "}
                      {formatDateTime(customer.firstSeenAt)} · last seen {formatDateTime(customer.lastSeenAt)}
                      {customer.purchaseStatus ? ` · purchase ${customer.purchaseStatus}` : ""}
                    </p>
                    {customer.reviewNote ? <p className="mt-1 text-xs text-[color:var(--text-muted)]">Note: {customer.reviewNote}</p> : null}
                  </div>

                  {customer.status !== "matched" ? (
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {customer.status !== "reviewed" ? (
                        <button type="button" onClick={() => { setNote(customer.reviewNote ?? ""); setReviewing({ customer, next: "reviewed" }); }} className="ha-btn ha-btn-secondary ha-btn-sm">
                          Mark reviewed
                        </button>
                      ) : null}
                      {customer.status !== "ignored" ? (
                        <button type="button" onClick={() => { setNote(customer.reviewNote ?? ""); setReviewing({ customer, next: "ignored" }); }} className="ha-btn ha-btn-ghost ha-btn-sm">
                          Ignore
                        </button>
                      ) : null}
                      {customer.status !== "open" ? (
                        <button type="button" onClick={() => { setNote(customer.reviewNote ?? ""); setReviewing({ customer, next: "open" }); }} className="ha-btn ha-btn-ghost ha-btn-sm">
                          Reopen
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <span className="text-xs text-[color:var(--text-subtle)]">Attached to an account when the customer restored the purchase.</span>
                  )}
                </li>
              ))}
            </ul>
            <Pagination
              page={unmatchedPage}
              pageCount={Math.max(1, Math.ceil(unmatched.data.total / unmatchedPageSize))}
              pageSize={unmatchedPageSize}
              from={(unmatchedPage - 1) * unmatchedPageSize + 1}
              to={Math.min(unmatchedPage * unmatchedPageSize, unmatched.data.total)}
              total={unmatched.data.total}
              itemLabel="customer"
              onPageChange={setUnmatchedPage}
              onPageSizeChange={(size) => {
                if (isPageSize(size)) {
                  setUnmatchedPageSize(size);
                  setUnmatchedPage(1);
                }
              }}
            />
          </>
        )}
      </SectionCard>

      <ConfirmDialog
        open={confirmOpen}
        title="Start the RevenueCat backfill?"
        description={
          scope === "all_users"
            ? "This reads every HealthAge account from RevenueCat. It can take a while and runs in the background."
            : "This reads each known HealthAge account's purchase history from RevenueCat. It can take a while and runs in the background."
        }
        warning="It only adds or fills in records. It never deletes a purchase and never overwrites newer webhook data. The action is recorded in the audit log."
        confirmLabel="Start backfill"
        icon="refresh"
        isBusy={isStarting}
        onConfirm={() => void start()}
        onCancel={() => setConfirmOpen(false)}
      />

      <Modal
        open={reviewing !== null}
        onClose={() => {
          if (!isSaving) setReviewing(null);
        }}
        title={reviewing?.next === "ignored" ? "Ignore this customer" : reviewing?.next === "open" ? "Reopen this customer" : "Mark as reviewed"}
        subtitle={reviewing?.customer.rcAppUserId}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReviewing(null)} disabled={isSaving} className="ha-btn ha-btn-secondary">
              Cancel
            </button>
            <button type="button" onClick={() => void saveReview()} disabled={isSaving} className="ha-btn ha-btn-primary">
              {isSaving ? "Saving…" : "Save"}
            </button>
          </div>
        }
      >
        <div className="ha-field">
          <label className="ha-label" htmlFor="unmatched-note">
            Note (optional)
          </label>
          <textarea
            id="unmatched-note"
            value={note}
            maxLength={500}
            rows={3}
            onChange={(event) => setNote(event.target.value)}
            className="ha-input"
            placeholder="For example: asked support to contact the customer."
          />
          <p className="ha-hint">This only records that someone looked. It does not link the purchase to any account.</p>
        </div>
      </Modal>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-[color:var(--text-muted)]">{label}</dt>
      <dd className="mt-1 text-[0.8125rem] text-[color:var(--foreground)]">{children}</dd>
    </div>
  );
}
