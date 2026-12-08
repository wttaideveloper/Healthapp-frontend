import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { AppUpdateDetailDrawer } from "./AppUpdateDetailDrawer";
import { AppUpdateFormDialog } from "./AppUpdateFormDialog";
import { AppUpdatesListBody } from "./AppUpdatesListBody";
import { AppUpdatesTable, type AppUpdateRowHandlers } from "./AppUpdatesTable";
import { AppUpdatesView } from "./AppUpdatesView";
import { PopupPreviewPanel, UpdatePopupPreview } from "./UpdatePopupPreview";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { buildConfirmation, buildPopupPreview, emptyForm } from "@/lib/admin/appUpdates";
import type { AppUpdate, AppUpdateFormValues, AppUpdateList } from "@/types/appUpdates";

const PLAY = "https://play.google.com/store/apps/details?id=com.wtt.healthAge";
const noop = () => undefined;
const html = (node: React.ReactElement) => renderToStaticMarkup(node);

const update = (overrides: Partial<AppUpdate> = {}): AppUpdate => ({
  id: "0b7a7c0e-2a0e-4b87-8b53-0a3c3d5b9b11",
  title: "HealthAge 1.0.2",
  latestVersion: "1.0.2",
  minimumSupportedVersion: null,
  platforms: ["android"],
  releaseNotes: "Performance improvements and bug fixes.",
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

const draft = update({ id: "d1", title: "Draft update", status: "draft" });
const published = update({
  id: "p1",
  title: "Published update",
  status: "published",
  updateType: "mandatory",
  minimumSupportedVersion: "1.0.0",
  platforms: ["android", "ios"],
  updateUrls: { android: PLAY, ios: "https://apps.apple.com/app/id1" },
  publishedAt: "2026-12-02T10:00:00.000Z",
  publishedBy: { id: null, email: "publisher@example.com" },
});
const withdrawn = update({
  id: "w1",
  title: "Withdrawn update",
  status: "withdrawn",
  publishedAt: "2026-12-02T10:00:00.000Z",
  publishedBy: { id: null, email: "publisher@example.com" },
  withdrawnAt: "2026-12-03T10:00:00.000Z",
  withdrawnBy: { id: null, email: "withdrawer@example.com" },
});

const handlers: AppUpdateRowHandlers = { onView: noop, onHistory: noop, onEdit: noop, onPublish: noop, onWithdraw: noop };

const list = (items: AppUpdate[]): AppUpdateList => ({ total: items.length, page: 1, pageSize: 25, items });

/** The row of one update, so one status's actions are not mixed up with another's. */
const rowOf = (markup: string, title: string): string => {
  const rows = markup.split("<tr").slice(1);
  const row = rows.find((candidate) => candidate.includes(`>${title}<`));
  assert.ok(row, `no row for ${title}`);
  return row.split("</tr>")[0]!;
};

describe("the update list", () => {
  const markup = html(<AppUpdatesTable items={[draft, published, withdrawn]} handlers={handlers} />);

  it("shows title, platforms, version, type, status, dates and the admin for each update", () => {
    const row = rowOf(markup, "Published update");
    assert.match(row, /1\.0\.2 \(minimum 1\.0\.0\)/);
    assert.match(row, /iOS, Android|Android, iOS/);
    assert.match(row, /Mandatory/);
    assert.match(row, /Published/);
    assert.match(row, /publisher@example\.com/);
    assert.match(rowOf(markup, "Draft update"), /Not published/);
    assert.match(rowOf(markup, "Draft update"), /author@example\.com/);
    assert.match(rowOf(markup, "Withdrawn update"), /withdrawer@example\.com/);
  });

  it("offers Edit and Publish only on a draft, and Withdraw only on a published update", () => {
    const draftRow = rowOf(markup, "Draft update");
    assert.match(draftRow, /Edit draft/);
    assert.match(draftRow, /aria-label="Publish /);
    assert.doesNotMatch(draftRow, /aria-label="Withdraw /);

    const publishedRow = rowOf(markup, "Published update");
    assert.match(publishedRow, /aria-label="Withdraw /);
    assert.doesNotMatch(publishedRow, /Edit draft/);
    assert.doesNotMatch(publishedRow, /aria-label="Publish /);

    const withdrawnRow = rowOf(markup, "Withdrawn update");
    assert.doesNotMatch(withdrawnRow, /Edit draft|aria-label="Publish |aria-label="Withdraw /);
  });

  it("lets every row be viewed and its history opened", () => {
    for (const title of ["Draft update", "Published update", "Withdrawn update"]) {
      const row = rowOf(markup, title);
      assert.match(row, /aria-label="View /);
      assert.match(row, /aria-label="View history of /);
    }
  });
});

describe("the list's states", () => {
  const request = (overrides: Partial<Parameters<typeof AppUpdatesListBody>[0]["request"]> = {}) => ({
    data: null as AppUpdateList | null,
    error: null as string | null,
    isLoading: false,
    reload: noop,
    ...overrides,
  });
  const body = (props: Partial<Parameters<typeof AppUpdatesListBody>[0]> & { request: ReturnType<typeof request> }) =>
    html(<AppUpdatesListBody hasFilters={false} handlers={handlers} onClearFilters={noop} onCreate={noop} {...props} />);

  it("shows a loading state while the first answer is awaited", () => {
    const out = body({ request: request({ isLoading: true }) });
    assert.match(out, /aria-busy="true"/);
    assert.match(out, /Loading app updates/);
  });

  it("shows the error, with a way to retry, when the list could not be loaded", () => {
    const out = body({ request: request({ error: "The server is temporarily unavailable." }) });
    assert.match(out, /Could not load app updates/);
    assert.match(out, /The server is temporarily unavailable\./);
    assert.match(out, /Retry/);
  });

  it("says there are no updates yet, and offers to create one", () => {
    const out = body({ request: request({ data: list([]) }) });
    assert.match(out, /No app updates yet/);
    assert.match(out, /New update/);
    assert.match(out, /Nothing reaches the apps until you publish it/);
  });

  it("says nothing matches when filters are on, and offers to clear them", () => {
    const out = body({ request: request({ data: list([]) }), hasFilters: true });
    assert.match(out, /No updates match these filters/);
    assert.match(out, /Clear filters/);
    assert.doesNotMatch(out, /No app updates yet/);
  });

  it("shows the list, and keeps it with a note when a refresh fails", () => {
    const out = body({ request: request({ data: list([draft]), error: "offline" }) });
    assert.match(out, /Draft update/);
    assert.match(out, /Could not refresh: offline\. Showing the last result\./);
  });

  it("shows the page's loading state in place while the first answer has not arrived", () => {
    const out = html(<AppUpdatesView onNotify={noop} />);
    assert.match(out, /App updates/);
    assert.match(out, /New update/);
    assert.match(out, /Loading app updates/);
    assert.match(out, /does not release a build/, "says that publishing does not ship a build");
  });
});

describe("the popup preview", () => {
  const values = (overrides: Partial<AppUpdateFormValues> = {}): AppUpdateFormValues => ({
    ...emptyForm(),
    title: "HealthAge 1.0.2",
    latestVersion: "1.0.2",
    platforms: ["android", "web"],
    releaseNotes: "Performance improvements and bug fixes.",
    updateUrls: { android: PLAY },
    ...overrides,
  });

  it("shows an optional update with title, version, notes, Update Now and Later", () => {
    const out = html(<UpdatePopupPreview preview={buildPopupPreview(values(), "android")} />);
    assert.match(out, />HealthAge 1\.0\.2</);
    assert.match(out, /Latest version: 1\.0\.2/);
    assert.match(out, /Performance improvements and bug fixes\./);
    assert.match(out, />Update Now</);
    assert.match(out, />Later</);
    assert.match(out, /Preview: update available card/);
    assert.match(out, new RegExp(`Opens ${PLAY.replace(/[.?]/g, "\\$&")}`));
  });

  it("shows a mandatory update with no Later and no way to close it", () => {
    const out = html(<UpdatePopupPreview preview={buildPopupPreview(values({ updateType: "mandatory", minimumSupportedVersion: "1.0.0" }), "android")} />);
    assert.match(out, /Preview: update required screen/);
    assert.match(out, />Update Now</);
    assert.match(out, />Check again</);
    assert.doesNotMatch(out, />Later</);
    assert.match(out, /no close button/);
  });

  it("lets the admin choose the platform and, for a mandatory update, who is looking", () => {
    const optional = html(<PopupPreviewPanel values={values()} />);
    assert.match(optional, /Preview for/);
    assert.match(optional, /Android/);
    assert.doesNotMatch(optional, /Installed version/);

    const mandatory = html(<PopupPreviewPanel values={values({ updateType: "mandatory", minimumSupportedVersion: "1.0.0" })} />);
    assert.match(mandatory, /Installed version/);
    assert.match(mandatory, /Below the minimum/);
    assert.match(mandatory, /At or above the minimum/);
  });

  it("asks for a platform before there is one", () => {
    const out = html(<PopupPreviewPanel values={values({ platforms: [], updateUrls: {} })} />);
    assert.match(out, /Choose a platform first/);
    assert.match(out, /Choose a platform to see where Update Now leads/);
  });
});

describe("the form", () => {
  const dialog = (props: Partial<Parameters<typeof AppUpdateFormDialog>[0]> = {}) =>
    html(
      <AppUpdateFormDialog
        mode="create"
        baseline={emptyForm()}
        options={null}
        isBusy={false}
        serverErrors={{}}
        generalError={null}
        onSave={async () => true}
        onClose={noop}
        {...props}
      />
    );

  it("offers every field of an announcement, and saves only a draft", () => {
    const out = dialog();
    for (const text of [
      "New app update",
      "Title",
      "Update type",
      "Latest version",
      "Minimum supported version",
      "Platforms",
      "Release notes",
      "iOS",
      "Android",
      "Windows (Microsoft Store)",
      "Windows (direct installer)",
      "macOS",
      "Web",
      "Preview",
      "Save draft",
    ]) {
      assert.ok(out.includes(text), text);
    }
    assert.match(out, /Nothing reaches the apps until you publish it/);
    assert.doesNotMatch(out, />Publish</, "publishing is a separate, confirmed step");
  });

  it("has no minimum for an optional update, and one for a mandatory update", () => {
    const optional = dialog();
    assert.match(optional, /id="app-update-minimum"[^>]*disabled/);
    assert.match(optional, /never blocks anyone/);

    const mandatory = dialog({ baseline: { ...emptyForm(), updateType: "mandatory", minimumSupportedVersion: "1.0.0" } });
    assert.doesNotMatch(mandatory, /id="app-update-minimum"[^>]*disabled/);
    assert.match(mandatory, /Anyone below this version must update/);
  });

  it("asks for a link for each selected platform", () => {
    const out = dialog({ baseline: { ...emptyForm(), platforms: ["android", "web"], updateUrls: { android: PLAY } } });
    assert.match(out, /id="app-update-url-android"/);
    assert.match(out, /id="app-update-url-web"/);
    assert.match(out, /optional: the web app reloads/);
    assert.doesNotMatch(out, /id="app-update-url-ios"/);
    assert.match(out, /Only https links are accepted/);
  });

  it("shows what the server rejected next to each field, and the general message", () => {
    const out = dialog({
      baseline: { ...emptyForm(), platforms: ["ios"], updateUrls: {} },
      serverErrors: { title: "Enter a title.", "updateUrls.ios": "Enter the update link for this platform.", latestVersion: "Use the form MAJOR.MINOR.PATCH, for example 1.0.2." },
      generalError: "The server did not accept some fields. They are marked below.",
    });
    assert.match(out, /Enter a title\./);
    assert.match(out, /Enter the update link for this platform\./);
    assert.match(out, /MAJOR\.MINOR\.PATCH/);
    assert.match(out, /The server did not accept some fields/);
    assert.match(out, /aria-invalid="true"/);
  });

  it("shows the saving state and disables the buttons while it saves", () => {
    const out = dialog({ isBusy: true });
    assert.match(out, /Saving…/);
    assert.match(out, /<button type="button"[^>]*disabled=""[^>]*>Cancel/);
  });

  it("opens an existing draft for editing", () => {
    const out = dialog({
      mode: "edit",
      baseline: { ...emptyForm(), title: "HealthAge 1.0.2", latestVersion: "1.0.2", platforms: ["android"], updateUrls: { android: PLAY } },
    });
    assert.match(out, /Edit app update/);
    assert.match(out, /Save changes/);
    assert.match(out, /value="HealthAge 1\.0\.2"/);
    assert.match(out, />HealthAge 1\.0\.2</, "and previews it");
  });
});

describe("the detail drawer", () => {
  const drawer = (item: AppUpdate | null) =>
    html(<AppUpdateDetailDrawer update={item} onClose={noop} onEdit={noop} onPublish={noop} onWithdraw={noop} onDuplicate={noop} />);

  it("shows the update, its links, who and when, a preview and the history", () => {
    const out = drawer(published);
    assert.match(out, /Published update/);
    assert.match(out, /Mandatory/);
    assert.match(out, /Minimum version/);
    assert.match(out, /https:\/\/apps\.apple\.com\/app\/id1/);
    assert.match(out, /publisher@example\.com/);
    assert.match(out, /Preview/);
    assert.match(out, /History/);
    assert.match(out, /Loading history/);
  });

  it("offers Withdraw for a published update and Edit and Publish for a draft", () => {
    assert.match(drawer(published), /Withdraw…/);
    assert.doesNotMatch(drawer(published), /Publish…|Edit draft/);
    assert.match(drawer(draft), /Publish…/);
    assert.match(drawer(draft), /Edit draft/);
    assert.doesNotMatch(drawer(draft), /Withdraw…/);
    assert.doesNotMatch(drawer(withdrawn), /Publish…|Withdraw…|Edit draft/);
    assert.match(drawer(withdrawn), /Duplicate as draft/);
  });

  it("renders nothing while no update is chosen", () => {
    assert.equal(drawer(null).includes("Published update"), false);
  });
});

describe("announce to all", () => {
  const everyone: AppUpdateFormValues = {
    ...emptyForm(),
    notificationMode: "announce_to_all",
    title: "HealthAge 1.0.2",
    latestVersion: "1.0.2",
    platforms: ["android"],
    releaseNotes: "Faster reports.",
    updateUrls: { android: PLAY },
  };
  const dialog = (baseline: AppUpdateFormValues) =>
    html(
      <AppUpdateFormDialog mode="create" baseline={baseline} options={null} isBusy={false} serverErrors={{}} generalError={null} onSave={async () => true} onClose={noop} />
    );

  it("offers both choices, and warns about older app builds when everyone is chosen", () => {
    const off = dialog(emptyForm());
    assert.match(off, /Who sees the popup/);
    assert.match(off, /value="update_only"[^>]*checked=""|checked=""[^>]*value="update_only"/);
    assert.doesNotMatch(off, /released before this option existed/);

    const on = dialog(everyone);
    assert.match(on, /value="announce_to_all"[^>]*checked=""|checked=""[^>]*value="announce_to_all"/);
    assert.match(on, /released before this option existed ignore it/);
    assert.match(on, /Needed to publish/);
  });

  it("lets the admin preview the up-to-date person too", () => {
    const panel = html(<PopupPreviewPanel values={everyone} />);
    assert.match(panel, /Older version/);
    assert.match(panel, /Already up to date/);
    assert.match(panel, />Download Update</);
    assert.doesNotMatch(html(<PopupPreviewPanel values={{ ...everyone, notificationMode: "update_only" }} />), /Already up to date|Download Update/);
  });

  it("draws the what's new card with Got it and no update button", () => {
    const out = html(<UpdatePopupPreview preview={buildPopupPreview(everyone, "android", { onLatest: true })} />);
    assert.match(out, /Preview: what&#x27;s new card/);
    assert.match(out, />Got it</);
    assert.match(out, /Faster reports\./);
    assert.doesNotMatch(out, />Download Update<|>Update Now<|>Later</);
  });

  it("is marked in the list and in the details", () => {
    const item = update({ notificationMode: "announce_to_all" });
    assert.match(html(<AppUpdatesTable items={[item]} handlers={handlers} />), /Shown to everyone/);
    assert.doesNotMatch(html(<AppUpdatesTable items={[update()]} handlers={handlers} />), /Shown to everyone/);
    const details = html(<AppUpdateDetailDrawer update={item} onClose={noop} onEdit={noop} onPublish={noop} onWithdraw={noop} onDuplicate={noop} />);
    assert.match(details, /Shown to/);
    assert.match(details, /Everyone, including up-to-date users/);
  });
});

describe("the confirmations", () => {
  const dialog = (kind: "publish" | "withdraw", item: AppUpdate) => {
    const copy = buildConfirmation(kind, item);
    return html(
      <ConfirmDialog
        open
        title={copy.title}
        description={copy.description}
        warning={copy.warning}
        confirmLabel={copy.confirmLabel}
        tone={copy.tone}
        onConfirm={noop}
        onCancel={noop}
      />
    );
  };

  it("asks before publishing, naming the update, the platforms and what to check", () => {
    const out = dialog("publish", draft);
    assert.match(out, /Publish this update\?/);
    assert.match(out, /Draft update/);
    assert.match(out, /Android/);
    assert.match(out, /Publish update/);
    assert.match(out, /Cancel/);
  });

  it("warns that a mandatory update locks people out until they update", () => {
    const out = dialog("publish", published);
    assert.match(out, /MANDATORY/);
    assert.match(out, /cannot use the app until they update/);
  });

  it("asks before withdrawing, and says it cannot be published again", () => {
    const out = dialog("withdraw", published);
    assert.match(out, /Withdraw this update\?/);
    assert.match(out, /stops being shown/);
    assert.match(out, /cannot be published again/);
    assert.match(out, /Withdraw update/);
  });
});
