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
 * "required" is the full-screen Update required (no way to dismiss it); "available" is the card with Later.
 */
export function UpdatePopupPreview({ preview }: { preview: PopupPreview }) {
  const required = preview.kind === "required";

  return (
    <div
      aria-label={required ? "Preview: update required screen" : "Preview: update available card"}
      role="group"
      className={`rounded-xl p-3 ${required ? "bg-[#0c1627]" : "bg-[color:var(--muted)]"}`}
    >
      <div
        className={`mx-auto w-full max-w-[22rem] rounded-2xl bg-white p-4 text-left shadow-md ${
          required ? "border-[1.5px] border-[#f0b44c]" : "border border-[#e6ecf2]"
        }`}
      >
        <p className="text-[0.9375rem] font-bold text-[#182a4e]" data-preview="title">
          {preview.title}
        </p>
        <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-[#556579]" data-preview="message">
          {preview.message}
        </p>

        <p className="mt-3 rounded-lg border border-[#e6ecf2] bg-[#f9fbfe] px-3 py-1.5 text-xs font-bold text-[#1f3860]" data-preview="version">
          {preview.latestVersionLine}
        </p>

        {preview.releaseNotes ? (
          <div className="mt-3">
            <p className="text-xs font-bold text-[#1f3860]">What&apos;s new</p>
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
 * The preview with its two choices: which platform's link "Update Now" leads to, and (for a mandatory update) whether the person
 * is below the minimum version (the full-screen screen) or already meets it (the card that can be postponed).
 */
export function PopupPreviewPanel({ values, initialPlatform = null }: PanelProps) {
  const [chosenPlatform, setChosenPlatform] = useState<AppUpdatePlatform | null>(initialPlatform);
  const [belowMinimum, setBelowMinimum] = useState(true);

  // A platform that was deselected after being previewed is replaced by the first one still selected.
  const platform =
    chosenPlatform && values.platforms.includes(chosenPlatform) ? chosenPlatform : (values.platforms[0] ?? null);
  const mandatory = values.updateType === "mandatory";
  const preview = buildPopupPreview(values, platform, { belowMinimum });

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

        {mandatory ? (
          <fieldset className="min-w-0">
            <legend className="ha-label">Installed version</legend>
            <div className="flex gap-3 text-xs text-[color:var(--foreground)]">
              <label className="flex items-center gap-1.5">
                <input type="radio" name="preview-version" checked={belowMinimum} onChange={() => setBelowMinimum(true)} />
                Below the minimum
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" name="preview-version" checked={!belowMinimum} onChange={() => setBelowMinimum(false)} />
                At or above the minimum
              </label>
            </div>
          </fieldset>
        ) : null}
      </div>

      <UpdatePopupPreview preview={preview} />
    </section>
  );
}
