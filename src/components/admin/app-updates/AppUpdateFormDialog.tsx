"use client";

import { FormEvent, useState } from "react";

import { PopupPreviewPanel } from "@/components/admin/app-updates/UpdatePopupPreview";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import {
  APP_UPDATE_PLATFORMS,
  MAX_RELEASE_NOTES_LENGTH,
  MAX_TITLE_LENGTH,
  isFormDirty,
  setUpdateType,
  togglePlatform,
  validateForm,
} from "@/lib/admin/appUpdates";
import { describedBy } from "@/lib/admin/workspaceForm";
import type { AppUpdateFormErrors, AppUpdateFormValues, AppUpdateOptions, AppUpdatePlatform } from "@/types/appUpdates";

/**
 * Create or edit a draft update announcement.
 *
 * Nothing here goes live: saving keeps a draft, and publishing is a separate, confirmed step on the list. The form is mounted
 * fresh each time it opens (the page gives it a new `key`), so it always starts from the record it was opened for.
 *
 * It judges the fields with the same rules as the server, so a mistake is shown next to the field before anything is sent;
 * what the server still rejects (for example a link it refuses) comes back in `serverErrors` and is shown the same way.
 */

type Props = {
  mode: "create" | "edit";
  /** The values the form opens with, and what "unsaved changes" is measured against. */
  baseline: AppUpdateFormValues;
  options: AppUpdateOptions | null;
  isBusy: boolean;
  /** Per-field messages from the last save the server rejected. */
  serverErrors: AppUpdateFormErrors;
  /** A rejection that belongs to no field. */
  generalError: string | null;
  /** Resolves true when the draft was saved (the page then closes the form). */
  onSave: (values: AppUpdateFormValues) => Promise<boolean>;
  onClose: () => void;
};

const ids = {
  title: "app-update-title",
  latestVersion: "app-update-latest",
  minimumSupportedVersion: "app-update-minimum",
  platforms: "app-update-platforms",
  releaseNotes: "app-update-notes",
  url: (platform: AppUpdatePlatform) => `app-update-url-${platform}`,
};

const fieldId = (key: string): string => {
  if (key.startsWith("updateUrls.")) return ids.url(key.slice("updateUrls.".length) as AppUpdatePlatform);
  return (ids as Record<string, string | ((platform: AppUpdatePlatform) => string)>)[key] as string;
};

const notificationChoices = [
  { value: "update_only", label: "Only people who need the update", help: "People below the latest version." },
  {
    value: "announce_to_all",
    label: "Everyone (announce to all)",
    help: "Also people who already have the latest version: they see the release notes and “Got it”. A dismissed popup stays dismissed.",
  },
] as const;

const fieldOrder = ["title", "latestVersion", "minimumSupportedVersion", "platforms", "updateUrls", "releaseNotes"];

export function AppUpdateFormDialog({ mode, baseline, options, isBusy, serverErrors, generalError, onSave, onClose }: Props) {
  const [values, setValues] = useState<AppUpdateFormValues>(baseline);
  const [localErrors, setLocalErrors] = useState<AppUpdateFormErrors>({});
  const [isDiscardPromptOpen, setIsDiscardPromptOpen] = useState(false);

  // What the server rejected stays next to its field until that field is edited.
  const [dismissedServerErrors, setDismissedServerErrors] = useState<ReadonlySet<string>>(new Set());
  const errors: AppUpdateFormErrors = { ...Object.fromEntries(Object.entries(serverErrors).filter(([key]) => !dismissedServerErrors.has(key))), ...localErrors };

  const isDirty = isFormDirty(values, baseline);
  const defaultUrl = (platform: AppUpdatePlatform): string | null => options?.platforms.find((entry) => entry.id === platform)?.defaultUpdateUrl ?? null;

  function change(next: AppUpdateFormValues, touched: string[]): void {
    setValues(next);
    if (touched.length === 0) return;
    setLocalErrors((current) => {
      const copy = { ...current };
      for (const key of touched) delete copy[key];
      return copy;
    });
    setDismissedServerErrors((current) => new Set([...current, ...touched]));
  }

  function requestClose(): void {
    if (isBusy) return;
    if (isDirty) {
      setIsDiscardPromptOpen(true);
      return;
    }
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const found = validateForm(values);
    setLocalErrors(found);
    setDismissedServerErrors(new Set(Object.keys(serverErrors)));
    if (Object.keys(found).length > 0) {
      const first = fieldOrder.flatMap((key) => (key === "updateUrls" ? Object.keys(found).filter((k) => k.startsWith("updateUrls.")) : found[key] ? [key] : []))[0];
      if (first) document.getElementById(fieldId(first))?.focus();
      return;
    }
    if (await onSave(values)) onClose();
  }

  const mandatory = values.updateType === "mandatory";
  const forEveryone = values.notificationMode === "announce_to_all";
  const notesLength = values.releaseNotes.length;

  return (
    <>
      <Modal
        open
        onClose={requestClose}
        title={mode === "create" ? "New app update" : "Edit app update"}
        subtitle="Saved as a draft. Nothing reaches the apps until you publish it from the list."
        closeLabel="Close app update dialog"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={requestClose} disabled={isBusy} className="ha-btn ha-btn-secondary">
              Cancel
            </button>
            <button type="submit" form="app-update-form" disabled={isBusy} className="ha-btn ha-btn-primary">
              <Icon name="check" size={14} />
              {isBusy ? "Saving…" : mode === "create" ? "Save draft" : "Save changes"}
            </button>
          </div>
        }
      >
        {generalError ? (
          <p role="alert" className="mb-4 rounded-lg bg-[color:var(--danger-soft)] px-3.5 py-2.5 text-[0.8125rem] text-[color:var(--danger)]">
            {generalError}
          </p>
        ) : null}

        <form id="app-update-form" className="grid gap-4" noValidate onSubmit={(event) => void handleSubmit(event)}>
          <div>
            <label className="ha-label" htmlFor={ids.title}>
              Title
            </label>
            <input
              id={ids.title}
              value={values.title}
              onChange={(event) => change({ ...values, title: event.target.value }, ["title"])}
              className="ha-input"
              placeholder="HealthAge 1.0.2"
              maxLength={MAX_TITLE_LENGTH + 20}
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={describedBy("app-update-title-hint", errors.title && "app-update-title-error")}
            />
            <p id="app-update-title-hint" className="ha-hint">
              Shown as the heading of the popup. Up to {MAX_TITLE_LENGTH} characters.
            </p>
            {errors.title ? (
              <p id="app-update-title-error" role="alert" className="ha-error-text">
                {errors.title}
              </p>
            ) : null}
          </div>

          <fieldset>
            <legend className="ha-label">Update type</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  { value: "optional", label: "Optional", help: "People can update now or dismiss the popup." },
                  { value: "mandatory", label: "Mandatory", help: "People below the minimum supported version cannot use the app until they update." },
                ] as const
              ).map((choice) => (
                <label
                  key={choice.value}
                  className={`flex cursor-pointer gap-2.5 rounded-lg border px-3 py-2.5 text-[0.8125rem] ${
                    values.updateType === choice.value ? "border-[color:var(--accent)] bg-[color:var(--accent-soft)]" : "border-[color:var(--border)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="app-update-type"
                    value={choice.value}
                    checked={values.updateType === choice.value}
                    onChange={() => change(setUpdateType(values, choice.value), ["minimumSupportedVersion"])}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block font-medium text-[color:var(--foreground)]">{choice.label}</span>
                    <span className="block text-xs text-[color:var(--text-muted)]">{choice.help}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="ha-label">Who sees the popup</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {notificationChoices.map((choice) => (
                <label
                  key={choice.value}
                  className={`flex cursor-pointer gap-2.5 rounded-lg border px-3 py-2.5 text-[0.8125rem] ${
                    values.notificationMode === choice.value ? "border-[color:var(--accent)] bg-[color:var(--accent-soft)]" : "border-[color:var(--border)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="app-update-notification-mode"
                    value={choice.value}
                    checked={values.notificationMode === choice.value}
                    onChange={() => change({ ...values, notificationMode: choice.value }, ["releaseNotes"])}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block font-medium text-[color:var(--foreground)]">{choice.label}</span>
                    <span className="block text-xs text-[color:var(--text-muted)]">{choice.help}</span>
                  </span>
                </label>
              ))}
            </div>
            {forEveryone ? (
              <p className="ha-hint">
                App builds released before this option existed ignore it: they still show the popup only to people below the latest version.
              </p>
            ) : null}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="ha-label" htmlFor={ids.latestVersion}>
                Latest version
              </label>
              <input
                id={ids.latestVersion}
                value={values.latestVersion}
                onChange={(event) => change({ ...values, latestVersion: event.target.value }, ["latestVersion", "minimumSupportedVersion"])}
                className="ha-input"
                placeholder="1.0.2"
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={errors.latestVersion ? true : undefined}
                aria-describedby={describedBy("app-update-latest-hint", errors.latestVersion && "app-update-latest-error")}
              />
              <p id="app-update-latest-hint" className="ha-hint">
                The newest version people can install now.
              </p>
              {errors.latestVersion ? (
                <p id="app-update-latest-error" role="alert" className="ha-error-text">
                  {errors.latestVersion}
                </p>
              ) : null}
            </div>
            <div>
              <label className="ha-label" htmlFor={ids.minimumSupportedVersion}>
                Minimum supported version
              </label>
              <input
                id={ids.minimumSupportedVersion}
                value={values.minimumSupportedVersion}
                onChange={(event) => change({ ...values, minimumSupportedVersion: event.target.value }, ["minimumSupportedVersion"])}
                className="ha-input"
                placeholder={mandatory ? "1.0.0" : "Only for a mandatory update"}
                inputMode="decimal"
                autoComplete="off"
                disabled={!mandatory}
                aria-invalid={errors.minimumSupportedVersion ? true : undefined}
                aria-describedby={describedBy("app-update-minimum-hint", errors.minimumSupportedVersion && "app-update-minimum-error")}
              />
              <p id="app-update-minimum-hint" className="ha-hint">
                {mandatory ? "Anyone below this version must update. It cannot be higher than the latest version." : "An optional update never blocks anyone, so it has no minimum."}
              </p>
              {errors.minimumSupportedVersion ? (
                <p id="app-update-minimum-error" role="alert" className="ha-error-text">
                  {errors.minimumSupportedVersion}
                </p>
              ) : null}
            </div>
          </div>

          <fieldset id={ids.platforms} tabIndex={-1} aria-describedby={describedBy("app-update-platforms-hint", errors.platforms && "app-update-platforms-error")}>
            <legend className="ha-label">Platforms</legend>
            <p id="app-update-platforms-hint" className="ha-hint mb-2">
              Every selected platform is told about this update. Each platform can have one published update at a time.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {APP_UPDATE_PLATFORMS.map((platform) => (
                <label key={platform.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[color:var(--border)] px-3 py-2 text-[0.8125rem]">
                  <input
                    type="checkbox"
                    checked={values.platforms.includes(platform.id)}
                    onChange={() => change(togglePlatform(values, platform.id, defaultUrl(platform.id)), ["platforms", `updateUrls.${platform.id}`])}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block font-medium text-[color:var(--foreground)]">{platform.label}</span>
                    <span className="block text-xs text-[color:var(--text-muted)]">{platform.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {errors.platforms ? (
              <p id="app-update-platforms-error" role="alert" className="ha-error-text">
                {errors.platforms}
              </p>
            ) : null}
          </fieldset>

          {values.platforms.length > 0 ? (
            <fieldset className="grid gap-3">
              <legend className="ha-label">Update links</legend>
              {APP_UPDATE_PLATFORMS.filter((platform) => values.platforms.includes(platform.id)).map((platform) => {
                const required = options?.platforms.find((entry) => entry.id === platform.id)?.urlRequired ?? platform.id !== "web";
                const key = `updateUrls.${platform.id}`;
                const id = ids.url(platform.id);
                return (
                  <div key={platform.id}>
                    <label className="text-xs font-medium text-[color:var(--foreground)]" htmlFor={id}>
                      {platform.label} {required ? "" : "(optional: the web app reloads)"}
                    </label>
                    <input
                      id={id}
                      value={values.updateUrls[platform.id] ?? ""}
                      onChange={(event) => change({ ...values, updateUrls: { ...values.updateUrls, [platform.id]: event.target.value } }, [key])}
                      className="ha-input mt-1"
                      placeholder="https://"
                      type="url"
                      inputMode="url"
                      autoComplete="off"
                      aria-invalid={errors[key] ? true : undefined}
                      aria-describedby={errors[key] ? `${id}-error` : undefined}
                    />
                    {errors[key] ? (
                      <p id={`${id}-error`} role="alert" className="ha-error-text">
                        {errors[key]}
                      </p>
                    ) : null}
                  </div>
                );
              })}
              <p className="ha-hint">Where &ldquo;Update Now&rdquo; leads on that platform. Only https links are accepted.</p>
            </fieldset>
          ) : null}

          <div>
            <label className="ha-label" htmlFor={ids.releaseNotes}>
              Release notes
            </label>
            <textarea
              id={ids.releaseNotes}
              value={values.releaseNotes}
              onChange={(event) => change({ ...values, releaseNotes: event.target.value }, ["releaseNotes"])}
              className="ha-input min-h-24"
              rows={4}
              placeholder="Performance improvements and bug fixes."
              aria-invalid={errors.releaseNotes ? true : undefined}
              aria-describedby={describedBy("app-update-notes-hint", errors.releaseNotes && "app-update-notes-error")}
            />
            <p id="app-update-notes-hint" className="ha-hint">
              {forEveryone ? "Needed to publish: people who already have this version are shown these. " : ""}Plain text. {notesLength} of {MAX_RELEASE_NOTES_LENGTH} characters.
            </p>
            {errors.releaseNotes ? (
              <p id="app-update-notes-error" role="alert" className="ha-error-text">
                {errors.releaseNotes}
              </p>
            ) : null}
          </div>
        </form>

        <div className="mt-6 border-t border-[color:var(--border)] pt-4">
          <h3 className="ha-eyebrow mb-2">Preview</h3>
          <PopupPreviewPanel values={values} />
        </div>
      </Modal>

      <ConfirmDialog
        open={isDiscardPromptOpen}
        title="Discard your changes?"
        description="This update has changes that are not saved. Closing now loses them."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={() => {
          setIsDiscardPromptOpen(false);
          onClose();
        }}
        onCancel={() => setIsDiscardPromptOpen(false)}
      />
    </>
  );
}
