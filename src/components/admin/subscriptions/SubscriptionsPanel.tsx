"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { SubscriptionDetailDrawer } from "@/components/admin/subscriptions/SubscriptionDetailDrawer";
import {
  DateRangeFilter,
  LoadingRows,
  ProviderCell,
  SubscriptionStatusBadge,
  Badge,
} from "@/components/admin/subscriptions/shared";
import { FilterSelect, type FilterOption } from "@/components/ui/FilterSelect";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { EmptyState, SectionCard } from "@/components/ui/Section";
import { useAdminRequest, useDebouncedValue } from "@/hooks/useAdminRequest";
import { useLocalStorageState } from "@/hooks/useLocalStorageState";
import { callApiText } from "@/lib/admin/api";
import { canExportCsv, csvFilename, downloadCsv } from "@/lib/admin/analytics/csv";
import {
  UNAVAILABLE,
  buildSubscriptionQuery,
  countActiveSubscriptionFilters,
  defaultSubscriptionFilters,
  formatDate,
  formatDateTime,
  platformOptions,
  providerOptions,
  renewalCaption,
  subscriptionPrice,
  subscriptionSortOptions,
  subscriptionStatusOptions,
  userLabel,
  type SubscriptionFilterState,
} from "@/lib/admin/billing";
import { tokenStorageKey } from "@/lib/admin/storage";
import { isPageSize, type PageSize } from "@/lib/admin/users";
import type { BillingFilterOptions, Paged, SandboxMode, SubscriptionRecord } from "@/types/billing";

const PAGE_SIZE_STORAGE_KEY = "healthage.admin.billing.subscriptions.pageSize";

type Props = {
  sandbox: SandboxMode;
  products: BillingFilterOptions | null;
  onNotify: (type: "success" | "error", message: string) => void;
};

export function SubscriptionsPanel({ sandbox, products, onNotify }: Props) {
  const [filters, setFilters] = useState<SubscriptionFilterState>(defaultSubscriptionFilters);
  const [pageSize, setPageSize] = useLocalStorageState<PageSize>(PAGE_SIZE_STORAGE_KEY, 25, isPageSize);
  const [selected, setSelected] = useState<{ provider: string; id: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Typing is one request after a pause, not one per key.
  const debouncedSearch = useDebouncedValue(filters.search);
  const effective = useMemo(() => ({ ...filters, search: debouncedSearch }), [filters, debouncedSearch]);

  // Any change to what is asked for starts again at page one — decided here, before the request is made, so a new
  // filter never asks for "page 3 of the new result".
  const filterKey = `${buildSubscriptionQuery(effective, sandbox)}|${pageSize}`;
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = useCallback((next: number) => setPageState({ key: filterKey, page: next }), [filterKey]);

  const path = `admin/billing/subscriptions?${buildSubscriptionQuery(effective, sandbox, { page, pageSize })}`;
  const request = useAdminRequest<Paged<SubscriptionRecord>>(path);

  const data = request.data;
  const rows = data?.items ?? [];
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const activeFilterCount = countActiveSubscriptionFilters(effective);

  // A page past the end (rows were removed, or the filters narrowed) falls back to the last real page.
  useEffect(() => {
    if (data && page > pageCount) setPage(pageCount);
  }, [data, page, pageCount, setPage]);

  const productOptions = useMemo<ReadonlyArray<FilterOption<string>>>(
    () => [{ value: "all", label: "All products" }, ...(products?.products ?? []).map((value) => ({ value, label: value }))],
    [products],
  );

  const update = (patch: Partial<SubscriptionFilterState>) => setFilters((current) => ({ ...current, ...patch }));

  const handleExport = useCallback(async () => {
    const token = window.localStorage.getItem(tokenStorageKey);
    if (!token) {
      onNotify("error", "Session token unavailable. Sign in again.");
      return;
    }
    setIsExporting(true);
    try {
      // The server builds the file from the same filters, so it holds every matching row — not only this page.
      const text = await callApiText(`admin/billing/subscriptions/export?${buildSubscriptionQuery(effective, sandbox)}`, token);
      const started = downloadCsv(csvFilename("healthage-subscriptions"), text);
      onNotify(started ? "success" : "error", started ? "Subscriptions export started." : "Could not start the CSV download.");
    } catch (failure) {
      onNotify("error", failure instanceof Error ? failure.message : "Export failed");
    } finally {
      setIsExporting(false);
    }
  }, [effective, sandbox, onNotify]);

  const hasLoadedOnce = data !== null;

  return (
    <>
      <SectionCard
        title="Subscriptions"
        description="Stripe (web, Windows) and RevenueCat (iOS, Android, macOS) purchases in one list. Each record keeps its own provider."
        icon="creditCard"
        flush
        action={
          <div className="flex items-center gap-2">
            {canExportCsv() ? (
              <button type="button" onClick={() => void handleExport()} disabled={isExporting || total === 0} className="ha-btn ha-btn-secondary ha-btn-sm">
                <Icon name="download" size={13} className={isExporting ? "animate-pulse" : undefined} />
                {isExporting ? "Exporting…" : `Export ${total.toLocaleString()}`}
              </button>
            ) : null}
            <button type="button" onClick={request.reload} disabled={request.isLoading} className="ha-btn ha-btn-secondary ha-btn-sm">
              <Icon name="refresh" size={13} className={request.isLoading ? "animate-spin" : undefined} />
              Refresh
            </button>
          </div>
        }
      >
        <div className="space-y-3 border-b border-[color:var(--border)] px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              label="Search subscriptions by user name, email, user ID, or provider ID"
              placeholder="Search name, email, user ID, provider ID…"
              value={filters.search}
              onChange={(value) => update({ search: value })}
              resultsLabel={`${total} subscriptions match`}
              className="min-w-[15rem] flex-1"
            />
            <FilterSelect id="sub-provider" label="Filter by provider" value={filters.provider} options={providerOptions} onChange={(value) => update({ provider: value })} />
            <FilterSelect id="sub-platform" label="Filter by platform" value={filters.platform} options={platformOptions} onChange={(value) => update({ platform: value })} />
            <FilterSelect id="sub-status" label="Filter by status" value={filters.status} options={subscriptionStatusOptions} onChange={(value) => update({ status: value })} />
            <FilterSelect id="sub-product" label="Filter by product" value={filters.product} options={productOptions} onChange={(value) => update({ product: value })} />
            <FilterSelect id="sub-sort" label="Sort subscriptions" value={filters.sort} options={subscriptionSortOptions} onChange={(value) => update({ sort: value })} />
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <DateRangeFilter
              idPrefix="sub-purchased"
              label="Purchased"
              from={filters.purchasedFrom}
              to={filters.purchasedTo}
              onChange={(range) => update({ purchasedFrom: range.from, purchasedTo: range.to })}
            />
            <DateRangeFilter
              idPrefix="sub-expires"
              label="Expires"
              from={filters.expiresFrom}
              to={filters.expiresTo}
              onChange={(range) => update({ expiresFrom: range.from, expiresTo: range.to })}
            />
            {activeFilterCount > 0 ? (
              <button type="button" onClick={() => setFilters(defaultSubscriptionFilters)} className="ha-btn ha-btn-ghost ha-btn-sm">
                <Icon name="x" size={12} />
                Clear {activeFilterCount}
              </button>
            ) : null}
          </div>
          <p className="text-xs text-[color:var(--text-subtle)]">Dates are UTC calendar days. A purchase date the provider never reported is excluded by a purchase-date filter.</p>
        </div>

        {request.error && !hasLoadedOnce ? (
          <EmptyState
            icon="alert"
            title="Could not load subscriptions"
            description={request.error}
            action={
              <button type="button" onClick={request.reload} className="ha-btn ha-btn-secondary ha-btn-sm">
                <Icon name="refresh" size={13} />
                Retry
              </button>
            }
          />
        ) : request.isLoading && !hasLoadedOnce ? (
          <LoadingRows label="Loading subscriptions" />
        ) : total === 0 ? (
          activeFilterCount > 0 ? (
            <EmptyState
              icon="search"
              title="No subscriptions match these filters"
              description="Try a different search or widen the filters."
              action={
                <button type="button" onClick={() => setFilters(defaultSubscriptionFilters)} className="ha-btn ha-btn-secondary ha-btn-sm">
                  <Icon name="x" size={13} />
                  Clear filters
                </button>
              }
            />
          ) : (
            <EmptyState
              icon="creditCard"
              title="No subscriptions recorded yet"
              description="Purchases appear here as Stripe and RevenueCat report them. For RevenueCat purchases made before this was connected, run a historical sync from the Sync tab."
            />
          )
        ) : (
          <div className={request.isLoading ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={request.isLoading}>
            {request.error ? (
              <p role="alert" className="border-b border-[color:var(--border)] px-5 py-2 text-xs text-[color:var(--danger)]">
                Could not refresh: {request.error}. Showing the last result.
              </p>
            ) : null}

            <div className="ha-scroll hidden max-h-[calc(100vh-26rem)] min-h-[16rem] overflow-auto lg:block">
              <table className="ha-table ha-table-zebra">
                <caption className="sr-only">Subscriptions. {total} match. Press Enter on a row to open its details.</caption>
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Provider / platform</th>
                    <th scope="col">Status</th>
                    <th scope="col">Purchased</th>
                    <th scope="col">Renews / expires</th>
                    <th scope="col">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={`${row.provider}:${row.id}`}
                      tabIndex={0}
                      aria-label={`${userLabel(row.user)}, ${row.productId ?? "unknown plan"}, ${row.status}. Press Enter to view details.`}
                      onClick={() => setSelected({ provider: row.provider, id: row.id })}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelected({ provider: row.provider, id: row.id });
                        }
                      }}
                      className="ha-table-row-hover cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[color:var(--accent)]"
                    >
                      <td className="max-w-[16rem]">
                        {row.user ? (
                          <>
                            <span className="block truncate font-medium">{userLabel(row.user)}</span>
                            <span className="block truncate text-xs text-[color:var(--text-subtle)]">{row.user.email ?? UNAVAILABLE}</span>
                          </>
                        ) : (
                          <Badge tone="warning">No HealthAge account</Badge>
                        )}
                      </td>
                      <td className="max-w-[14rem]">
                        <span className="block truncate">{row.productId ?? UNAVAILABLE}</span>
                        {row.entitlementId ? <span className="block truncate text-xs text-[color:var(--text-subtle)]">{row.entitlementId}</span> : null}
                      </td>
                      <td>
                        <ProviderCell provider={row.provider} platform={row.platform} isSandbox={row.isSandbox} />
                      </td>
                      <td>
                        <SubscriptionStatusBadge subscription={row} />
                      </td>
                      <td className="whitespace-nowrap">
                        <time dateTime={row.purchasedAt ?? undefined} title={formatDateTime(row.purchasedAt)}>
                          {formatDate(row.purchasedAt)}
                        </time>
                      </td>
                      <td className="whitespace-nowrap">
                        <time dateTime={row.expiresAt ?? undefined} title={formatDateTime(row.expiresAt)}>
                          {formatDate(row.expiresAt)}
                        </time>
                        <span className="block text-xs text-[color:var(--text-subtle)]">{renewalCaption(row)}</span>
                      </td>
                      <td className="whitespace-nowrap">{subscriptionPrice(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-[color:var(--border)] lg:hidden">
              {rows.map((row) => (
                <li key={`${row.provider}:${row.id}`} className="px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelected({ provider: row.provider, id: row.id })}
                      aria-label={`View details for ${userLabel(row.user)}`}
                      className="ha-tap-target min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--accent)]"
                    >
                      <span className="block truncate text-[0.8125rem] font-semibold">{userLabel(row.user)}</span>
                      <span className="block truncate text-xs text-[color:var(--text-subtle)]">{row.user?.email ?? row.productId ?? UNAVAILABLE}</span>
                    </button>
                    <SubscriptionStatusBadge subscription={row} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[color:var(--text-muted)]">
                    <ProviderCell provider={row.provider} platform={row.platform} isSandbox={row.isSandbox} />
                    <span>{row.productId ?? UNAVAILABLE}</span>
                    <span>
                      {renewalCaption(row)} · {formatDate(row.expiresAt)}
                    </span>
                    <span>{subscriptionPrice(row)}</span>
                  </div>
                </li>
              ))}
            </ul>

            <Pagination
              page={Math.min(page, pageCount)}
              pageCount={pageCount}
              pageSize={pageSize}
              from={total === 0 ? 0 : (page - 1) * pageSize + 1}
              to={Math.min(page * pageSize, total)}
              total={total}
              itemLabel="subscription"
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </div>
        )}
      </SectionCard>

      <SubscriptionDetailDrawer selected={selected} onClose={() => setSelected(null)} onNotify={onNotify} />
    </>
  );
}
