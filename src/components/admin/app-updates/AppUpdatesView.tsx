"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { AppUpdateDetailDrawer } from "@/components/admin/app-updates/AppUpdateDetailDrawer";
import { AppUpdateFormDialog } from "@/components/admin/app-updates/AppUpdateFormDialog";
import { AppUpdatesListBody } from "@/components/admin/app-updates/AppUpdatesListBody";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FilterSelect } from "@/components/ui/FilterSelect";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { SectionCard } from "@/components/ui/Section";
import { useAdminRequest, useDebouncedValue } from "@/hooks/useAdminRequest";
import { useLocalStorageState } from "@/hooks/useLocalStorageState";
import { ApiRequestError, callApi } from "@/lib/admin/api";
import {
  buildConfirmation,
  buildListQuery,
  conflictMessage,
  defaultFilters,
  duplicateAsDraft,
  emptyForm,
  fieldErrorsFrom,
  formFromUpdate,
  platformFilterOptions,
  statusOptions,
  toRequestBody,
  validateForm,
  type AppUpdateFilters,
} from "@/lib/admin/appUpdates";
import { tokenStorageKey } from "@/lib/admin/storage";
import { isPageSize, type PageSize } from "@/lib/admin/users";
import type {
  AppUpdate,
  AppUpdateFormErrors,
  AppUpdateFormValues,
  AppUpdateList,
  AppUpdateOptions,
} from "@/types/appUpdates";

/**
 * App Updates.
 *
 * An administrator publishes an update announcement here and every installed app of the targeted platforms is told about it the
 * next time it checks: an optional update is a popup people can dismiss, a mandatory one holds people below its minimum version
 * at an "Update required" screen. Withdrawing it takes it back. No deployment and no new app build is involved.
 *
 * Publishing and withdrawing always ask first and say who will be affected. Nothing here publishes by itself.
 */

const PAGE_SIZE_STORAGE_KEY = "healthage.admin.appUpdates.pageSize";

type Props = {
  onNotify: (type: "success" | "error", message: string) => void;
};

type FormState = {
  /** A new key remounts the form, so it always starts from the record it was opened for. */
  key: number;
  mode: "create" | "edit";
  editingId: string | null;
  baseline: AppUpdateFormValues;
  serverErrors: AppUpdateFormErrors;
  generalError: string | null;
};

type ConfirmState = { kind: "publish" | "withdraw"; update: AppUpdate } | null;

async function send<T>(method: "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
  const token = window.localStorage.getItem(tokenStorageKey);
  if (!token) throw new Error("Session token unavailable. Sign in again.");
  return callApi<T>(
    path,
    {
      method,
      ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    },
    token
  );
}

export function AppUpdatesView({ onNotify }: Props) {
  const [filters, setFilters] = useState<AppUpdateFilters>(defaultFilters);
  const [pageSize, setPageSize] = useLocalStorageState<PageSize>(PAGE_SIZE_STORAGE_KEY, 25, isPageSize);
  const debouncedSearch = useDebouncedValue(filters.search);
  const effective = useMemo(() => ({ ...filters, search: debouncedSearch }), [filters, debouncedSearch]);

  // A change to what is asked for starts again at page one, decided before the request is made.
  const filterKey = `${buildListQuery(effective, 1, pageSize)}`;
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = useCallback((next: number) => setPageState({ key: filterKey, page: next }), [filterKey]);

  const list = useAdminRequest<AppUpdateList>(`admin/app-updates?${buildListQuery(effective, page, pageSize)}`);
  const options = useAdminRequest<AppUpdateOptions>("admin/app-updates/options");

  const data = list.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const hasLoadedOnce = data !== null;
  const hasFilters = filters.status !== "all" || filters.platform !== "all" || filters.search.trim() !== "";

  useEffect(() => {
    if (data && page > pageCount) setPage(pageCount);
  }, [data, page, pageCount, setPage]);

  const [selected, setSelected] = useState<{ update: AppUpdate; history: boolean } | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [isBusy, setIsBusy] = useState(false);

  // The drawer shows the freshest copy of the record: the list's, once it has been reloaded.
  const current = selected ? (items.find((item) => item.id === selected.update.id) ?? selected.update) : null;

  const openForm = useCallback((state: Omit<FormState, "key" | "serverErrors" | "generalError"> & Partial<Pick<FormState, "serverErrors" | "generalError">>) => {
    setForm((previous) => ({ serverErrors: {}, generalError: null, ...state, key: (previous?.key ?? 0) + 1 }));
  }, []);

  const handlers = {
    onView: (update: AppUpdate) => setSelected({ update, history: false }),
    onHistory: (update: AppUpdate) => setSelected({ update, history: true }),
    onEdit: (update: AppUpdate) => {
      setSelected(null);
      openForm({ mode: "edit", editingId: update.id, baseline: formFromUpdate(update) });
    },
    onPublish: (update: AppUpdate) => {
      // Publishing needs what a draft may still lack (a link for every platform, a minimum for a mandatory update). If something
      // is missing, open the draft with the gaps marked instead of sending a request that would only be refused.
      const missing = validateForm(formFromUpdate(update), { forPublish: true });
      if (Object.keys(missing).length > 0) {
        setSelected(null);
        openForm({
          mode: "edit",
          editingId: update.id,
          baseline: formFromUpdate(update),
          serverErrors: missing,
          generalError: "This draft is not ready to publish yet. Complete the marked fields, save, then publish.",
        });
        return;
      }
      setConfirm({ kind: "publish", update });
    },
    onWithdraw: (update: AppUpdate) => setConfirm({ kind: "withdraw", update }),
  };

  async function saveDraft(values: AppUpdateFormValues): Promise<boolean> {
    if (!form) return false;
    setIsBusy(true);
    setForm({ ...form, serverErrors: {}, generalError: null });
    try {
      const saved =
        form.mode === "create"
          ? await send<AppUpdate>("POST", "admin/app-updates", toRequestBody(values))
          : await send<AppUpdate>("PATCH", `admin/app-updates/${form.editingId}`, toRequestBody(values));
      onNotify("success", form.mode === "create" ? "Draft saved. It is not live until you publish it." : "Draft updated.");
      list.reload();
      return true;
    } catch (failure) {
      const fields = failure instanceof ApiRequestError ? fieldErrorsFrom(failure.details) : null;
      setForm((previous) =>
        previous
          ? {
              ...previous,
              serverErrors: fields ?? {},
              generalError: fields ? "The server did not accept some fields. They are marked below." : failure instanceof Error ? failure.message : "Could not save the draft.",
            }
          : previous
      );
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  async function runConfirmed(): Promise<void> {
    if (!confirm) return;
    const { kind, update } = confirm;
    setIsBusy(true);
    try {
      const result = await send<AppUpdate>("POST", `admin/app-updates/${update.id}/${kind}`);
      onNotify(
        "success",
        kind === "publish"
          ? `Published “${result.title}”. Apps will be told about it the next time they check for updates.`
          : `Withdrawn “${result.title}”. Apps stop being told about it on their next check.`
      );
      setConfirm(null);
      setSelected((previous) => (previous ? { ...previous, update: result } : previous));
      list.reload();
    } catch (failure) {
      const details = failure instanceof ApiRequestError ? failure.details : null;
      const conflict = conflictMessage(details);
      const fields = fieldErrorsFrom(details);
      onNotify(
        "error",
        conflict ?? (fields ? `Cannot publish yet: ${Object.values(fields)[0]}` : failure instanceof Error ? failure.message : "The request failed.")
      );
      setConfirm(null);
      list.reload();
    } finally {
      setIsBusy(false);
    }
  }

  const confirmCopy = confirm ? buildConfirmation(confirm.kind, confirm.update) : null;

  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-xs leading-relaxed text-[color:var(--text-subtle)]">
        Publishing tells the installed apps of the chosen platforms about a new version the next time they check (when they open, and when they come back to the
        foreground). It does not release a build: only publish a version that people can already install. Each platform can have one published update at a time.
      </p>

      <SectionCard
        title="App updates"
        description="Drafts, published updates and the ones that were withdrawn, newest first."
        icon="download"
        flush
        action={
          <div className="flex items-center gap-2">
            <button type="button" onClick={list.reload} disabled={list.isLoading} className="ha-btn ha-btn-secondary ha-btn-sm">
              <Icon name="refresh" size={13} className={list.isLoading ? "animate-spin" : undefined} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => openForm({ mode: "create", editingId: null, baseline: emptyForm() })}
              className="ha-btn ha-btn-primary ha-btn-sm"
            >
              <Icon name="plus" size={13} />
              New update
            </button>
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-[color:var(--border)] px-5 py-3">
          <SearchInput
            label="Search updates by title or version"
            placeholder="Search title or version…"
            value={filters.search}
            onChange={(value) => setFilters((currentFilters) => ({ ...currentFilters, search: value }))}
            resultsLabel={`${total} updates match`}
            className="min-w-[15rem] flex-1"
          />
          <FilterSelect
            id="app-update-status"
            label="Filter by status"
            value={filters.status}
            options={statusOptions}
            onChange={(value) => setFilters((currentFilters) => ({ ...currentFilters, status: value }))}
          />
          <FilterSelect
            id="app-update-platform"
            label="Filter by platform"
            value={filters.platform}
            options={platformFilterOptions}
            onChange={(value) => setFilters((currentFilters) => ({ ...currentFilters, platform: value }))}
          />
          {hasFilters ? (
            <button type="button" onClick={() => setFilters(defaultFilters)} className="ha-btn ha-btn-ghost ha-btn-sm">
              <Icon name="x" size={12} />
              Clear
            </button>
          ) : null}
        </div>

        <AppUpdatesListBody
          request={list}
          hasFilters={hasFilters}
          handlers={handlers}
          onClearFilters={() => setFilters(defaultFilters)}
          onCreate={() => openForm({ mode: "create", editingId: null, baseline: emptyForm() })}
          footer={
            <Pagination
              page={page}
              pageCount={pageCount}
              pageSize={pageSize}
              from={(page - 1) * pageSize + 1}
              to={Math.min(page * pageSize, total)}
              total={total}
              itemLabel="update"
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          }
        />
      </SectionCard>

      <AppUpdateDetailDrawer
        update={current}
        scrollToHistory={selected?.history ?? false}
        onClose={() => setSelected(null)}
        onEdit={handlers.onEdit}
        onPublish={(update) => {
          setSelected(null);
          handlers.onPublish(update);
        }}
        onWithdraw={(update) => {
          setSelected(null);
          handlers.onWithdraw(update);
        }}
        onDuplicate={(update) => {
          setSelected(null);
          openForm({ mode: "create", editingId: null, baseline: duplicateAsDraft(update) });
        }}
      />

      {form ? (
        <AppUpdateFormDialog
          key={form.key}
          mode={form.mode}
          baseline={form.baseline}
          options={options.data}
          isBusy={isBusy}
          serverErrors={form.serverErrors}
          generalError={form.generalError}
          onSave={saveDraft}
          onClose={() => setForm(null)}
        />
      ) : null}

      {confirmCopy ? (
        <ConfirmDialog
          open
          title={confirmCopy.title}
          description={confirmCopy.description}
          warning={confirmCopy.warning}
          confirmLabel={confirmCopy.confirmLabel}
          tone={confirmCopy.tone}
          icon={confirm?.kind === "publish" ? "check" : "ban"}
          isBusy={isBusy}
          onConfirm={() => void runConfirmed()}
          onCancel={() => (isBusy ? undefined : setConfirm(null))}
        />
      ) : null}
    </div>
  );
}
