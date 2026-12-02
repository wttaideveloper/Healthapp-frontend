"use client";

import type { ReactNode } from "react";

import { AppUpdatesTable, type AppUpdateRowHandlers } from "@/components/admin/app-updates/AppUpdatesTable";
import { LoadingRows } from "@/components/admin/subscriptions/shared";
import { Icon } from "@/components/ui/Icon";
import { EmptyState } from "@/components/ui/Section";
import type { AppUpdateList } from "@/types/appUpdates";

type Props = {
  /** What the list request knows right now. */
  request: { data: AppUpdateList | null; error: string | null; isLoading: boolean; reload: () => void };
  /** Whether a filter or a search is narrowing the list (an empty answer then means "no match", not "none yet"). */
  hasFilters: boolean;
  handlers: AppUpdateRowHandlers;
  onClearFilters: () => void;
  onCreate: () => void;
  /** Pagination, shown under a populated list. */
  footer?: ReactNode;
};

/** The list, or why there is none: loading, could not load, nothing matches, nothing yet. */
export function AppUpdatesListBody({ request, hasFilters, handlers, onClearFilters, onCreate, footer }: Props) {
  const data = request.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const hasLoadedOnce = data !== null;

  if (request.error && !hasLoadedOnce) {
    return (
      <EmptyState
        icon="alert"
        title="Could not load app updates"
        description={request.error}
        action={
          <button type="button" onClick={request.reload} className="ha-btn ha-btn-secondary ha-btn-sm">
            <Icon name="refresh" size={13} />
            Retry
          </button>
        }
      />
    );
  }

  if (request.isLoading && !hasLoadedOnce) return <LoadingRows label="Loading app updates" />;

  if (total === 0) {
    return hasFilters ? (
      <EmptyState
        icon="search"
        title="No updates match these filters"
        description="Try a different search or widen the filters."
        action={
          <button type="button" onClick={onClearFilters} className="ha-btn ha-btn-secondary ha-btn-sm">
            <Icon name="x" size={13} />
            Clear filters
          </button>
        }
      />
    ) : (
      <EmptyState
        icon="download"
        title="No app updates yet"
        description="Create a draft to announce a new version. Nothing reaches the apps until you publish it."
        action={
          <button type="button" onClick={onCreate} className="ha-btn ha-btn-primary ha-btn-sm">
            <Icon name="plus" size={13} />
            New update
          </button>
        }
      />
    );
  }

  return (
    <div className={request.isLoading ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={request.isLoading}>
      {request.error ? (
        <p role="alert" className="border-b border-[color:var(--border)] px-5 py-2 text-xs text-[color:var(--danger)]">
          Could not refresh: {request.error}. Showing the last result.
        </p>
      ) : null}
      <AppUpdatesTable items={items} handlers={handlers} />
      {footer}
    </div>
  );
}
