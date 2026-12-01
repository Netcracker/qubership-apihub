# Operations Migrations Tracking

| | |
| --- | --- |
| **Design Item ID** | [APIHUB-13621](https://tms.netcracker.com/browse/APIHUB-13621) |
| **Design Item Name** | Operations Migrations Tracking |
| **Related Design Items** | TBD |
| **Related API** | TBD. Query and mutation hooks use client-side deterministic stubs or MSW handlers until backend contracts are defined. |
| **Revision History** | 18.11.2026: Initial version.<br>19.11.2026: Applied review decisions, clarified the read-only main dialog, and added the component diagram.<br>27.11.2026: Merged business design (`APIHUB-13621`), mapped entities and Portal UI surfaces across the registry, Add/Edit/Cancel flows, and API Contracts/API Changes marks, resolved answered questions, and added open questions.<br>30.11.2026: Consolidated review decisions for OQ-1 (backend note), OQ-2, OQ-3, OQ-5, OQ-6, OQ-7, OQ-12 (superseding UTC in OQ-9), OQ-13, and OQ-15.<br>01.12.2026: Recorded empty-target fallback navigation (OQ-7), icon reuse (`DeleteIcon`, `CheckCircleIcon`, `InfoFilledIcon`, `WarningIconMui`) and `MigrationIcon` SVG, `Cancel Migration?` and `Leave without saving?` buttons (`Keep Editing` red before `Leave` outlined), `Add Migration` single-row toolbar, `Comment` commit, `Search` reset, and `Migration Status` column, React Router SPA navigation, all-`VersionPage` button placement, active-tab info icons, column proportions, single-line wrapping package/version links (OQ-6), `Edit` before `Cancel` in `Manage` and outlined `Add Migration` on both tabs (OQ-21), self-package exclusion and dependent version filter narrowing (OQ-10), two-line empty states (OQ-11), and single-mark scope restricted to `API Contracts` and `API Changes` rows (OQ-19). |

---

## Summary

Add manual operations migrations tracking to Portal so package teams can record when an operation removed or deprecated
in a package version moved to another package, optionally map the target operation, and explain why. Surface each
migration in three places: a package-wide `Migrated Operations` registry dialog opened from the `Migrations` button in
`VersionPageToolbar` (with `Migrated From` and `Migrated To` tabs, search, filters, sorting, bulk `Add Migration`,
`Edit Migration`, and `Cancel Migration`), inline migration marks next to operations in `API Contracts`, and inline
migration marks next to changed operations in `API Changes`. APIHUB stores and displays user-authored records without
auto-detecting moves or altering comparison severity, so a removed operation remains breaking.

## Assumptions

- Migrations are registered manually; APIHUB never infers or performs a move automatically.
- Registering a migration does not alter change severity: a removed operation remains breaking in comparisons.
- One source operation corresponds to at most one migration record (`1:1` per source operation). Bulk registration in
  `Add Migration` can submit multiple source operations at once, creating an independent record with its own optional
  target operation and mandatory comment for each selected row.
- A migration cannot split one source operation across two target operations, whereas multiple source operations may
  point to the same target operation (`N:1`).
- Each record is stored on the `sourceVersion` of the source package in which the operation was removed or deprecated.
- Inline migration marks appear only on operation rows in `API Contracts` and `API Changes` (omitted on the
  `Deprecated` version tab and in `OperationPreview` and `OperationPage` headers), with at most one migration icon next
  to an operation title, and only on the exact package version associated with the migration side (`sourceVersion` or
  `targetVersion`). By contrast, the `Migrated Operations` dialog is a package-wide registry covering all versions of
  the current package.
- `Target Package` (a different package in the same workspace, excluding the current source package), `Target Version`,
  and `Comment` are mandatory on every record. `Target Endpoint` is optional so a record can still direct consumers to
  the target package and version when a business-process change leaves no direct endpoint equivalent.
- `Target Version` may be any `release` or `draft` version of the target package, including versions published with
  errors via tolerant publication.
- Migrations are registered and viewed within a single workspace. Permissions reuse workspace/package roles without a
  separate migration permission model; enforcement is expected to be primarily a backend responsibility, while UI
  visibility gates remain tracked in OQ-1.
- `MigrationsButton` renders in `VersionPageToolbar` immediately before `Copy` across all `VersionPage` subpages for
  packages (`PACKAGE_KIND`), excluded on dashboards (`DASHBOARD_KIND`), matching `Copy` button styling
  (`variant="outlined"`, `#353C4E` text and `MigrationIcon`), and displays `Migrations (<count>)` with `0`
  (`Migrations (0)`) when no migrations exist, while loading, or on query failure. Computing and returning the count is
  expected to be a backend responsibility.
- `MigratedOperationsDialog` hosts three internal views (`registry`, `add`, `edit`) inside a full-width, full-height
  modal container matching `EditOperationGroupContentDialog` (`fullWidth`, `maxWidth={false}`, `100vh` `DialogContent`
  height), with no user-resizable table columns or filter sidebar for now. The `registry` view is read-only: tabs,
  search, filters, sorting, and filter-panel visibility never mark state dirty.
- Only `AddMigrationView` and `EditMigrationView` own editable form state and can trigger `LeaveMigrationDialog`. In
  `AddMigrationView`, only checking a row, changing `Target Endpoints`, or typing a `Comment` makes the form dirty
  (selecting `Target Package`, `Target Version`, or searching does not), and the view stays dirty after `Add` if any
  remaining unchecked rows still hold edits. The header back arrow returns to `registry`, whereas the top-right close
  button (`×`), backdrop click, and `Escape` close `MigratedOperationsDialog` completely.
- When `MigratedOperationsDialog` opens, `Migrated From` is active. Each tab (`Migrated From` and `Migrated To`) owns
  completely independent view state — nothing is shared across tabs (`SearchBar` query, all `MigrationFilters` values,
  `Sort by`, filter-panel visibility, and accordion expansion are all per-tab). Each tab initializes with
  `Filter by This Package Version` set to the current route `versionId`, other filters set to `All`, the filter sidebar
  hidden with all accordions expanded, and `Sort by` set to `Newest first`, preserves its own state across tab switches
  while the dialog stays open, and resets when the dialog closes.
- Date-range filtering and `Last Modified` display use the user's local timezone everywhere: `MigrationFilters` reuses
  `react-multi-date-picker` in range mode with `toISODateRange`, and `Last Modified` cells reuse the shared
  `FormattedDate` component (with `toTimezone`/`toDateFormat` in inline tooltips).
- Pagination is omitted in `MigrationTable` and `AddMigrationView` for now because migration volume per package is
  expected to stay small; revisit pagination when the `portal-backend` API contract is defined.
- Search and filter changes update controls immediately and recalculate queries after `DEFAULT_DEBOUNCE` (500ms).
- Backend persistence and REST contracts remain `TBD`. Query and mutation hooks encapsulate deterministic client-side
  stubs (or MSW handlers) so replacing `queryFn`/`mutationFn` with `portalRequestJson` leaves UI components unchanged.
- Figma links were copied semantically from the business design without opening external frames; visual details not
  stated in prose remain in Open Questions.

## Domain Concepts

| Business Concept | UI / TypeScript Mapping | Description |
| --- | --- | --- |
| Migration | `OperationMigration` (`OperationMigrationDto`) | User-created record stating that one removed or deprecated operation of a source package version moved to a target package version, with an optional target operation and mandatory comment. |
| Source version | `sourcePackage.versionKey` (`VersionKey`) | Version of the source package where the operation was removed or deprecated and on which the migration record is stored. |
| Source endpoint | `sourceOperation` (`OperationData`) | Mandatory operation that moved away; carries title, API type, method/action/type, path/channel, and `deprecated` flag. |
| Target package | `targetPackage.packageKey` (`PackageKey`) | Mandatory package within the same workspace (excluding the current source package) to which the capability moved. |
| Target version | `targetPackage.versionKey` (`VersionKey`) | Mandatory `release` or `draft` version of the target package selected when the record is saved; does not auto-advance when newer target versions are published. |
| Target endpoint | `targetOperation` (`OperationData \| undefined`) | Optional counterpart operation in `targetVersion`. Empty when no direct operation equivalent exists. |
| Comment | `comment` (`string`) | Mandatory migration reason stored per record; truncated with ellipsis in table cells and shown in full on hover. |
| Outgoing migration (`Migrated From` tab) | `MigrationDirection = 'from'` (`MIGRATED_FROM_TAB`) | Record created in the current package. Shown on `Migrated From`, where both `Edit migration` and `Cancel migration` are available. |
| Incoming migration (`Migrated To` tab) | `MigrationDirection = 'to'` (`MIGRATED_TO_TAB`) | Record created in another package that targets the current package. Shown on `Migrated To`, where `Cancel migration` is available and `Edit migration` is omitted. |
| Migrations counter | `useMigratedOperationsCount` (`number`) | Total migration records (`Migrated From` plus `Migrated To`) associated with the currently selected package version in `VersionPageToolbar`; renders `0` when no migrations exist, while loading, or on query failure. |
| Inline migration mark | `OperationMigrationSummary` / `OperationMigrationIndicator` | Single `MigrationIcon` (`#353C4E`, `#0068FF` on hover) rendered after the operation title (and after `DeprecatedBadge` when present) only on operation rows in `API Contracts` and `API Changes` (never in `OperationPreview` or `OperationPage` headers), with a 3-line tooltip (`#353C4E` labels, `#000000` values) and client-side React Router SPA navigation (`NavLink` / `NavigationProvider`, without reloading the app) to `OperationPage` (or `getVersionPath` when `targetOperation` is absent). |
| `All` / `Yes` / `No` deprecated filter | `DeprecatedFilterValue = 'all' \| 'yes' \| 'no'` | `General Filters` select option in `MigrationFilters`; defaults to `'all'`. Target operation column scope is tracked in OQ-8. |
| `Newest first` / `Oldest first` | `MigrationSortOrder = 'desc' \| 'asc'` | Sorts registry rows by `lastModifiedAt` descending (default) or ascending. |
| Dirty migration view | `isDirty` in `AddMigrationView` or `EditMigrationView` | Unsaved row checks, target-endpoint overrides, or comments in `AddMigrationView` (including remaining edited unchecked rows after `Add`), or modified fields in `EditMigrationView`, that arm `LeaveMigrationDialog`. |

### Migration Matching Status (`Migration Status`)

Evaluated per candidate source operation in `AddMigrationView` once both `Target Package` and `Target Version` are
selected, and rendered in the `Migration Status` column as an icon immediately before the status label:

| Business Value | UI Enum (`MigrationMatchStatus`) | Leading Icon | Description |
| --- | --- | --- | --- |
| `Matched Automatically` | `'matched-automatically'` | Shared `CheckCircleIcon` (`#00BB5B`) | An operation with the same API type, path, and method exists in `targetVersion` and is pre-filled into `Target Endpoints`. |
| `Mapped Manually` | `'mapped-manually'` | Shared `InfoFilledIcon` (`#0068FF`) | The user manually selected a target operation from `targetVersion` in the `Target Endpoints` cell. |
| `No Matching Operation` | `'no-matching-operation'` | Shared `WarningIconMui` (`#FFB02E`) | No operation with the same API type, path, and method exists in `targetVersion`; `Target Endpoints` shows the `Select endpoint` placeholder and the row remains valid to save without a target operation. |

## Component Design

Status: **planned**; existing host mechanisms and new Portal/shared components are distinguished in node labels.

```mermaid
flowchart TB
  subgraph VersionSurfaces["Portal version surfaces"]
    VPT["VersionPageToolbar (Existing)"]
    MB["MigrationsButton (Planned: icon, count, tooltip)"]
    VCS["VersionContractsSubPage cells and lists (Existing)"]
    VAC["VersionApiChangesSubPage / OperationChangeCell (Existing)"]
    OMI["OperationMigrationIndicator (Planned shared: icon, tooltip, nav)"]

    VPT --> MB
    VCS --> OMI
    VAC --> OMI
  end

  EB["EventBusProvider (Existing)"]
  NP["NavigationProvider (Existing)"]
  PD["PopupDelegate (Existing)"]

  MB -->|"showMigratedOperationsDialog(packageKey, versionKey)"| EB
  EB --> PD
  OMI -->|"React Router SPA navigate (no reload)"| NP

  subgraph DialogHost["Portal migration modal"]
    MOD["MigratedOperationsDialog (Planned: full-screen step host and per-tab state)"]
    MRV["MigrationRegistryView (Planned: tabs, toolbar, filter layout)"]
    MT["MigrationToolbar (Planned: tabs + active info icon, search, filter, outlined Add)"]
    MF["MigrationFilters (Planned: per-tab accordions, Sort by)"]
    MTable["MigrationTable (Planned: direction-specific 7-column table)"]
    AMV["AddMigrationView (Planned: 1-row selectors, candidate match table)"]
    EMV["EditMigrationView (Planned: two-column edit form)"]
    CMD["CancelMigrationDialog (Planned: wraps ConfirmationDialog)"]
    CG["CloseGuard (Planned: tracks back vs close on dirty step)"]
    LMD["LeaveMigrationDialog (Planned: Keep Editing / Leave)"]

    MOD --> MRV
    MRV --> MT
    MRV --> MF
    MRV --> MTable
    MOD --> AMV
    MOD --> EMV
    MOD --> CMD
    MOD --> CG
    CG -->|"dirty add/edit"| LMD
    MT -->|"open add step"| AMV
    MTable -->|"open edit step (Migrated From)"| EMV
    MTable -->|"open cancel confirm (both tabs)"| CMD
  end

  PD --> MOD

  subgraph DataLayer["Portal migration /api hooks"]
    QCount["useMigratedOperationsCount"]
    QList["useMigratedOperations + useMigrationFilterOptions"]
    QCand["useMigrationCandidates + package/version/operation hooks"]
    Mut["useCreateMigrations / useUpdateMigration / useCancelMigration"]
    Stubs["Deterministic stubs / MSW (Current)"]
    BE["portal-backend REST API (Future: TBD)"]

    QCount --> Stubs
    QList --> Stubs
    QCand --> Stubs
    Mut --> Stubs
    Stubs -. "replace transport" .-> BE
  end

  MB --> QCount
  MRV --> QList
  AMV --> QCand
  AMV --> Mut
  EMV --> QCand
  EMV --> Mut
  CMD --> Mut
  Mut -->|"useShowSuccessNotification + query invalidation"| EB
```

### Component locations and responsibilities

| Component | Status and host location | Responsibility |
| --- | --- | --- |
| `VersionPageToolbar` | Existing: `frontend/ui/packages/portal/src/routes/root/PortalPage/VersionPage/VersionPageToolbar.tsx` | Hosts `MigrationsButton` immediately before `CopyPackageVersionButton` across all `VersionPage` subpages for `PACKAGE_KIND` versions. |
| `MigrationsButton` | Planned: `VersionPage/MigrationsButton.tsx` | Renders outlined button matching `Copy` (`#353C4E` `DEFAULT_TEXT_COLOR`), `MigrationIcon`, combined version count (`count ?? 0`, falling back to `0` when empty, loading, or failed), `"Migrated Operations"` tooltip, and dispatches `showMigratedOperationsDialog`. |
| `MigrationIcon` | Planned: `frontend/ui/packages/shared/src/icons/MigrationIcon.tsx` | Renders the `14x14` migration SVG (`color={DEFAULT_TEXT_COLOR}` `#353C4E` by default, `#0068FF` on hover in `OperationMigrationIndicator`); all other icons reuse existing `DeleteIcon` (`#626D82`), `EditIcon`, `CheckCircleIcon` (`#00BB5B`), `InfoFilledIcon` (`#0068FF`), `WarningIconMui` (`#FFB02E`), `InfoContextIcon`, `FilterIcon`, `CloseIcon`, and `ArrowBackIcon`. |
| `OperationMigrationIndicator` | Planned: `frontend/ui/packages/shared/src/components/Operations/OperationMigrationIndicator.tsx` | Shared icon control placed next to `DeprecatedBadge` in `OperationTitleWithMeta` (`API Contracts`) and `OperationChangeCell` (`API Changes`), rendering `MigrationIcon` (`#353C4E`, `#0068FF` on hover), the 3-line tooltip (`#353C4E` labels, `#000000` values), and React Router SPA navigation (`NavLink` / `useNavigate` via `NavigationProvider`, without reloading the app) to `OperationPage` or `getVersionPath`. |
| `OperationMigrationDto` and shared summary types | Planned: `frontend/ui/packages/shared/src/entities/operation-migrations.ts` and `packages/portal/src/entities/operation-migrations.ts` | Define wire `Dto` types, UI `OperationMigration`, `MigrationMatchStatus`, and `OperationMigrationSummary` used by shared cells and Portal views. |
| `EventBusProvider` and `PopupDelegate` | Existing: `packages/portal/src/routes/EventBusProvider.tsx`, `packages/shared/src/components/PopupDelegate.tsx` | Transport `showMigratedOperationsDialog({ packageKey, versionKey })` and mount `MigratedOperationsDialog` only while open. |
| `MigratedOperationsDialog` | Planned: `VersionPage/MigratedOperationsDialog/MigratedOperationsDialog.tsx` | Full-width, full-height `Dialog` host (`fullWidth`, `maxWidth={false}`, `100vh` content height) that owns modal step state (`registry`, `add`, `edit`), independent per-tab registry view states, and `CloseGuard` routing between `back` and `close`. |
| `MigrationToolbar` | Planned: `VersionPage/MigratedOperationsDialog/MigrationToolbar.tsx` | Renders `Migrated From` and `Migrated To` tabs (showing `InfoContextIcon` only on the active tab), per-tab `SearchBar`, `FilterButton`, and an outlined `Add Migration` button visible on both tabs. |
| `MigrationFilters` | Planned: `VersionPage/MigratedOperationsDialog/MigrationFilters.tsx` | Renders fixed-width (non-resizable) tab-mirrored accordions (`Migrated From`, `Migrated To`, `General Filters`) and `Sort by` radio group with per-tab state, `All`-prefixed record options (narrowing counterpart versions when a counterpart package is selected), and 500ms debounced updates. |
| `MigrationTable` | Planned: `VersionPage/MigratedOperationsDialog/MigrationTable.tsx` | Renders direction-specific seven-column TanStack Table (non-resizable: equal `1x` width on the first five columns, `0.8x` (`-20%`) on `Last Modified`, content width on `Manage`), single-line wrapping `<package-name> <package-version>` `NavLink`s, always-visible `Manage` icons, skeletons, and `Placeholder` states. |
| `AddMigrationView` | Planned: `VersionPage/MigratedOperationsDialog/AddMigrationView/` | Implements Step 2: back/close header, single-row toolbar with disabled `Source Package` and `Source Version` dropdowns, searchable `Target Package` (`OptionItem`), `Target Version` (`VersionStatusChip` and `VersionErrorIndicator`), and `Search by Source Endpoints` (reset on target change), 5-column matching table (`Comment` submitted on `Enter` or click outside; icon-prefixed `Migration Status`), and `Add` submission. |
| `EditMigrationView` | Planned: `VersionPage/MigratedOperationsDialog/EditMigrationView.tsx` | Implements UC 11: back/close header, two-column form (`Endpoints` disabled, searchable clearable `Target Endpoint`, mandatory `Target Package`, `Target Version`, and `Comment`), dependent clearing, and `Save` submission. |
| `CancelMigrationDialog` | Planned: `VersionPage/MigratedOperationsDialog/CancelMigrationDialog.tsx` | Wraps shared `ConfirmationDialog` (`confirmButtonName="Confirm"`, red `confirmButtonColor="error"`, and `Cancel`) for `"Cancel Migration?"` on both tabs and triggers `useCancelMigration`. |
| `LeaveMigrationDialog` | Planned: `VersionPage/MigratedOperationsDialog/LeaveMigrationDialog.tsx` | Confirms `"Leave without saving?"` using `DialogForm` with red contained `Keep Editing` (`color="error"`) followed by default outlined `Leave` (`variant="outlined"`) when dismissing a dirty `AddMigrationView` or `EditMigrationView`. |
| Migration `/api` hooks | Planned: `VersionPage/MigratedOperationsDialog/api/` | Encapsulate React Query keys, cache invalidation, and transport (deterministic stubs/MSW now; `portalRequestJson` later) with no UI or notification side effects inside `/api`. |

### Icon Assets

`MigrationIcon` (`frontend/ui/packages/shared/src/icons/MigrationIcon.tsx`) is used in `MigrationsButton` (`#353C4E`,
matching `Copy`) and in `OperationMigrationIndicator` (`#353C4E` default, `#0068FF` on hover):

```svg
<svg width="14" height="14" viewBox="0 0 14 14" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M9 2.5C9 1.11929 10.1193 0 11.5 0C12.8807 0 14 1.11929 14 2.5C14 3.88071 12.8807 5 11.5 5C11.4601 5 11.4203 4.99906 11.3808 4.99721L10.9455 5.81997C10.6748 6.33154 10.2174 6.71913 9.66835 6.90218L4.83627 8.51315C4.64592 8.57661 4.48893 8.71369 4.40041 8.89376L4.07404 9.55763C4.63896 10.016 5 10.7158 5 11.5C5 12.8807 3.88071 14 2.5 14C1.11929 14 0 12.8807 0 11.5C0 10.1193 1.11929 9 2.5 9C2.55842 9 2.61638 9.002 2.6738 9.00595L3.05428 8.23199C3.31985 7.69179 3.7908 7.28053 4.36185 7.09014L9.19394 5.47918C9.37696 5.41816 9.52943 5.28897 9.61966 5.11844L9.96213 4.47117C9.3765 4.01362 9 3.30078 9 2.5ZM11.5 1.5C10.9477 1.5 10.5 1.94772 10.5 2.5C10.5 3.05228 10.9477 3.5 11.5 3.5C12.0523 3.5 12.5 3.05228 12.5 2.5C12.5 1.94772 12.0523 1.5 11.5 1.5ZM2.5 10.5C1.94772 10.5 1.5 10.9477 1.5 11.5C1.5 12.0523 1.94772 12.5 2.5 12.5C3.05228 12.5 3.5 12.0523 3.5 11.5C3.5 10.9477 3.05228 10.5 2.5 10.5Z" fill="currentColor"/>
</svg>
```

Status icons in `AddMigrationView` (`Migration Status` column):

- `Matched Automatically`: reuse shared `CheckCircleIcon` (`#00BB5B` / `secondary.main`, matching the `17x17` green
  circle-checkmark glyph).
- `No Matching Operation`: reuse shared `WarningIconMui` (`#FFB02E` / `warning.main`, matching the `16x15` amber
  rounded warning-triangle glyph).
- `Mapped Manually`: reuse shared `InfoFilledIcon` (`#0068FF` / `primary.main`, matching the `17x17` blue filled
  info-circle glyph).

## Use Cases

### Step 1: Viewing migrations

#### Use Case 1: Open the Migrated Operations registry from the version toolbar

The `Migrations` button in the package version header displays the migration count for the currently open version and
opens the package-wide `Migrated Operations` modal dialog.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Render an outlined `Migrations (<count>)` button with `MigrationIcon` (`#353C4E`, matching the adjacent `Copy` button) to the left of `Copy` in `VersionPageToolbar` across all `VersionPage` subpages for packages (`isPackage`). The counter equals the sum of `Migrated From` and `Migrated To` records for the current `versionId`, displaying `0` (`Migrations (0)`) when no migrations exist, while loading, or on query failure. | [API Contracts 1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430350&t=f7ZvXE9scygjDbSD-1), [API Changes 1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-452660&t=f7ZvXE9scygjDbSD-1) | Query `useMigratedOperationsCount(packageId, versionId)` and render `count ?? 0` (count calculation owned by backend). Use MUI `Button` (`variant="outlined"`, `#353C4E`) wrapped in `Tooltip` with text `"Migrated Operations"`. |
| Open `Migrated Operations` as a full-width, full-height modal dialog (matching `EditOperationGroupContentDialog`, with no resizable columns or panels for now) when the user clicks `Migrations`. Mount the dialog via `PopupDelegate` only while open so closing resets session state. | [API Contracts 1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430350&t=f7ZvXE9scygjDbSD-1), [API Changes 1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-452660&t=f7ZvXE9scygjDbSD-1) | Dispatch `showMigratedOperationsDialog({ packageKey: packageId, versionKey: versionId })` via `EventBusProvider`; render MUI `Dialog` with `fullWidth`, `maxWidth={false}`, and `100vh` `DialogContent` height. |
| Select the `Migrated From` tab by default when `Migrated Operations` opens. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Initialize `direction = 'from'` in `MigratedOperationsDialog` local state; tab changes do not mutate the route. |
| Initialize `Filter by This Package Version` in each tab's independent filter state to the `versionId` from which the user opened the dialog so each tab initially shows that version's migrations; allow changing or selecting `All` per tab to view migrations across all versions of the package. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Normalize `versionId` with `getSplittedVersionKey` and seed `thisPackageVersion = versionKey` in both `'from'` and `'to'` per-tab filter states. |
| Sort records by `lastModifiedAt` descending on open in both tabs, with `Newest first` selected in `Sort by`. | [Filters Migrated From](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7962-574737&t=f7ZvXE9scygjDbSD-1) | Default `sortOrder = 'desc'` in each tab's filter state and pass the active tab's state to `useMigratedOperations`. |
| Close `Migrated Operations` immediately on title `CloseIcon`, backdrop click, or `Escape` while on the read-only `registry` step. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1) | Route all dismissals through `CloseGuard`; `registry` state is never dirty. |

#### Use Case 2: View outgoing migrations on the Migrated From tab

The `Migrated From` tab lists outgoing migration records created in the current package (one row per record and source
operation).

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Render an info icon after the `Migrated From` tab text **only when `Migrated From` is active**, with tooltip `"Operations that were removed or deprecated in this package and registered as migrated to another package."` | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Conditionally render `InfoContextIcon` wrapped in MUI `Tooltip` inside the `Tab` label when `direction === 'from'`. |
| Render seven non-resizable columns in order: `Endpoints`, `Migrated From`, `Migrated To`, `Target Endpoints`, `Comment`, `Last Modified`, and `Manage`. Size the first five columns equally (`1x`), `Last Modified` at `-20%` (`0.8x` of a standard column), and `Manage` to content width. Show row skeletons during initial load. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Build with TanStack Table, `CustomTableHeadCell`, and `DEFAULT_NUMBER_SKELETON_ROWS`; omit `ColumnDelimiter` resize handles for now. |
| `Endpoints`: render `sourceOperation` with clickable operation title (`NavLink` only on the operation name, not method or path), `DeprecatedBadge` when deprecated, and API-type method/action chip plus path/channel. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Reuse `OperationTitleWithMeta` with `link={getOperationsPath({ packageKey: sourcePackage.packageKey, versionKey: sourcePackage.versionKey, apiType: sourceOperation.apiType, operationKey: sourceOperation.operationKey })}` (`OperationPage` route `/portal/packages/:packageId/:versionId/operations/:apiType/:operationId`), navigating via React Router without reloading the app and closing the modal on click. Removed-operation fallback remains in OQ-7. |
| `Migrated From`: render `<package-name> <package-version>` for the current package and `sourceVersion` as a single-line link that wraps on overflow, navigating to that package version page. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Render MUI `Link` (`component={NavLink}`, client-side SPA navigation without page reload, wrapping on overflow) to `getVersionPath({ packageKey: sourcePackage.packageKey, versionKey: sourcePackage.versionKey })` (`/portal/packages/:packageId/:versionId/`, redirected by `VersionIndexRedirect` to `/overview/summary`), closing the modal on click. |
| `Migrated To`: render `<package-name> <package-version>` for `targetPackage` and the static `targetVersion` chosen when the record was saved as a single-line link that wraps on overflow, navigating to that package version page. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Render MUI `Link` (`component={NavLink}`, client-side SPA navigation without page reload, wrapping on overflow) to `getVersionPath({ packageKey: targetPackage.packageKey, versionKey: targetPackage.versionKey })`, closing the modal on click. |
| `Target Endpoints`: render `targetOperation` with `OperationTitleWithMeta` (clickable operation title only, linking to `OperationPage` for `targetPackage` and `targetVersion`) when present, or an empty cell when `targetOperation` is absent. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Guard on `record.targetOperation`; pass `getOperationsPath` for `targetPackage.packageKey` and `targetPackage.versionKey`, or render `null` when undefined. |
| `Comment`: truncate overflowing text with ellipsis and display the full comment in a hover tooltip. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Reuse `TextWithOverflowTooltip` with `tooltipText={record.comment}`. |
| `Last Modified`: show the modification date in the user's local timezone on the first line and the modifier's display name in secondary (`text.secondary`) color on the second line, falling back to `-` when absent. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Reuse shared `FormattedDate` (`value={lastModifiedAt}`), rendering `-` when `lastModifiedAt` or `lastModifiedBy.name` is missing. |
| `Manage`: render always-visible `Edit migration` (`EditIcon`, tooltip `"Edit migration"`) followed by `Cancel migration` (`DeleteIcon` with `color={ENABLED_BUTTON_COLOR}` (`#626D82`), tooltip `"Cancel migration"`) icon buttons. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Render `EditIcon` to the left of shared `DeleteIcon` (`17x18` trash-can glyph centered in a `20x20` `viewBox`), keeping both icons visible without requiring row hover for now. Clicking `Edit migration` transitions `MigratedOperationsDialog` to `edit` step (UC 11); clicking `Cancel migration` opens `CancelMigrationDialog` (UC 12). |
| Empty states: show shared `Placeholder` with `"No migrations"` and subtitle `"Use Add Migration to register an endpoint that moved to another package."` when the tab holds no records under its initial default filter state (`Filter by This Package Version` set to entry `versionId`, other filters `All`, search empty); show `"No migrations"` alone when user-entered search or non-default filter changes match nothing. | [API Changes 2.3 (from)](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7652-208450&t=f7ZvXE9scygjDbSD-1) | Compose `Placeholder.message` from primary and secondary `Typography` nodes when search is empty and filters match the initial tab defaults; render title-only `"No migrations"` otherwise. |

#### Use Case 3: View incoming migrations on the Migrated To tab

The `Migrated To` tab lists incoming migration records created in other packages that point to the current package.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Render an info icon after the `Migrated To` tab text **only when `Migrated To` is active**, with tooltip `"Operations of other packages that were registered as migrated into this package."` | [API Changes 1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7741-491503&t=f7ZvXE9scygjDbSD-1) | Conditionally render `InfoContextIcon` wrapped in MUI `Tooltip` inside the `Migrated To` `Tab` label when `direction === 'to'`. |
| Switch to `Migrated To` and query incoming records (`direction = 'to'`) using `Migrated To`'s own preserved search, filter, and sort values. | [API Changes 1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7741-491503&t=f7ZvXE9scygjDbSD-1) | Include `direction` and the active tab's filter state in the `useMigratedOperations` query key so each tab owns independent loading, empty, filter, and row states. |
| Render seven non-resizable columns in incoming order (`Endpoints`, `Migrated To`, `Migrated From`, `Source Endpoints`, `Comment` at equal `1x` width, `Last Modified` at `-20%` / `0.8x` width, and `Manage` at content width). | [API Changes 1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7741-491503&t=f7ZvXE9scygjDbSD-1) | Select the `'to'` column definition array in `MigrationTable`: `OperationTitleWithMeta` links operation titles via React Router `NavLink` to `OperationPage` (`getOperationsPath`), `Migrated To` and `Migrated From` render single-line wrapping `<package-name> <package-version>` `NavLink`s (`getVersionPath`), and `Last Modified` reuses `FormattedDate`. |
| `Manage`: render always-visible `Cancel migration` (`DeleteIcon` with `color={ENABLED_BUTTON_COLOR}` (`#626D82`), tooltip `"Cancel migration"`) only; omit `Edit migration`. | [API Changes 1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7741-491503&t=f7ZvXE9scygjDbSD-1) | Reuse shared `DeleteIcon` (`#626D82`), always visible without requiring row hover for now. Incoming migrations cannot be edited from the target package; cancellation deletes the shared record (UC 12). |
| Empty states: show `"No migrations"` and subtitle `"Records appear here when another package registers a migration into this one."` when the tab holds no records under its initial default filter state (`Filter by This Package Version` set to entry `versionId`, other filters `All`, search empty); show `"No migrations"` alone when user-entered search or non-default filter changes match nothing. | [API Changes 2.3 (to)](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7947-569417&t=f7ZvXE9scygjDbSD-1) | Reuse `Placeholder` with direction-specific secondary copy when search is empty and filters match the initial tab defaults; render title-only `"No migrations"` otherwise. |

#### Use Case 4: Search, filter, and sort migrations

The toolbar and collapsible left filter panel narrow and sort the active tab's records without marking any state dirty.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Render `SearchBar` (placeholder `"Search by Endpoints or Comment"`), the filter toggle icon button (tooltip `"Show/Hide filter panel"`), and an outlined `Add Migration` button (`variant="outlined"`, visible on both `Migrated From` and `Migrated To` tabs) on the right side of `MigrationToolbar`. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Debounce search input by 500ms (`DEFAULT_DEBOUNCE`); render `Add Migration` with MUI `Button` (`variant="outlined"`) regardless of active tab. |
| Match search queries case-insensitively by substring against both endpoint columns of the active tab (`title`, `method`/action, `path`/channel) and `Comment`, excluding package, version, status, and date. Keep an independent search string per tab. | [API Contracts 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430372&t=f7ZvXE9scygjDbSD-1), [API Changes 1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7625-67834&t=f7ZvXE9scygjDbSD-1) | Bind `SearchBar` to the active tab's state slice and pass its `textFilter` to `useMigratedOperations`; nothing is shared across tabs. |
| Toggle the fixed-width (non-resizable) left filter panel inside the modal body for the active tab, shrinking the table width when visible and keeping applied filter values active while hidden. | [API Changes 1.3](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7741-493463&t=f7ZvXE9scygjDbSD-1) | Reuse `FilterButton` / `LayoutWithSidebar` styling without resize handles; panel visibility and accordion expansion are stored per tab and never reset filter values. |
| Render four collapsible/grouped sections whose first two sections mirror the active tab: active-tab section first (`Filter by This Package Version`), opposite-tab section second, `General Filters` third, and `Sort by` fourth. Allow collapsing and expanding accordion headers via their caret. | [Filters Migrated From](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7962-574737&t=f7ZvXE9scygjDbSD-1), [Filters Migrated To](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7962-574868&t=f7ZvXE9scygjDbSD-1) | On `Migrated From`: 1) `Migrated From` (`Filter by This Package Version`), 2) `Migrated To` (`Filter by Target Package`, `Filter by Target Version`). On `Migrated To`: 1) `Migrated To` (`Filter by This Package Version`), 2) `Migrated From` (`Filter by Source Package`, `Filter by Source Version`). |
| Populate every Package and Version dropdown in `MigrationFilters` with `All` as the first option, followed by the packages or versions present in the records of the active tab; when a specific counterpart package (`Filter by Target Package` or `Filter by Source Package`) is chosen instead of `All`, narrow the companion Version dropdown to `All` plus versions of that package. Open `Filter by This Package Version` set to the entry `versionId` and counterpart package/version fields set to `All` on each tab. | [API Contracts 1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-451044&t=f7ZvXE9scygjDbSD-1), [Filters Migrated From](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7962-574737&t=f7ZvXE9scygjDbSD-1), [Filters Migrated To](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7962-574868&t=f7ZvXE9scygjDbSD-1), [API Changes 1.3](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7741-493463&t=f7ZvXE9scygjDbSD-1) | Supply options via `useMigrationFilterOptions(packageId, direction)` and filter counterpart version options by selected counterpart package (resetting the companion version to `All` if its previous value no longer belongs to that package). Store all filter and sort selections independently per tab. |
| Render `General Filters` identically on both tabs: `Filter by Last Modified` (`DatePicker` single date or range, default `All`) and `Filter by Deprecated` (`Select` with `All`, `Yes`, `No`, default `All`). | [Filters Migrated From](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7962-574737&t=f7ZvXE9scygjDbSD-1), [Filters Migrated To](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7962-574868&t=f7ZvXE9scygjDbSD-1) | Convert selected local calendar date(s) via `toISODateRange(start, end ?? start)` (`SearchFilters.tsx` pattern). Deprecated column target remains in OQ-8. |
| Render `Sort by` with radio buttons `Newest first` (default) and `Oldest first`. Apply all filter, search, and sort criteria together (`AND`) after 500ms debounce, showing single-line `"No migrations"` when nothing matches. | [Filters Migrated From](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7962-574737&t=f7ZvXE9scygjDbSD-1), [Filters Migrated To](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7962-574868&t=f7ZvXE9scygjDbSD-1), [API Contracts 1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-451044&t=f7ZvXE9scygjDbSD-1) | Watch `react-hook-form` values with `useDebounce` (`SearchFilters.tsx` pattern); no pagination is applied for now. Truncate `Comment` cells with full hover tooltip. |

#### Use Case 5: View and follow the migration mark in API Contracts

Operations in `API Contracts` that carry a migration record for the viewed package version display an inline migration
indicator next to the operation title.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Render at most one `OperationMigrationIndicator` (`MigrationIcon` in `#353C4E`, changing to `#0068FF` on hover) to the right of the operation title and after `DeprecatedBadge` on operation rows in `API Contracts` only (never on the `Deprecated` version tab or in `OperationPreview` / `OperationPage` headers) when the operation has migration metadata on this version. | [API Contracts 1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430350&t=f7ZvXE9scygjDbSD-1) | Extend `OperationTitleWithMeta` (and `AsyncApiTableCell`) with optional `migration?: OperationMigrationSummary` for `API Contracts` tables and lists (`EndpointTableCell`, `AsyncApiTableCell`, `OperationWithMetaClickableList`), omitting `migration` in `OperationPreview` and `OperationPage` headers. Deprecated outgoing marks and multi-migration endpoints remain in OQ-19. |
| Show a three-line tooltip on hover with `#353C4E` labels and `#000000` values: `"Migrated From: {package} - {version}"`, `"Last Modified: {date} - {author}"`, and `"Comment: {comment}"`. | [API Contracts 1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-430350&t=f7ZvXE9scygjDbSD-1) | Render label prefixes (`"Migrated From:"`, `"Last Modified:"`, `"Comment:"`) in `#353C4E` (`DEFAULT_TEXT_COLOR`) and values in `#000000`, format `{date}` in the user's local timezone (`toDateFormat(toTimezone(lastModifiedAt))`), and stop click propagation so row selection does not swallow icon clicks. |
| Navigate via React Router in the current browser tab (client-side SPA transition without reloading the app) to the counterpart operation's `OperationPage` doc view in `API Contracts` when the user clicks the migration icon, or to the target package version page when an outgoing (`Migrated To`) migration has no `targetOperation`. | — | Navigate with React Router (`NavLink` or `useNavigate` via `NavigationProvider`) to `getOperationsPath({ packageKey, versionKey, apiType, operationKey })` (`/portal/packages/:packageId/:versionId/operations/:apiType/:operationId`), or `getVersionPath({ packageKey, versionKey })` (`/portal/packages/:packageId/:versionId/`, redirected by `VersionIndexRedirect` to `/overview/summary`) when `direction === 'to'` and `targetOperation` is absent. Fallback when `sourceOperation` was removed in `sourceVersion` remains in OQ-7, and outgoing deprecated marks in `API Contracts` remain in OQ-19. |

#### Use Case 6: View and follow the migration mark in API Changes

Changed operations in `API Changes` that carry a migration record display the inline migration indicator on the change
row without changing the diff severity.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Render at most one `OperationMigrationIndicator` (`MigrationIcon` in `#353C4E`, changing to `#0068FF` on hover) after the operation title in `OperationChangeCell` (`ChangesViewWidget`) when the compared operation carries a migration record. Keep breaking/non-breaking severity unchanged. | [API Changes 1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-452660&t=f7ZvXE9scygjDbSD-1) | Pass `migration` summary from changelog items into `OperationTitleWithMeta` inside `OperationChangeCell.tsx`. |
| Show a three-line hover tooltip (labels in `#353C4E`, values in `#000000`) reading `"Migrated To: {package} - {version}"` for an operation removed in this version and `"Migrated From: {package} - {version}"` for an operation added in this version, followed by `"Last Modified: {date} - {author}"` and `"Comment: {comment}"`. | [API Changes 1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7706-452660&t=f7ZvXE9scygjDbSD-1) | Derive label prefix from migration direction (`'to'` on removed source operation, `'from'` on added target operation) and apply `#353C4E` / `#000000` label/value colors. Newly deprecated operations and multi-source targets remain in OQ-19. |
| Navigate via React Router in the current browser tab (client-side SPA transition without reloading the app) to the counterpart endpoint in `API Contracts` of the package and version named in the tooltip (`targetOperation` for removed rows, `sourceOperation` for added rows). When an outgoing (`Migrated To`) migration has no `targetOperation`, navigate to the target package version page instead. | — | Navigate with React Router (`NavLink` or `useNavigate` via `NavigationProvider`) to `getOperationsPath` when the counterpart operation is present; when `direction === 'to'` and `targetOperation` is undefined, fall back to `getVersionPath({ packageKey: targetPackage.packageKey, versionKey: targetPackage.versionKey })` (`/portal/packages/:packageId/:versionId/`, redirected by `VersionIndexRedirect` to `/overview/summary`). Fallback when `sourceOperation` was removed in `sourceVersion` remains in OQ-7. |

### Step 2: Adding migrations

#### Use Case 7: Open Add Migration, select target package and version, and guard unsaved changes

Clicking `Add Migration` from either tab in `Migrated Operations` transitions the modal to `AddMigrationView` to choose
a target package and version before loading candidate source operations.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Switch `MigratedOperationsDialog` to `AddMigrationView` inside the same full-width, full-height modal container with a left back arrow (`ArrowBackIcon`), title `Add Migration`, top-right close button (`CloseIcon`), a single-row toolbar (`Source Package`, `Source Version`, `Target Package`, `Target Version`, `Search by Source Endpoints`), table area, and footer `Add` button. | [API Changes 4.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7650-203472&t=f7ZvXE9scygjDbSD-1) | Render `Source Package` (`currentPackage.name`) and `Source Version` (route `versionKey`) as pre-filled disabled dropdowns alongside the target selectors and search input in one horizontal row. |
| Start with only **Target Package** (required) enabled; keep **Target Version** (required), `Search by Source Endpoints`, and `Add` disabled until prerequisites are met. | [API Changes 4.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7650-203472&t=f7ZvXE9scygjDbSD-1) | Disable dependent controls declaratively from `selectedTargetPackage` and `selectedTargetVersion`. |
| Render **Target Package** (required) as a searchable `Autocomplete` of workspace packages (excluding the current source package) showing each package's display name and ID. | [API Changes 4.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-215272&t=f7ZvXE9scygjDbSD-1) | Reuse `OptionItem` (`title={name}`, `subtitle={key}`) and `disableAutocompleteSearch` with debounced server/stub filtering via `useMigrationTargetPackages`, excluding `packageId`. |
| Enable **Target Version** (required) once a target package is selected; list `release` and `draft` versions with `VersionStatusChip` labels and render the red `VersionErrorIndicator` on versions published with tolerant-publication errors. Selecting a new `Target Package` resets `Target Version` and the `Search by Source Endpoints` field. | [API Changes 4.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-215272&t=f7ZvXE9scygjDbSD-1), [API Changes 4.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-354694&t=f7ZvXE9scygjDbSD-1) | Load versions via `useMigrationTargetVersions(targetPackageKey)`. Clear `targetVersion`, `sourceSearchQuery`, and candidate edits when `targetPackage` changes. |
| Load removed and deprecated candidate operations of `sourceVersion` matched against `targetVersion`, reset `Search by Source Endpoints`, and enable it whenever a `Target Version` is selected. Keep `Add` disabled until row selection and comment rules (UC 10) pass. | [API Changes 4.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7650-203472&t=f7ZvXE9scygjDbSD-1), [API Changes 4.3](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-356345&t=f7ZvXE9scygjDbSD-1) | Reset `sourceSearchQuery = ''` when `targetVersion` changes and enable `useMigrationCandidates(packageId, versionId, targetPackageKey, targetVersionKey)` only when both target keys exist. |
| Show two-line `Placeholder` with `"No endpoints"` and subtitle `"Select a Target Package and Target Version to view available endpoints and start migration."` whenever no candidate rows are available and search is empty (both before target fields are selected and, for now, when a selected target package/version has zero unmigrated candidates; subtitle copy may be refined later). Show `"No endpoints"` alone when a non-empty search matches no candidates. | [API Changes 4.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7650-203472&t=f7ZvXE9scygjDbSD-1), [API Changes 4.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-215272&t=f7ZvXE9scygjDbSD-1), [API Changes 4.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-354694&t=f7ZvXE9scygjDbSD-1) | Switch placeholder copy on whether `sourceSearchQuery.trim()` is empty (two-line guidance) vs. non-empty (title-only `"No endpoints"`). |
| Return to `MigrationRegistryView` on back-arrow click, or close `MigratedOperationsDialog` completely on top-right `CloseIcon`, backdrop click, or `Escape`. | [API Changes 4.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7650-203472&t=f7ZvXE9scygjDbSD-1) | Pass pending dismissal target (`'back'` for back arrow; `'close'` for `CloseIcon`, backdrop, and `Escape`) into `CloseGuard`. |
| Open `LeaveMigrationDialog` (`"Leave without saving?"`, text `"The changes you made will be lost."`, buttons `Keep Editing` (red, `color="error"`) followed by `Leave` (default outlined, `variant="outlined"`)) when dismissing a dirty `AddMigrationView`. Only checking a row, changing `Target Endpoints`, or typing a `Comment` makes `AddMigrationView` dirty; `Keep Editing` stays on `AddMigrationView`, while `Leave` discards unsaved edits and executes the pending `'back'` or `'close'` transition. | [API Changes 4.9](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7947-572216&t=f7ZvXE9scygjDbSD-1) | Compute `isDirty` solely from row draft changes (`checked`, manual `targetOperation` override, or non-empty `comment`); selecting `Target Package`, `Target Version`, or searching does not set `isDirty`. |

#### Use Case 8: Select source operations and review automatic matching

Once target package and version are chosen, `AddMigrationView` displays candidate source operations and their matching
status against the target version.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Render five non-resizable columns: selection checkbox, `Source Endpoints`, `Target Endpoints`, `Comment`, and `Migration Status`. | [API Changes 4.3](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-356345&t=f7ZvXE9scygjDbSD-1) | Build with TanStack Table without resize handles; key rows by `sourceOperation.operationKey`. |
| Populate rows with the removed and deprecated operations of `sourceVersion` (excluding already migrated operations), showing `DeprecatedBadge` on deprecated endpoints and linking only the operation title to `OperationPage`. | [API Changes 4.3](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-356345&t=f7ZvXE9scygjDbSD-1) | Render `Source Endpoints` with `OperationTitleWithMeta` (`link={getOperationsPath(...)}`). Removal baseline and non-REST matching rules remain in OQ-20. |
| Compute or display `Migration Status` by matching API type, path, and method against `targetVersion`, rendering a leading status icon immediately before the text: pre-fill matching target endpoint with `CheckCircleIcon` (`#00BB5B`) and `Matched Automatically`, or leave `Select endpoint` placeholder with `WarningIconMui` (`#FFB02E`) and `No Matching Operation` when none matches. | [API Changes 4.3](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-356345&t=f7ZvXE9scygjDbSD-1), [API Changes 4.8](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7878-560824&t=f7ZvXE9scygjDbSD-1) | Store per-row draft state `{ checked, targetOperation, matchStatus, comment }` seeded from the candidate response; reuse shared `CheckCircleIcon` (`#00BB5B`) and `WarningIconMui` (`#FFB02E`). |
| Reveal interactive field affordances in `Target Endpoints` and `Comment` cells when hovering or focusing a row. | [API Changes 4.3](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-356345&t=f7ZvXE9scygjDbSD-1), [API Changes 4.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7766-511275&t=f7ZvXE9scygjDbSD-1) | Follow Portal table row hover conventions (`hoverable` / `:focus-within`) so active dropdowns and inputs stay mounted while focused. |
| Support select-all and indeterminate states on the header checkbox across visible candidate rows. | [API Changes 4.4](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7656-103771&t=f7ZvXE9scygjDbSD-1), [API Changes 4.8](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7878-560824&t=f7ZvXE9scygjDbSD-1) | Mirror `EditOperationGroupContentDialog/OperationList.tsx` (`checked` and `indeterminate` props on MUI `Checkbox`). |
| Filter rows via `Search by Source Endpoints` (500ms debounce; reset whenever a new `Target Package` or `Target Version` is selected) and render single-line `"No endpoints"` when no source endpoint matches. | [API Changes 4.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7650-203472&t=f7ZvXE9scygjDbSD-1) | Pass debounced search query to candidate filtering without discarding edits made on unchecked or hidden rows; clear `sourceSearchQuery` in `Target Package` and `Target Version` `onChange` handlers. |

#### Use Case 9: Map a target endpoint manually

Users can manually select or override a target operation in `AddMigrationView`, or leave `Target Endpoints` empty.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Open a searchable dropdown of `targetVersion` operations when clicking `Select endpoint` (or an existing target endpoint) in `Target Endpoints`, rendering each option with operation title, method/action chip, path/channel, and `DeprecatedBadge` where applicable. | [API Changes 4.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7766-511275&t=f7ZvXE9scygjDbSD-1) | Query target operations via `useMigrationTargetOperations(targetPackageKey, targetVersionKey, textFilter)` and render options with `OperationTitleWithMeta`. |
| Update the row's `Migration Status` to `Mapped Manually` (preceded immediately by `InfoFilledIcon` in `#0068FF`) when the user chooses a target operation manually. | [API Changes 4.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7766-512741&t=f7ZvXE9scygjDbSD-1), [API Changes 4.8](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7878-560824&t=f7ZvXE9scygjDbSD-1) | Set `matchStatus = 'mapped-manually'` in row draft state and render shared `InfoFilledIcon` (`#0068FF`); clearing behavior remains tracked in OQ-20. |
| Allow saving a checked row whose `Target Endpoints` cell remains empty (`No Matching Operation`). | [API Changes 4.4](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7656-103771&t=f7ZvXE9scygjDbSD-1) | Omit `targetOperationKey` in the create payload when `targetOperation` is undefined. |

#### Use Case 10: Enter migration reasons and save new records

Every checked row requires its own comment before `Add` submits the batch and updates the candidate list.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Require **Comment** (required) on every checked row, displaying placeholder `"Enter migration reason"` when empty and truncating long text to cell width when not editing. Submit each row's `Comment` field value when pressing `Enter` or clicking outside the field. | [API Changes 4.4](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7656-103771&t=f7ZvXE9scygjDbSD-1), [API Changes 4.8](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7878-560824&t=f7ZvXE9scygjDbSD-1) | Commit the inline `Comment` draft to row state and exit edit mode on `Enter` (`event.preventDefault()` and `blur()`) and `onBlur`; validate `comment.trim().length > 0` for each checked row. |
| Enable `Add` only when at least one row is checked and every checked row has a non-empty `Comment`. | [API Changes 4.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7766-512741&t=f7ZvXE9scygjDbSD-1), [API Changes 4.8](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7878-560824&t=f7ZvXE9scygjDbSD-1) | Compute `canSubmit = checkedRows.length > 0 && checkedRows.every(r => r.comment.trim().length > 0)`. |
| Create one migration record per checked row when the user clicks `Add`, remove the saved source endpoints from the `AddMigrationView` candidate list, invalidate registry/count/operation queries, and show a success toast (`"Migration added"` with `"1 endpoint is marked as migrated to {package} {version}"` or `"{n} endpoints are marked as migrated to {package} {version}"`). Keep `AddMigrationView` marked dirty if any remaining unchecked rows still hold `Target Endpoints` or `Comment` edits. | [API Changes 4.4](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7656-103771&t=f7ZvXE9scygjDbSD-1), [API Changes 4.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7766-508006&t=f7ZvXE9scygjDbSD-1) | Invoke `createMigrations` from `useCreateMigrations`, prune submitted row drafts while preserving unchecked row drafts (recomputing `isDirty` from remaining rows), and notify via `useShowSuccessNotification`. |

### Step 3: Managing existing migrations

#### Use Case 11: Edit an outgoing migration

Clicking `Edit migration` on a `Migrated From` row opens `EditMigrationView` to update the target package, version,
optional target endpoint, or comment of that single record.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Transition `MigratedOperationsDialog` from `Migrated From` (`Manage` -> `Edit migration`) to `EditMigrationView` inside the same full-width, full-height modal container with a back arrow, title `Edit Migration`, and top-right close button (`CloseIcon`). | [API Changes 3.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7652-209872&t=f7ZvXE9scygjDbSD-1), [API Changes 3.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7650-168973&t=f7ZvXE9scygjDbSD-1) | Seed `react-hook-form` default values from the selected `OperationMigration` record. |
| Lay out fields in two columns across two rows plus a full-width comment below: Row 1 `Endpoints` (disabled) and `Target Endpoint` (optional, searchable with search icon, clear button, and `OperationTitleWithMeta` options); Row 2 **Target Package** (required, searchable with package name and ID, excluding the current source package) and **Target Version** (required, `Release`/`Draft` `VersionStatusChip` and tolerant-publication `VersionErrorIndicator`); Row 3 **Comment** (required). | [API Changes 3.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7650-168973&t=f7ZvXE9scygjDbSD-1), [API Changes 3.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7653-211204&t=f7ZvXE9scygjDbSD-1), [API Changes 3.3](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-212283&t=f7ZvXE9scygjDbSD-1), [API Changes 3.4](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-213288&t=f7ZvXE9scygjDbSD-1) | Reuse `OptionItem`, `VersionStatusChip`, `VersionErrorIndicator`, `useMigrationTargetPackages` (excluding `packageId`), and `useMigrationTargetOperations`. |
| Clear `Target Endpoint` whenever `Target Package` or `Target Version` changes (and clear `Target Version` when `Target Package` changes) so the user selects a valid target version and optional endpoint again. | — | Reset dependent fields in `onChange` handlers before re-evaluating form validity. |
| Keep `Save` disabled until form values differ from initial values (`isDirty`) and required fields (`Target Package`, `Target Version`, non-empty `Comment`) are valid. | [API Changes 3.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7650-168973&t=f7ZvXE9scygjDbSD-1), [API Changes 3.3](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7654-212283&t=f7ZvXE9scygjDbSD-1) | Disable `LoadingButton` while `!isDirty` or `!isValid`. |
| Save changes via `useUpdateMigration`, return to `MigrationRegistryView`, invalidate migration and operation queries, and show toast `"Migration updated"` with `"{endpoint} is marked as migrated to {package} {version}"`. | [API Changes 3.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7881-562747&t=f7ZvXE9scygjDbSD-1) | Trigger `useShowSuccessNotification` from the screen action callback on mutation success. |
| Return to `Migrated Operations` on back arrow or close the modal on top-right `CloseIcon`, backdrop click, or `Escape`, prompting `LeaveMigrationDialog` (`"Leave without saving?"`, `"The changes you made will be lost."`, red `Keep Editing` followed by default outlined `Leave`) whenever `isDirty` is true. | [API Changes 3.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7653-211204&t=f7ZvXE9scygjDbSD-1) | Share `CloseGuard` (`'back'` vs. `'close'`) and `LeaveMigrationDialog` with `AddMigrationView`. |

#### Use Case 12: Cancel a migration

Clicking `Cancel migration` on either `Migrated From` or `Migrated To` deletes the migration record for both the source
and target packages after confirmation.

| Description | UI (Mockup) | API / Logic |
| --- | --- | --- |
| Open `CancelMigrationDialog` from the `Cancel migration` icon button in `Manage` on either `Migrated From` or `Migrated To`. | [API Changes 2.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7652-207131&t=f7ZvXE9scygjDbSD-1), [API Changes 1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7741-491503&t=f7ZvXE9scygjDbSD-1) | Pass the target `OperationMigration` record to `CancelMigrationDialog`. |
| Display confirmation title `"Cancel Migration?"`, message `"The endpoint will no longer be marked as migrated."`, red `Confirm` button (runs cancellation), `Cancel` button (closes the dialog), and top-right `CloseIcon` (`Cancel` and `CloseIcon` close without changes). | [API Changes 2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7881-566279&t=f7ZvXE9scygjDbSD-1) | Reuse shared `ConfirmationDialog` with `confirmButtonName="Confirm"` and `confirmButtonColor="error"` (`Cancel` closes the dialog via `onCancel`). |
| Delete the record on confirm, remove the row from the active tab (and from the counterpart package's tab), decrement the `Migrations` toolbar counter by one when the record belongs to the open `versionId`, remove inline marks in `API Contracts` and `API Changes`, and show toast `"Migration canceled"` with `"{endpoint} is no longer marked as migrated"`. | [API Changes 2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7795-521297&t=f7ZvXE9scygjDbSD-1) | Execute `cancelMigration(record.id)` via `useCancelMigration`, invalidate count, registry, filter-options, candidate, operations, and changelog queries, and invoke `useShowSuccessNotification`. |
| Render the tab-specific two-line empty state (`"Use Add Migration..."` on `Migrated From`, `"Records appear here..."` on `Migrated To`) when canceling removes the last record on that tab. | [API Changes 2.3 (from)](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7652-208450&t=f7ZvXE9scygjDbSD-1), [API Changes 2.3 (to)](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7947-569417&t=f7ZvXE9scygjDbSD-1) | Handled automatically when the refetched active-tab dataset becomes empty. |

### Interface Texts and Tooltips

| Kind | Surface | Confirmed UI Text |
| --- | --- | --- |
| Toast | `Add Migration` saved | Title `"Migration added"`, message `"1 endpoint is marked as migrated to {package} {version}"` or `"{n} endpoints are marked as migrated to {package} {version}"` |
| Toast | `Edit Migration` saved | Title `"Migration updated"`, message `"{endpoint} is marked as migrated to {package} {version}"` |
| Toast | `Cancel Migration` confirmed | Title `"Migration canceled"`, message `"{endpoint} is no longer marked as migrated"` |
| Dialog | `Cancel Migration` (both tabs) | Title `"Cancel Migration?"`, text `"The endpoint will no longer be marked as migrated."`, buttons `Confirm` (red, `error`) and `Cancel` |
| Dialog | Unsaved leave (`Add` or `Edit`) | Title `"Leave without saving?"`, text `"The changes you made will be lost."`, buttons `Keep Editing` (red, `error`) followed by `Leave` (default outlined) |
| Empty state | `Migrated From` (initial default filters, no records) | `"No migrations"` and `"Use Add Migration to register an endpoint that moved to another package."` |
| Empty state | `Migrated To` (initial default filters, no records) | `"No migrations"` and `"Records appear here when another package registers a migration into this one."` |
| Empty state | `Migrated Operations` (non-default filter or search empty) | `"No migrations"` (title only) |
| Empty state | `Add Migration` (target unselected or no candidates, for now) | `"No endpoints"` and `"Select a Target Package and Target Version to view available endpoints and start migration."` |
| Empty state | `Add Migration` (search empty) | `"No endpoints"` (title only) |
| Placeholder | Registry search / Add search / Target cell / Comment cell | `"Search by Endpoints or Comment"` / `"Search by Source Endpoints"` / `"Select endpoint"` / `"Enter migration reason"` |
| Tooltip | Version header button / Filter icon / Row icons | `"Migrated Operations"` / `"Show/Hide filter panel"` / `"Edit migration"` / `"Cancel migration"` |
| Tooltip | `Migrated From` and `Migrated To` tab info icons | `"Operations that were removed or deprecated in this package and registered as migrated to another package."` / `"Operations of other packages that were registered as migrated into this package."` |
| Tooltip | Inline mark (`API Contracts` and `API Changes`) | `"Migrated From: {package} - {version}"` (or `"Migrated To: {package} - {version}"` on removed rows in `API Changes`), `"Last Modified: {date} - {author}"`, `"Comment: {comment}"` |

### Client Data Model and API Hooks

`/api` hooks own HTTP/stub transport, serialization, and React Query keys/invalidation only; components and screen hooks
invoke named methods and pass typed success callbacks for notifications and view transitions.

| Hook | Inputs | Stub / MSW behavior | Future backend replacement |
| --- | --- | --- | --- |
| `useMigratedOperationsCount` | `packageKey`, `versionKey` | Returns combined `from + to` count for `versionKey` from in-memory stub store after simulated delay (toolbar button renders `count ?? 0` when empty, loading, or failed). | Call version migration count endpoint; count calculation is backend-owned. |
| `useMigratedOperations` | `packageKey`, `direction`, `thisPackageVersion`, counterpart package/version, date range, `deprecated`, `textFilter`, `sortOrder` | Filters and sorts package-wide stub records (unpaginated) by direction, active filters, case-insensitive endpoint/comment substring, and `lastModifiedAt`. | Call directional migration list endpoint; revisit pagination when backend contract is defined. |
| `useMigrationFilterOptions` | `packageKey`, `direction` | Derives distinct `thisPackageVersions` and counterpart packages (with per-package versions so selecting a counterpart package narrows the companion version dropdown) from records of the active tab, prefixed with `All` in UI. | Call filter-options endpoint or read facets from list metadata. |
| `useMigrationCandidates` | `packageKey`, `versionKey`, `targetPackageKey`, `targetVersionKey`, `textFilter` | Returns unmigrated removed/deprecated operations of `versionKey` with computed `MigrationMatchStatus` and auto-matched `targetOperation`. | Call candidate-matching endpoint. |
| `useMigrationTargetPackages` / `useMigrationTargetVersions` / `useMigrationTargetOperations` | Workspace/package/version keys and debounced `textFilter` | Return workspace packages (excluding the current source `packageKey`), `release`/`draft` versions (with `hasErrors`), and operations of `targetVersion`. | Reuse or extend `/api/v2/packages` and version/operation endpoints. |
| `useCreateMigrations` / `useUpdateMigration` / `useCancelMigration` | Typed create batch, update payload, or `migrationId` | Mutate in-memory stub store after simulated delay and invalidate count, list, filter-options, candidates, operations, and changelog queries. | Call `POST`, `PATCH`/`PUT`, and `DELETE` migration endpoints. |

Client-side `OperationMigration` fields (UI model, mapped from future `*Dto` wire types):

| Field | Type / Optionality | Contents |
| --- | --- | --- |
| `id` | `Key` (required) | Stable migration record identifier. |
| `sourcePackage` | `MigrationPackageRef` (required) | `packageKey`, `packageName`, `versionKey`, optional `status` and `hasErrors`. |
| `targetPackage` | `MigrationPackageRef` (required) | `packageKey`, `packageName`, `versionKey`, optional `status` and `hasErrors`. |
| `sourceOperation` | `OperationData` (required) | Normalized source operation with `operationKey`, `apiType`, `title`, method/action, path/channel, and `deprecated`. |
| `targetOperation` | `OperationData` (optional) | Normalized target operation when mapped; `undefined` when saved without a target endpoint. |
| `comment` | `string` (required) | Mandatory migration reason. |
| `lastModifiedAt` | `string` (required) | ISO-8601 timestamp rendered in the user's local timezone via `FormattedDate` (and `toTimezone`/`toDateFormat` in tooltips), and used for local-date filtering (`toISODateRange`) and sorting. |
| `lastModifiedBy` | `{ id?: Key; name?: string }` (optional) | Modifier metadata; missing `name` renders `-`. |

### Acceptance Criteria

- `MigrationsButton` renders as an outlined button (`#353C4E`, matching `Copy`) before `Copy` across all `VersionPage`
  subpages on package versions with `MigrationIcon`, the combined `Migrated From` and `Migrated To` count
  (`Migrations (<count>)`, displaying `Migrations (0)` when empty, loading, or failed), and tooltip
  `"Migrated Operations"`.
- Clicking `Migrations` opens `MigratedOperationsDialog` full-width and full-height (matching
  `EditOperationGroupContentDialog`, with nothing resizable for now) on `Migrated From`, with
  `Filter by This Package Version` set to the open version, other filters set to `All`, `Sort by` set to `Newest first`,
  an outlined `Add Migration` button visible on both tabs, and each tab's info icon (`InfoContextIcon`) shown only when
  that tab is active.
- `Migrated From` and `Migrated To` render their respective seven-column schemas (first five columns at equal `1x`
  width, `Last Modified` at `-20%` / `0.8x` width, and `Manage` at content width, with always-visible `EditIcon` on
  `Migrated From` followed by `DeleteIcon` in `#626D82` on both tabs), link only operation titles via React Router
  `NavLink` to `OperationPage` (`getOperationsPath`), render `<package-name> <package-version>` as a single-line
  wrapping React Router `NavLink` to the package version page (`getVersionPath`), handle optional `targetOperation` as
  an empty cell, and format `Last Modified` in the user's local timezone with `FormattedDate`.
- Search (500ms debounce) matches active-tab endpoint columns and `Comment` case-insensitively; the filter panel mirrors
  the active tab, lists `All` plus active-tab record values (narrowing the companion Version dropdown when a specific
  counterpart package is selected), and filters dates in local time (`toISODateRange`). Search, filter values,
  `Sort by`, sidebar visibility, and accordion expansion are all independent per tab (nothing shared), preserved per tab
  across tab switches during the open session, and reset on modal close.
- Registry and `Add Migration` tables render unpaginated rows, loading skeletons, and all five empty-state variants
  (including the two-line guidance under the initial default `Filter by This Package Version` state and, for now, the
  two-line `"No endpoints"` guidance whenever `Add Migration` has no candidates and search is empty).
- Operation rows in `API Contracts` and `API Changes` only (never the `Deprecated` version tab, `OperationPreview`, or
  `OperationPage` headers) render at most one `OperationMigrationIndicator` (`MigrationIcon` in `#353C4E`, `#0068FF` on
  hover) with the confirmed three-line tooltip (`#353C4E` labels, `#000000` values) and client-side React Router SPA
  navigation (without reloading the app) to `OperationPage` (or to the target package version page via `getVersionPath`
  when an outgoing migration has no `targetOperation`), without changing diff severity.
- `Add Migration` renders disabled `Source Package` and `Source Version` dropdowns, `Target Package` (excluding the
  current source package), `Target Version`, and `Search by Source Endpoints` in one horizontal row, enforces
  progressive enablement (`Target Package` -> `Target Version` -> candidate list and search -> checked rows with
  mandatory per-row `Comment` -> `Add`), resets `Search by Source Endpoints` when a new `Target Package` or
  `Target Version` is selected, submits each row's `Comment` field on `Enter` or click outside the field, displays
  icon-prefixed `Matched Automatically` (`CheckCircleIcon` `#00BB5B`), `Mapped Manually` (`InfoFilledIcon` `#0068FF`),
  or `No Matching Operation` (`WarningIconMui` `#FFB02E`) in the `Migration Status` column, removes added rows from the
  list, and triggers the `"Migration added"` toast.
- `Edit Migration` pre-fills the two-column form (excluding the current source package from `Target Package`), clears
  `Target Endpoint` when target package or version changes, keeps `Save` disabled until dirty and valid, returns to
  `Migrated Operations` on save, and shows `"Migration updated"`.
- `Cancel Migration` opens `"Cancel Migration?"` on both tabs with a red `Confirm` button and a `Cancel` button, deletes
  the record on `Confirm`, decrements the version counter when applicable, clears inline marks, and shows
  `"Migration canceled"`.
- Back arrow returns to `Migrated Operations`, while top-right `×`, backdrop click, and `Escape` close the modal;
  dismissals open `"Leave without saving?"` (red `Keep Editing` followed by default outlined `Leave`) when
  `EditMigrationView` is modified or when `AddMigrationView` has checked rows, modified `Target Endpoints`, or non-empty
  `Comment` values (including on remaining unchecked rows after `Add`).

## Backend

### Database

Database schema changes in `portal-backend` remain `TBD`. Persistence must store migration records keyed to the source
package version and source operation, reference the mandatory target package/version and optional target operation, keep
the mandatory comment and `lastModifiedAt`/`lastModifiedBy` audit fields, enforce uniqueness per source operation on a
source version, and expose fast lookups by both `(sourcePackageId, sourceVersion)` and
`(targetPackageId, targetVersion)`.

### API Contract Changes

Exact OpenAPI paths, HTTP methods, and DTO schemas in `backend/portal-backend/docs/api/APIHUB_API.yaml` remain `TBD`.
Replacing client stubs requires the following backend capabilities:

| Capability | Required behavior |
| --- | --- |
| Version migration count | Return combined `Migrated From + Migrated To` count (including `0`) for `(packageId, version)` in `VersionPageToolbar` (or embed it in version summary); count calculation is owned by backend. |
| Package migration list and filter facets | Query outgoing (`from`) or incoming (`to`) records across a package with optional `thisPackageVersion`, counterpart package/version, `lastModified` interval, `deprecated`, case-insensitive endpoint/comment `textFilter`, `sortOrder`, and distinct active-tab package/version filter options. Unpaginated for now; revisit pagination once the backend API contract is designed. |
| Inline migration metadata on operations and changes | Enrich `API Contracts` operation list responses and `API Changes` changelog responses with `OperationMigrationSummary` so `OperationMigrationIndicator` renders without `N+1` requests. |
| `Add Migration` candidates and auto-matching | Return unmigrated removed and deprecated operations of `(sourcePackageId, sourceVersion)` matched against `(targetPackageId, targetVersion)` by API type, path, and method (OQ-20). |
| Workspace target lookups | Search workspace packages (excluding the current source package), list `release`/`draft` versions (including `hasErrors`), and search operations of a target version. |
| Create, update, and cancel mutations | Batch-create migration records from `Add Migration`, update a single outgoing record from `Edit Migration`, and delete a record from either package side (`Migrated From` or `Migrated To`). |

### Component: portal-backend

`portal-backend` implementation details remain `TBD`. The service will own workspace permission enforcement (OQ-1),
uniqueness of one migration record per `(sourcePackageId, sourceVersion, sourceOperationId)`, static binding to the
selected `targetVersion`, candidate computation against the version's comparison baseline, search/filter/sort execution,
and cross-package visibility and deletion within the workspace.

## Mockups

Figma task page:
[Operations Migrations Tracking](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7598-68977).
Per-step frame links appear in the Use Case tables above. Repository component references:

| Reference | Design relevance |
| --- | --- |
| [Version toolbar](../../packages/portal/src/routes/root/PortalPage/VersionPage/VersionPageToolbar.tsx) and [Copy version button](../../packages/portal/src/routes/root/PortalPage/VersionPage/CopyPackageVersionButton.tsx) | Outlined toolbar action placement before `Copy`, `isPackage` check, and `startIcon` pattern. |
| [Endpoint table cell](../../packages/portal/src/routes/root/PortalPage/VersionPage/OpenApiViewer/EndpointTableCell.tsx), [AsyncAPI table cell](../../packages/portal/src/routes/root/PortalPage/VersionPage/OpenApiViewer/AsyncApiTableCell.tsx), and [Clickable operation list](../../packages/shared/src/components/Operations/OperationWithMetaClickableList.tsx) | `API Contracts` operation title rows that host `OperationMigrationIndicator` (UC 5). |
| [Operation change cell](../../packages/shared/src/widgets/ChangesViewWidget/components/OperationChangeCell.tsx) | `API Changes` row cell that hosts `OperationMigrationIndicator` without altering severity (UC 6). |
| [Operation title with meta](../../packages/shared/src/components/Operations/OperationTitleWithMeta.tsx) | Shared operation title (`NavLink` only on operation name, not method or path), `DeprecatedBadge`, method/action chip, and path/channel subtitle. |
| [Router](../../packages/portal/src/routes/Router.tsx), [Routes](../../packages/portal/src/routes.ts), [Navigation provider](../../packages/portal/src/routes/NavigationProvider.tsx), and [Contract detail page](../../packages/portal/src/routes/root/PortalPage/VersionPage/ContractDetailPage.tsx) | `getVersionPath` (`/portal/packages/:packageId/:versionId/` -> `VersionIndexRedirect` -> `/overview/summary`) for `<package-name> <package-version>` links and empty-target `Migrated To` icon navigation, and `getOperationsPath` (`/portal/packages/:packageId/:versionId/operations/:apiType/:operationId` -> `OperationPage`) for endpoint links. |
| [Edit operation group content popup](../../packages/portal/src/routes/root/PortalPage/VersionPage/VersionOverviewSubPage/EditOperationGroupContentDialog/internal/components/Popup.tsx) and [Operation list](../../packages/portal/src/routes/root/PortalPage/VersionPage/VersionOverviewSubPage/EditOperationGroupContentDialog/internal/components/OperationList.tsx) | Full-width, full-height dialog sizing (`fullWidth`, `maxWidth={false}`, `100vh` content height) for all migration modal views, and select-all / indeterminate `Checkbox` patterns for `Add Migration`. |
| [Confirmation dialog](../../packages/shared/src/components/ConfirmationDialog/ConfirmationDialog.tsx) and [Dialog form](../../packages/shared/src/components/DialogForm.tsx) | Modal frame, `confirmButtonName="Confirm"` with red `confirmButtonColor="error"` for `"Cancel Migration?"`, and `DialogForm` layout for `"Leave without saving?"` (red `Keep Editing` followed by default outlined `Leave`). |
| [Global search results](../../packages/portal/src/routes/root/BasePage/GlobalSearchPanel/SearchResults.tsx) and [Global search filters](../../packages/portal/src/routes/root/BasePage/GlobalSearchPanel/SearchFilters.tsx) | MUI `TabContext`, `OptionItem` (`name` + `key`), `VersionStatusChip`, `DatePicker` with `toISODateRange`, and 500ms `useDebounce` watchers. |
| [Versions table](../../packages/shared/src/components/VersionsTable.tsx) and [Version error indicator](../../packages/shared/src/components/ErrorIndicators/VersionErrorIndicator.tsx) | Version list rendering with tolerant-publication red error marker for `Target Version`. |
| [Filter button](../../packages/shared/src/components/Buttons/FilterButton.tsx) and [Layout with sidebar](../../packages/shared/src/components/PageLayouts/LayoutWithSidebar.tsx) | Filter panel toggle button and collapsible left sidebar layout. |
| [Operation group table](../../packages/portal/src/routes/root/PortalPage/VersionPage/VersionOverviewSubPage/OperationGroupsCard/OperationGroupTable.tsx), [Operation group controls](../../packages/portal/src/routes/root/PortalPage/VersionPage/VersionOverviewSubPage/OperationGroupsCard/OperationGroupControls.tsx), [Delete icon](../../packages/shared/src/icons/DeleteIcon.tsx), [Check circle icon](../../packages/shared/src/icons/CheckCircleIcon.tsx), [Info filled icon](../../packages/shared/src/icons/InfoFilledIcon.tsx), and [Warning icon](../../packages/shared/src/icons/WarningIconMui.tsx) | TanStack Table, skeletons, `TextWithOverflowTooltip`, `DeleteIcon` (`#626D82`) for `Cancel migration`, and `CheckCircleIcon` (`#00BB5B`), `InfoFilledIcon` (`#0068FF`), and `WarningIconMui` (`#FFB02E`) for `Migration Status`. |
| [Formatted date](../../packages/shared/src/components/FormattedDate.tsx), [Date utilities](../../packages/shared/src/utils/date.ts), and [Placeholder](../../packages/shared/src/components/Placeholder/Placeholder.tsx) | Local-timezone `FormattedDate` / `toTimezone` / `toISODateRange` formatting and two-line `Placeholder` composition. |

## Resolved Review Decisions

- **OQ-1 (partial): Workspace permission model, all-`VersionPage` button visibility, and `Migrated To` edit
  restriction.** Migrations are scoped to a single workspace using workspace-level roles without a separate permission
  model, `MigrationsButton` appears in `VersionPageToolbar` across all `VersionPage` subpages for packages, and
  `Edit migration` is omitted on `Migrated To` for all users. Permission enforcement is expected to be primarily a
  backend responsibility; UI control permission gates and contract/revision scope remain in OQ-1 below.
- **OQ-2: Counter semantics and fallback states.** `MigrationsButton` displays the sum of `Migrated From` and
  `Migrated To` records for the currently selected package version (`Migrations (<count>)`), independent of dialog
  filter edits, decrements by one when a record of that version is canceled, and renders `0` (`Migrations (0)`) when no
  migrations exist, while loading, or when the count query fails. Count calculation is expected to be a backend
  responsibility.
- **OQ-3: Modal dimensions, column proportions, and resizing.** `MigratedOperationsDialog` (`Migrated Operations`,
  `Add Migration`, and `Edit Migration`) renders full-width and full-height like `EditOperationGroupContentDialog`
  (`fullWidth`, `maxWidth={false}`, `100vh` content height). Neither table columns nor the filter sidebar are resizable
  for now; in `MigrationTable`, the first five columns share equal width (`1x`), `Last Modified` uses `0.8x` (`-20%`),
  and `Manage` sizes to content width.
- **OQ-4: Calendar library.** Use `react-multi-date-picker` with MUI `TextField`, consistent with existing Portal
  filters.
- **OQ-5: Fully independent per-tab view state.** Nothing is shared between `Migrated From` and `Migrated To`: search
  query, all filter selections (`Filter by This Package Version`, counterpart package/version, `Last Modified`,
  `Deprecated`), `Sort by`, filter-panel visibility, and accordion expansion are stored independently per tab
  (`Record<MigrationDirection, MigrationTabState>`), preserved for each tab across tab switches while the modal is open,
  and reset to defaults when the modal closes.
- **OQ-6: Direction, single-line wrapping package/version links, and SPA route target.** `Migrated From` lists outgoing
  records stored on this package's `sourceVersion`; `Migrated To` lists incoming records from other packages targeting
  this package, with columns reordered so this package's endpoint and version come first. Each `Migrated From` and
  `Migrated To` cell renders one single-line `<package-name> <package-version>` link (wrapping onto additional lines
  only on overflow) using React Router `NavLink` (client-side SPA navigation without reloading the app) to
  `getVersionPath({ packageKey, versionKey })` (`/portal/packages/:packageId/:versionId/`, redirected by
  `VersionIndexRedirect` to `/overview/summary`), closing the modal on click.
- **OQ-7 (partial): Endpoint cardinality, SPA `OperationPage` links, and empty-target fallback.** Each migration record
  has one mandatory source endpoint and **zero or one** optional target endpoint. In endpoint columns (as in
  `API Contracts` and `API Changes` tables), `OperationTitleWithMeta` links only the operation name (`title`), not
  method or path, via React Router `NavLink` (client-side SPA navigation without reloading the app) to `OperationPage`
  (`/portal/packages/:packageId/:versionId/operations/:apiType/:operationId` via `getOperationsPath`) for the
  corresponding package and version. Inline migration icons in `API Contracts` and `API Changes` perform client-side
  React Router navigation to that `OperationPage` route when the counterpart operation exists, or to the target package
  version page via `getVersionPath` (`/portal/packages/:packageId/:versionId/`, redirected by `VersionIndexRedirect` to
  `/overview/summary`) when an outgoing (`Migrated To`) record has no `targetOperation`. Fallback navigation for a
  removed `sourceOperation` remains in OQ-7 below.
- **OQ-9 (revised by OQ-12): Last-modified formatting.** Render `Last Modified` in the user's local timezone via shared
  `FormattedDate` (and `toTimezone` / `toDateFormat` in inline tooltips, superseding the earlier UTC decision), falling
  back to `-` when timestamp or modifier name is absent.
- **OQ-10 (partial): Filter dropdown narrowing and target selector scopes.** Filter panel Package and Version dropdowns
  list `All` followed by values present in the records of the active tab (`Filter by This Package Version` defaults to
  the entry version), and selecting a specific counterpart package narrows the companion Version dropdown to versions of
  that package. In `Add Migration` and `Edit Migration`, `Target Package` searches within the workspace while excluding
  the current source package, and `Target Version` includes both `release` and `draft` versions (with
  tolerant-publication error markers). Whether `archived` versions are excluded from `Target Version` remains in OQ-10
  below.
- **OQ-11 (partial): Confirmed two-line and filtered empty states.** Adopted all five business-design empty states: in
  `Migrated Operations`, when a tab returns zero records under its initial default filter state (including
  `Filter by This Package Version` pre-set to the entry `versionId`), it renders the two-line guidance
  (`"Use Add Migration..."` or `"Records appear here..."`), switching to single-line `"No migrations"` only when
  user-entered search or non-default filters match nothing; in `Add Migration`, whenever zero candidate endpoints are
  shown and search is empty (both before target selection and when a selected target package/version yields no
  candidates, for now; copy may be refined later), it renders the two-line `"No endpoints"` +
  `"Select a Target Package and Target Version..."` placeholder, and single-line `"No endpoints"` when search matches
  nothing. Query-error rendering remains in OQ-11 below.
- **OQ-12: Local timezone and inclusive date-filter bounds.** `Last Modified` display and `Filter by Last Modified`
  both use the user's local timezone, reusing `FormattedDate` for display and `toISODateRange` for inclusive
  `00:00:00.000`–`23:59:59.999` local-day boundaries.
- **OQ-13: Pagination deferred.** Omit pagination in `MigrationTable` and `AddMigrationView` for now because the number
  of migrations per package is expected to be small. Revisit pagination when the backend API contract is defined.
- **OQ-14 (revised): Active-tab info icons.** `Migrated From` and `Migrated To` render `InfoContextIcon` after the tab
  label text **only when that tab is active**, showing their respective tooltips on hover.
- **OQ-15: Unsaved-changes guard, `Add Migration` dirty rules, and dismissal targets.** Unsaved edits in `Add Migration`
  or `Edit Migration` open `"Leave without saving?"` (`"The changes you made will be lost."`, buttons `Keep Editing` and
  `Leave`). In `AddMigrationView`, only checking a row, changing `Target Endpoints`, or typing a `Comment` makes the
  form dirty, and the view stays dirty after `Add` saves checked rows if any remaining unchecked rows still hold edits.
  Back arrow returns to `Migrated Operations`; top-right `×`, backdrop click, and `Escape` close the entire modal.
- **OQ-16: Search semantics.** Registry search performs a case-insensitive substring match across both endpoint columns
  of the active tab (`title`, `method`, `path`) and `Comment`; `Add Migration` searches `Source Endpoints`. Backend
  executes the search in production while stubs/MSW mirror the same rule.
- **OQ-17: Stub presentation.** Use deterministic client-side stubs (or MSW handlers) with a simulated delay for
  skeleton review until backend endpoints land.
- **OQ-18: Add, Edit, and Cancel flows.** Replaced the inactive single-form placeholder with separate `AddMigrationView`
  (single-row toolbar with disabled `Source Package` and `Source Version` dropdowns, `Search by Source Endpoints` reset
  on target change, bulk candidate matching table with icon-prefixed `Migration Status`, and per-row `Comment` submitted
  on `Enter` or click outside), `EditMigrationView` (two-column single-record form), `CancelMigrationDialog`
  (`"Cancel Migration?"` with red `Confirm` and `Cancel` buttons), and confirmed success toasts.
- **OQ-19 (partial): Single inline mark restricted to `API Contracts` and `API Changes` rows.** At most one
  `OperationMigrationIndicator` renders next to an operation title, and only on operation rows in `API Contracts` and
  `API Changes` (never on the `Deprecated` version tab or in `OperationPreview` and `OperationPage` headers). Behavior
  when one operation participates in multiple migrations or is a deprecated outgoing source remains in OQ-19 below.
- **OQ-21 (partial): Registry `Add Migration` button, `Manage` icon order and visibility, cancel icon, and
  `Cancel Migration?` and `Leave without saving?` buttons.** `Add Migration` renders as an outlined button
  (`variant="outlined"`) visible on both registry tabs; registry `Manage` cells render always-visible action icons with
  `Edit migration` (`EditIcon`) to the left of `Cancel migration` (shared `DeleteIcon` in `#626D82`) on `Migrated From`
  (and `DeleteIcon` alone on `Migrated To`); `CancelMigrationDialog` (`"Cancel Migration?"`) renders a red `Confirm`
  button (`confirmButtonColor="error"`) and a `Cancel` button; and `LeaveMigrationDialog` (`"Leave without saving?"`)
  renders a red contained `Keep Editing` button (`color="error"`) followed by a default outlined `Leave` button
  (`variant="outlined"`). Toast `{endpoint}` formatting and `Migrated To` selection stay in OQ-21 below.

## Open Questions

Question IDs remain stable across reviews. Resolved items stay in the previous section for traceability.

1. **OQ-1: Concrete UI permission gates and contract/revision scope.** Permission enforcement is expected to be
   primarily a backend responsibility, while workspace roles map to `PackagePermission` flags in Portal (`read`,
   `create_and_update_package`, `manage_draft_version`, `manage_release_version`, `manage_deprecated_version`). Should
   the UI hide, disable, or rely on backend capability flags for `Add Migration`, `Edit migration`, and
   `Cancel migration` (including canceling on `Migrated To`)? Also, does `MigrationsButton` render for all contract
   types (REST, GraphQL, AsyncAPI vs. MCP, DDL) and non-latest revisions?
2. **OQ-7: Navigation fallback for removed source operations.** Endpoint titles and incoming (`Migrated From`) inline
   migration marks navigate via React Router to `OperationPage`
   (`/portal/packages/:packageId/:versionId/operations/:apiType/:operationId`). When `sourceOperation` was *removed*
   rather than deprecated in `sourceVersion`, it has no `OperationPage` in `sourceVersion`: should navigation open the
   `previousVersion` where the contract last existed, the operation comparison view (`/compare`) of `sourceVersion`, or
   the package version `Overview` (or render unlinked text in registry tables)?
3. **OQ-8: `Filter by Deprecated` target column.** On `Migrated From` and `Migrated To`, does `Filter by Deprecated`
   test the first `Endpoints` column of the active tab, `sourceOperation`, `targetOperation`, or either endpoint, and
   how are removed source operations or empty target operations treated under `Yes` and `No`?
4. **OQ-10: `archived` versions in `Target Version`.** Are `archived` versions of the target package excluded from the
   `Target Version` dropdown in `Add Migration` and `Edit Migration`, or selectable alongside `release` and `draft`
   versions?
5. **OQ-11: Query error rendering and future `Add Migration` zero-candidates copy.** How should query errors render
   inside `MigratedOperationsDialog` and `Add Migration`? (Note: `Add Migration` reuses the two-line `"No endpoints"` +
   `"Select a Target Package and Target Version..."` placeholder when zero candidates exist for now, with copy subject
   to future refinement.)
6. **OQ-19: Single inline mark when an operation is deprecated-outgoing or in multiple migrations (UC 5 & UC 6).**
   Because at most one `MigrationIcon` appears next to an operation title in `API Contracts` and `API Changes`:
   - When an operation is *deprecated* (not removed) in `sourceVersion` and has an outgoing migration, does it display
     the `"Migrated To: {package} - {version}"` mark on its row in `sourceVersion`'s `API Contracts` and `API Changes`?
   - How should that single icon's tooltip and click navigation behave when one operation is linked to **multiple**
     migrations on the same version — either multiple source operations mapped into the same target endpoint (`N:1`
     `Migrated From`), or an endpoint that is simultaneously a `Migrated From` target (from an earlier package) and a
     deprecated `Migrated To` source (to a newer package)?
7. **OQ-20: Source candidate baseline, non-REST matching keys, and clearing in `Add Migration` (UC 7–9).** Which
   comparison baseline defines "removed endpoints of the source version" in `Add Migration` (the version's published
   `previousVersion` changelog, and what if `previousVersion` is unset)? How does auto-matching compare GraphQL
   (`operationType` and `method`) and AsyncAPI (`action` and `channel`) operations? Can a user clear a
   `Matched Automatically` or `Mapped Manually` cell back to empty in `Add Migration`, and what `Migration Status` label
   applies after manual clearing?
8. **OQ-21: Toast `{endpoint}` text format and `Migrated To` endpoint selection.** `Add Migration` uses count-based
   messages (`"1 endpoint..."` or `"{n} endpoints..."`), so `{endpoint}` appears only in single-record toasts:
   `"Migration updated"` (`"{endpoint} is marked as migrated to {package} {version}"`) and `"Migration canceled"`
   (`"{endpoint} is no longer marked as migrated"`).
   - **Question A (how `{endpoint}` is formatted):** Given `title = "Get pet by ID"`, `method = GET`, and
     `path = /api/v1/pets/{petId}`, is `{endpoint}` the operation title
     (`"Get pet by ID is marked as migrated to Petstore 2.0.0"` and `"Get pet by ID is no longer marked as migrated"`)
     or `METHOD path` (`"GET /api/v1/pets/{petId} is marked as migrated to Petstore 2.0.0"` and
     `"GET /api/v1/pets/{petId} is no longer marked as migrated"`)?
   - **Question B, Case 1 (cancel on `Migrated From`, outgoing):** `sourceOperation` is the row's primary `Endpoints`
     column (for example, `Get user v1`), so `{endpoint}` is `sourceOperation`.
   - **Question B, Case 2 (cancel on `Migrated To` when `targetOperation` is mapped):** Suppose `GET /v1/users`
     (`Get user v1` in `LegacyPkg 1.0`) was migrated to `GET /v2/customers` (`Get customer` in `CurrentPkg 2.0`), and
     the user cancels the row from the `Migrated To` tab of `CurrentPkg 2.0`. Column 1 (`Endpoints`) displays
     `Get customer` (this package), while Column 4 (`Source Endpoints`) displays `Get user v1` (`LegacyPkg 1.0`). Does
     the toast display `"Get customer is no longer marked as migrated"` (`targetOperation`, matching Column 1) or
     `"Get user v1 is no longer marked as migrated"` (`sourceOperation`, the endpoint that was migrated)?
   - **Question B, Case 3 (cancel on `Migrated To` when `targetOperation` is empty, `No Matching Operation`):** Because
     `Target Endpoint` is optional, Column 1 (`Endpoints`) on `Migrated To` is blank. If Case 2 uses `targetOperation`,
     Case 3 must fall back to `sourceOperation` (`"Get user v1 is no longer marked as migrated"`) instead of rendering
     `" is no longer marked as migrated"`. If `sourceOperation` is used in both Case 2 and Case 3, `{endpoint}` is never
     empty.
