import type { Tone } from "@/lib/admin/billing";
import type {
  AppUpdate,
  AppUpdateFormErrors,
  AppUpdateFormValues,
  AppUpdateNotificationMode,
  AppUpdatePlatform,
  AppUpdateStatus,
  AppUpdateType,
} from "@/types/appUpdates";

/**
 * Pure helpers for the App Updates page: labels, the form's rules (the same ones the backend enforces, so a mistake is caught
 * before a request), the request body, the list query and what the popup preview shows.
 *
 * The backend decides in the end. These rules only save a round trip and say what is wrong next to the field.
 */

/* ------------------------------------------------------------------------------------------------------------- */
/* Vocabulary                                                                                                     */
/* ------------------------------------------------------------------------------------------------------------- */

/** Every platform the apps use, in the order they are listed. */
export const APP_UPDATE_PLATFORMS: ReadonlyArray<{ id: AppUpdatePlatform; label: string; hint: string }> = [
  { id: "ios", label: "iOS", hint: "iPhone, iPad and the Mac App Store build" },
  { id: "android", label: "Android", hint: "Google Play" },
  { id: "windows-store", label: "Windows (Microsoft Store)", hint: "The Store version of the desktop app" },
  { id: "windows-direct", label: "Windows (direct installer)", hint: "The installer downloaded from the website" },
  { id: "macos", label: "macOS", hint: "The macOS desktop app" },
  { id: "web", label: "Web", hint: "The web app. It updates by reloading, so it needs no link" },
];

export function platformLabel(platform: string): string {
  return APP_UPDATE_PLATFORMS.find((entry) => entry.id === platform)?.label ?? platform;
}

/** Platforms that do not need an update link: the web app reloads. Matches the backend. */
export const PLATFORMS_WITHOUT_REQUIRED_URL: readonly AppUpdatePlatform[] = ["web"];

export const MAX_TITLE_LENGTH = 120;
export const MAX_RELEASE_NOTES_LENGTH = 1000;
export const MAX_URL_LENGTH = 2048;

export const statusOptions: ReadonlyArray<{ value: AppUpdateStatus | "all"; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "withdrawn", label: "Withdrawn" },
];

export const platformFilterOptions: ReadonlyArray<{ value: AppUpdatePlatform | "all"; label: string }> = [
  { value: "all", label: "All platforms" },
  ...APP_UPDATE_PLATFORMS.map((entry) => ({ value: entry.id, label: entry.label })),
];

export function statusLabel(status: AppUpdateStatus): string {
  return { draft: "Draft", published: "Published", withdrawn: "Withdrawn" }[status];
}

export function statusTone(status: AppUpdateStatus): Tone {
  return { draft: "neutral", published: "success", withdrawn: "warning" }[status] as Tone;
}

export function updateTypeLabel(type: AppUpdateType): string {
  return type === "mandatory" ? "Mandatory" : "Optional";
}

export function notificationModeLabel(mode: AppUpdateNotificationMode): string {
  return mode === "announce_to_all" ? "Everyone, including up-to-date users" : "Only people who need the update";
}

export const canEdit = (update: Pick<AppUpdate, "status">): boolean => update.status === "draft";
export const canPublish = (update: Pick<AppUpdate, "status">): boolean => update.status === "draft";
export const canWithdraw = (update: Pick<AppUpdate, "status">): boolean => update.status === "published";

const historyLabels: Record<string, string> = {
  "app_update.created": "Draft created",
  "app_update.updated": "Draft edited",
  "app_update.published": "Published",
  "app_update.withdrawn": "Withdrawn",
};
export const historyLabel = (action: string): string => historyLabels[action] ?? action;

/* ------------------------------------------------------------------------------------------------------------- */
/* Versions and links                                                                                             */
/* ------------------------------------------------------------------------------------------------------------- */

/** MAJOR.MINOR.PATCH, digits only (at most 9 per part), no leading zeros, no pre-release or build part. Same as the apps and the backend. */
const VERSION_PATTERN = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

export const isValidVersion = (value: string): boolean => VERSION_PATTERN.test(value);

/** Negative, zero or positive as `a` is lower than, equal to or higher than `b`. Numeric per part: 1.0.10 is above 1.0.9. */
export function compareVersions(a: string, b: string): number {
  const left = VERSION_PATTERN.exec(a);
  const right = VERSION_PATTERN.exec(b);
  if (!left || !right) throw new Error("compareVersions expects MAJOR.MINOR.PATCH versions");
  return Number(left[1]) - Number(right[1]) || Number(left[2]) - Number(right[2]) || Number(left[3]) - Number(right[3]);
}

/** The problem with a link, or null when the apps may open it: https, a real host, no credentials, no spaces. */
export function urlProblem(value: string): string | null {
  const url = value.trim();
  if (url === "") return "Enter a link.";
  if (url.length > MAX_URL_LENGTH) return `The link is too long (at most ${MAX_URL_LENGTH} characters).`;
  if (/[\s\u0000-\u001f\u007f]/.test(url)) return "The link must not contain spaces or control characters.";
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "Enter a full link that starts with https://.";
  }
  if (parsed.protocol !== "https:") return "The link must start with https://.";
  if (parsed.username !== "" || parsed.password !== "") return "The link must not contain a user name or password.";
  if (!parsed.hostname.includes(".")) return "The link needs a full web address, for example apps.apple.com/...";
  return null;
}

/** The official store pages iOS and Android updates must lead to. The server enforces the same rule and the apps check it again. */
export const OFFICIAL_STORE_HOSTS: Partial<Record<AppUpdatePlatform, { hosts: readonly string[]; name: string }>> = {
  ios: { hosts: ["apps.apple.com", "itunes.apple.com"], name: "App Store" },
  android: { hosts: ["play.google.com"], name: "Google Play" },
};

/** The problem with a link for iOS or Android that is not that store's own page, or null. */
export function storeUrlProblem(platform: AppUpdatePlatform, value: string): string | null {
  const store = OFFICIAL_STORE_HOSTS[platform];
  if (!store) return null;
  let host: string;
  try {
    const parsed = new URL(value.trim());
    host = parsed.port === "" ? parsed.hostname.toLowerCase() : `${parsed.hostname.toLowerCase()}:${parsed.port}`;
  } catch {
    return null;
  }
  return store.hosts.includes(host) ? null : `The ${platform === "ios" ? "iOS" : "Android"} update link must be a ${store.name} page (${store.hosts.join(" or ")}).`;
}

/* ------------------------------------------------------------------------------------------------------------- */
/* The form                                                                                                       */
/* ------------------------------------------------------------------------------------------------------------- */

export function emptyForm(): AppUpdateFormValues {
  return {
    title: "",
    latestVersion: "",
    minimumSupportedVersion: "",
    platforms: [],
    releaseNotes: "",
    updateType: "optional",
    notificationMode: "update_only",
    updateUrls: {},
  };
}

export function formFromUpdate(update: AppUpdate): AppUpdateFormValues {
  return {
    title: update.title,
    latestVersion: update.latestVersion,
    minimumSupportedVersion: update.minimumSupportedVersion ?? "",
    platforms: [...update.platforms],
    releaseNotes: update.releaseNotes ?? "",
    updateType: update.updateType,
    notificationMode: update.notificationMode ?? "update_only",
    updateUrls: { ...update.updateUrls },
  };
}

/** A copy of an earlier announcement as a new draft: the same content, none of its history. */
export function duplicateAsDraft(update: AppUpdate): AppUpdateFormValues {
  return { ...formFromUpdate(update), title: update.title };
}

/** The platforms in the order the apps list them, once each. */
export function orderedPlatforms(platforms: readonly AppUpdatePlatform[]): AppUpdatePlatform[] {
  return APP_UPDATE_PLATFORMS.map((entry) => entry.id).filter((id) => platforms.includes(id));
}

/** Selecting or deselecting a platform. A link already typed for it is kept while it is deselected only in memory by the caller. */
export function togglePlatform(values: AppUpdateFormValues, platform: AppUpdatePlatform, defaultUrl?: string | null): AppUpdateFormValues {
  const selected = values.platforms.includes(platform);
  const platforms = orderedPlatforms(selected ? values.platforms.filter((id) => id !== platform) : [...values.platforms, platform]);
  const updateUrls = { ...values.updateUrls };
  if (selected) delete updateUrls[platform];
  // A newly chosen platform starts with the link it is usually sent to, which the administrator can change.
  else if (!updateUrls[platform] && defaultUrl) updateUrls[platform] = defaultUrl;
  return { ...values, platforms, updateUrls };
}

/** Choosing the update type. An optional update has no minimum version, so it is cleared. */
export function setUpdateType(values: AppUpdateFormValues, updateType: AppUpdateType): AppUpdateFormValues {
  return { ...values, updateType, minimumSupportedVersion: updateType === "optional" ? "" : values.minimumSupportedVersion };
}

/**
 * What is wrong with the form, a message per field. Empty means it can be saved as a draft.
 * `forPublish` adds what publishing needs and a draft may still lack: a link for every platform that needs one, a
 * minimum version for a mandatory update, and release notes for an announcement to everyone.
 */
export function validateForm(values: AppUpdateFormValues, options: { forPublish?: boolean } = {}): AppUpdateFormErrors {
  const errors: AppUpdateFormErrors = {};
  const publish = options.forPublish === true;

  const title = values.title.trim();
  if (title === "") errors.title = "Enter a title.";
  else if (title.length > MAX_TITLE_LENGTH) errors.title = `The title is too long (at most ${MAX_TITLE_LENGTH} characters).`;

  const latest = values.latestVersion.trim();
  const latestValid = isValidVersion(latest);
  if (!latestValid) errors.latestVersion = "Use the form MAJOR.MINOR.PATCH, for example 1.0.2.";

  if (values.platforms.length === 0) errors.platforms = "Choose at least one platform.";

  if (values.releaseNotes.length > MAX_RELEASE_NOTES_LENGTH) {
    errors.releaseNotes = `The release notes are too long (at most ${MAX_RELEASE_NOTES_LENGTH} characters).`;
  } else if (publish && values.notificationMode === "announce_to_all" && values.releaseNotes.trim() === "") {
    errors.releaseNotes = "Enter the release notes: they are what people who already have this version are shown.";
  }

  const minimum = values.minimumSupportedVersion.trim();
  if (values.updateType === "optional") {
    if (minimum !== "") errors.minimumSupportedVersion = "An optional update has no minimum version. Choose a mandatory update to require one.";
  } else if (minimum === "") {
    if (publish) errors.minimumSupportedVersion = "A mandatory update needs a minimum supported version.";
  } else if (!isValidVersion(minimum)) {
    errors.minimumSupportedVersion = "Use the form MAJOR.MINOR.PATCH, for example 1.0.0.";
  } else if (latestValid && compareVersions(minimum, latest) > 0) {
    errors.minimumSupportedVersion = "The minimum version cannot be higher than the latest version.";
  }

  for (const platform of values.platforms) {
    const link = (values.updateUrls[platform] ?? "").trim();
    if (link === "") {
      if (publish && !PLATFORMS_WITHOUT_REQUIRED_URL.includes(platform)) errors[`updateUrls.${platform}`] = "Enter the update link for this platform.";
      continue;
    }
    const problem = urlProblem(link) ?? storeUrlProblem(platform, link);
    if (problem) errors[`updateUrls.${platform}`] = problem;
  }

  return errors;
}

/** The request body for creating or editing a draft. Links only for the selected platforms; blank ones left out. */
export function toRequestBody(values: AppUpdateFormValues) {
  const platforms = orderedPlatforms(values.platforms);
  const updateUrls: Record<string, string> = {};
  for (const platform of platforms) {
    const link = (values.updateUrls[platform] ?? "").trim();
    if (link) updateUrls[platform] = link;
  }
  const minimum = values.minimumSupportedVersion.trim();
  const notes = values.releaseNotes.trim();
  return {
    title: values.title.trim(),
    latestVersion: values.latestVersion.trim(),
    minimumSupportedVersion: values.updateType === "mandatory" && minimum !== "" ? minimum : null,
    platforms,
    releaseNotes: notes === "" ? null : notes,
    updateType: values.updateType,
    notificationMode: values.notificationMode,
    updateUrls,
  };
}

/** Whether the form differs from the record it was opened from (for the "discard changes?" prompt). */
export function isFormDirty(values: AppUpdateFormValues, baseline: AppUpdateFormValues): boolean {
  return JSON.stringify(toRequestBody(values)) !== JSON.stringify(toRequestBody(baseline));
}

/* ------------------------------------------------------------------------------------------------------------- */
/* The list                                                                                                       */
/* ------------------------------------------------------------------------------------------------------------- */

export type AppUpdateFilters = { status: AppUpdateStatus | "all"; platform: AppUpdatePlatform | "all"; search: string };

export const defaultFilters: AppUpdateFilters = { status: "all", platform: "all", search: "" };

export function buildListQuery(filters: AppUpdateFilters, page: number, pageSize: number): string {
  const params = new URLSearchParams();
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.platform !== "all") params.set("platform", filters.platform);
  if (filters.search.trim()) params.set("search", filters.search.trim());
  params.set("page", String(page));
  params.set("pageSize", String(pageSize));
  return params.toString();
}

/** "iOS, Android" / "All platforms". */
export function platformsSummary(platforms: readonly AppUpdatePlatform[]): string {
  if (platforms.length === APP_UPDATE_PLATFORMS.length) return "All platforms";
  return orderedPlatforms(platforms).map(platformLabel).join(", ");
}

/** Version text for a row: the latest version, and the minimum for a mandatory update. */
export function versionSummary(update: Pick<AppUpdate, "latestVersion" | "minimumSupportedVersion" | "updateType">): string {
  return update.updateType === "mandatory" && update.minimumSupportedVersion
    ? `${update.latestVersion} (minimum ${update.minimumSupportedVersion})`
    : update.latestVersion;
}

/* ------------------------------------------------------------------------------------------------------------- */
/* The popup preview                                                                                              */
/* ------------------------------------------------------------------------------------------------------------- */

export type PopupPreview = {
  /**
   * "required" is the full-screen Update required; "available" is the card that can be postponed; "whats-new" is the card
   * for people who already have the latest version (an announcement to everyone only).
   */
  kind: "required" | "available" | "whats-new";
  /** The small line above the title on an announcement to everyone, otherwise null. */
  label: string | null;
  title: string;
  message: string | null;
  latestVersionLine: string | null;
  releaseNotes: string | null;
  /** Where the update button leads on this platform, or an explanation when there is none. */
  destination: string;
  primaryButton: string;
  /** null for a required update: it cannot be dismissed. */
  dismissButton: string | null;
  secondaryButton: string | null;
};

// The wording the apps show (Healthapp src/components/i18n.ts, English).
const COPY = {
  availableTitle: "A new version is available",
  availableMessage: "Update Health Age to get the latest improvements and fixes.",
  requiredTitle: "Update required",
  requiredMessage:
    "This version of Health Age is no longer supported. Please update to continue. Your saved reports are kept and will be here after you update.",
  updateNow: "Update Now",
  downloadUpdate: "Download Update",
  later: "Later",
  checkAgain: "Check again",
  whatsNew: "What's new",
  gotIt: "Got it",
};

/**
 * What a person on `platform` sees. The apps decide required-or-not from their own version: below the minimum supported version a
 * MANDATORY update is the full-screen "Update required" with no way to dismiss it; for everyone else (an optional update, or
 * a mandatory one whose minimum they already meet) it is the card with "Later". An announcement to everyone also reaches
 * people who already have the latest version (`onLatest`), as a "What's new" card with nothing to download.
 */
export function buildPopupPreview(
  values: AppUpdateFormValues,
  platform: AppUpdatePlatform | null,
  options: { belowMinimum?: boolean; onLatest?: boolean } = {}
): PopupPreview {
  const forEveryone = values.notificationMode === "announce_to_all";
  const notes = values.releaseNotes.trim();
  const ownTitle = values.title.trim();

  if (forEveryone && options.onLatest) {
    return {
      kind: "whats-new",
      label: ownTitle ? COPY.whatsNew : null,
      title: ownTitle || COPY.whatsNew,
      message: null,
      latestVersionLine: null,
      releaseNotes: notes === "" ? null : notes,
      destination: "Nothing to download. “Got it” closes it, and it is not shown again on that device.",
      primaryButton: COPY.gotIt,
      dismissButton: null,
      secondaryButton: null,
    };
  }

  const required = values.updateType === "mandatory" && options.belowMinimum !== false;
  const title = ownTitle || (required ? COPY.requiredTitle : COPY.availableTitle);
  const latest = values.latestVersion.trim() || "—";
  const link = platform ? (values.updateUrls[platform] ?? "").trim() : "";

  let destination: string;
  if (!platform) destination = "Choose a platform to see where Update Now leads.";
  else if (platform === "web") destination = "Reloads the web app.";
  else destination = link ? `Opens ${link}` : "No link yet: add the update link for this platform.";

  return {
    kind: required ? "required" : "available",
    label: forEveryone && !required && ownTitle ? COPY.availableTitle : null,
    title,
    message: required ? COPY.requiredMessage : COPY.availableMessage,
    latestVersionLine: `Latest version: ${latest}`,
    releaseNotes: notes === "" ? null : notes,
    destination,
    // The full-screen "Update required" is the same in both modes.
    primaryButton: forEveryone && !required ? COPY.downloadUpdate : COPY.updateNow,
    dismissButton: required ? null : COPY.later,
    secondaryButton: required ? COPY.checkAgain : null,
  };
}

/* ------------------------------------------------------------------------------------------------------------- */
/* Confirmation                                                                                                   */
/* ------------------------------------------------------------------------------------------------------------- */

export type Confirmation = {
  title: string;
  description: string;
  warning: string;
  confirmLabel: string;
  tone: "primary" | "danger";
};

/** What the confirmation says before an update goes live or is taken down: who is affected, and what to check first. */
export function buildConfirmation(kind: "publish" | "withdraw", update: AppUpdate): Confirmation {
  const audience = platformsSummary(update.platforms);
  const what = `“${update.title}” (${versionSummary(update)})`;
  if (kind === "publish") {
    const mandatory = update.updateType === "mandatory";
    return {
      title: "Publish this update?",
      description:
        update.notificationMode === "announce_to_all"
          ? `${what} will be shown to EVERYONE using ${audience}, including people who already have version ${update.latestVersion}, the next time their app checks for updates.`
          : `${what} will be shown to people using ${audience} the next time their app checks for updates.`,
      warning: mandatory
        ? `This is a MANDATORY update. Anyone on a version below ${update.minimumSupportedVersion} cannot use the app until they update. Check that version ${update.latestVersion} is already available in the store or on the download page.`
        : `Check that version ${update.latestVersion} is already available to install, so people are not sent to an update that does not exist yet.`,
      confirmLabel: "Publish update",
      tone: mandatory ? "danger" : "primary",
    };
  }
  return {
    title: "Withdraw this update?",
    description: `${what} stops being shown to people using ${audience} the next time their app checks. It stays in the history.`,
    warning: "A withdrawn update cannot be published again. To announce it again, duplicate it as a new draft.",
    confirmLabel: "Withdraw update",
    tone: "danger",
  };
}

/* ------------------------------------------------------------------------------------------------------------- */
/* Server answers                                                                                                 */
/* ------------------------------------------------------------------------------------------------------------- */

/** The per-field messages from a 400 answer (`error.details.fields`), or null when the error has none. */
export function fieldErrorsFrom(details: unknown): AppUpdateFormErrors | null {
  if (!details || typeof details !== "object") return null;
  const fields = (details as { fields?: unknown }).fields;
  if (!fields || typeof fields !== "object") return null;
  const result: AppUpdateFormErrors = {};
  for (const [key, value] of Object.entries(fields as Record<string, unknown>)) {
    if (typeof value === "string") result[key] = value;
  }
  return Object.keys(result).length > 0 ? result : null;
}

/** A sentence about the announcements in the way of a publication (409 `APP_UPDATE_PLATFORM_CONFLICT`), or null. */
export function conflictMessage(details: unknown): string | null {
  if (!details || typeof details !== "object") return null;
  const record = details as { code?: unknown; conflicts?: unknown };
  if (record.code !== "APP_UPDATE_PLATFORM_CONFLICT" || !Array.isArray(record.conflicts)) return null;
  const parts = record.conflicts
    .filter((entry): entry is { title: string; latestVersion: string; platforms: string[] } => !!entry && typeof entry === "object")
    .map((entry) => `“${entry.title}” (${entry.latestVersion}) is already published for ${(entry.platforms ?? []).map(platformLabel).join(", ")}`);
  if (parts.length === 0) return null;
  return `${parts.join("; ")}. Withdraw it first, then publish this one.`;
}
