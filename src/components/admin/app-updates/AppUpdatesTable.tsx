"use client";

import { Badge } from "@/components/admin/subscriptions/shared";
import { Icon } from "@/components/ui/Icon";
import {
  canEdit,
  canPublish,
  canWithdraw,
  platformsSummary,
  statusLabel,
  statusTone,
  updateTypeLabel,
  versionSummary,
} from "@/lib/admin/appUpdates";
import { formatDate, formatDateTime } from "@/lib/admin/billing";
import type { AppUpdate } from "@/types/appUpdates";

export type AppUpdateRowHandlers = {
  onView: (update: AppUpdate) => void;
  onHistory: (update: AppUpdate) => void;
  onEdit: (update: AppUpdate) => void;
  onPublish: (update: AppUpdate) => void;
  onWithdraw: (update: AppUpdate) => void;
};

/** The actions that make sense for this announcement's status: a draft can be edited and published, a published one withdrawn. */
function RowActions({ update, handlers }: { update: AppUpdate; handlers: AppUpdateRowHandlers }) {
  const label = `${update.title} ${update.latestVersion}`;
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      <button type="button" onClick={() => handlers.onView(update)} aria-label={`View ${label}`} className="ha-btn ha-btn-ghost ha-btn-sm">
        <Icon name="eye" size={13} />
        View
      </button>
      {canEdit(update) ? (
        <button type="button" onClick={() => handlers.onEdit(update)} aria-label={`Edit draft ${label}`} className="ha-btn ha-btn-ghost ha-btn-sm">
          Edit
        </button>
      ) : null}
      {canPublish(update) ? (
        <button type="button" onClick={() => handlers.onPublish(update)} aria-label={`Publish ${label}`} className="ha-btn ha-btn-secondary ha-btn-sm">
          <Icon name="check" size={13} />
          Publish
        </button>
      ) : null}
      {canWithdraw(update) ? (
        <button type="button" onClick={() => handlers.onWithdraw(update)} aria-label={`Withdraw ${label}`} className="ha-btn ha-btn-danger ha-btn-sm">
          <Icon name="ban" size={13} />
          Withdraw
        </button>
      ) : null}
      <button type="button" onClick={() => handlers.onHistory(update)} aria-label={`View history of ${label}`} className="ha-btn ha-btn-ghost ha-btn-sm">
        <Icon name="history" size={13} />
        History
      </button>
    </div>
  );
}

/** Who made the announcement live (or dropped it), or who started it. */
function adminOf(update: AppUpdate): string {
  if (update.status === "withdrawn") return update.withdrawnBy?.email ?? update.publishedBy?.email ?? update.createdBy.email ?? "—";
  if (update.status === "published") return update.publishedBy?.email ?? update.createdBy.email ?? "—";
  return update.createdBy.email ?? "—";
}

function adminCaption(update: AppUpdate): string {
  return update.status === "withdrawn" ? "withdrew" : update.status === "published" ? "published" : "created";
}

/** The list of announcements: a table on wide screens, cards on narrow ones. Presentational; the page owns the data and the actions. */
export function AppUpdatesTable({ items, handlers }: { items: AppUpdate[]; handlers: AppUpdateRowHandlers }) {
  return (
    <>
      <div className="ha-scroll hidden overflow-auto lg:block">
        <table className="ha-table ha-table-zebra">
          <caption className="sr-only">App update announcements, newest first.</caption>
          <thead>
            <tr>
              <th scope="col">Update</th>
              <th scope="col">Platforms</th>
              <th scope="col">Type</th>
              <th scope="col">Status</th>
              <th scope="col">Created</th>
              <th scope="col">Published</th>
              <th scope="col">Admin</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((update) => (
              <tr key={update.id}>
                <td className="max-w-[16rem]">
                  <span className="block truncate font-medium">{update.title}</span>
                  <span className="block truncate text-xs text-[color:var(--text-subtle)]">{versionSummary(update)}</span>
                </td>
                <td className="max-w-[14rem]">{platformsSummary(update.platforms)}</td>
                <td>
                  <Badge tone={update.updateType === "mandatory" ? "warning" : "neutral"}>{updateTypeLabel(update.updateType)}</Badge>
                  {update.notificationMode === "announce_to_all" ? (
                    <span className="mt-1 block whitespace-nowrap text-xs text-[color:var(--text-subtle)]">Shown to everyone</span>
                  ) : null}
                </td>
                <td>
                  <Badge tone={statusTone(update.status)}>{statusLabel(update.status)}</Badge>
                </td>
                <td className="whitespace-nowrap">
                  <time dateTime={update.createdAt} title={formatDateTime(update.createdAt)}>
                    {formatDate(update.createdAt)}
                  </time>
                </td>
                <td className="whitespace-nowrap">
                  {update.publishedAt ? (
                    <time dateTime={update.publishedAt} title={formatDateTime(update.publishedAt)}>
                      {formatDate(update.publishedAt)}
                    </time>
                  ) : (
                    <span className="text-[color:var(--text-subtle)]">Not published</span>
                  )}
                </td>
                <td className="max-w-[13rem]">
                  <span className="block truncate">{adminOf(update)}</span>
                  <span className="block text-xs text-[color:var(--text-subtle)]">{adminCaption(update)}</span>
                </td>
                <td>
                  <RowActions update={update} handlers={handlers} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-[color:var(--border)] lg:hidden">
        {items.map((update) => (
          <li key={update.id} className="px-4 py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-[0.875rem] font-medium">{update.title}</p>
                <p className="mt-0.5 text-xs text-[color:var(--text-subtle)]">
                  {versionSummary(update)} · {platformsSummary(update.platforms)}
                </p>
              </div>
              <Badge tone={statusTone(update.status)}>{statusLabel(update.status)}</Badge>
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[color:var(--text-muted)]">
              <Badge tone={update.updateType === "mandatory" ? "warning" : "neutral"}>{updateTypeLabel(update.updateType)}</Badge>
              {update.notificationMode === "announce_to_all" ? <span>Shown to everyone</span> : null}
              <span>Created {formatDate(update.createdAt)}</span>
              <span>{update.publishedAt ? `Published ${formatDate(update.publishedAt)}` : "Not published"}</span>
              <span>
                {adminCaption(update)} by {adminOf(update)}
              </span>
            </p>
            <div className="mt-2.5">
              <RowActions update={update} handlers={handlers} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
