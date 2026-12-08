"use client";

import { useState } from "react";

import {
  APP_UPDATE_PLATFORMS,
  buildPopupPreview,
  platformLabel,
  type PopupPreview,
} from "@/lib/admin/appUpdates";
import type { AppUpdateFormValues, AppUpdatePlatform } from "@/types/appUpdates";

/**
 * What the update popup looks like in the app, drawn from a preview model. Presentational only: the buttons are not live.
 * "required" is the full-screen Update required (no way to dismiss it); "available" is the card with Later; "whats-new" is
 * the card for people who already have the latest version.
 */
export function UpdatePopupPreview({ preview }: { preview: PopupPreview }) {
  const required = preview.kind === "required";
  const whatsNew = preview.kind === "whats-new";

  return (
    <div
      aria-label={required ? "Preview: update required screen" : whatsNew ? "Preview: what's new card" : "Preview: update available card"}
      role="group"
      className={`rounded-xl p-3 ${required ? "bg-[#0c1627]" : "bg-[color:var(--muted)]"}`}
    >
      <div
        className={`mx-auto w-full max-w-[22rem] rounded-2xl bg-white p-4 text-left shadow-md ${
          required ? "border-[1.5px] border-[#f0b44c]" : "border border-[#e6ecf2]"
        }`}
      >
        {preview.label ? (
          <p className="mb-1 text-xs font-bold text-[#0b7daa]" data-preview="label">
            {preview.label}
          </p>
        ) : null}
        <p className="text-[0.9375rem] font-bold text-[#182a4e]" data-preview="title">
          {preview.title}
        </p>
        {preview.message ? (
          <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-[#556579]" data-preview="message">
            {preview.message}
          </p>
        ) : null}

        {preview.latestVersionLine ? (
          <p className="mt-3 rounded-lg border border-[#e6ecf2] bg-[#f9fbfe] px-3 py-1.5 text-xs font-bold text-[#1f3860]" data-preview="version">
            {preview.latestVersionLine}
          </p>
        ) : null}

        {preview.releaseNotes ? (
          <div className="mt-3">
            {whatsNew ? null : <p className="text-xs font-bold text-[#1f3860]">What&apos;s new</p>}
            <p className="mt-1 max-h-24 overflow-y-auto whitespace-pre-line text-xs leading-relaxed text-[#566478]" data-preview="notes">
              {preview.releaseNotes}
            </p>
          </div>
        ) : null}

        <div className={`mt-4 flex items-center gap-2 ${required ? "flex-col-reverse" : "justify-end"}`}>
          {preview.dismissButton ? (
            <span className="rounded-lg px-3 py-2 text-[0.8125rem] font-medium text-[#4b5a70]" data-preview="dismiss">
              {preview.dismissButton}
            </span>
          ) : null}
          <span
            className={`rounded-full bg-gradient-to-r from-[#0f9ad1] to-[#2d579d] px-5 py-2.5 text-center text-sm font-bold text-white ${
              required ? "w-full" : ""
            }`}
            data-preview="primary"
          >
            {preview.primaryButton}
          </span>
          {preview.secondaryButton ? (
            <span className="px-3 py-1.5 text-[0.8125rem] font-medium text-[#4b5a70]" data-preview="secondary">
              {preview.secondaryButton}
            </span>
          ) : null}
        </div>
      </div>

      <p className="mt-2 text-center text-xs text-[color:var(--text-muted)]" data-preview="destination">
        {preview.destination}
      </p>
      {required ? (
        <p className="mt-1 text-center text-xs text-[color:var(--text-subtle)]">This screen has no close button: the app cannot be used until the person updates.</p>
      ) : null}
    </div>
  );
}

type PanelProps = {
  values: AppUpdateFormValues;
  /** The platform shown first. Defaults to the first selected one. */
  initialPlatform?: AppUpdatePlatform | null;
};

/**
 * The preview with its two choices: which platform's link the update button leads to, and, when it makes a difference, which
 * version the person has: below the minimum (a mandatory update's full screen), older but supported (the card that can be
 * postponed) or already up to date (an announcement to everyone's "What's new").
 */
export function PopupPreviewPanel({ values, initialPlatform = null }: PanelProps) {
  const [chosenPlatform, setChosenPlatform] = useState<AppUpdatePlatform | null>(initialPlatform);
  const [installed, setInstalled] = useState<"below-minimum" | "older" | "latest">("below-minimum");

  // A platform that was deselected after being previewed is replaced by the first one still selected.
  const platform =
    chosenPlatform && values.platforms.includes(chosenPlatform) ? chosenPlatform : (values.platforms[0] ?? null);
  const mandatory = values.updateType === "mandatory";
  const forEveryone = values.notificationMode === "announce_to_all";
  const onLatest = forEveryone && installed === "latest";
  const preview = buildPopupPreview(values, platform, { belowMinimum: installed === "below-minimum", onLatest });
  const audiences = [
    ...(mandatory
      ? [
          { label: "Below the minimum", checked: installed === "below-minimum", value: "below-minimum" as const },
          { label: "At or above the minimum", checked: installed === "older" || (installed === "latest" && !forEveryone), value: "older" as const },
        ]
      : forEveryone
        ? [{ label: "Older version", checked: !onLatest, value: "older" as const }]
        : []),
    ...(forEveryone ? [{ label: "Already up to date", checked: onLatest, value: "latest" as const }] : []),
  ];

  return (
    <section aria-label="Popup preview" className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="preview-platform" className="ha-label">
            Preview for
          </label>
          <select
            id="preview-platform"
            value={platform ?? ""}
            onChange={(event) => setChosenPlatform((event.target.value || null) as AppUpdatePlatform | null)}
            disabled={values.platforms.length === 0}
            className="ha-input w-auto py-1.5 text-xs"
          >
            {values.platforms.length === 0 ? <option value="">Choose a platform first</option> : null}
            {APP_UPDATE_PLATFORMS.filter((entry) => values.platforms.includes(entry.id)).map((entry) => (
              <option key={entry.id} value={entry.id}>
                {platformLabel(entry.id)}
              </option>
            ))}
          </select>
        </div>

        {audiences.length > 0 ? (
          <fieldset className="min-w-0">
            <legend className="ha-label">Installed version</legend>
            <div className="flex flex-wrap gap-3 text-xs text-[color:var(--foreground)]">
              {audiences.map((audience) => (
                <label key={audience.value} className="flex items-center gap-1.5">
                  <input type="radio" name="preview-version" checked={audience.checked} onChange={() => setInstalled(audience.value)} />
                  {audience.label}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
      </div>

      <UpdatePopupPreview preview={preview} />
    </section>
  );
}
