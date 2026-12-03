# API Quality - Ruleset Management

The automated cases run in
[`api-quality.spec.ts`](../../src/tests/portal/00-serial/15-api-quality/api-quality.spec.ts). The **Automation**
line of each case says whether its test runs, is skipped, or does not exist yet (`manual`).

## Test data

- Rulesets: two inactive rulesets that were never activated (OAS 3.0 and OAS 3.1), an inactive OAS 3.0 ruleset that
  was active before, and one more OAS 3.0 ruleset to move the activation to.
- N records in the activation history tooltip need N+1 activations of the ruleset: the table cell shows the latest
  one.
- An active ruleset cannot be deleted. To delete the test rulesets, first activate the default server ruleset of each
  API type: `default-openapi-2-0`, `default-openapi-3-0`, `default-openapi-3-1`.
- Files in `tests/ui-tests/resources/portal/api-quality/rulesets/`: `aq-rm-simple-ruleset.yaml` is a minimal valid
  Spectral ruleset, and `aq-rm-invalid-extension.txt` has an extension the Create Ruleset dialog rejects.
- A prerequisite marked as mocked is a backend state that the automated test gets by changing a response, such as the
  linter disabled (no `api-linter` in `extensions` of `/api/v2/system/configuration`). Check it by hand only on a stand
  in that state.

## Test Suite: Initial State and Core UI

### P-AQ-RM-UI-1 Verify initial state for admin

- **Priority:** Critical
- **Automation:** automated
- **Prerequisites:**
  - User is logged in as a system administrator.
  - API Linter feature is enabled.

| Step                                       | ER                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Navigate to the Ruleset Management tab. | 1. Main header is visible. 2. API type selector is visible and defaults to OAS 3.0. 3. Add Ruleset button is enabled. 4. Ruleset table is visible with expected columns. |

### P-AQ-RM-UI-2 Verify Ruleset Management tab is hidden when linter is disabled

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:** API Linter feature is globally disabled (mocked).

| Step                                                            | ER                                            |
| --------------------------------------------------------------- | --------------------------------------------- |
| 1. Mock system configuration API to disable linter extension.   |                                               |
| 2. Navigate to Portal Settings via UI (Portal Settings button). | 1. Ruleset Management tab is **not** visible. |

### P-AQ-RM-UI-3 Verify no permission placeholder when non-admin user navigates directly via URL

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:**
  - User is logged in as a non-system-administrator.
  - Non-admin user ID includes `TEST_ID_N` (for cleanup).

| Step                                                              | ER                                                                                                      |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1. Create non-admin user via API with `TEST_ID_N` in ID.          |                                                                                                         |
| 2. Navigate directly to `/portal/settings/rulesets` as that user. | 1. "No Permission" placeholder is displayed with message "You do not have permission to see this page". |

### P-AQ-RM-UI-4 Verify direct URL navigation redirects to User Roles tab when linter is disabled

- **Priority:** Major
- **Automation:** skipped: the tab stays available when the linter is disabled
- **Prerequisites:** API Linter feature is globally disabled (mocked).

| Step                                                 | ER                                                                                                                   |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1. Mock system configuration API to disable linter.  |                                                                                                                      |
| 2. Navigate directly to `/portal/settings/rulesets`. | 1. User is redirected to User Roles tab. 2. Create Role button is visible. 3. Ruleset Management tab is not visible. |

## Test Suite: Ruleset Creation

### P-AQ-RM-CREATE-1 Open, verify title, and close the Create Ruleset dialog

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** User is on the Ruleset Management tab.

| Step                         | ER                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| 1. Click Add Ruleset button. | 1. Create dialog opens with title "Create Ruleset for OAS 3.0" (or selected API type). |
| 2. Click Cancel.             | 1. Dialog closes.                                                                      |

### P-AQ-RM-CREATE-2 Create a new inactive ruleset

- **Priority:** Critical
- **Automation:** automated
- **Prerequisites:**
  - Valid ruleset YAML file is available.
  - Ruleset name is unique.

| Step                                                    | ER                                                                                                                                                                                       |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Open Create Ruleset dialog.                          |                                                                                                                                                                                          |
| 2. Fill unique ruleset name and upload valid YAML file. |                                                                                                                                                                                          |
| 3. Click Create.                                        | 1. Success notification appears. 2. New ruleset appears in table with Status "Inactive". 3. Created At shows current date in `DD MMM, YYYY`. 4. Activation History cell is empty/hidden. |

### P-AQ-RM-CREATE-3 Attempt to create a ruleset with a duplicate name

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:** Ruleset with the target name already exists for the same API type.

| Step                                                           | ER                                                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------- |
| 1. Open Create Ruleset dialog.                                 |                                                                   |
| 2. Enter a name that already exists for the selected API type. |                                                                   |
| 3. Upload a valid YAML ruleset file and click Create.          | 1. Error message is shown in dialog indicating the name is taken. |

### P-AQ-RM-CREATE-4 Attempt to create a ruleset without a name

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** User is in the Create Ruleset dialog.

| Step                            | ER                                 |
| ------------------------------- | ---------------------------------- |
| 1. Upload a valid ruleset file. |                                    |
| 2. Leave name field empty.      | 1. Create button remains disabled. |

### P-AQ-RM-CREATE-5 Attempt to create a ruleset without a file

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** User is in the Create Ruleset dialog.

| Step                            | ER                                 |
| ------------------------------- | ---------------------------------- |
| 1. Fill in a valid unique name. |                                    |
| 2. Do not upload a file.        | 1. Create button remains disabled. |

### P-AQ-RM-CREATE-6 Attempt to create a ruleset with an invalid file extension

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** A file with a non-YAML extension (e.g., `test.txt`) is available.

| Step                                       | ER                                                                                                       |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| 1. Open Create Ruleset dialog.             |                                                                                                          |
| 2. Fill unique ruleset name.               |                                                                                                          |
| 3. Upload a `*.txt` file and click Create. | 1. Error message is displayed within the dialog indicating file type is invalid. 2. Dialog remains open. |

## Test Suite: Ruleset Activation

### P-AQ-RM-ACTIVATE-1 Activate a new ruleset and verify deactivation of previous active

- **Priority:** Critical
- **Automation:** automated
- **Prerequisites:**
  - One active ruleset exists.
  - One never-activated inactive ruleset exists.

| Step                                        | ER                                                                                                                                                                                                                   |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Click Activate for the inactive ruleset. |                                                                                                                                                                                                                      |
| 2. Confirm activation.                      | 1. Target ruleset status becomes Active. 2. Activation History shows `DD MMM, YYYY - ...` (date matches current date). 3. No history icon (single activation record). 4. Previously active ruleset becomes Inactive. |

### P-AQ-RM-ACTIVATE-2 Verify Activate button is disabled for an already active ruleset

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** Active ruleset exists.

| Step                              | ER                              |
| --------------------------------- | ------------------------------- |
| 1. Hover over active ruleset row. | 1. Activate button is disabled. |

### P-AQ-RM-ACTIVATE-3 Verify activation history tooltip for a ruleset with multiple activations

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:** Ruleset has been activated, deactivated, and activated again (multiple records).

| Step                                                                | ER                                                                                                                                      |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Hover over info icon in Activation History cell for the ruleset. | 1. Tooltip appears with at least two activation records. 2. Records use `DD MMM, YYYY` date format and match expected activation dates. |

## Test Suite: Ruleset Deletion

### P-AQ-RM-DEL-1 Verify deletion is disabled for an active ruleset

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:** Active ruleset exists.

| Step                                  | ER                                               |
| ------------------------------------- | ------------------------------------------------ |
| 1. Hover over active ruleset row.     |                                                  |
| 2. Hover over disabled Delete button. | 1. Tooltip reads "Cannot delete active ruleset". |

### P-AQ-RM-DEL-2 Verify deletion is disabled for a previously activated ruleset

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:** Inactive ruleset exists that has activation history.

| Step                                                 | ER                                                                                                                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Hover over the inactive ruleset row with history. |                                                                                                                                                                                             |
| 2. Hover over disabled Delete button.                | 1. Tooltip reads "The ruleset cannot be deleted due to existing versions that have been validated against this ruleset". 2. Activation History cell displays `DD MMM, YYYY - DD MMM, YYYY`. |

### P-AQ-RM-DEL-3 Delete a never-activated inactive ruleset

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** Inactive ruleset exists that has never been activated.

| Step                                             | ER                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| 1. Click Delete for the never-activated ruleset. |                                                                    |
| 2. Confirm deletion.                             | 1. Success notification appears. 2. Ruleset is removed from table. |

## Test Suite: Ruleset Export and Sharing

### P-AQ-RM-SHARE-1 Download a ruleset file

- **Priority:** Normal
- **Automation:** automated
- **Prerequisites:** At least one ruleset exists.

| Step                                    | ER                                             |
| --------------------------------------- | ---------------------------------------------- |
| 1. Click Download action for a ruleset. | 1. Browser downloads the correct ruleset file. |

### P-AQ-RM-SHARE-2 Copy a ruleset link and verify URL format

- **Priority:** Low
- **Automation:** automated
- **Prerequisites:** At least one ruleset exists.

| Step                                     | ER                                                                                  |
| ---------------------------------------- | ----------------------------------------------------------------------------------- |
| 1. Click Copy Link action for a ruleset. | 1. Clipboard contains URL with path `/api-linter/api/v1/rulesets/{rulesetId}/data`. |

## Test Suite: Filtering and Data Display

### P-AQ-RM-FILTER-1 Filter rulesets by API type

- **Priority:** Major
- **Automation:** automated
- **Prerequisites:** Rulesets exist for both OAS 3.0 and OAS 3.1.

| Step                                                 | ER                                                  |
| ---------------------------------------------------- | --------------------------------------------------- |
| 1. Switch API type selector from OAS 3.0 to OAS 3.1. | 1. Table updates to show only rulesets for OAS 3.1. |
