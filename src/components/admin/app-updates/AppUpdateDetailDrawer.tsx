"use client";

import { useEffect } from "react";

import { PopupPreviewPanel } from "@/components/admin/app-updates/UpdatePopupPreview";
import { Badge, DetailGroup, DetailRow } from "@/components/admin/subscriptions/shared";
import { Drawer } from "@/components/ui/Drawer";
import { Icon } from "@/components/ui/Icon";
import { Timeline, type TimelineItem } from "@/components/ui/Timeline";
import { useAdminRequest } from "@/hooks/useAdminRequest";
import {
  APP_UPDATE_PLATFORMS,
  canEdit,
  canPublish,
  canWithdraw,
  formFromUpdate,
  historyLabel,
  notificationModeLabel,
  platformLabel,
  platformsSummary,
  statusLabel,
  statusTone,
  updateTypeLabel,
} from "@/lib/admin/appUpdates";
import { formatDateTime } from "@/lib/admin/billing";
import type { AppUpdate, AppUpdateHistoryEntry } from "@/types/appUpdates";

type Props = {
  update: AppUpdate | null;
  onClose: () => void;
  onEdit: (update: AppUpdate) => void;
  onPublish: (update: AppUpdate) => void;
  onWithdraw: (update: AppUpdate) => void;
  onDuplicate: (update: AppUpdate) => void;
  /** Opened from "History": bring the history into view. */
  scrollToHistory?: boolean;
};

const historyTone = (action: string): TimelineItem["tone"] =>
  action.endsWith("published") ? "accent" : action.endsWith("withdrawn") ? "warning" : "neutral";

/** One announcement in full: what it says, where it leads, who did what, and how it looks in the app. */
export function AppUpdateDetailDrawer({ update, onClose, onEdit, onPublish, onWithdraw, onDuplicate, scrollToHistory = false }: Props) {
  // The history is read again whenever the record changed (it was edited, published or withdrawn).
  const history = useAdminRequest<{ items: AppUpdateHistoryEntry[] }>(update ? `admin/app-updates/${update.id}/history?v=${encodeURIComponent(update.updatedAt)}` : null);

  const updateId = update?.id ?? null;
  useEffect(() => {
    if (!scrollToHistory || updateId === null) return;
    // After the drawer has mounted its content.
    const timer = window.setTimeout(() => document.getElementById("app-update-history")?.scrollIntoView({ block: "start" }), 80);
    return () => window.clearTimeout(timer);
  }, [scrollToHistory, updateId]);

  const timeline: TimelineItem[] = (history.data?.items ?? []).map((entry) => ({
    id: entry.id,
    icon: entry.action.endsWith("published") ? "check" : entry.action.endsWith("withdrawn") ? "ban" : "history",
    tone: historyTone(entry.action),
    title: historyLabel(entry.action),
    detail: entry.actorEmail ? `by ${entry.actorEmail}` : null,
    timestamp: entry.createdAt,
    displayTime: formatDateTime(entry.createdAt),
  }));

  return (
    <Drawer
      open={update !== null}
      onClose={onClose}
      size="lg"
      title={update?.title ?? "App update"}
      subtitle={update ? `${platformsSummary(update.platforms)} · ${update.latestVersion}` : undefined}
      eyebrow={update ? <Badge tone={statusTone(update.status)}>{statusLabel(update.status)}</Badge> : undefined}
      footer={
        update ? (
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => onDuplicate(update)} className="ha-btn ha-btn-secondary ha-btn-sm">
              <Icon name="copy" size={13} />
              Duplicate as draft
            </button>
            {canEdit(update) ? (
              <button type="button" onClick={() => onEdit(update)} className="ha-btn ha-btn-secondary ha-btn-sm">
                Edit draft
              </button>
            ) : null}
            {canPublish(update) ? (
              <button type="button" onClick={() => onPublish(update)} className="ha-btn ha-btn-primary ha-btn-sm">
                <Icon name="check" size={13} />
                Publish…
              </button>
            ) : null}
            {canWithdraw(update) ? (
              <button type="button" onClick={() => onWithdraw(update)} className="ha-btn ha-btn-danger ha-btn-sm">
                <Icon name="ban" size={13} />
                Withdraw…
              </button>
            ) : null}
          </div>
        ) : undefined
      }
    >
      {update ? (
        <>
          <DetailGroup title="Update">
            <DetailRow label="Type">
              <Badge tone={update.updateType === "mandatory" ? "warning" : "neutral"}>{updateTypeLabel(update.updateType)}</Badge>
            </DetailRow>
            <DetailRow label="Latest version">{update.latestVersion}</DetailRow>
            <DetailRow label="Minimum version">
              {update.updateType === "mandatory" ? (update.minimumSupportedVersion ?? "Not set yet") : "None (optional update)"}
            </DetailRow>
            <DetailRow label="Platforms">{platformsSummary(update.platforms)}</DetailRow>
            <DetailRow label="Shown to">{notificationModeLabel(update.notificationMode ?? "update_only")}</DetailRow>
            <DetailRow label="Release notes">
              {update.releaseNotes ? <span className="whitespace-pre-line">{update.releaseNotes}</span> : <span className="text-[color:var(--text-subtle)]">None</span>}
            </DetailRow>
          </DetailGroup>

          <DetailGroup title="Update links">
            {APP_UPDATE_PLATFORMS.filter((entry) => update.platforms.includes(entry.id)).map((entry) => (
              <DetailRow key={entry.id} label={platformLabel(entry.id)} mono>
                {update.updateUrls[entry.id] ?? <span className="text-[color:var(--text-subtle)]">{entry.id === "web" ? "None: the web app reloads" : "Not set"}</span>}
              </DetailRow>
            ))}
          </DetailGroup>

          <DetailGroup title="Who and when">
            <DetailRow label="Created">
              {formatDateTime(update.createdAt)} by {update.createdBy.email ?? "an administrator"}
            </DetailRow>
            <DetailRow label="Published">
              {update.publishedAt ? `${formatDateTime(update.publishedAt)} by ${update.publishedBy?.email ?? "an administrator"}` : "Not published"}
            </DetailRow>
            <DetailRow label="Withdrawn">
              {update.withdrawnAt ? `${formatDateTime(update.withdrawnAt)} by ${update.withdrawnBy?.email ?? "an administrator"}` : "Not withdrawn"}
            </DetailRow>
          </DetailGroup>

          <section className="mb-6">
            <h3 className="ha-eyebrow mb-2">Preview</h3>
            <PopupPreviewPanel values={formFromUpdate(update)} />
          </section>

          <section id="app-update-history" aria-label="History">
            <h3 className="ha-eyebrow mb-2">History</h3>
            {history.error && !history.data ? (
              <div role="alert" className="flex flex-col items-start gap-2 text-[0.8125rem] text-[color:var(--danger)]">
                <span>Could not load the history: {history.error}</span>
                <button type="button" onClick={history.reload} className="ha-btn ha-btn-secondary ha-btn-sm">
                  <Icon name="refresh" size={13} />
                  Retry
                </button>
              </div>
            ) : !history.data ? (
              <div aria-busy="true" className="ha-skeleton h-20 w-full">
                <span className="sr-only">Loading history</span>
              </div>
            ) : timeline.length === 0 ? (
              <p className="text-[0.8125rem] text-[color:var(--text-muted)]">Nothing recorded yet.</p>
            ) : (
              <Timeline items={timeline} label="Changes to this update" />
            )}
          </section>
        </>
      ) : null}
    </Drawer>
  );
}
