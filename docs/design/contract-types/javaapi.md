# JavaAPI

|                          |                         |
| :----------------------- | :---------------------- |
| **Design Item ID**       | 13547 - JavaAPI         |
| **Design Item Name**     | JavaAPI Library Support |
| **Related Design Items** |                         |
| **Related API**          |                         |
| **Revision History**     | 09.11.2026 — Initial version (task 13547, Figma JavaAPI); 24.11.2026 — Data collection logic. |

## Summary

In APIHUB Portal, users register a Java **Library** against Maven coordinates, publish artifact versions from
Artifactory, and review the extracted public API and changes between versions. Analysis and storage occur outside
the REST publishing path. The UI presents the results. JavaAPI is available as an optional plugin, like API Linter.

## Assumptions

* The JavaAPI Library plugin is installed and enabled. Without it, **Create → Library**, Library rows, and all JavaAPI
screens are hidden.
* Publication is **manual in the Portal only** (no agent publish).
* **Revisions are not supported.** The same Maven version cannot be published twice for one Library.
* The analyzed JAR is transient input for analysis; it is not shown as a user document. **Documents tab does not exist**
for Library versions; users do not upload files at publish.
* **Deprecated**, **API Quality**, **Groups**, **Revision history**, and **Documents** are out of scope for Library
versions.
* **Status** rules match Package: for example, a **Release** Library version cannot use a **Draft** version as
**Previous version** (validation per existing Package rules).
* **Library version** combobox loads Maven versions from Artifactory with substring search. It shows a chevron when
  idle and a search icon and chevron when focused and filtering. **Previous version** combobox lists only
  APIHUB-published versions for this Library, with the same search behavior.

## Domain Concepts

| Concept | Definition |
| :---- | :---- |
| Library | Workspace entity of type `library`. One Maven artifact (coordinates without version). Holds zero or more Library versions. |
| Maven coordinates | Repository name + `groupId` + `artifactId`. Immutable after create. |
| GAV | `groupId:artifactId:version` including repository context in UI. |
| Library version | A Maven version published in APIHUB with status Draft or Release, optional labels, API report, and API diff vs the selected **Previous version**. |
| Previous version | Another Library version already in APIHUB, or **No previous version**. User-selected at publish; drives `oldVersion` in `api-diff`. |
| JavaAPI | Product label for the Java library API type in UI (always one word: **JavaAPI**). |
| Java type | Class, interface, enum, annotation, or record row in API Reference, keyed by `className`. |
| Member | Constructor, method, or field; signature in JSON `member`. |
| API report / API diff | `jdiff` JSON (`api-report.json`, `api-diff.json`). |
| Java task processor | Microservice that owns JAR download, `jdiff`, persistence. Not `api-processor` / `build-task-consumer`. |

### Mapping: Package (REST) vs Library (JavaAPI)

| Package (REST) | Library (JavaAPI) |
| :---- | :---- |
| Package | Library |
| Service name | Maven coordinates without version |
| Package version | Library version |
| Revision | None |
| Operation | Method or constructor (not labeled Operation in UI) |
| Doc View | API Reference (Doc view / Raw view) |
| Global search scope | Package / Package version → Library / Library version when API contract = JavaAPI |

## Scope

| Page / functionality | In scope | Out of scope |
| :---- | :---- | :---- |
| **Workspace / group** | Library in lists; Create → Library; Library icon; empty Service name column | Package-type switcher on Library |
| **Create Library** | Name, Workspace/Parent Group, Alias; Maven coordinates; Artifactory verify; duplicate GA errors | Version, Artifactory URL at create |
| **Publish version** | Library version (Artifactory), Previous version (APIHUB), Status, Labels; Package-like status rules | Document upload; agent publish |
| **Library version tabs** | Overview (Summary, Activity history), API Reference, API Changes | Documents; Settings on version; Deprecated; API Quality; Groups; Revision history |
| **Overview → Summary** | Version metadata, GAV with copy, JavaAPI counts, diff teaser | REST operation counts |
| **Overview → Activity history** | Library version events (TBD with backend) | — |
| **API Reference** | Type list and detail; header **Compare** only; **Doc view** and **Raw view** | Full ADV; parameter names; JavaDoc |
| **API Changes** | Diff list and compare layouts | — |
| **Library Settings** | General, Library versions (no GA column), Roles, UAC | Changing coordinates. Access Tokens: TBD (deferred: requires libraries-backend API keys endpoints). |
| **Global search** | JavaAPI contract; Library / Library version filters; empty **No API Reference to display** | — |
| **About / plugin** | Java task processor version | Mockup TBD |

## Use Cases

Mockups:
[Figma — 13547 JavaAPI](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6064-186525).

Unless noted, **API / Logic** is **TBD** — see [Backend](#backend) (low-level design pending).

## Plugin visibility and navigation

### Use Case 1: Library appears when the JavaAPI plugin is installed

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| User opens a workspace. Lists can contain Package, Dashboard, and Library. | [1.0 Workspaces](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6064-187898) | TBD |
| If the plugin is not installed, Library creation and Library rows are absent. | — | TBD |
| Libraries use a dedicated icon. **Service name** column is empty. | [2.0 Inside the workspace](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6066-188263) | — |

## Create Library

### Use Case 2: Create Library popup fields

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| User chooses **Create → Library**. Popup **Create Library** opens. | [2.1 Create Library](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6075-314956) | TBD |
| Required above **Maven Coordinates**: **Name**, **Workspace/Parent Group**, **Alias**. | — | — |
| **Maven Coordinates** section (immutable after create): **Maven Repository Name** (required), **Maven GroupId** (required), **Maven ArtifactId** (required), **Description** (optional), **Private** checkbox (default unchecked). | — | — |
| **Create** disabled until required fields valid. **Cancel** closes without saving. | — | — |

### Use Case 3: Create — Artifactory verification failed

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| User submits coordinates not found in Artifactory. Notification in popup: *These coordinates could not be verified in Artifactory. Check repository name and Maven GA*. **Create** does not succeed until resolved. | [2.3 Create — Artifactory error](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7671-114891) | TBD — verify on create |

### Use Case 4: Create — duplicate Maven coordinates

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Another Library already uses the same repository name and Maven GA. Notification: *Duplicate Maven coordinates. A library with this repository name and Maven GA is already registered. Use the existing library to publish versions, or change the coordinates.* | [2.4 Create — duplicate GA](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7671-134350) | TBD |

### Use Case 5: Create succeeds — empty Library

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| On success, system creates Library with no versions and navigates to the Library page. | [2.1 Create Library](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6075-314956) | TBD |
| Empty state prompts first publication. Version tabs unavailable until a version exists. | [2.2 Empty State](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6077-114019) | TBD |

## Publish Library version

### Use Case 6: Publish popup fields

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Owner clicks **+** / **Publish** on the Library. **Publish** popup opens. | [Publish popup](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7309-99741) | TBD |
| Required: **Library version** (required), **Previous version** (required), **Status** (required). Optional: **Labels**. No document upload. | — | — |
| **Publish** runs job; **Cancel** closes. | — | — |

### Use Case 7: Library version combobox (Artifactory)

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Options loaded from Artifactory for the Library coordinates. Idle control shows chevron only. | [Publish popup](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7309-99741) | TBD |
| On focus/type, search icon appears; dropdown filters by **substring** match. User picks exact Maven version string. | — | — |
| Versions already published in APIHUB for this Library are hidden or disabled **TBD**. | — | TBD |

### Use Case 8: Previous version combobox (APIHUB)

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Options are **only** versions already published for this Library in APIHUB, plus **No previous version**. | [Publish popup](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7309-99741) | TBD |
| Same chevron / search / substring filter behavior as Library version. | — | — |
| Selected Previous version becomes `oldVersion` for diff (unless **No previous version**). | — | TBD |

### Use Case 9: Status and Previous version validation

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Status rules match Package (e.g. cannot pick **Draft** as Previous version when publishing **Release**). Invalid combinations block **Publish** with validation messaging consistent with Package. | — | TBD — reuse Package rules |

### Use Case 10: Publish processing and completion

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Backend downloads JAR, runs `jdiff`, stores report/diff/statistics. Progress UI **TBD**. | — | TBD |
| On success, user lands on Library version **Overview → Summary**. | [3.0 After publication](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6077-111507) | TBD |
| User cannot publish the same Maven version twice. | — | TBD |

## Library version — tab shell

### Use Case 11: Three top-level tabs

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Published version shows **Overview**, **API Reference**, **API Changes** only. | [3.0 After publication](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6077-111507) | — |
| **Settings** for the Library entity remain on the Library (not on the version tab bar). | [6.0 Viewing a library](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6077-113405) | — |

## Overview

### Use Case 12: Overview sub-tabs

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| **Overview** contains **Summary** and **Activity history** only (no Revisions sub-tab). | [3.0 After publication](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7671-139339) | — |

### Use Case 13: Summary — metadata and GAV copy

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Summary shows version, status, publisher, timestamps, coordinates, JavaAPI summary counts, diff teaser vs Previous version (when not **No previous version**). | [3.0 After publication](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6077-111507) | TBD |
| **GAV** field shows copy icon on hover; click copies GAV to clipboard. | — | Client clipboard |

### Use Case 14: Activity history sub-tab

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| User opens **Overview → Activity history**. Events for this Library version (types **TBD** with backend). | — | TBD |

## API Reference tab

### Use Case 15: Version header — Compare only

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| On **API Reference**, the top version header toolbar shows **Compare** only (no other header actions from REST Doc View set). | [4.0 API Reference — list](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7350-61731) | — |

### Use Case 16: Doc view and Raw view

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| User toggles **Doc view** (structured type/member layout) and **Raw view** (raw report payload). No other view modes. | [4.0 API Reference — list](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7350-61731) | TBD |

### Use Case 17: Type list

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Lists Java types per grouping rules; search, filter by kind, expand/collapse. | [4.0 API Reference — list](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7350-61731) | TBD |

### Use Case 18: Type detail — class, interface, enum

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Clicking a type in API Reference (list or detailed view, or a type link in the type view) opens it in the detailed view of API Reference; there is no separate type page. The API Changes compare page is separate. | — | `operations?javaClass=<className>` |
| Class detail. | [4.1 Detailed view — class](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7345-376690) | — |
| Interface detail. | [4.2 Detailed view — interface](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7329-231022) | — |
| Enum detail. | [4.3 Detailed view — enum](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7364-75885) | — |

## API Changes tab

### Use Case 19: Summary and changed list

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The header shows Previous version → Library version and aggregates. SemVer verdict (deferred). The list shows changed elements only. | [5.0 API Changes](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7365-76926) | TBD |
| Extended layout. | [5.1 API Changes](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7365-105227) | TBD |

### Use Case 20: Compare layouts

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Mixed change. | [5.2 Compare JavaAPI_mix](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7365-242578) | — |
| Deleted. | [5.3 Compare JavaAPI_deleted](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7486-257196) | — |
| Added. | [5.4 Compare JavaAPI_added](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7486-190397) | — |
| Added variant. | [5.5 Compare JavaAPI_added](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7671-139780) | — |

## Library Settings

### Use Case 21: Settings — General

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| **Settings → General**: Maven fields read-only; name, alias, description, private per mockup. | [6.1 Library Settings](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=6077-110908) | TBD |
| Edit mode. | [6.2 Library Settings — Editing](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7480-189910) | TBD |

### Use Case 22: Settings — Library versions

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| **Library versions** tab lists versions. **GA column is not shown.** | [6.3 Versions](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7329-219635) | TBD |
| Edit version popup. | [6.4 Edit version popup](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7486-259866) | TBD |

### Use Case 23: Settings — Roles, Access tokens, UAC

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Access Tokens follows the Package settings pattern. | [6.5 Access Tokens](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7329-220579) | TBD (deferred: requires libraries-backend API keys endpoints) |
| User access control. | [6.6 User Access Control](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7329-222003) | TBD |

## Global search

### Use Case 24: REST default filters

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Global Search opens with default API contract **REST API**; filters use **Package** and **Package version** (and other existing REST fields). | [7.0 Global Search — REST](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7812-526827) | TBD |

### Use Case 25: JavaAPI contract filters

When the user selects **JavaAPI**, **Library** and **Library version** replace **Package** and **Package version**.
Global Search disables the **Group**, **Status**, and **Date** filters.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Only **Workspace**, **Library**, and **Library version** apply. | [7.1 Global Search — JavaAPI][java-search] | TBD |
| Results show Java types (classes, interfaces, etc.) with breadcrumbs through Library and Library version. | [7.2 Global Search — results](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7678-144452) | TBD |

[java-search]: https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7671-140682

### Use Case 26: Global search empty states

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| REST contract: empty results show **No operations to display** (existing behavior). | [7.0 Global Search — REST](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7812-526827) | — |
| JavaAPI contract: empty results show **No API Reference to display**. | [7.1 Global Search — JavaAPI](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7671-140682) | — |

## About — Java task processor version

### Use Case 27: Show installed Java processor version

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| When installed, About (or equivalent) shows Java task processor version. | Mockup TBD | TBD |

## Data collection logic

### Source

The UI reads the API inventory and the jdiff comparison results of a Library version through libraries-backend.

| Data | Source | Use |
| :---- | :---- | :---- |
| Class list | `GET /libraries/{libraryId}/versions/{version}/classes` | API Reference loads up to 100 classes per page on demand as the user scrolls. The backend filters by `textFilter` (substring of the qualified name) and `kind`. Per-class member counts (`methodCount`, `constructorCount`, `fieldCount`) appear in the Members column. |
| Class | `GET /libraries/{libraryId}/versions/{version}/classes/{classId}` | Returns one type with its methods, constructors, fields, and nested types. An explicit `enumConstant` overrides inference from fields whose type matches the enum. The type view builds type links and nested type references using `toClassTypeRefs`. API Changes overlays rows from the class changes endpoint, including `nestedChanges`. It matches inventory methods and constructors by `methodId` first, then by normalized signature. `mergeDiffRow` preserves inventory metadata and the signature when change rows omit the corresponding fields. Removed members come from the change rows. |
| Version statistics | `GET /libraries/{libraryId}/versions/{version}` | Summary reads type counts from `version.statistics`. |
| Changes list | `GET /libraries/{libraryId}/versions/{version}/changes` | Returns a page of changed classes (`LibraryChangedClassesDto`). The backend provides `changeCounts` and `memberCounts` for each class and filters the list by `textFilter`, `kind`, and `severity`. |
| Class changes | `GET /libraries/{libraryId}/versions/{version}/classes/{classId}/changes` | Returns paged change rows for one class, with jdiff entries in `details` and nested type changes in `nestedChanges`. |
| Changes summary | `GET /libraries/{libraryId}/versions/{version}/changes/summary` | The UI reads `changeCounts` for the comparison summary. |

The class list is empty until the version's build finishes.

### Type identity

A Java type is keyed by `className`, its binary name, with `$` separating nested types. The UI shows the name within
the package, joining nested types with `.`, and shows the package name separately.

| Binary name | Display name | Package name |
| :---- | :---- | :---- |
| `example.Order$OrderBuilder` | `Order.OrderBuilder` | `example` |

### Row fields

These fields belong to the jdiff entry in `details` on a class changes row.

| Field | UI use |
| :---- | :---- |
| `elementType` | Identifies the type kind (`CLASS`, `INTERFACE`, `ENUM`, `ANNOTATION`, or `RECORD`) or member kind (`FIELD`, `METHOD`, or `CONSTRUCTOR`). The class diff uses it to match rows and choose wording for descriptions. |
| `member` | Supplies the member signature. Fields provide a name and type; methods and constructors provide a name and parameter types, with a return type for methods. Type rows omit it; when a member row omits it, the UI falls back to `methodId` for methods and constructors and to `name` and `type` for fields. |
| `status` | `NEW`, `REMOVED`, and `MODIFIED` drive added, removed, and changed actions. `UNCHANGED` is reportable only when change codes exist. Status also supplies the description when no change codes exist. |
| `changeTypes` | Supplies ordered japicmp change codes for descriptions and annotation classification. A missing list is treated as empty. |
| `details` | Supplies explanatory text; for `MODIFIED` rows without change codes, it is appended to the description in parentheses. It also distinguishes a direct type change from a change only through members. |
| `breaking` | Determines breaking severity for reportable rows, taking precedence over annotation codes. |
| `binaryCompatible`, `sourceCompatible` | Retained as compatibility metadata; neither flag determines severity. |
| `semver` | Retained as element-level semantic version metadata; it does not determine severity or descriptions. |

### Severity

The API Changes list and the class diff view use the severity supplied by the backend. When a reportable row omits
`severity`, the class diff view applies the first matching rule below.

| Condition | Severity |
| :---- | :---- |
| `breaking` is `true` | `breaking` |
| `breaking` is `false`, `changeTypes` is nonempty, and every code starts with `ANNOTATION_` | `annotation` |
| Any other reportable row | `non-breaking` |

Counts represent element rows. A row with several change codes counts once even when it produces several descriptions.

### Hidden rows

A type row with `status` = `MODIFIED`, no `changeTypes`, and no `details` changed only through its members.
The client treats that type row and any `UNCHANGED` row without change codes as hidden. An `UNCHANGED` row with
change codes remains reportable.

The client excludes these hidden rows from highlighting in the class diff view and from change lines in the expanded
subtable. The API Changes list, per-class `changeCounts`, and comparison summary counts come from libraries-backend.

### Change descriptions

Descriptions use the form `[Added|Removed|Changed] <kind> '<name>'`, with wording derived from japicmp change codes
of the form `<SUBJECT>_<ACTION>[_<QUALIFIER>]`. When a code changes a part of an element, the description names that
part before the subject; qualifiers follow it. Type names omit the package and join nested types with `.`.

| Element or code | Description |
| :---- | :---- |
| Interface `example.Type`, `CLASS_REMOVED` | `[Removed] interface 'Type'` |
| Field `count`, `FIELD_LESS_ACCESSIBLE` | `[Changed] field 'count': less accessible` |
| Method `getValue()`, `METHOD_RETURN_TYPE_CHANGED` | `[Changed] return type of method 'getValue()'` |
| Constructor `Order(java.lang.String, java.lang.Long, java.lang.Boolean)`, `status` = `NEW`, no change codes | `[Added] constructor 'Order(String, Long, Boolean)'` |
| Method `getValue()`, `ANNOTATION_DEPRECATED_ADDED` | `[Deprecated] method 'getValue()'` |

Each change code produces one line, preserving code order. Without change codes, `NEW`, `REMOVED`, and `MODIFIED`
produce `[Added]`, `[Removed]`, and `[Changed]` lines, respectively. Special codes have dedicated wording, including
deprecation. A code with no recognized action or state pattern is shown as plain words after `[Changed]` and the
subject, as in the field example above.

## Backend

Backend contracts and REST APIs: TBD (low-level design pending).
