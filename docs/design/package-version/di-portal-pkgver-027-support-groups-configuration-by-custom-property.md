# DI-Portal-PKGVER-027 Support Groups Configuration by Custom Property

| Field | Value |
| :---- | :---- |
| Design Item ID | DI-Portal-PKGVER-027 (ticket APIHUB-13702) |
| Design Item Name | Support groups configuration by custom property |
| Related Design Items | [Manual groups](di-portal-pkgver-004-manage-manual-operations-group.md), [REST Path Prefix groups](di-portal-pkgver-010-manage-rest-path-prefix-group.md) |
| Related API | Get package version (GET /api/v3/packages/{packageId}/versions/{version}), update package (PATCH /api/v2/packages/{packageId}), [operation group endpoints](#addressing-operation-groups), [activity history](#activity-history), export (POST /api/v1/export), publish package version (POST /api/v2/packages/{packageId}/publish), get publish status (GET /api/v2/packages/{packageId}/publish/{publishId}/status), and get extensions (GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions). |

## **Summary**

An Auto group in a package or dashboard contains operations whose custom extensions match a rule.
APIHUB calculates membership when a user creates the group, submits its rule, or saves a group whose
operations have not been calculated yet. After publishing a revision, APIHUB applies the inherited rules
to its operations.

## **Assumptions**

Users can create an Auto group for REST API or AsyncAPI if the revision contains operations of the selected type.
A dashboard includes operations from the exact package revisions it references. APIHUB skips excluded references
and deleted revisions when checking API types, listing extension values and evaluating rules.

The extensions of all the references of a dashboard are shown together in one list, whatever the referenced
package, and the form and the rules in this design are the same for a dashboard. A dashboard has no Path Prefix
groups, because the item "API Specific Configuration" is not shown in the settings of a dashboard, so the checks
of the path prefix in this design do not apply to it.

Manual and Auto groups can coexist in packages and dashboards. Packages can also have Path Prefix groups.
Within a revision, the same name can occur once per combination of API type and group type. The same rule applies
to the [deprecated endpoints](#compatibility-with-existing-clients).

The Portal loads extensions and values for the revision when the user opens "Create Auto Group".

Changes to a group affect only the selected revision. A published revision can be visible before the
operations of its [inherited Auto groups](#auto-groups-after-publication) are calculated.

A rule contains up to 10 conditions with up to 10 values each. A string longer than 400 Unicode code points,
as the value of an extension or as an element of an array, makes the values of that extension unlistable.
The limit applies to each string separately, including multiline strings.
"Is present" is available for every extension. It is the only operator when the extension has no selectable values.

Users can export Auto groups and filter version comparisons by Auto group.

## **Domain Concepts**

| Concept | Description |
| :---- | :---- |
| Manual group | A group whose operations are selected by the user. Shown in the "Type" column as "Manual". |
| Path Prefix group | A group calculated from the path prefix configured for the package. Shown in the "Type" column as "REST Path Prefix". Users set the prefix on the "API Specific Configuration" tab of the package settings. A Path Prefix group exists for REST API only. |
| Auto group | A group whose operations match a rule over custom extensions. The Type column shows "Auto". |

The API uses `manual`, `pathPrefix`, and `auto` for the three group types. A group keeps its type when renamed.

## **Use Cases**

### **Use Case 1: Creating an Auto group in a package or dashboard**

**Precondition:** The package or dashboard version has REST API or AsyncAPI operations.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The Groups tab shows the "Type" column for both packages and dashboards. Each row shows the group name, type, description, API type and operation count. | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-580456) | GET /api/v3/packages/{packageId}/versions/{version}?includeGroups=true. Use `apiType`, `groupType`, and `groupName` to identify the row within the revision. |
| The user can choose Auto or Manual in the Create Group menu. Choosing Auto opens the form in Use Case 4. | [1.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8201-67120) | A configured REST path prefix in a package has no effect on the menu. Use Case 3 covers versions without eligible operations. |

### **Use Case 2: Configuring a path prefix when Auto groups exist**

**Precondition:** The package has an Auto group.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The user can open API Specific Configuration and set, change, or clear the REST path prefix. Existing Manual and Auto groups retain their names and membership. | See [Manage REST Path Prefix Group](di-portal-pkgver-010-manage-rest-path-prefix-group.md). | PATCH /api/v2/packages/{packageId} accepts `restGroupingPrefix` regardless of Auto groups. Recalculation affects only Path Prefix groups. |

### **Use Case 3: Seeing that an Auto group cannot be created in a version without REST API and AsyncAPI operations**

**Precondition:** The package or dashboard version has no REST API or AsyncAPI operations.
The user is on the "Groups" tab.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Clicking "Create Group" opens the menu with the items "Auto" and "Manual". | [1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7966-575578) | The client checks the operation counts for this version. |
| The item "Auto" is disabled. Hovering it opens the tooltip "You cannot create an Auto group because this version has no REST API or AsyncAPI operations". | [1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7966-575578) | Disable Auto if GET /api/v3/packages/{packageId}/versions/{version}?includeSummary=true lists no REST API or AsyncAPI operations. `POST /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/auto` returns 400 for an unsupported API type or a type with no operations in the revision. |
| The item "Manual" stays enabled. | [1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7966-575578) | Client-only: the state does not depend on the operations of the version. |

#### Tooltips in Use Case 3

| Element | Text |
| :---- | :---- |
| The disabled item "Auto" of the "Create Group" menu | "You cannot create an Auto group because this version has no REST API or AsyncAPI operations" |

### **Use Case 4: Opening the form of a new Auto group**

**Precondition:** On the "Groups" tab of a package or dashboard version, "Auto" is enabled in the "Create Group" menu.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Clicking "Auto" opens the popup "Create Auto Group" and loads extensions and values for the selected revision. | [1.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8201-67120), [01\. Popup\_loading](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8637-453271) | GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions returns one `extensions[]` list for REST API and AsyncAPI. Each entry contains `apiType`, `name`, `valuesListable` and `values[]`. The Portal calls this endpoint once when the popup opens. |
| While the lists are loading, the section "Conditions" shows a spinner instead of the condition row. "Create" is disabled. | [01\. Popup\_loading](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8637-453271) | Client-only: the spinner is shown while the request of the extensions is pending. |
| When the loading fails, the section "Conditions" shows the text "There was an error while loading extensions" and the link "Reload" under it. "Create" is disabled. | [01\. Popup\_loading\_error](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8637-453539) | Client-only: any error response or network error of the request of the extensions. |
| The link "Reload" repeats the request. The values already entered in the form are kept. | [01\. Popup\_loading\_error](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8637-453539) | Client-only: repeats the same GET; the form state stays in the client. |
| The popup holds the fields "Group Name", "API Type" and "Description". "Group Name" and "API Type" are mandatory and marked with an asterisk, "Description" is optional. | [1.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8201-67120) | Client-only: mandatory fields. Group Name goes to groupName, API Type goes to the path parameter {apiType} (rest or asyncapi), Description goes to description of the create request, see Use Case 9. |
| For REST API, users can upload an optional OpenAPI specification template under "Additional Options". |  | The Portal sends the YAML or JSON file in the multipart field `template`. For AsyncAPI, the Portal disables this option and omits the field. |
| The section "Conditions" holds the link "Add condition" and one empty condition row. A row holds the fields "Extension", "Operator", "Values" and the bin icon. | [1.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8201-67120) | Client-only: form layout. |
| The height of the popup is fixed and fits three conditions. When the rule holds more conditions, the section "Conditions" gets a scrollbar and the popup keeps its height. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378), [1.9](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-625092) | Client-only: layout. |
| The popup grows in height only to show a message under the conditions, for example about conflicting or duplicate conditions. | [1.14](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8615-29754) | Client-only: layout. |
| Until an extension is selected in the row, the fields "Operator" and "Values" and the link "Add condition" are disabled. | [1.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8201-67120) | Client-only: form state. |
| "Create" is disabled until all mandatory fields are filled in. Hovering it opens the tooltip "You cannot create the group until all required fields are filled in". | [1.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8201-67120) | Client-only: form validation. |
| "Cancel" closes the popup, and the entered values are not saved. | [1.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8201-67120) | Client-only: no request. |

#### Tooltips in Use Case 4

| Element | Text |
| :---- | :---- |
| The disabled button "Create" | "You cannot create the group until all required fields are filled in" |

### **Use Case 5: Filling in a condition**

**Precondition:** the popup "Create Auto Group" is open and the lists are loaded.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The field "Extension" opens the list of the extensions of the selected revision. The list holds a search field and is filtered by the entered substring. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Items are extensions[].name of the selected apiType from the response of GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions. The search is client-side. |
| The field "Values" lists the distinct values of the selected extension, for example "x-vendors: \[Dich, Dms, B2B-Portal\]" offers "Dich", "Dms" and "B2B-Portal" separately. The values are shown when they can be listed, see the row about an extension whose values cannot be listed below. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | The Portal shows extensions[].values when valuesListable = true. The server returns the distinct values over the operations of the version, as strings; a boolean or a number is returned as its string form; if the extension of an operation is a nonempty array of strings, numbers and booleans, in any mix, each element is a separate value. |
| Selecting an extension enables the fields "Operator" and "Values" and the link "Add condition". | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: form state. |
| The field "Operator" opens the list with the items "Any of", "All of", "Exactly" and "Is present". The list holds the same items whether or not the values of the extension can be listed. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | The API accepts anyOf, allOf, exactly and isPresent for rule.conditions[].operator. The first three compare the set of values that an operation has for the extension: a scalar is a set of one element, an array of strings, numbers and booleans is the set of its elements as strings, so `200` and `"200"` are one value, the order and repeated elements do not matter. An empty array has no values, so only isPresent matches it. |
| Selecting "Is present" clears and disables the field "Values". Selecting another operator enables "Values" again. |  | The Portal sends isPresent without values. |
| Hovering the field "Operator" with a selected operator opens the tooltip of that operator. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: tooltip. |
| The field "Values" opens the list of the values of the selected extension. The list holds a search field, several values can be selected, and a selected value carries a check mark in the list. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: the list is built from the response of GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions. |
| A selected value is shown in the field as a chip with a cross. Clicking the cross removes the value from the condition. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: rendering. |
| The field shows at least three chips. A chip whose value does not fit the width of the field is cut to an ellipsis, for example "value ...", and keeps its cross. Hovering the field "Values", anywhere except the arrow that opens the list, opens the tooltip with all the selected values, for example "Dich, Dms, value 1, value 2". The tooltip is shown only when at least one value is not fully visible in the field. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: rendering. |
| A value that is not shown in the field is removed only in the list of the field "Values", by clearing its check mark. Every chip shown in the field carries a cross, a cut chip as well. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: form state. |
| When a value shown as a chip is removed, the next value that was not shown takes its place in the field and is shown with a cross as well. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: form state. |
| A condition holds up to 10 values. When 10 values are selected, the values that are not selected are disabled in the list, and hovering them opens the tooltip "A condition can hold up to 10 values". |  | Client-only: the limit in the form. The server also returns 400 for a condition with more than 10 values. |
| The values of an extension cannot be listed when, in at least one operation of the version, its value is `null`, an object, a nested array, an array that contains an object or `null`, or a string longer than 400 characters, as the value or as an element of an array. One such operation is enough: the other operations then do not make the values selectable. An empty array contributes no values and does not prevent the listing, but when no operation of the version holds a value that can be shown, the list is empty and the values are not listed either. For such an extension the user selects the extension only. The field "Operator" takes the value "Is present" and stays disabled, the field "Values" stays empty and disabled. | [1.12](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8564-52546) | extensions[].valuesListable = false and values = [] for such an extension. The condition is sent with operator = isPresent and without values. |
| Hovering the disabled field "Operator" opens the tooltip "Matches an operation that has this extension, whatever its value." Hovering the disabled field "Values" opens the tooltip "The values of this extension cannot be listed, so only its presence can be checked." | [1.12](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8564-52546) | Client-only: tooltips. |
| Hovering the field "Values" disabled by the operator "Is present" opens the tooltip "The operator \"Is present\" checks only that the extension is there, so no values are needed." |  | Client-only: tooltip. |
| When the row holds an extension, an operator and at least one value, and the fields "Group Name" and "API Type" are filled in, "Create" becomes enabled. For a condition with "Is present" the values are not needed. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378), [1.12](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8564-52546) | Client-only: form validation. A condition with isPresent needs no values. |

#### Tooltips in Use Case 5

| Element | Text |
| :---- | :---- |
| The field "Operator" with "Any of" selected | "Matches an operation that has at least one of the selected values." |
| The field "Operator" with "All of" selected | "Matches an operation that has all of the selected values. Other values are allowed." |
| The field "Operator" with "Exactly" selected | "Matches an operation that has exactly the selected values and no others." |
| The field "Operator" with "Is present" selected | "Matches an operation that has this extension, whatever its value." |
| The field "Values" when `valuesListable` is false | "The values of this extension cannot be listed, so only its presence can be checked." |
| The field "Values" disabled by the operator "Is present" | "The operator \"Is present\" checks only that the extension is there, so no values are needed." |
| A disabled value in the list of "Values" | "A condition can hold up to 10 values" |
| The chip "value ..." | The selected values, separated by commas, for example "Dich, Dms, value 1, value 2" |

### **Use Case 6: Adding one more condition**

**Precondition:** the popup "Create Auto Group" is open and one condition is filled in.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Clicking "Add condition" adds an empty condition row at the top of the section, and the filled rows move down. | [1.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-633770) | Client-only: form state. |
| As soon as the section holds more than one condition, the radio buttons "All conditions (AND)" and "Any condition (OR)" appear in the header of the section. "All conditions (AND)" is selected by default. | [1.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-633770) | Client-only: the radio buttons. The choice is sent as rule.operator: and for "All conditions (AND)", or for "Any condition (OR)". |
| "Create" becomes disabled again, because the new row is empty. | [1.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-633770) | Client-only: form validation. |
| The new row behaves as in Use Case 5: until an extension is selected, "Operator", "Values" and "Add condition" are disabled. | [1.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-633770) | Client-only: form state. |
| The bin icon of a row deletes that row. | [1.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-633770) | Client-only: form state. |
| A rule holds up to 10 conditions. When the section holds 10 conditions, the link "Add condition" is disabled, and hovering it opens the tooltip "A rule can hold up to 10 conditions". |  | Client-only: the limit in the form. The server also returns 400 for a rule with more than 10 conditions. |
| A rule can hold conditions with different operators, for example "Any of", "All of" and "Exactly" in one rule. | [1.9](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-625092) | Each condition has its own `operator`. |
| The same extension can be used in several conditions of one rule, with its own operator and its own values in each of them. | [1.13](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8610-27349) | Multiple conditions can reference the same extension. Conflicts and duplicates are checked as in Use Case 9. |

### **Use Case 7: Working with an Auto group in the table**

**Precondition:** The user is on the "Groups" tab of a package or dashboard version with an Auto group.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The group is shown in the table with "Auto" in the "Type" column, the selected API type in the "API Type" column and the number of the operations that match its rule in the "Number of Operations" column. | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-580456) | GET /api/v3/packages/{packageId}/versions/{version}?includeGroups=true returns `groupType` for every item in `operationGroups[]` and `rule` for every Auto group. |
| Hovering a row shows the actions of the group, from left to right: add operations, edit, publish as package version, export operations, delete. | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-580456) | Client-only: rendering. |
| The action of adding operations is disabled for an Auto group. Hovering it opens the tooltip "Operations cannot be changed manually in the Auto group. Edit its rule to change them." For a Manual group the same action stays enabled. | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-580456) | `PATCH /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/auto/{groupName}` rejects `operations` with 400. |
| In both packages and dashboards, the other actions are enabled and carry the tooltips "Edit group", "Publish as Package version", "Export operations from the group" and "Delete group". | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-580456) | See Use Cases 8 and 13 for delete and edit. `POST /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/auto/{groupName}/publish` starts publication. `GET /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/auto/{groupName}/publish/{publishId}/status` returns its status. Export the selected group by API type, group type, and name. |
| When the operations of an Auto group are not calculated, the error icon is shown to the right of the name of the group, and the column "Number of Operations" is empty. Hovering the icon opens the tooltip "The calculation of the operations of this group failed. Edit the group and click \"Update\" to try again." | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | The group carries `calculated: false`. Only an Auto group can be in this state. |
| In that state the name of the group is plain text, the group does not open, and the actions of publishing as a package version and of exporting are disabled. Hovering a disabled action opens the tooltip "Available after the operations are calculated." | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: the state of the row. |
| In that state the actions of editing and of deleting stay enabled. The user starts the calculation again by editing the group and clicking "Update", with or without a change of the rule, see Use Case 13. | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | `PATCH` of the group runs the calculation of the members, see the section about Auto groups after publication. |
| The table carries no separate action of recalculation, and the state does not clear by itself, because nothing recalculates the group on the server. |  | Client-only. |

#### Tooltips in Use Case 7

| Element | Text |
| :---- | :---- |
| The disabled action of adding operations | "Operations cannot be changed manually in the Auto group. Edit its rule to change them." |
| The action of editing | "Edit group" |
| The action of publishing | "Publish as Package version" |
| The action of exporting | "Export operations from the group" |
| The action of deleting | "Delete group" |
| The error icon next to the name of an Auto group whose operations are not calculated | "The calculation of the operations of this group failed. Edit the group and click \"Update\" to try again." |
| The disabled action of publishing or exporting while the operations are not calculated | "Available after the operations are calculated." |

### **Use Case 8: Deleting an Auto group**

**Precondition:** The user is on the "Groups" tab of a package or dashboard version with an Auto group.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Clicking the action of deleting opens the confirmation popup. | [1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8598-445893) | Client-only: no request. |
| The popup holds the title "Delete group?", the text "The group "{name}" will be deleted from this revision." and the buttons "Delete" and "Cancel". | [1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8598-445893) | Client-only: texts. |
| "Delete" deletes the group from the current revision, and the row disappears from the table. | [1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8598-445893) | `DELETE /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/auto/{groupName}` returns 204. Other groups with the same name remain unchanged. |
| "Cancel" and the cross close the popup and change nothing. | [1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8598-445893) | Client-only: no request. |

#### Confirmation in Use Case 8

Delete group?

The group "{name}" will be deleted from this revision.

                                   \[ Delete \]   \[ Cancel \]

### **Use Case 9: Seeing an error in the conditions**

**Precondition:** the popup "Create Auto Group" is open, the mandatory fields are filled in, and the user clicks "Create".

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The conditions are checked after the user clicks "Create". | [1.14](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8615-29754), [1.15](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8616-28752), [1.18](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8642-453685) | `POST /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/auto` requires `groupName` and a JSON-encoded `rule` in the multipart form. `description` is optional, as is `template` for REST API. The server validates the rule, calculates membership for the current revision, and returns 201. The following rows describe validation errors. |
| Two conditions on the same extension conflict when the radio button "All conditions (AND)" is selected and one of them uses "Exactly" while the other one uses "Any of" with no value in common with it, or "All of" with a value that "Exactly" does not list. | [1.14](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8615-29754) | HTTP 400 with the affected names in `params.extensions`. The check applies only when rule.operator = and. Conditions conflict when no set of values satisfies both. `isPresent` is compatible with every value operator. |
| Two conditions on the same extension conflict when the radio button "All conditions (AND)" is selected and both of them use "Exactly" with different values. | [1.15](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8616-28752) | HTTP 400 with the affected names in `params.extensions`. |
| With the radio button "Any condition (OR)" selected the conditions never conflict. |  | The server skips the conflict check when rule.operator = or. The check of duplicates stays. |
| The conflicting rows are highlighted by a red border of each field in their conditions, and the section shows the message with the title "Conflicting conditions" and the text "Conditions on "{extension}" cannot be true at the same time. Remove or change one of them." | [1.14](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8615-29754), [1.15](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8616-28752) | Client-only: the rows are found by params.extensions[] of the 400 response. |
| Two conditions are duplicates when they hold the same extension, the same operator and the same values. | [1.18](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8642-453685) | HTTP 400 with the affected names in `params.extensions`. Value order does not matter. Two `isPresent` conditions on the same extension are duplicates. |
| The duplicate rows are highlighted by a red border of each field in their conditions, and the section shows the message with the title "Duplicate condition" and the text "The same condition on "{extension}" is added twice. Remove or change one of them." | [1.18](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8642-453685) | Client-only: the rows are found by params.extensions[]. |
| When the error covers more than one extension, the names of the extensions are listed in the message, separated by commas. |  | params.extensions[] holds all the names; the client joins them with commas. |
| "Create" is disabled until the conditions are changed. | [1.14](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8615-29754), [1.15](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8616-28752), [1.18](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8642-453685) | Client-only: form state after the error. |

### **Use Case 10: Seeing an error of creating the group**

**Precondition:** the user clicked "Create" in the popup "Create Auto Group" and the request failed.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The group is not created, and the standard notification of the portal is shown at the bottom of the page with the title "Error" and the text "Something went wrong". | [1.11](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8484-198671) | The client displays the standard notification for all other errors from the create request in Use Case 9. |
| The popup is closed, and the entered values are not kept. | [1.11](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8484-198671) | Client-only: form state. |
| The cross of the notification closes it. | [1.11](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8484-198671) | Client-only: notification. |

### **Use Case 11: Seeing that the version has no extensions for the selected API type**

**Precondition:** the popup "Create Auto Group" is open, the lists are loaded, and the user selects an API type whose specifications of this version hold no extensions.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The section "Conditions" shows the title "No extensions found" and the text "No "x-" extensions are written in the {API Type} specifications of this version, so an Auto group cannot be built here" instead of the condition row. | [1.16](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8620-29455) | Client-only: extensions[] of the response of GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions holds no item for the selected apiType. |
| The name of the API type in the text follows the one selected in the field "API Type", "REST API" or "AsyncAPI". | [1.16](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8620-29455) | Client-only: texts. |
| "Create" is disabled. | [1.16](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8620-29455) | Client-only: form state. |
| Selecting another API type shows the extensions of that type, and the section returns to the usual view. | [1.16](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8620-29455) | Client-only: the same response is filtered by the new apiType, no new request. |

### **Use Case 12: Seeing that the name of the group is already taken**

**Precondition:** The user clicks "Create". The revision already has an Auto group with the same name
for the selected API type.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The group is not created. The field "Group Name" is highlighted and carries the error icon. | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | `POST /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/auto` returns HTTP 400 with `params.groupName`. The same error applies to a rename. |
| Hovering the icon opens the tooltip "An Auto group with this name already exists for {API Type} operations". | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | Client-only: tooltip. |
| A Manual group, a REST Path Prefix group, and an Auto group can all be named "billing" for REST API in the same revision. | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | The new endpoints check the name within the selected revision, API type, and group type. |
| The same name can be used for another API type, for example one group named "test-2" for REST API and another one named "test-2" for AsyncAPI. | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | The lookup of the name includes apiType, so the same name is allowed for another API type. |
| The form of a Manual group carries the same message with its own group type, "A Manual group with this name already exists for {API Type} operations". The old text without the group type is wrong now, because a Manual group and an Auto group can share a name. The text lives in [Manual groups](di-portal-pkgver-004-manage-manual-operations-group.md) and is changed there. | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | Client-only: the text of the error. |
| "Create" is disabled until the name is changed. | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | Client-only: form state after the error. |

#### Tooltips in Use Case 12

| Element | Text |
| :---- | :---- |
| The error icon of the field "Group Name" | "An Auto group with this name already exists for {API Type} operations" |

### **Use Case 13: Editing an Auto group**

**Precondition:** The user clicks "Edit group" for an Auto group in a package or dashboard version.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The popup "Edit {group name}" opens. It holds the same fields and the same section "Conditions" as the popup of creating a group, filled with the current values of the group. | [2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-627410) | The Portal reads `description` and `rule` from the selected `operationGroups[]` item in GET /api/v3/packages/{packageId}/versions/{version}?includeGroups=true. It matches `apiType`, `groupType`, and `groupName`. |
| For a saved "Is present" condition, "Values" is empty and disabled. Users can change "Operator" if the extension has selectable values. |  | Opening the form preserves the saved rule even if the selectable values have changed. |
| Users can edit the group name, description and conditions. "API Type" is disabled. | [2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-627410) | The API type is fixed by the `apiType` path parameter. |
| For REST API, users can upload, download, replace or remove the OpenAPI specification template. |  | The Portal shows `exportTemplateFileName` when a template exists. It downloads the file with `GET /api/v2/packages/{packageId}/versions/{version}/rest/groups/auto/{groupName}/template`. |
| The buttons of the popup are "Update" and "Cancel". "Update" is disabled until something is changed. For a group whose operations are not calculated, "Update" is enabled as soon as the popup opens, because clicking it is the way to start the calculation again. | [2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-627410) | Client-only: form state. The Portal enables the button for a group that carries `calculated: false`. |
| After the first change the section shows the message with the title "Apply changes" and the text "Changes will be applied to this revision only", and "Update" becomes enabled. The message is not shown when the popup is opened. | [2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-627410), [2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-630458) | Client-only: form state. |
| Conditions are added, filled in and deleted as in Use Case 5 and Use Case 6\. The radio buttons "All conditions (AND)" and "Any condition (OR)" appear as soon as the section holds more than one condition. | [2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-630458) | Client-only: the form. The extensions are loaded as in Use Case 4. |
| The checks of Use Case 9 and Use Case 12 work here as well, after the user clicks "Update". | [2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-630458) | `PATCH /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/auto/{groupName}` accepts changes to `groupName`, `description`, `rule` and, for REST API, `template` as multipart form fields. The server recalculates membership for this revision if the request includes `rule` or if `calculated` is false. When `calculated` is true and the request omits `rule`, changes to the name, description, or template leave membership unchanged. A successful update returns 204. |
| The group that is being edited is left out of the check of the name, so the name can be kept as it is. |  | The server checks name availability only on rename. |
| For a group whose operations are not calculated, clicking "Update" saves the group and starts the calculation of its operations again, with or without a change of the rule. On success the popup closes and the row shows the number of the operations. | [2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-630458) | `PATCH /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/auto/{groupName}` runs the calculation of the members. Without changes the Portal sends a multipart form with no fields. The server returns 204, and for a group whose operations are calculated it changes nothing. |
| If the request of such a recalculation fails with HTTP 500 or does not reach the server, the popup stays open, the group keeps the error icon, and the Portal shows the toast with the title "Error" and the text "Failed to start the recalculation. Try again later." | [2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-630458) | Client-only: the toast of the failed request. |
| When the user saves an ordinary change and the request fails with HTTP 500 or does not reach the server, the popup closes and the Portal shows the standard notification with the title "Error" and the text "Something went wrong", as in Use Case 10. |  | Client-only: notification. |
| When the group no longer exists, the popup closes, the table is refreshed, and the Portal shows the notification with the title "Error" and the text "Something went wrong". |  | HTTP 404. The group was deleted in another session or the revision changed. |
| When the user has no rights to change the group, the popup closes and the Portal shows the notification with the title "Error" and the text "Something went wrong". |  | HTTP 403. |
| "Cancel" closes the popup, and the changes are not saved. | [2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-627410), [2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-630458) | Client-only: no request. |

## **Tooltips**

| Element | Text |
| :---- | :---- |
| The disabled item "Auto" of the "Create Group" menu, when the version has no REST API and no AsyncAPI operations | "You cannot create an Auto group because this version has no REST API or AsyncAPI operations" |
| The disabled button "Create" | "You cannot create the group until all required fields are filled in" |
| The field "Operator" with "Any of" selected | "Matches an operation that has at least one of the selected values." |
| The field "Operator" with "All of" selected | "Matches an operation that has all of the selected values. Other values are allowed." |
| The field "Operator" with "Exactly" selected | "Matches an operation that has exactly the selected values and no others." |
| The field "Operator" with "Is present" selected | "Matches an operation that has this extension, whatever its value." |
| The field "Values" when `valuesListable` is false | "The values of this extension cannot be listed, so only its presence can be checked." |
| The field "Values" disabled by the operator "Is present" | "The operator \"Is present\" checks only that the extension is there, so no values are needed." |
| A disabled value in the list of "Values", when 10 values are selected | "A condition can hold up to 10 values" |
| The disabled link "Add condition", when the rule holds 10 conditions | "A rule can hold up to 10 conditions" |
| The chip "value ..." | The selected values, separated by commas, for example "Dich, Dms, value 1, value 2" |
| The error icon of the field "Group Name" | "An Auto group with this name already exists for {API Type} operations" |
| The disabled action of adding operations to an Auto group | "Operations cannot be changed manually in the Auto group. Edit its rule to change them." |
| The action of editing | "Edit group" |
| The action of publishing | "Publish as Package version" |
| The action of exporting | "Export operations from the group" |
| The action of deleting | "Delete group" |
| The error icon next to the name of an Auto group whose operations are not calculated | "The calculation of the operations of this group failed. Edit the group and click \"Update\" to try again." |
| The disabled action of publishing or exporting while the operations are not calculated | "Available after the operations are calculated." |

## **Backend**

### **Database**

The primary key of `operation_group` is `(package_id, version, revision, api_type, group_type, group_name)`.
All six fields contribute to `group_id`. Each Auto group and its rule belong to the same package or dashboard revision.
An inherited Auto group gets a new `group_id` for the target revision. If the source group has a REST export
template, the new group keeps its `template_filename` and references the same template by `template_checksum`.

For a dashboard group, `grouped_operation.group_id` identifies the group in the dashboard revision.
Each member retains the source operation's `package_id`, `version`, `revision` and `operation_id`.

`operation_group.calculated` shows whether the operations of an Auto group are calculated. Publication and an
operations migration write `false` together with the rule, and the calculation writes `true` together with the
rows of `grouped_operation`. Only Auto groups use the column. It defaults to `true`, so Manual and Path Prefix
groups, and every group that exists before the upgrade, have `true`. The version response returns the field as
`calculated` for Auto groups only.

During the database upgrade, rows with `autogenerated = true` map to `pathPrefix` and all other rows map to
`manual`. The upgrade and package moves preserve group membership, templates, and references. An operations
migration recalculates the Auto groups of the revisions it rebuilds, see
[Auto groups after publication](#auto-groups-after-publication).

### **API Contract Changes**

#### Addressing operation groups

The following endpoints require `groupType` in the path.
The group type has no default. For an existing group, the server matches both `groupType` and `groupName`
within the selected revision and API type. The path parameter `packageId` identifies the package or dashboard.
If only a group of a different type has that name, the server returns `404 Not Found`.

Publication status is an exception. After checking read access to the package or dashboard, the server
looks up the publication by `publishId` alone. It does not look up the group or match its type and name.

| Operation | Deprecated version | Endpoint |
| :---- | :---- | :---- |
| Create | v3 | `POST /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/{groupType}` |
| List operations | v2 | `GET /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/{groupType}/{groupName}/operations` |
| Delete | v2 | `DELETE /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/{groupType}/{groupName}` |
| Update | v3 | `PATCH /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/{groupType}/{groupName}` |
| Get export template | v1 | `GET /api/v2/packages/{packageId}/versions/{version}/{apiType}/groups/{groupType}/{groupName}/template` |
| Get documents | v3 | `GET /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/{groupType}/{groupName}/documents` |
| Publish | v3 | `POST /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/{groupType}/{groupName}/publish` |
| Get publication status | v3 | `GET /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/{groupType}/{groupName}/publish/{publishId}/status` |

Clients create Manual and Auto groups directly. The package's REST path prefix controls Path Prefix groups.
POST v4 returns HTTP 404 if the requested package or dashboard version does not exist.
On create and rename, reject a duplicate name within the same revision, API type, and group type
with HTTP 400 and `params.groupName`. A group of another type can have the same name.

#### Compatibility with existing clients

The deprecated endpoints remain available. The v3 POST creates Manual groups only. For v3 POST and v3 PATCH
renames, the name must be unique within the revision, API type, and group type. A duplicate name returns
HTTP 400 with `params.groupName`, and a group of another type can have the same name. PATCH checks the target
name only when it changes. After a name is shared by several types, requests that identify a group by name alone
return HTTP 409.

Because a name is now unique within the pair of API type and group type, the message of the form of a Manual
group names the group type as well: "A Manual group with this name already exists for {API Type} operations".
The message without the group type is wrong now, since a Manual group and an Auto group can share a name.

For requests that identify a group by name alone, the server checks all group types in the revision and API type
before applying restrictions on the requested action.

| Matches | Result |
| :---- | :---- |
| None | HTTP 404. |
| One Manual group | Allow the requested action subject to the caller's permissions. |
| One Path Prefix group | Allow changes to the description and template. Direct deletion returns HTTP 400. |
| One Auto group | Allow reads, export, and publication as a package version. All v3 PATCH and v2 DELETE requests return HTTP 400 and leave the group and rule unchanged. |
| More than one | HTTP 409. No group changes. Use the replacement endpoint and specify `groupType`. |

The v3 publication status endpoint uses the same lookup by `publishId` as v4.

The following deprecated REST export endpoints also resolve groups by name across all group types.

- `POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/build/groups/{groupName}/buildType/{buildType}`
- `GET /api/v3/packages/{packageId}/versions/{version}/{apiType}/export/groups/{groupName}/buildType/{buildType}`

Both endpoints proceed for a single match, return HTTP 404 for no match and HTTP 409 for multiple matches.
To export a group with an ambiguous name, use [`POST /api/v1/export`](#exporting-an-operation-group)
with `groupName` and `groupType` in the request body.

#### The operations of an Auto group

`operationGroups[]` of the version response carries `calculated` for an Auto group. `false` means that the
operations of the group are not calculated, so the Portal shows the error icon and leaves the column
"Number of Operations" empty instead of reading `operationsCount` as an empty group. `true` means that they are
calculated, also when no operation matches the rule and `operationsCount` is 0. `operationsCount` is returned in
both states. Manual and Path Prefix groups carry no `calculated`.

An Auto group with `calculated: false` cannot be published as a package version and cannot be exported.
The Portal disables both actions in the table.

Until the operations of an Auto group are calculated, the following requests return HTTP 409 with
the group name in `params.groupName`:

- the six endpoints in [Filtering operations by group](#filtering-operations-by-group), whether the request names
  the group with `groupType=auto` or with `group` alone;
- `GET /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/auto/{groupName}/operations`;
- `GET /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/auto/{groupName}/documents`;
- `POST /api/v4/packages/{packageId}/versions/{version}/{apiType}/groups/auto/{groupName}/publish`;
- `POST /api/v1/export` for the group, with or without `groupType`.

The server checks access and resolves the version and the group before checking `calculated`. An ambiguous
name returns HTTP 409. The deprecated endpoints that name a group without its type return the
members the group holds, which are none until the calculation finishes.

#### Group types in the version response

`GET /api/v3/packages/{packageId}/versions/{version}?includeGroups=true` returns the required fields
`groupType` and `isPrefixGroup` in each `operationGroups[]` item. Existing clients can keep reading
`isPrefixGroup`, which is deprecated. The Portal uses `groupType` for the Type column and available actions.
Within a revision, the combination of `apiType`, `groupType`, and `groupName` identifies a row.

| `groupType` | `isPrefixGroup` | `rule` | `calculated` |
| :---- | :---- | :---- | :---- |
| `manual` | `false` | Omitted | Omitted |
| `pathPrefix` | `true` | Omitted | Omitted |
| `auto` | `false` | Required, including when no operations match | `true` when the operations are calculated, including when none match; `false` otherwise |

#### Filtering operations by group

The following endpoints accept an optional `groupType` query parameter alongside `group`.

| JSON list | Excel export |
| :---- | :---- |
| `GET /api/v2/packages/{packageId}/versions/{version}/{apiType}/operations` | `GET /api/v2/packages/{packageId}/versions/{version}/{apiType}/export/operations` |
| `GET /api/v2/packages/{packageId}/versions/{version}/{apiType}/deprecated` | `GET /api/v2/packages/{packageId}/versions/{version}/{apiType}/export/operations/deprecated` |
| `GET /api/v4/packages/{packageId}/versions/{version}/{apiType}/changes` | `GET /api/v3/packages/{packageId}/versions/{version}/{apiType}/export/changes` |

An Auto group whose operations are not calculated, that is `calculated: false`, is not offered in
the filters by group and in the comparison of versions, and the endpoints above return HTTP 409 for it,
because its members are not calculated yet and the user would get an empty result with no explanation.

Resolve the group within the selected revision and API type. For changes, check that the comparison
exists first, then use the groups of the current revision. Groups from the previous version do not affect the filter.

| Query parameters | Result |
| :---- | :---- |
| `group` and `groupType` | Select the group with that name and type. Allowed types are `manual`, `pathPrefix`, and `auto`. |
| `group` alone | Use the only matching group. If multiple types share the name, return HTTP 409 before applying other operation filters or pagination. |
| `groupType` without `group` | Return HTTP 400. |
| `emptyGroup=true` alone | Select operations that belong to no group of any type. |
| `emptyGroup=true` with `group` or `groupType` | Return HTTP 400. |

If no group matches the filter, JSON lists return HTTP 200 with an empty `operations` array.
Excel exports return HTTP 404 for an empty report.

For example, suppose a Manual group and an Auto group are both named `payments`.

| Request | Result |
| :---- | :---- |
| `GET /api/v2/packages/billing/versions/1.0/rest/operations?group=payments` | HTTP 409 because the name is ambiguous. |
| `GET /api/v2/packages/billing/versions/1.0/rest/operations?group=payments&groupType=auto` | Only operations in the Auto group. |

The Portal distinguishes groups with the same name by type in the filter and sends both values on selection.
The same selection applies to the list and its Excel export.

#### Exporting an operation group

`POST /api/v1/export` accepts an optional `groupType` alongside `groupName` in the JSON body for REST,
GraphQL, and AsyncAPI group exports. The Portal sends both fields for the selected group.

After checking read access, the server resolves the group in the requested revision and the API type
identified by `exportedEntity`. It starts an export only for a single matching group.

| Request | Result |
| :---- | :---- |
| The name and type match a group, or the name alone identifies one group, and the group is not an Auto group whose operations are not calculated. | HTTP 202 with `exportId`. |
| The supplied type is outside the `groupType` enum. | HTTP 400. |
| The resolved group is an Auto group whose operations are not calculated, with or without `groupType` in the request. | HTTP 409 with the group name in `params.groupName`. No export starts. |
| No group matches the name and optional type. | HTTP 404. |
| The name matches multiple types and the caller omitted `groupType`. | HTTP 409. |

The [builder task](../../../backend/portal-backend/docs/api/APIHUB_API_internal.yaml) for exporting a group
or publishing it as a package version requires `groupType`. APIHUB supplies the resolved type even when
the caller provided only the group name.

#### REST export templates

Manual, Path Prefix and Auto groups support an OpenAPI template for `mergedSpecification` exports.
Each REST group has its own template, even when groups of different types share a name.
On PATCH v4, a file in `template` adds or replaces the template, an empty form field removes it, and
omitting the field keeps it unchanged. Changing only the template leaves group membership unchanged, except for an
Auto group whose operations are not calculated: any successful PATCH v4 of such a group calculates them.

#### Auto group rules

The [OpenAPI document](../../../backend/portal-backend/docs/api/APIHUB_API.yaml) describes the rule schemas.

- POST v4 requires `rule` for `auto`. The selected API type must be `rest` or `asyncapi` and have
  operations in the revision.
- PATCH v4 accepts changes to the name, description, rule and REST export template of an Auto group.
  Only Auto groups accept a rule.
- PATCH v4 accepts `operations` only for Manual groups, with a limit of 5,000 operations.
  For Path Prefix and Auto groups, sending `operations` returns HTTP 400 regardless of other fields.
  The limit does not apply to calculated membership.
- POST v4 and PATCH v4 return HTTP 400 if any condition names an extension without the `x-` prefix.
- POST v4 and PATCH v4 return HTTP 400 if a new or changed rule uses `anyOf`, `allOf` or `exactly` for an
  extension with `valuesListable: false`.
- Both endpoints return HTTP 400 for duplicate or conflicting conditions.
  The message uses `$extensions` as a placeholder for the affected extension names in `params.extensions`.
  If a rule has both errors, the server reports only the duplicates and lists only their extensions.
- Users can delete Manual and Auto groups. Deleting a Path Prefix group directly returns HTTP 400.

#### Extension values

The extension list and rule evaluation use only keys in `operation.custom_tags` that start with lowercase `x-`.
This applies equally to keys from the specification and from `externalMetadata`.

`GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions` returns one entry per API type
and extension name in the revision. The values of an extension are listed only if every operation of that
type that has the extension holds a value that can be listed. If at least one operation holds a value that
cannot, the entry has `valuesListable: false` and `values: []`, even when the other operations hold values
that could be listed, so the user does not build a rule on a list that silently misses operations. The entry
also has `valuesListable: false` and `values: []` when no operation adds a value, for example when every
operation holds an empty array.

APIHUB evaluates each operation separately. A missing key matches no operator. A key with any value,
including `null` and an empty array, matches `isPresent`.

| Value of the extension in an operation | Effect on the list of values and on `anyOf`, `allOf` and `exactly` |
| :---- | :---- |
| String, number or boolean | One value. For example, `true` becomes `"true"`. |
| Nonempty array of strings, numbers and booleans, in any mix | One value per element. For example, `[200, "404"]` becomes `"200"` and `"404"`. |
| Empty array | No values. The other operations still make the values listable. Only `isPresent` matches the operation. |
| `null`, an object, a nested array, or an array that contains an object or `null` | The values of the extension cannot be listed. Only `isPresent` matches the operation. |
| A string longer than 400 Unicode code points, as the value or as an element of an array | The values of the extension cannot be listed. Rule comparisons still use the full string. |

A number keeps its notation, and a number and a string that look the same give one value: `200` and `"200"`
both become `"200"`, and a condition with that value matches both operations. The 400 Unicode code point limit
applies to each string separately, including multiline strings. Comparisons use the set of the values of the
operation, so order and duplicates do not matter.

For example, if 99 REST operations have `x-owner: billing` and one has `x-owner: {team: billing}`, the REST entry
for `x-owner` contains `values: []` and `valuesListable: false`, because one operation holds an object.
POST v4 and PATCH v4 accept only `isPresent` for `x-owner` in a new or changed rule, and it matches all 100
operations. An inherited rule with `anyOf: ["billing"]` is evaluated as it is and matches 99 operations. If that
one operation held `x-owner: ["billing", 7]` instead, the entry would contain `values: ["7", "billing"]` and
`valuesListable: true`, and `anyOf` with `["billing"]` would match all 100. If it held `x-owner: []`, the entry
would contain `values: ["billing"]`, and `anyOf` with `["billing"]` would match the 99 operations.

#### Auto groups after publication

`POST /api/v2/packages/{packageId}/publish` starts publication. The publication transaction saves the
revision, copies every inherited Auto group with its `rule` and writes `calculated = false`. It does not
evaluate the rule, so the transaction is not stretched by the calculation.
`GET /api/v2/packages/{packageId}/publish/{publishId}/status` can therefore report `complete` while the
operations of the inherited groups are still being calculated.

| Published revision | Source of Auto groups |
| :---- | :---- |
| First revision with `previousVersion` | Latest revision of `previousVersion` in `previousVersionPackageId`, or in the current package if that field is omitted. |
| First revision without `previousVersion` | None. |
| Subsequent revision | Immediately preceding revision of the same version, even if it has no Auto groups. |

Each inherited Auto group retains the source group's `groupName`, `groupType`, `apiType`, `description`,
`rule` and REST export template, if present.

After the publication transaction commits, APIHUB evaluates the rule of every Auto group of the new revision
whose operations are not calculated, one group after another. For a dashboard it evaluates the rule against the
references of the new dashboard revision. Each group is calculated in its own transaction, which writes the
matching operations and `calculated = true` together, so a failure of one group does not undo the others. A rule
that matches no operations leaves an empty group with `calculated = true`, which the Portal shows as 0 operations.

`calculated = false` means that no completed calculation is available: the calculation is still running, or it
did not finish. APIHUB stores no separate failure state and does not retry the calculation. The group keeps its
rule, and the next revision inherits it as usual.

The user sees the error icon next to the name of the group
and starts the calculation again from the form, by clicking "Update" with or without a change of the rule.
A `PATCH` of the group with a multipart form that holds no fields calculates a group with `calculated = false`,
changes nothing for any other group and generates no activity event. The calculation replaces the members of the
group in one transaction and locks the row of the group, so a repeated or concurrent run neither duplicates
operations nor repeats the work.

An operations migration, full or limited to selected packages and versions, rebuilds each selected revision and
does not inherit Auto groups. In the rebuild transaction it keeps the Auto groups that the rebuilt revision owns,
with their rules and templates, removes their members and writes `calculated = false`. APIHUB then calculates them
as after a publication, also when the rule matches no operations of the rebuilt revision. Groups of revisions that
are not rebuilt keep their members, including an Auto group of a dashboard that references a rebuilt package
version: the rebuild restores those members to the rebuilt operations, mapping changed operation IDs, as it does
for Manual groups. The migration handles Manual and Path Prefix groups as before.

A change of the members of a group and a rebuild of the revision of the group, or of a package version that the
revision references, run one after the other. If the change comes first, the rebuild restores the members the
change wrote, mapping changed operation IDs. If the rebuild comes first, the change applies to the rebuilt
operations. Changes of groups of other revisions do not wait for the rebuild.

#### Activity history

`GET /api/v4/activity` and `GET /api/v4/packages/{packageId}/activity` include Auto group events in the
`types=operations_group` filter alongside the existing Manual and Path Prefix events.

| User action | Event | Event details |
| :---- | :---- | :---- |
| Create an Auto group | `create_auto_group` | `version`, `apiType` and `groupName` |
| Edit an Auto group | `update_operations_group_parameters` | The same fields plus `groupType: auto`, `isPrefixGroup: false` and `groupParameters` |
| Delete an Auto group | `delete_auto_group` | `version`, `apiType` and `groupName` |

The `version` field includes the revision. For Auto groups, `groupParameters` lists the fields the user changed
(`name`, `description`, `template` or `rule`). If the user changes only the rule, the list contains only `rule`,
even when membership changes. A save that changes no field, which the user makes to start the calculation
again, generates no event. Automatic inheritance during publication generates no group activity events.

New group update events include `groupType` and retain `isPrefixGroup`, which is true only for `pathPrefix`.
The Portal uses `groupType` to display the group type. For older updates without it, the Portal shows
Path Prefix when `isPrefixGroup` is true and Manual otherwise.

### **Component**

The components are those of portal-backend that handle operation groups.

- `OperationGroupService` resolves the group using the rules for the endpoint version and validates the requested
  changes, including the rule against the extensions of the revision. `OperationRepository` calculates membership
  in the transaction that creates an Auto group. On update, it recalculates membership in the update transaction
  if the request includes `rule` or the group has `calculated: false`.
- `OperationRepository` uses the same operation set as `GetOperations` with `skipRefs=false` for API type
  checks, extension discovery and rule evaluation. It includes the selected revision and the revisions in
  `published_version_reference` with `excluded = false` and `published_version.deleted_at IS NULL`.
- `PackageService.RecalculateOperationGroups` updates only Path Prefix groups when the prefix changes.
- `PublishedRepositoryPG.propagatePreviousOperationGroups` copies Manual groups during publication, and the
  Auto groups with their rules and `calculated = false`, without their members.
  Path Prefix recalculation affects only groups with `group_type = 'pathPrefix'`.
- `PublishedService` starts the calculation of the members of the Auto groups with `calculated = false` after the
  publication transaction commits. Migration builds skip inheritance and calculate the Auto groups of the rebuilt
  revision again.
- `VersionService.getVersionOperationGroups` returns the type of every group and the rule of each Auto group.
- `OperationService` and `VersionService` resolve group filters consistently for JSON lists and Excel exports.
  Repository queries use the resolved group ID to avoid combining groups or duplicating operations.
- The Portal distinguishes duplicate and conflicting conditions when it selects the error banner in Use Case 9.
- Dashboards: the endpoint of the extensions and the calculation of an Auto group take the operations of the
  referenced package versions that are not excluded and not deleted, as the list of operations and the summary
  of the operation types of a dashboard version already do. The extensions are stored with each operation
  (custom_tags), and the links of a group to operations of the references are stored in grouped_operation, as
  for a manual group of a dashboard.
- `OperationController`, `OperationService` and `OperationRepository` serve the endpoint of the extensions of a
  version. The repository reads `custom_tags` of the operations, and the service collects the selectable values.
- Route registration (main.go): the new route of the extensions.

## **Mockups**

[Mockups in Figma](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7939-569416)
