import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  APP_UPDATE_PLATFORMS,
  buildConfirmation,
  buildListQuery,
  buildPopupPreview,
  canEdit,
  canPublish,
  canWithdraw,
  compareVersions,
  conflictMessage,
  defaultFilters,
  duplicateAsDraft,
  emptyForm,
  fieldErrorsFrom,
  formFromUpdate,
  isFormDirty,
  isValidVersion,
  platformsSummary,
  setUpdateType,
  storeUrlProblem,
  togglePlatform,
  toRequestBody,
  urlProblem,
  validateForm,
  versionSummary,
} from "./appUpdates";
import type { AppUpdate, AppUpdateFormValues } from "@/types/appUpdates";

const PLAY = "https://play.google.com/store/apps/details?id=com.wtt.healthAge";

const form = (overrides: Partial<AppUpdateFormValues> = {}): AppUpdateFormValues => ({
  title: "HealthAge 1.0.2",
  latestVersion: "1.0.2",
  minimumSupportedVersion: "",
  platforms: ["android"],
  releaseNotes: "Bug fixes.",
  updateType: "optional",
  notificationMode: "update_only",
  updateUrls: { android: PLAY },
  ...overrides,
});

const update = (overrides: Partial<AppUpdate> = {}): AppUpdate => ({
  id: "0b7a7c0e-2a0e-4b87-8b53-0a3c3d5b9b11",
  title: "HealthAge 1.0.2",
  latestVersion: "1.0.2",
  minimumSupportedVersion: null,
  platforms: ["android"],
  releaseNotes: "Bug fixes.",
  updateType: "optional",
  notificationMode: "update_only",
  updateUrls: { android: PLAY },
  status: "draft",
  createdBy: { id: null, email: "author@example.com" },
  publishedBy: null,
  withdrawnBy: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  publishedAt: null,
  withdrawnAt: null,
  ...overrides,
});

describe("versions", () => {
  it("accepts only MAJOR.MINOR.PATCH", () => {
    for (const good of ["0.0.1", "1.0.2", "10.20.30", "1.0.10"]) assert.equal(isValidVersion(good), true, good);
    for (const bad of ["", "1", "1.0", "v1.0.0", "1.0.0-beta", "1.0.0+5", "01.0.0", "1.0.0.1", " 1.0.0"]) assert.equal(isValidVersion(bad), false, JSON.stringify(bad));
  });

  it("compares numbers, never text", () => {
    assert.ok(compareVersions("1.0.10", "1.0.9") > 0);
    assert.ok(compareVersions("1.10.0", "1.9.9") > 0);
    assert.ok(compareVersions("2.0.0", "10.0.0") < 0);
    assert.equal(compareVersions("1.2.3", "1.2.3"), 0);
  });
});

describe("links", () => {
  it("accepts https links with a real host", () => {
    for (const good of [PLAY, "https://apps.apple.com/in/app/health-age/id6744716742", "https://healthage.healthexporesources.com/download/"]) {
      assert.equal(urlProblem(good), null, good);
    }
  });

  it("refuses every other scheme, credentials, spaces and hosts without a dot", () => {
    for (const bad of [
      "",
      "http://play.google.com/store",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "file:///etc/passwd",
      "ms-windows-store://pdp/?productid=9P8MFP2CBVL5",
      "//example.com",
      "https://user:pw@example.com/a",
      "https://localhost/a",
      "https://example.com/a b",
      "play.google.com/store",
      `https://example.com/${"a".repeat(2100)}`,
    ]) {
      assert.notEqual(urlProblem(bad), null, JSON.stringify(bad.slice(0, 50)));
    }
  });
});

describe("official store pages", () => {
  it("accepts the App Store for iOS and Google Play for Android", () => {
    assert.equal(storeUrlProblem("ios", "https://apps.apple.com/in/app/health-age/id6744716742"), null);
    assert.equal(storeUrlProblem("ios", "https://itunes.apple.com/app/id6744716742"), null);
    assert.equal(storeUrlProblem("android", PLAY), null);
  });

  it("refuses the other store, other sites, lookalikes and other ports, naming the store that is needed", () => {
    for (const [platform, link] of [
      ["ios", PLAY],
      ["android", "https://apps.apple.com/in/app/health-age/id6744716742"],
      ["ios", "https://example.com/health-age"],
      ["ios", "https://apps.apple.com.example.org/app/id1"],
      ["android", "https://play.google.com:8443/store"],
      ["android", "https://evil.play.google.com/store"],
    ] as const) {
      assert.match(storeUrlProblem(platform, link)!, /must be a (App Store|Google Play) page/, link);
    }
    assert.match(storeUrlProblem("ios", PLAY)!, /App Store/);
    assert.match(storeUrlProblem("android", "https://apps.apple.com/app/id1")!, /Google Play/);
  });

  it("leaves the desktop channels with any plain https link", () => {
    for (const platform of ["windows-store", "windows-direct", "macos", "web"] as const) {
      assert.equal(storeUrlProblem(platform, "https://downloads.example.com/healthage"), null, platform);
    }
  });

  it("is part of the form's rules", () => {
    assert.match(validateForm(form({ updateUrls: { android: "https://apps.apple.com/app/id1" } }))["updateUrls.android"], /Google Play page/);
    assert.match(validateForm(form({ platforms: ["ios"], updateUrls: { ios: "https://example.com/x" } }))["updateUrls.ios"], /App Store page/);
    assert.deepEqual(validateForm(form(), { forPublish: true }), {});
  });
});

describe("the form's rules", () => {
  it("accepts a complete optional update", () => {
    assert.deepEqual(validateForm(form(), { forPublish: true }), {});
  });

  it("says what is wrong, field by field", () => {
    const errors = validateForm(form({ title: " ", latestVersion: "1.0", platforms: [], releaseNotes: "x".repeat(1001) }));
    assert.deepEqual(Object.keys(errors).sort(), ["latestVersion", "platforms", "releaseNotes", "title"]);
  });

  it("keeps the minimum version for a mandatory update and never above the latest", () => {
    const mandatory = (minimumSupportedVersion: string, latestVersion = "1.0.10") => form({ updateType: "mandatory", minimumSupportedVersion, latestVersion });
    assert.deepEqual(validateForm(mandatory("1.0.9"), { forPublish: true }), {});
    assert.deepEqual(validateForm(mandatory("1.0.10"), { forPublish: true }), {}, "equal to the latest is allowed");
    assert.match(validateForm(mandatory("1.0.11")).minimumSupportedVersion, /cannot be higher/);
    assert.match(validateForm(mandatory("1.1.0")).minimumSupportedVersion, /cannot be higher/, "compared as numbers");
    assert.ok(validateForm(mandatory("one")).minimumSupportedVersion);
  });

  it("needs a minimum to publish a mandatory update, but not to keep a draft", () => {
    const draft = form({ updateType: "mandatory" });
    assert.deepEqual(validateForm(draft), {});
    assert.match(validateForm(draft, { forPublish: true }).minimumSupportedVersion, /needs a minimum/);
  });

  it("refuses a minimum on an optional update", () => {
    assert.match(validateForm(form({ minimumSupportedVersion: "1.0.0" })).minimumSupportedVersion, /optional update has no minimum/);
  });

  it("needs a link for every platform except the web app before publishing", () => {
    const all = form({ platforms: APP_UPDATE_PLATFORMS.map((entry) => entry.id), updateUrls: {} });
    assert.deepEqual(validateForm(all), {}, "a draft may lack links");
    assert.deepEqual(Object.keys(validateForm(all, { forPublish: true })).sort(), [
      "updateUrls.android",
      "updateUrls.ios",
      "updateUrls.macos",
      "updateUrls.windows-direct",
      "updateUrls.windows-store",
    ]);
  });

  it("refuses an unsafe link even in a draft, naming its platform", () => {
    assert.match(validateForm(form({ updateUrls: { android: "http://example.com" } }))["updateUrls.android"], /https/);
  });
});

describe("working with the form", () => {
  it("selecting a platform keeps the list in the apps' order and starts it with its usual link", () => {
    let values = emptyForm();
    values = togglePlatform(values, "web");
    values = togglePlatform(values, "ios", "https://apps.apple.com/app/id1");
    values = togglePlatform(values, "android", PLAY);
    assert.deepEqual(values.platforms, ["ios", "android", "web"]);
    assert.equal(values.updateUrls.ios, "https://apps.apple.com/app/id1");
    assert.equal(values.updateUrls.web, undefined);
  });

  it("does not overwrite a link already typed, and deselecting drops the link", () => {
    let values = form({ platforms: ["android"], updateUrls: { android: "https://my.example.com/x" } });
    values = togglePlatform(togglePlatform(values, "android", PLAY), "android", PLAY);
    assert.equal(values.updateUrls.android, PLAY, "a platform selected again starts from its usual link");
    values = togglePlatform(values, "android", PLAY);
    assert.deepEqual(values.platforms, []);
    assert.deepEqual(values.updateUrls, {});
  });

  it("switching to an optional update clears the minimum", () => {
    const mandatory = form({ updateType: "mandatory", minimumSupportedVersion: "1.0.0" });
    assert.equal(setUpdateType(mandatory, "optional").minimumSupportedVersion, "");
    assert.equal(setUpdateType(form(), "mandatory").minimumSupportedVersion, "");
  });

  it("builds the request from what is on screen: trimmed, ordered, only the selected platforms' links", () => {
    const body = toRequestBody(
      form({
        title: "  HealthAge 1.0.3  ",
        latestVersion: " 1.0.3 ",
        platforms: ["web", "android"],
        releaseNotes: "   ",
        updateUrls: { android: ` ${PLAY} `, ios: "https://apps.apple.com/app/id1", web: "" },
      })
    );
    assert.deepEqual(body, {
      title: "HealthAge 1.0.3",
      latestVersion: "1.0.3",
      minimumSupportedVersion: null,
      platforms: ["android", "web"],
      releaseNotes: null,
      updateType: "optional",
      notificationMode: "update_only",
      updateUrls: { android: PLAY },
    });
  });

  it("sends a minimum only for a mandatory update", () => {
    assert.equal(toRequestBody(form({ minimumSupportedVersion: "1.0.0" })).minimumSupportedVersion, null);
    assert.equal(toRequestBody(form({ updateType: "mandatory", minimumSupportedVersion: " 1.0.0 " })).minimumSupportedVersion, "1.0.0");
  });

  it("knows when there are unsaved changes, ignoring spaces", () => {
    const base = form();
    assert.equal(isFormDirty(base, base), false);
    assert.equal(isFormDirty({ ...base, title: ` ${base.title} ` }, base), false);
    assert.equal(isFormDirty({ ...base, latestVersion: "1.0.3" }, base), true);
  });

  it("opens an existing update as a form, and duplicates one as a new draft", () => {
    const published = update({ status: "published", updateType: "mandatory", minimumSupportedVersion: "1.0.0" });
    const values = formFromUpdate(published);
    assert.equal(values.minimumSupportedVersion, "1.0.0");
    assert.deepEqual(duplicateAsDraft(published), values);
    assert.deepEqual(validateForm(values, { forPublish: true }), {});
  });
});

describe("the list", () => {
  it("builds the query for the backend", () => {
    assert.equal(buildListQuery(defaultFilters, 1, 25), "page=1&pageSize=25");
    assert.equal(buildListQuery({ status: "published", platform: "ios", search: " 1.0.3 " }, 2, 50), "status=published&platform=ios&search=1.0.3&page=2&pageSize=50");
  });

  it("describes platforms and versions for a row", () => {
    assert.equal(platformsSummary(["web", "ios"]), "iOS, Web");
    assert.equal(platformsSummary(APP_UPDATE_PLATFORMS.map((entry) => entry.id)), "All platforms");
    assert.equal(versionSummary(update()), "1.0.2");
    assert.equal(versionSummary(update({ updateType: "mandatory", minimumSupportedVersion: "1.0.0" })), "1.0.2 (minimum 1.0.0)");
  });

  it("offers the actions that fit the status", () => {
    const draft = update({ status: "draft" });
    const published = update({ status: "published" });
    const withdrawn = update({ status: "withdrawn" });
    assert.deepEqual([canEdit(draft), canPublish(draft), canWithdraw(draft)], [true, true, false]);
    assert.deepEqual([canEdit(published), canPublish(published), canWithdraw(published)], [false, false, true]);
    assert.deepEqual([canEdit(withdrawn), canPublish(withdrawn), canWithdraw(withdrawn)], [false, false, false]);
  });
});

describe("the popup preview", () => {
  it("shows an optional update as a card people can dismiss", () => {
    const preview = buildPopupPreview(form(), "android");
    assert.equal(preview.kind, "available");
    assert.equal(preview.title, "HealthAge 1.0.2");
    assert.equal(preview.latestVersionLine, "Latest version: 1.0.2");
    assert.equal(preview.releaseNotes, "Bug fixes.");
    assert.equal(preview.primaryButton, "Update Now");
    assert.equal(preview.dismissButton, "Later");
    assert.equal(preview.secondaryButton, null);
    assert.equal(preview.destination, `Opens ${PLAY}`);
  });

  it("shows a mandatory update below the minimum as a screen with no way to dismiss it", () => {
    const preview = buildPopupPreview(form({ updateType: "mandatory", minimumSupportedVersion: "1.0.0" }), "android");
    assert.equal(preview.kind, "required");
    assert.equal(preview.dismissButton, null);
    assert.equal(preview.primaryButton, "Update Now");
    assert.equal(preview.secondaryButton, "Check again");
    assert.match(preview.message!, /no longer supported/);
  });

  it("shows a mandatory update to someone who already meets the minimum as the ordinary card", () => {
    const preview = buildPopupPreview(form({ updateType: "mandatory", minimumSupportedVersion: "1.0.0" }), "android", { belowMinimum: false });
    assert.equal(preview.kind, "available");
    assert.equal(preview.dismissButton, "Later");
  });

  it("follows the form: title, version, notes, and the link of the chosen platform", () => {
    const values = form({ title: "", latestVersion: "", releaseNotes: "", platforms: ["ios", "web"], updateUrls: { ios: "https://apps.apple.com/app/id1" } });
    const empty = buildPopupPreview(values, "ios");
    assert.equal(empty.title, "A new version is available", "falls back to the app's own heading");
    assert.equal(empty.latestVersionLine, "Latest version: —");
    assert.equal(empty.releaseNotes, null);
    assert.equal(empty.destination, "Opens https://apps.apple.com/app/id1");
    assert.equal(buildPopupPreview(values, "web").destination, "Reloads the web app.");
    assert.match(buildPopupPreview(form({ updateUrls: {} }), "android").destination, /No link yet/);
    assert.match(buildPopupPreview(values, null).destination, /Choose a platform/);
  });
});

describe("notification mode", () => {
  const everyone = (overrides: Partial<AppUpdateFormValues> = {}) => form({ notificationMode: "announce_to_all", ...overrides });

  it("starts as only the people who need the update, and is sent and kept", () => {
    assert.equal(emptyForm().notificationMode, "update_only");
    assert.equal(toRequestBody(everyone()).notificationMode, "announce_to_all");
    assert.equal(formFromUpdate(update({ notificationMode: "announce_to_all" })).notificationMode, "announce_to_all");
    assert.equal(duplicateAsDraft(update({ notificationMode: "announce_to_all" })).notificationMode, "announce_to_all");
    assert.equal(isFormDirty(everyone(), form()), true);
  });

  it("reads a record from a backend that does not send it as update_only", () => {
    assert.equal(formFromUpdate({ ...update(), notificationMode: undefined as never }).notificationMode, "update_only");
  });

  it("needs release notes to publish to everyone, not to keep a draft", () => {
    assert.deepEqual(validateForm(everyone({ releaseNotes: "  " })), {});
    assert.match(validateForm(everyone({ releaseNotes: "  " }), { forPublish: true }).releaseNotes, /release notes/);
    assert.deepEqual(validateForm(form({ releaseNotes: "" }), { forPublish: true }), {});
  });

  it("previews Download Update for an older version and Got it, with nothing to download, for an up-to-date one", () => {
    const older = buildPopupPreview(everyone(), "android");
    assert.equal(older.label, "A new version is available");
    assert.equal(older.primaryButton, "Download Update");
    assert.equal(older.dismissButton, "Later");

    const current = buildPopupPreview(everyone(), "android", { onLatest: true });
    assert.equal(current.kind, "whats-new");
    assert.equal(current.label, "What's new");
    assert.equal(current.releaseNotes, "Bug fixes.");
    assert.equal(current.primaryButton, "Got it");
    assert.deepEqual([current.dismissButton, current.secondaryButton, current.latestVersionLine, current.message], [null, null, null, null]);
    assert.doesNotMatch(current.destination, /https:/);
  });

  it("leaves the previews of update_only and of the required screen as they were", () => {
    const plain = buildPopupPreview(form(), "android", { onLatest: true });
    assert.deepEqual([plain.kind, plain.label, plain.primaryButton], ["available", null, "Update Now"]);
    const required = buildPopupPreview(everyone({ updateType: "mandatory", minimumSupportedVersion: "1.0.0" }), "android");
    assert.deepEqual([required.kind, required.label, required.primaryButton, required.dismissButton], ["required", null, "Update Now", null]);
  });

  it("says before publishing that people who are up to date will see it too", () => {
    assert.match(buildConfirmation("publish", update({ notificationMode: "announce_to_all" })).description, /EVERYONE.*already have version 1\.0\.2/);
    assert.doesNotMatch(buildConfirmation("publish", update()).description, /EVERYONE/);
  });
});

describe("confirmations", () => {
  it("says who is affected and what to check before publishing an optional update", () => {
    const text = buildConfirmation("publish", update({ platforms: ["ios", "android"] }));
    assert.equal(text.title, "Publish this update?");
    assert.match(text.description, /iOS, Android/);
    assert.match(text.description, /next time their app checks/);
    assert.match(text.warning, /already available to install/);
    assert.equal(text.tone, "primary");
  });

  it("warns clearly before publishing a mandatory update", () => {
    const text = buildConfirmation("publish", update({ updateType: "mandatory", minimumSupportedVersion: "1.0.0" }));
    assert.match(text.warning, /MANDATORY/);
    assert.match(text.warning, /below 1\.0\.0 cannot use the app/);
    assert.equal(text.tone, "danger");
  });

  it("explains what withdrawing does", () => {
    const text = buildConfirmation("withdraw", update({ status: "published" }));
    assert.equal(text.title, "Withdraw this update?");
    assert.match(text.description, /stops being shown/);
    assert.match(text.warning, /cannot be published again/);
    assert.equal(text.tone, "danger");
  });
});

describe("server answers", () => {
  it("reads the per-field messages of a rejected form", () => {
    assert.deepEqual(fieldErrorsFrom({ fields: { title: "Enter a title.", "updateUrls.ios": "Enter the update link for this platform." } }), {
      title: "Enter a title.",
      "updateUrls.ios": "Enter the update link for this platform.",
    });
    for (const none of [null, undefined, "x", {}, { fields: {} }, { fields: { title: 4 } }]) assert.equal(fieldErrorsFrom(none), null);
  });

  it("explains which published update is in the way", () => {
    const message = conflictMessage({
      code: "APP_UPDATE_PLATFORM_CONFLICT",
      conflicts: [{ id: "x", title: "Android 1.0.2", latestVersion: "1.0.2", platforms: ["android", "ios"] }],
    });
    assert.match(message!, /Android 1\.0\.2/);
    assert.match(message!, /Android, iOS/);
    assert.match(message!, /Withdraw it first/);
    assert.equal(conflictMessage({ code: "OTHER" }), null);
    assert.equal(conflictMessage(null), null);
  });
});
