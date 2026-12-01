# API Quality - Summary Tab

The automated cases run in
[`api-quality.spec.ts`](../../src/tests/portal/00-serial/15-api-quality/api-quality.spec.ts). The **Automation**
line of each case says whether its test runs, is skipped, or does not exist yet (`manual`).

## Test data

- One package with three versions: `v1-oas30` with an OAS 3.0 document, `v2-multi` with an OAS 3.0 and an OAS 3.1
  document, and `v3-mixed` with an OAS 3.0 document and a GraphQL schema.
- Rulesets: an OAS 3.0 and an OAS 3.1 ruleset from `aq-summary-ruleset.yaml`, which has one rule of each severity
  (error, warning, info, hint), and an alternate OAS 3.0 ruleset from `aq-rm-simple-ruleset.yaml`.
- Two records of activation history: activate the OAS 3.0 ruleset, then the alternate one, then the OAS 3.0 ruleset
  again.
- Activate the rulesets before the versions are published, and do not change the activations afterwards. A case that
  needs another activation state sets it up at its start.
- Files in `tests/ui-tests/resources/portal/api-quality/`: the rulesets in `rulesets/`, and `aq-summary-oas30.yaml`,
  `aq-summary-oas31.yaml`, and `aq-graphql.graphql` in `specs/`.
- Cases whose ID ends with `-M` get their state from a mocked response: the linter disabled (no `api-linter` in
  `extensions` of `/api/v2/system/configuration`), or a validation summary of the version that is `error`, not found
  (404 `LintResultNotFound`), still loading, or `inProgress`. Check them by hand only on a stand in that state.

## Test Suite: UI Visibility and Access Control

### P-AQ-SM-UI-1 Verify Quality Validation section visibility for REST API

- **Priority:** Critical
- **Automation:** automated
- **Prerequisites:**
  - Package version with REST API document (OAS 3.0).
  - Linter service enabled.
  - Validation successfully run (automatic on publish).

| Step                                            | ER                                                                                                                                                    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Navigate to the Package Version Summary tab. | 1. REST API section is visible. 2. "Quality Validation" section is visible within the REST section. 3. Section title "Quality Validation" is visible. |

### P-AQ-SM-UI-2 Verify Mixed API Types display - REST with GraphQL

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:**
  - Package version with both REST (OAS 3.0) and GraphQL documents.

| Step                                            | ER                                                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Navigate to the Package Version Summary tab. | 1. REST API section is visible **with** "Quality Validation" section. 2. GraphQL API section is visible **without** "Quality Validation" section. |

### P-AQ-SM-UI-3-M Verify Quality Validation section is hidden when linter is disabled

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:**
  - Package version with REST API document (OAS 3.0).
  - Validation successfully run (automatic on publish).
  - API Linter feature is globally disabled in system configuration (mocked).

| Step                                                          | ER                                                  |
| ------------------------------------------------------------- | --------------------------------------------------- |
| 1. Mock system configuration API to disable linter extension. |                                                     |
| 2. Navigate to the Package Version Summary tab.               | 1. "Quality Validation" section is **not** visible. |

## Test Suite: Content

### P-AQ-SM-CONTENT-1 Verify Ruleset info for single document

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:**
  - Package version with single OAS 3.0 document.
  - Validation successfully run.

| Step                                                           | ER                                                                                                                                           |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Navigate to the Summary tab.                                |                                                                                                                                              |
| 2. Inspect the Ruleset list in the Quality Validation section. | 1. One ruleset is listed. 2. Ruleset name is displayed as a clickable link. 3. API Type chip shows "OAS 3.0". 4. Status chip shows "Active". |

### P-AQ-SM-CONTENT-2 Verify Ruleset list items for multi-document version

- **Priority:** Critical
- **Automation:** automated
- **Prerequisites:**
  - Package version with OAS 3.0 and OAS 3.1 documents.
  - Both specs validated with custom rulesets.

| Step                                                           | ER                                                                                                                                                                                                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Navigate to the Summary tab.                                |                                                                                                                                                                                                                   |
| 2. Inspect the Ruleset list in the Quality Validation section. | 1. Two rulesets are listed (one per spec type). 2. Ruleset #1: name link visible, API Type chip "OAS 3.0", Status chip "Active". 3. Ruleset #2: name link visible, API Type chip "OAS 3.1", Status chip "Active". |

### P-AQ-SM-CONTENT-3 Verify Issue Counts tooltip content

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:**
  - Validated REST API package version with issue counts displayed.

| Step                                 | ER                                                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| 1. Navigate to the Summary tab.      |                                                                                                                 |
| 2. Hover over the Issue Counts area. | 1. Tooltip is displayed. 2. Tooltip contains descriptions for each severity level (Error, Warning, Info, Hint). |

### P-AQ-SM-CONTENT-4-M Verify Validation Failed state

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:**
  - Mocked API response with `status: 'error'` and failed documents.

| Step                                                                              | ER                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Mock validation summary API to return `status: 'error'` with failed documents. |                                                                                                                                                                                                                                                                                                        |
| 2. Navigate to the Summary tab.                                                   | 1. Red warning icon is visible. 2. Hovering the warning icon shows tooltip text about failure. 3. Failed documents count is displayed. 4. Info icon tooltip lists failed document names. 5. "API Quality" tab is disabled. 6. Hovering "API Quality" tab shows tooltip: "API quality check is failed". |
| 3. Navigate directly to the API Quality tab URL.                                  | 1. No results placeholder is displayed (ApiQualityNoResultsPlaceholder).                                                                                                                                                                                                                               |

## Test Suite: Ruleset Info Popup Interactions

### P-AQ-SM-POPUP-1 Verify Ruleset Info Popup opens and displays correct content

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:** Validated REST API package version.

| Step                             | ER                                                                                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Navigate to the Summary tab.  |                                                                                                                                                     |
| 2. Click on a Ruleset name link. | 1. Ruleset Info dialog opens. 2. Dialog title matches ruleset name. 3. API Type chip and Status chip are visible. 4. Ruleset filename is displayed. |

### P-AQ-SM-POPUP-2 Verify multiple Rulesets can be opened in multi-spec version

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:** Package version with OAS 3.0 and OAS 3.1 documents (two rulesets).

| Step                                        | ER                                                                    |
| ------------------------------------------- | --------------------------------------------------------------------- |
| 1. Navigate to the Summary tab.             |                                                                       |
| 2. Click the first ruleset name (OAS 3.0).  | 1. Popup opens. 2. Shows correct ruleset name and API type (OAS 3.0). |
| 3. Close the popup.                         | 1. Popup is closed.                                                   |
| 4. Click the second ruleset name (OAS 3.1). | 1. Popup opens. 2. Shows correct ruleset name and API type (OAS 3.1). |

### P-AQ-SM-POPUP-3 Verify Download ruleset file

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** Ruleset Info dialog is open.

| Step                        | ER                                           |
| --------------------------- | -------------------------------------------- |
| 1. Click "Download" button. | 1. File is downloaded with expected content. |

### P-AQ-SM-POPUP-4 Verify Copy Link to ruleset

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** Ruleset Info dialog is open.

| Step                         | ER                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| 1. Click "Copy Link" button. | 1. Clipboard contains URL matching pattern `/api-linter/api/v1/rulesets/{rulesetId}/data`. |

### P-AQ-SM-POPUP-5 Verify Activation History table content

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:**
  - Ruleset Info dialog is open for a ruleset.
  - Ruleset has at least two activation history entries.

| Step                                     | ER                                                                                                                                                                   |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Inspect the Activation History table. | 1. Table contains at least two rows with valid date ranges. 2. Active period format: "DD MMM, YYYY - ...". 3. Inactive period format: "DD MMM, YYYY - DD MMM, YYYY". |

## Test Suite: Manual Validation

### P-AQ-SM-RUN-1 Verify re-validation updates status and issue counts for single document

- **Priority:** Major
- **Automation:** skipped until [issue #437](https://github.com/Netcracker/qubership-apihub/issues/437) is fixed
- **Prerequisites:**
  - Single-document version.
  - Initial ruleset produces 1/1/1/1.
  - Alternate ruleset produces 0/1/0/0 and is now active (so version shows ruleset as Inactive).

| Step                                                  | ER                                                             |
| ----------------------------------------------------- | -------------------------------------------------------------- |
| 1. Navigate to Summary tab for the version.           | 1. Status is "Inactive". 2. Issue counts are 1/1/1/1.          |
| 2. Click "Run Validation" link.                       |                                                                |
| 3. Wait for validation to complete and UI to refresh. | 1. Status becomes "Active". 2. Issue counts change to 0/1/0/0. |

### P-AQ-SM-RUN-2 Verify re-validation updates aggregated issue counts for multi-document version

- **Priority:** Major
- **Automation:** skipped until [issue #437](https://github.com/Netcracker/qubership-apihub/issues/437) is fixed
- **Prerequisites:**
  - Multi-doc version (OAS 3.0 + OAS 3.1).
  - Initial issue counts aggregated: 2/2/2/2.
  - OAS 3.0 ruleset is inactive and will produce 0/1/0/0 after re-validation.
  - OAS 3.1 ruleset remains active producing 1/1/1/1.

| Step                                                  | ER                                                                                                              |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1. Navigate to Summary tab for the multi-doc version. | 1. OAS 3.0 ruleset shows "Inactive". 2. OAS 3.1 ruleset shows "Active". 3. Aggregated issue counts are 2/2/2/2. |
| 2. Click "Run Validation" link.                       |                                                                                                                 |
| 3. Wait for validation to complete and UI to refresh. | 1. Both rulesets show "Active". 2. Aggregated issue counts update to 1/2/1/1 (0/1/0/0 + 1/1/1/1).               |

## Test Suite: Status Transitions

### P-AQ-SM-STATUS-1-M Verify Not Validated state display

- **Priority:** Critical
- **Automation:** automated
- **Prerequisites:** Mock API response to return 404 (LintResultNotFound).

| Step                                               | ER                                                                                                |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1. Mock validation summary endpoint to return 404. |                                                                                                   |
| 2. Navigate to Summary tab.                        | 1. Placeholder shows "No validation results." 2. "Run Validation" link is visible in placeholder. |

**Note:** Do NOT click "Run Validation" (mocked state would cause unexpected behavior).

### P-AQ-SM-STATUS-2-M Verify Checking status display

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** Mock API to delay response.

| Step                                             | ER                                                    |
| ------------------------------------------------ | ----------------------------------------------------- |
| 1. Mock validation summary endpoint to delay.    |                                                       |
| 2. Navigate to Summary tab while API is loading. | 1. Placeholder shows "Checking validation status...". |

### P-AQ-SM-STATUS-3-M Verify In Progress status display

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** Mock API response with `status: 'inProgress'`.

| Step                                                      | ER                                                                                                                                                                         |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Mock validation summary endpoint to return inProgress. |                                                                                                                                                                            |
| 2. Navigate to Summary tab.                               | 1. Placeholder shows "Validation is in progress, please wait...". 2. "API Quality" tab is disabled. 3. Hovering the tab shows tooltip: "API quality check is in progress". |
