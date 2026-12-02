"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { Badge, DateRangeFilter, LoadingRows, ProviderCell } from "@/components/admin/subscriptions/shared";
import { TransactionAmount, TransactionAmountDetail, TransactionRefundNote } from "@/components/admin/subscriptions/TransactionCells";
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
  buildTransactionQuery,
  countActiveTransactionFilters,
  defaultTransactionFilters,
  formatDateTime,
  platformOptions,
  providerOptions,
  toneClass,
  transactionKindLabel,
  transactionKindOptions,
  transactionSortOptions,
  transactionStatusLabel,
  transactionStatusOptions,
  transactionStatusTone,
  userLabel,
  type TransactionFilterState,
} from "@/lib/admin/billing";
import { tokenStorageKey } from "@/lib/admin/storage";
import { isPageSize, type PageSize } from "@/lib/admin/users";
import type { BillingFilterOptions, Paged, SandboxMode, TransactionRecord } from "@/types/billing";

const PAGE_SIZE_STORAGE_KEY = "healthage.admin.billing.transactions.pageSize";

type Props = {
  sandbox: SandboxMode;
  products: BillingFilterOptions | null;
  onNotify: (type: "success" | "error", message: string) => void;
};

export function TransactionsPanel({ sandbox, products, onNotify }: Props) {
  const [filters, setFilters] = useState<TransactionFilterState>(defaultTransactionFilters);
  const [pageSize, setPageSize] = useLocalStorageState<PageSize>(PAGE_SIZE_STORAGE_KEY, 25, isPageSize);
  const [isExporting, setIsExporting] = useState(false);

  const debouncedSearch = useDebouncedValue(filters.search);
  const effective = useMemo(() => ({ ...filters, search: debouncedSearch }), [filters, debouncedSearch]);

  const filterKey = `${buildTransactionQuery(effective, sandbox)}|${pageSize}`;
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = useCallback((next: number) => setPageState({ key: filterKey, page: next }), [filterKey]);

  const request = useAdminRequest<Paged<TransactionRecord>>(`admin/billing/transactions?${buildTransactionQuery(effective, sandbox, { page, pageSize })}`);

  const data = request.data;
  const rows = data?.items ?? [];
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const activeFilterCount = countActiveTransactionFilters(effective);

  useEffect(() => {
    if (data && page > pageCount) setPage(pageCount);
  }, [data, page, pageCount, setPage]);

  const productOptions = useMemo<ReadonlyArray<FilterOption<string>>>(
    () => [{ value: "all", label: "All products" }, ...(products?.products ?? []).map((value) => ({ value, label: value }))],
    [products],
  );

  const update = (patch: Partial<TransactionFilterState>) => setFilters((current) => ({ ...current, ...patch }));

  const handleExport = useCallback(async () => {
    const token = window.localStorage.getItem(tokenStorageKey);
    if (!token) {
      onNotify("error", "Session token unavailable. Sign in again.");
      return;
    }
    setIsExporting(true);
    try {
      const text = await callApiText(`admin/billing/transactions/export?${buildTransactionQuery(effective, sandbox)}`, token);
      const started = downloadCsv(csvFilename("healthage-transactions"), text);
      onNotify(started ? "success" : "error", started ? "Transactions export started." : "Could not start the CSV download.");
    } catch (failure) {
      onNotify("error", failure instanceof Error ? failure.message : "Export failed");
    } finally {
      setIsExporting(false);
    }
  }, [effective, sandbox, onNotify]);

  const hasLoadedOnce = data !== null;

  return (
    <SectionCard
      title="Transactions"
      description="Payments, renewals, trials and refunds as the providers reported them. A refund is its own row; the payment it reverses is marked refunded."
      icon="table"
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
            label="Search transactions by user, transaction ID, or provider customer ID"
            placeholder="Search name, email, user ID, transaction ID…"
            value={filters.search}
            onChange={(value) => update({ search: value })}
            resultsLabel={`${total} transactions match`}
            className="min-w-[15rem] flex-1"
          />
          <FilterSelect id="tx-provider" label="Filter by provider" value={filters.provider} options={providerOptions} onChange={(value) => update({ provider: value })} />
          <FilterSelect id="tx-platform" label="Filter by platform" value={filters.platform} options={platformOptions} onChange={(value) => update({ platform: value })} />
          <FilterSelect id="tx-kind" label="Filter by type" value={filters.kind} options={transactionKindOptions} onChange={(value) => update({ kind: value })} />
          <FilterSelect id="tx-status" label="Filter by status" value={filters.status} options={transactionStatusOptions} onChange={(value) => update({ status: value })} />
          <FilterSelect id="tx-product" label="Filter by product" value={filters.product} options={productOptions} onChange={(value) => update({ product: value })} />
          <FilterSelect id="tx-sort" label="Sort transactions" value={filters.sort} options={transactionSortOptions} onChange={(value) => update({ sort: value })} />
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <DateRangeFilter idPrefix="tx-date" label="Date" from={filters.from} to={filters.to} onChange={(range) => update({ from: range.from, to: range.to })} />
          {activeFilterCount > 0 ? (
            <button type="button" onClick={() => setFilters(defaultTransactionFilters)} className="ha-btn ha-btn-ghost ha-btn-sm">
              <Icon name="x" size={12} />
              Clear {activeFilterCount}
            </button>
          ) : null}
        </div>
        <p className="text-xs text-[color:var(--text-subtle)]">
          Amounts are what each provider reported, in the currency charged. Currencies are never added together or converted. Dates are UTC calendar
          days.
        </p>
      </div>

      {request.error && !hasLoadedOnce ? (
        <EmptyState
          icon="alert"
          title="Could not load transactions"
          description={request.error}
          action={
            <button type="button" onClick={request.reload} className="ha-btn ha-btn-secondary ha-btn-sm">
              <Icon name="refresh" size={13} />
              Retry
            </button>
          }
        />
      ) : request.isLoading && !hasLoadedOnce ? (
        <LoadingRows label="Loading transactions" />
      ) : total === 0 ? (
        activeFilterCount > 0 ? (
          <EmptyState
            icon="search"
            title="No transactions match these filters"
            description="Try a different search or widen the filters."
            action={
              <button type="button" onClick={() => setFilters(defaultTransactionFilters)} className="ha-btn ha-btn-secondary ha-btn-sm">
                <Icon name="x" size={13} />
                Clear filters
              </button>
            }
          />
        ) : (
          <EmptyState
            icon="table"
            title="No transactions recorded yet"
            description="Transactions are recorded as Stripe and RevenueCat report payments. Purchases made before this was connected have no recorded amount."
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
              <caption className="sr-only">Transactions. {total} match.</caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Transaction</th>
                  <th scope="col">User</th>
                  <th scope="col">Provider / platform</th>
                  <th scope="col">Product</th>
                  <th scope="col">Type</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap">
                      <time dateTime={row.occurredAt ?? undefined}>{formatDateTime(row.occurredAt)}</time>
                    </td>
                    <td className="max-w-[12rem]">
                      <span className="ha-mono block truncate text-xs" title={row.transactionId}>
                        {row.transactionId}
                      </span>
                    </td>
                    <td className="max-w-[15rem]">
                      {row.user ? (
                        <>
                          <span className="block truncate font-medium">{userLabel(row.user)}</span>
                          <span className="block truncate text-xs text-[color:var(--text-subtle)]">{row.user.email ?? UNAVAILABLE}</span>
                        </>
                      ) : (
                        <Badge tone="warning">No HealthAge account</Badge>
                      )}
                    </td>
                    <td>
                      <ProviderCell provider={row.provider} platform={row.platform} isSandbox={row.isSandbox} />
                    </td>
                    <td className="max-w-[12rem]">
                      <span className="block truncate">{row.productId ?? UNAVAILABLE}</span>
                    </td>
                    <td className="whitespace-nowrap">{transactionKindLabel(row.kind)}</td>
                    <td className="whitespace-nowrap">
                      <TransactionAmount transaction={row} />
                      <TransactionAmountDetail transaction={row} />
                    </td>
                    <td className="max-w-[16rem]">
                      <span className={`ha-badge ${toneClass(transactionStatusTone(row.kind, row.status))}`}>{transactionStatusLabel(row.status)}</span>
                      <TransactionRefundNote transaction={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-[color:var(--border)] lg:hidden">
            {rows.map((row) => (
              <li key={row.id} className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="block truncate text-[0.8125rem] font-semibold">{userLabel(row.user)}</span>
                    <span className="ha-mono block truncate text-xs text-[color:var(--text-subtle)]">{row.transactionId}</span>
                  </div>
                  <span className="shrink-0 text-right text-[0.8125rem]">
                    <TransactionAmount transaction={row} />
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[color:var(--text-muted)]">
                  <ProviderCell provider={row.provider} platform={row.platform} isSandbox={row.isSandbox} />
                  <span>{transactionKindLabel(row.kind)}</span>
                  <span className={`ha-badge ${toneClass(transactionStatusTone(row.kind, row.status))}`}>{transactionStatusLabel(row.status)}</span>
                  <span>{formatDateTime(row.occurredAt)}</span>
                </div>
                <TransactionRefundNote transaction={row} />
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
            itemLabel="transaction"
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}
    </SectionCard>
  );
}
