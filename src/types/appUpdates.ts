/**
 * Shapes of the App Updates admin API (Healthapp-Backend src/modules/app-version/app-update.admin.route.ts).
 * Platform identifiers are the ones the apps already use.
 */

export type AppUpdatePlatform = "android" | "ios" | "windows-store" | "windows-direct" | "macos" | "web";
export type AppUpdateStatus = "draft" | "published" | "withdrawn";
export type AppUpdateType = "optional" | "mandatory";
/** Who the apps show the popup to: only people below the latest version, or everyone on the targeted platforms. */
export type AppUpdateNotificationMode = "update_only" | "announce_to_all";

export type AppUpdatePerson = { id: string | null; email: string | null };

export type AppUpdate = {
  id: string;
  title: string;
  latestVersion: string;
  minimumSupportedVersion: string | null;
  platforms: AppUpdatePlatform[];
  releaseNotes: string | null;
  updateType: AppUpdateType;
  notificationMode: AppUpdateNotificationMode;
  updateUrls: Partial<Record<AppUpdatePlatform, string>>;
  status: AppUpdateStatus;
  createdBy: AppUpdatePerson;
  publishedBy: AppUpdatePerson | null;
  withdrawnBy: AppUpdatePerson | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  withdrawnAt: string | null;
};

export type AppUpdateList = { total: number; page: number; pageSize: number; items: AppUpdate[] };

export type AppUpdateOptions = {
  platforms: Array<{ id: AppUpdatePlatform; urlRequired: boolean; defaultUpdateUrl: string | null }>;
};

export type AppUpdateHistoryEntry = {
  id: string;
  action: string;
  actorEmail: string | null;
  result: string;
  metadata: unknown;
  createdAt: string;
};

/** What the form holds. Everything is text so a half-typed value can be shown and judged. */
export type AppUpdateFormValues = {
  title: string;
  latestVersion: string;
  minimumSupportedVersion: string;
  platforms: AppUpdatePlatform[];
  releaseNotes: string;
  updateType: AppUpdateType;
  notificationMode: AppUpdateNotificationMode;
  updateUrls: Partial<Record<AppUpdatePlatform, string>>;
};

/** A message per field; `updateUrls.<platform>` for one link. */
export type AppUpdateFormErrors = Record<string, string>;
