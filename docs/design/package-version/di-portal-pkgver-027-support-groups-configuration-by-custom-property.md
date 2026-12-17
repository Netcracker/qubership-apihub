# DI-Portal-PKGVER-027 Support Groups Configuration by Custom Property

| Field | Value |
| :---- | :---- |
| Design Item ID | DI-Portal-PKGVER-027 (ticket APIHUB-13702) |
| Design Item Name | Support groups configuration by custom property |
| Related Design Items |  |
| Related API | Get package version (GET /api/v3/packages/{packageId}/versions/{version}); Get package (GET /api/v2/packages/{packageId}); Update package (PATCH /api/v2/packages/{packageId}); Create operation group (POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups); Update operation group (PATCH /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName}); Delete operation group (DELETE /api/v2/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName}); Publish operation group (POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName}/publish); Get status of the operation group publication (GET /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName}/publish/{publishId}/status); Export (POST /api/v1/export); Publish package version (POST /api/v2/packages/{packageId}/publish); Get publish process status (GET /api/v2/packages/{packageId}/publish/{publishId}/status); Draft: Get extensions of the version (GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions) |
| Revision History |  |

## **Summary**

This design adds the third kind of group to APIHUB, an Auto group. Its operations are calculated from a rule over the custom extensions written in the specifications of the version, so the content of the group follows the content of the version without manual work.

The design covers creating, editing and deleting an Auto group, the rule and its checks, and the states of the form.

## **Assumptions**

An Auto group is supported for REST API and AsyncAPI operations only.

An Auto group is supported for packages and for dashboards. The operations of a dashboard version are those of
the package versions that it references, except the excluded references, and the rule of an Auto group of a
dashboard selects among them. The extensions of all the references are shown together in one list, whatever
the referenced package. The form and the rules in this design are the same for a dashboard. A dashboard has no Path Prefix groups, because the item "API Specific Configuration" is not shown in the settings of a dashboard, so the checks of the path prefix in this design do not apply to it.

A package holds either Path Prefix groups or Auto groups, never both. Manual groups can be created in any case.

An Auto group cannot be created in a package that has a Path Prefix group. The path prefix is a setting of the whole package, so this holds for every version of the package.

An Auto group can be created in a version only when that version holds REST API or AsyncAPI operations. The operations belong to the version, so this is checked for each version separately.

The extensions of the package and their values are loaded once, when the user opens the form "Create Auto Group".

The life of a group over versions and revisions follows these rules.

1. A new version is created. The groups of the newest revision of the previous version, if a previous version is specified, are copied to the new version and calculated again for the current revision.  
2. A new revision is created. The groups of the previous revision of the same version are copied to the new revision and calculated again for the current revision.  
3. A group is created. The group is created and calculated for the current revision.  
4. A group is renamed or its description is changed. The group is changed for the current revision.  
5. The rule of a group is changed. The group is changed and calculated again for the current revision.

The calculation of the groups on a publication is synchronous, so a version becomes published only after its groups are calculated.

A rule holds up to 10 conditions, and a condition holds up to 10 values. A value longer than 400 characters is not listed, and an extension whose values are longer than that behaves as an extension whose values cannot be listed, so only "Is present" is available for it.

The export of a group and the comparison of versions work with an Auto group the same way as with the other kinds of groups.

## **Domain Concepts**

| Concept | Description |
| :---- | :---- |
| Manual group | A group whose operations are selected by the user. Shown in the "Type" column as "Manual". |
| Path Prefix group | A group calculated from the path prefix configured for the package. Shown in the "Type" column as "REST Path Prefix". The prefix is set on the "API Specific Configuration" tab of the package settings, and that tab holds no other setting. A Path Prefix group exists for REST API only. |
| Auto group | A new type of group. Its operations are calculated from a rule over the custom properties of the operations of the version. |

A package can hold either Path Prefix groups or Auto groups, never both. Manual groups can exist in the package in any case, together with either of the two other types.

## **Use Cases**

### **Use Case 1: Seeing that an Auto group cannot be created**

**Precondition:** the user is on the "Groups" tab of a package version, and the package already has a Path Prefix group.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The "Groups" tab holds the "Create Group" button. The table of groups holds the columns "Group Name", "Type", "Description", "API Type" and "Number of Operations". | [1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7966-575578) | GET /api/v3/packages/{packageId}/versions/{version}?includeGroups=true returns operationGroups[] with groupName, apiType, description, isPrefixGroup and operationsCount for the table. Column "Type": isPrefixGroup = true is "REST Path Prefix"; Draft: isAutoGroup = true is "Auto"; otherwise "Manual". |
| Clicking "Create Group" opens the menu with the items "Auto" and "Manual". | [1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7966-575578) | Client-only: the menu opens without a request. The states of the items "Auto" and "Manual" are calculated from the package and from the version, see the rows below. |
| The item "Auto" is disabled, because the package already has a Path Prefix group. Hovering it opens the tooltip "You cannot create an Auto group because this package already has a Path Prefix group". | [1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7966-575578) | Client-only: disabled when restGroupingPrefix of GET /api/v2/packages/{packageId} is not empty. The path prefix is a setting of the whole package, so one value covers all versions. Draft: POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups with rule in such a package returns 400. |
| The item "Manual" stays enabled. A Manual group can be created whatever other group types the package holds. | [1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7966-575578) | Client-only: the state does not depend on other group types. Create: POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups without rule, as it works now. |

#### Tooltips in Use Case 1

| Element | Text |
| :---- | :---- |
| The disabled item "Auto" of the "Create Group" menu | "You cannot create an Auto group because this package already has a Path Prefix group" |

### **Use Case 2: Seeing that a Path Prefix group cannot be created**

**Precondition:** the package already has an Auto group.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The user opens the settings of the package and gets to the "Manage Package" page. The page holds the "Package Settings" menu with the items "General", "API Specific Configuration", “Export Settings”, "Versions", "Access Tokens" and "User Access Control". | [3.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-581900) | Client-only: navigation. The page reads the package with GET /api/v2/packages/{packageId}. |
| The item "API Specific Configuration" is disabled, because the package already has an Auto group. The path prefix is configured on that tab, and it is the only setting it holds. | [3.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-581900) | Draft: GET /api/v2/packages/{packageId} returns a new boolean hasAutoGroups, true when any version or revision of the package holds an Auto group; the item is disabled when it is true. Draft: PATCH /api/v2/packages/{packageId} with a non-empty restGroupingPrefix returns 400 in such a package. |
| Hovering the item opens the tooltip "You cannot create a Path Prefix group because this package already has an Auto group". | [3.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-581900) | Client-only: tooltip. |

#### Tooltips in Use Case 2

| Element | Text |
| :---- | :---- |
| The disabled item "API Specific Configuration" of the "Package Settings" menu | "You cannot create a Path Prefix group because this package already has an Auto group" |

### **Use Case 3: Seeing that an Auto group cannot be created in a version without REST API and AsyncAPI operations**

**Precondition:** the user is on the "Groups" tab of a package version that holds no REST API and no AsyncAPI operations.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Clicking "Create Group" opens the menu with the items "Auto" and "Manual". | [1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7966-575578) | Client-only: the menu opens without a request. The states of the items "Auto" and "Manual" are calculated from the package and from the version, see the rows below. |
| The item "Auto" is disabled. Hovering it opens the tooltip "You cannot create an Auto group because this version has no REST API or AsyncAPI operations". | [1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7966-575578) | Client-only: disabled when operationTypes of GET /api/v3/packages/{packageId}/versions/{version}?includeSummary=true holds no item with apiType = rest or asyncapi and operationsCount > 0. Draft: POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups with rule for another apiType returns 400. |
| The item "Manual" stays enabled. | [1.0](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7966-575578) | Client-only: the state does not depend on the operations of the version. |

#### Tooltips in Use Case 3

| Element | Text |
| :---- | :---- |
| The disabled item "Auto" of the "Create Group" menu | "You cannot create an Auto group because this version has no REST API or AsyncAPI operations" |

### **Use Case 4: Opening the form of a new Auto group**

**Precondition:** the user is on the "Groups" tab of a package version, and the item "Auto" of the "Create Group" menu is enabled.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Clicking "Auto" opens the popup "Create Auto Group" and starts loading the extensions of the package and their values. | [1.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8201-67120), [01\. Popup\_loading](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8637-453271) | Draft: GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions returns the extensions ("x-") of the specifications of the version with their values, for all API types in one response: extensions[] with apiType, name, valuesListable and values[]. Called once when the popup opens. |
| While the lists are loading, the section "Conditions" shows a spinner instead of the condition row. "Create" is disabled. | [01\. Popup\_loading](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8637-453271) | Client-only: the spinner is shown while the request of the extensions is pending. |
| When the loading fails, the section "Conditions" shows the text "There was an error while loading extensions" and the link "Reload" under it. "Create" is disabled. | [01\. Popup\_loading\_error](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8637-453539) | Client-only: any error response or network error of the request of the extensions. |
| The link "Reload" repeats the request. The values already entered in the form are kept. | [01\. Popup\_loading\_error](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8637-453539) | Client-only: repeats the same GET; the form state stays in the client. |
| The popup holds the fields "Group Name", "API Type" and "Description". "Group Name" and "API Type" are mandatory and marked with an asterisk, "Description" is optional. | [1.5](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8201-67120) | Client-only: mandatory fields. Group Name goes to groupName, API Type goes to the path parameter {apiType} (rest or asyncapi), Description goes to description of the create request, see Use Case 9. |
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
| The field "Extension" opens the list of the extensions of the package. The list holds a search field and is filtered by the entered substring. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Items are extensions[].name of the selected apiType from the response of GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions. The search is client-side. |
| The values of an extension are shown in the field "Values" when they can be listed. Such a value is a string, an array of strings, a boolean or a number, for example "x-vendors: \[Dich, Dms, B2B-Portal\]", "x-owner: billing", "x-nc-zdt-ready: true" or "x-weight: 1.0". | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Items are extensions[].values with valuesListable = true. Draft: the server returns the distinct values over the operations of the version, as strings; a boolean or a number is returned as its string form; if the extension of an operation is an array of strings, each element is a separate value. |
| When such an extension is selected, the fields "Operator" and "Values" and the link "Add condition" become enabled. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: form state. |
| The field "Operator" opens the list with the items "Any of", "All of" and "Exactly". | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: the list. Draft: values of rule.conditions[].operator are anyOf, allOf, exactly and isPresent. The list of the form holds anyOf, allOf and exactly; isPresent is set by the form only for an extension with valuesListable = false, see the row about such an extension below, although the server accepts it for any extension. The operators compare the set of values that an operation has for the extension: a scalar is a set of one element, an array of strings is the set of its elements, the order and repeated elements do not matter. |
| Hovering the field "Operator" with a selected operator opens the tooltip of that operator. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: tooltip. |
| The field "Values" opens the list of the values of the selected extension. The list holds a search field, several values can be selected, and a selected value carries a check mark in the list. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: the list is built from the response of GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions. |
| A selected value is shown in the field as a chip with a cross. Clicking the cross removes the value from the condition. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: rendering. |
| The field shows at least three chips. A chip whose value does not fit the width of the field is cut to an ellipsis, for example "value ...", and keeps its cross. Hovering the field "Values", anywhere except the arrow that opens the list, opens the tooltip with all the selected values, for example "Dich, Dms, value 1, value 2". The tooltip is shown only when at least one value is not fully visible in the field. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: rendering. |
| A value that is not shown in the field is removed only in the list of the field "Values", by clearing its check mark. Every chip shown in the field carries a cross, a cut chip as well. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: form state. |
| When a value shown as a chip is removed, the next value that was not shown takes its place in the field and is shown with a cross as well. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378) | Client-only: form state. |
| A condition holds up to 10 values. When 10 values are selected, the values that are not selected are disabled in the list, and hovering them opens the tooltip "A condition can hold up to 10 values". |  | Client-only: the limit in the form. Draft: the server also returns 400 for a condition with more than 10 values. |
| The values of an extension cannot be listed when its value is an object or an array of objects, and also when the value is longer than 400 characters, in at least one operation of the version. One such operation is enough: the other operations then do not make the values selectable. For such an extension the user selects the extension only. The field "Operator" takes the value "Is present" and stays disabled, the field "Values" stays empty and disabled. | [1.12](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8564-52546) | extensions[].valuesListable = false and values = [] for such an extension: in at least one operation of the version the value is an object, an array of objects, or is longer than 400 characters. The condition is sent with operator = isPresent and without values. |
| Hovering the disabled field "Operator" opens the tooltip "Matches an operation that has this extension, whatever its value." Hovering the disabled field "Values" opens the tooltip "The values of this extension cannot be listed, so only its presence can be checked." | [1.12](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8564-52546) | Client-only: tooltips. |
| When the row holds an extension, an operator and at least one value, and the fields "Group Name" and "API Type" are filled in, "Create" becomes enabled. For a condition with "Is present" the values are not needed. | [1.6](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-623378), [1.12](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8564-52546) | Client-only: form validation. A condition with isPresent needs no values. |

#### Tooltips in Use Case 5

| Element | Text |
| :---- | :---- |
| The field "Operator" with "Any of" selected | "Matches an operation that has at least one of the selected values." |
| The field "Operator" with "All of" selected | "Matches an operation that has all of the selected values. Other values are allowed." |
| The field "Operator" with "Exactly" selected | "Matches an operation that has exactly the selected values and no others." |
| The disabled field "Operator" with "Is present" | "Matches an operation that has this extension, whatever its value." |
| The disabled field "Values" | "The values of this extension cannot be listed, so only its presence can be checked." |
| A disabled value in the list of "Values" | "A condition can hold up to 10 values" |
| The chip "value ..." | The selected values, separated by commas, for example "Dich, Dms, value 1, value 2" |

### **Use Case 6: Adding one more condition**

**Precondition:** the popup "Create Auto Group" is open and one condition is filled in.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Clicking "Add condition" adds an empty condition row at the top of the section, and the filled rows move down. | [1.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-633770) | Client-only: form state. |
| As soon as the section holds more than one condition, the radio buttons "All conditions (AND)" and "Any condition (OR)" appear in the header of the section. "All conditions (AND)" is selected by default. | [1.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-633770) | Client-only: the radio buttons. The choice is sent as rule.operator: and for "All conditions (AND)", or for "Any condition (OR)" (Draft). |
| "Create" becomes disabled again, because the new row is empty. | [1.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-633770) | Client-only: form validation. |
| The new row behaves as in Use Case 5: until an extension is selected, "Operator", "Values" and "Add condition" are disabled. | [1.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-633770) | Client-only: form state. |
| The bin icon of a row deletes that row. | [1.7](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-633770) | Client-only: form state. |
| A rule holds up to 10 conditions. When the section holds 10 conditions, the link "Add condition" is disabled, and hovering it opens the tooltip "A rule can hold up to 10 conditions". |  | Client-only: the limit in the form. Draft: the server also returns 400 for a rule with more than 10 conditions. |
| A rule can hold conditions with different operators, for example "Any of", "All of" and "Exactly" in one rule. | [1.9](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-625092) | Draft: rule.conditions[].operator is set per condition and is independent of the others. |
| The same extension can be used in several conditions of one rule, with its own operator and its own values in each of them. | [1.13](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8610-27349) | Draft: rule.conditions[].extension is not unique in a rule. Conflicts and duplicates are checked as in Use Case 9. |

### **Use Case 7: Working with an Auto group in the table**

**Precondition:** the package version holds an Auto group, and the user is on the "Groups" tab.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The group is shown in the table with "Auto" in the "Type" column, the selected API type in the "API Type" column and the number of the operations that match its rule in the "Number of Operations" column. | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-580456) | GET /api/v3/packages/{packageId}/versions/{version}?includeGroups=true: operationGroups[] with groupName, apiType, description and operationsCount (the number of the operations that match the rule). Draft: isAutoGroup = true and rule are added to an item for an Auto group. |
| Hovering a row shows the actions of the group, from left to right: add operations, edit, publish as package version, export operations, delete. | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-580456) | Client-only: rendering. |
| The action of adding operations is disabled for an Auto group. Hovering it opens the tooltip "Operations cannot be changed manually in the Auto group. Edit its rule to change them." For a Manual group the same action stays enabled. | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-580456) | Client-only: disabled when isAutoGroup = true. Draft: PATCH /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName} with operations for an Auto group returns 400. |
| The rest of the actions are enabled and carry the tooltips "Edit group", "Publish as Package version", "Export operations from the group" and "Delete group". | [1.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8013-580456) | Edit: see Use Case 13. Publish: POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName}/publish, then GET /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName}/publish/{publishId}/status. Export: POST /api/v1/export with the operations group. Delete: see Use Case 8. |

#### Tooltips in Use Case 7

| Element | Text |
| :---- | :---- |
| The disabled action of adding operations | "Operations cannot be changed manually in the Auto group. Edit its rule to change them." |
| The action of editing | "Edit group" |
| The action of publishing | "Publish as Package version" |
| The action of exporting | "Export operations from the group" |
| The action of deleting | "Delete group" |

### **Use Case 8: Deleting an Auto group**

**Precondition:** the package version holds an Auto group, and the user is on the "Groups" tab.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| Clicking the action of deleting opens the confirmation popup. | [1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8598-445893) | Client-only: no request. |
| The popup holds the title "Delete group?", the text "The group "{name}" will be deleted from this revision." and the buttons "Delete" and "Cancel". | [1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8598-445893) | Client-only: texts. |
| "Delete" deletes the group from the current revision, and the row disappears from the table. | [1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8598-445893) | DELETE /api/v2/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName} returns 204. The group is removed from the revision that the version resolves to. Draft: an Auto group is deletable; today the server refuses only the groups with the autogenerated flag (error 6012, path prefix groups). |
| "Cancel" and the cross close the popup and change nothing. | [1.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8598-445893) | Client-only: no request. |

#### Confirmation in Use Case 8

Delete group?

The group "{name}" will be deleted from this revision.

                                   \[ Delete \]   \[ Cancel \]

### **Use Case 9: Seeing an error in the conditions**

**Precondition:** the popup "Create Auto Group" is open, the mandatory fields are filled in, and the user clicks "Create".

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The conditions are checked after the user clicks "Create". | [1.14](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8615-29754), [1.15](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8616-28752), [1.18](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8642-453685) | POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups (multipart/form-data): groupName, description, rule. rule is a JSON string: {"operator": "and" or "or", "conditions": [{"extension": "x-vendors", "operator": "anyOf", "allOf", "exactly" or "isPresent", "values": ["Dich", "Dms"]}]}. A request with rule creates an Auto group and calculates its operations for the current revision synchronously; the response is 201. Draft: the server checks the rule and answers 400 with the code 6018 for a duplicate or 6019 for a conflict, see the rows below. There is no check in the client. |
| Two conditions on the same extension conflict when the radio button "All conditions (AND)" is selected and one of them uses "Exactly" while the other one uses "Any of" with no value in common with it, or "All of" with a value that "Exactly" does not list. | [1.14](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8615-29754) | Draft: 400, code 6019, params.extensions[] holds the names of the extensions in conflict. The check applies only when rule.operator = and. The conditions conflict when no set of values satisfies both of them; other pairs, for example "Exactly" with "Any of" that shares a value with it, are not a conflict. |
| Two conditions on the same extension conflict when the radio button "All conditions (AND)" is selected and both of them use "Exactly" with different values. | [1.15](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8616-28752) | Draft: the same 400 and the same code 6019 as in the row above. |
| With the radio button "Any condition (OR)" selected the conditions never conflict. |  | Draft: the server skips the conflict check when rule.operator = or. The check of duplicates stays. |
| The conflicting rows are highlighted by a red border of each field in their conditions, and the section shows the message with the title "Conflicting conditions" and the text "Conditions on "{extension}" cannot be true at the same time. Remove or change one of them." | [1.14](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8615-29754), [1.15](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8616-28752) | Client-only: the rows are found by params.extensions[] of the 400 response. |
| Two conditions are duplicates when they hold the same extension, the same operator and the same values. | [1.18](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8642-453685) | Draft: 400, code 6018, params.extensions[] holds the names of the extensions. Conditions are equal when extension, operator and the set of values are the same; the order of values does not matter. |
| The duplicate rows are highlighted by a red border of each field in their conditions, and the section shows the message with the title "Duplicate condition" and the text "The same condition on "{extension}" is added twice. Remove or change one of them." | [1.18](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8642-453685) | Client-only: the rows are found by params.extensions[]. |
| When the error covers more than one extension, the names of the extensions are listed in the message, separated by commas. |  | params.extensions[] holds all the names; the client joins them with commas. |
| "Create" is disabled until the conditions are changed. | [1.14](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8615-29754), [1.15](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8616-28752), [1.18](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8642-453685) | Client-only: form state after the error. |

### **Use Case 10: Seeing an error of creating the group**

**Precondition:** the user clicked "Create" in the popup "Create Auto Group" and the request failed.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The group is not created, and the standard notification of the portal is shown at the bottom of the page with the title "Error" and the text "Something went wrong". | [1.11](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8484-198671) | Client-only: any other error response of POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups is shown by the standard notification, with the ErrorResponse as it is. |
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

**Precondition:** the user clicks "Create" in the popup "Create Auto Group", and the version already holds a group with the same name for the selected API type.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The group is not created. The field "Group Name" is highlighted and carries the error icon. | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups returns 400, code 6010 OperationGroupAlreadyExists, params.groupName. The same code is used by PATCH when the name is changed. |
| Hovering the icon opens the tooltip "Group with the same name for {API Type} operations already exists". | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | Client-only: tooltip. |
| The name of a group is unique inside the API type, whatever the type of the group. An Auto group cannot take the name of a Manual group of the same API type, and a Manual group cannot take the name of an Auto group. | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | The check looks the group up by version revision, apiType and groupName, whatever the kind of the group (OperationGroupService.CreateOperationGroup and UpdateOperationGroup). |
| The same name can be used for another API type, for example one group named "test-2" for REST API and another one named "test-2" for AsyncAPI. | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | The lookup of the name includes apiType, so the same name is allowed for another API type. |
| "Create" is disabled until the name is changed. | [1.17](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8623-450844) | Client-only: form state after the error. |

#### Tooltips in Use Case 12

| Element | Text |
| :---- | :---- |
| The error icon of the field "Group Name" | "Group with the same name for {API Type} operations already exists" |

### **Use Case 13: Editing an Auto group**

**Precondition:** the package version holds an Auto group, and the user clicks the action of editing in its row.

| Description | UI (Mockup) | API / Logic |
| :---- | :---- | :---- |
| The popup "Edit {group name}" opens. It holds the same fields and the same section "Conditions" as the popup of creating a group, filled with the current values of the group. | [2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-627410) | GET /api/v3/packages/{packageId}/versions/{version}?includeGroups=true: operationGroups[] with groupName, apiType, description, and Draft: rule of an Auto group. There is no request of a single group. |
| The field "API Type" is disabled. The rest of the fields and the conditions can be changed. | [2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-627410) | Client-only: apiType is a path parameter of the group and cannot be changed. |
| The buttons of the popup are "Update" and "Cancel". "Update" is disabled until something is changed. | [2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-627410) | Client-only: form state. |
| After the first change the section shows the message with the title "Apply changes" and the text "Changes will be applied to this revision only", and "Update" becomes enabled. The message is not shown when the popup is opened. | [2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-627410), [2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-630458) | Client-only: form state. |
| Conditions are added, filled in and deleted as in Use Case 5 and Use Case 6\. The radio buttons "All conditions (AND)" and "Any condition (OR)" appear as soon as the section holds more than one condition. | [2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-630458) | Client-only: the form. The extensions are loaded as in Use Case 4. |
| The checks of Use Case 9 and Use Case 12 work here as well, after the user clicks "Update". | [2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-630458) | PATCH /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName} (multipart/form-data): groupName, description, rule. Draft: groupName and rule are allowed for an Auto group; the server checks the rule as in Use Case 9 and calculates the operations again for the current revision. The response is 204. |
| The group that is being edited is left out of the check of the name, so the name can be kept as it is. |  | The name is checked only when it differs from the current one (OperationGroupService.UpdateOperationGroup). |
| "Cancel" closes the popup, and the changes are not saved. | [2.1](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-627410), [2.2](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=8115-630458) | Client-only: no request. |

## **Tooltips**

| Element | Text |
| :---- | :---- |
| The disabled item "Auto" of the "Create Group" menu, when the package has a Path Prefix group | "You cannot create an Auto group because this package already has a Path Prefix group" |
| The disabled item "Auto" of the "Create Group" menu, when the version has no REST API and no AsyncAPI operations | "You cannot create an Auto group because this version has no REST API or AsyncAPI operations" |
| The disabled item "API Specific Configuration" of the "Package Settings" menu | "You cannot create a Path Prefix group because this package already has an Auto group" |
| The disabled button "Create" | "You cannot create the group until all required fields are filled in" |
| The field "Operator" with "Any of" selected | "Matches an operation that has at least one of the selected values." |
| The field "Operator" with "All of" selected | "Matches an operation that has all of the selected values. Other values are allowed." |
| The field "Operator" with "Exactly" selected | "Matches an operation that has exactly the selected values and no others." |
| The disabled field "Operator" with "Is present" | "Matches an operation that has this extension, whatever its value." |
| The disabled field "Values" | "The values of this extension cannot be listed, so only its presence can be checked." |
| A disabled value in the list of "Values", when 10 values are selected | "A condition can hold up to 10 values" |
| The disabled link "Add condition", when the rule holds 10 conditions | "A rule can hold up to 10 conditions" |
| The chip "value ..." | The selected values, separated by commas, for example "Dich, Dms, value 1, value 2" |
| The error icon of the field "Group Name" | "Group with the same name for {API Type} operations already exists" |
| The disabled action of adding operations to an Auto group | "Operations cannot be changed manually in the Auto group. Edit its rule to change them." |
| The action of editing | "Edit group" |
| The action of publishing | "Publish as Package version" |
| The action of exporting | "Export operations from the group" |
| The action of deleting | "Delete group" |

## **Backend**

### **Database**

Current state, from the code of portal-backend:

- Operation groups are stored in the table operation_group. The key is package_id, version, revision, api_type and group_name. The other columns are group_id, description, autogenerated, template_checksum and template_filename. The templates of the groups are stored in the table operation_group_template.
- A group belongs to a revision of a version, so the groups and their operations are calculated per revision.
- The flag autogenerated marks the groups of the path prefix kind. The service refuses to delete such a group.

Needed for the Auto group, from the contract in APIHUB_API.yaml:

- A way to store the rule of an Auto group (the operator and up to 10 conditions with extension, operator and values) per group and revision, and a way to tell an Auto group from the groups of the other kinds. TBD: the contract does not define the storage, so the choice of columns or tables is open.
- A way to answer hasAutoGroups of the package, true when any version or revision of the package holds an Auto group. TBD: the way to calculate it is open.
- TBD: whether the new storage needs a SQL migration, and whether it must be handled by the package move.

### **API Contract Changes**

The contract is in backend/portal-backend/docs/api/APIHUB_API.yaml.

- Package, GET and PATCH /api/v2/packages/{packageId}: the new read-only boolean hasAutoGroups. PATCH with a non-empty restGroupingPrefix returns 400 if the package has an Auto group.
- Create group, POST /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups: the new form field
  rule. The request has no isAutoGroup: an Auto group is created when rule is sent. An Auto group is allowed
  only for rest and asyncapi, not in a package with a path prefix, and not in a version without operations of
  the type. The 400 responses carry the code 6018 for a duplicate condition and 6019 for conflicting
  conditions, with params.extensions.
- Update group, PATCH /api/v3/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName}: the new
  form field rule. For an Auto group groupName, description and rule can be changed and operations are not
  allowed (400). rule for a group that is not an Auto group returns 400. The group that is being updated is
  left out of the check of the name. The codes 6018 and 6019 are returned as for create.
- Delete group, DELETE /api/v2/packages/{packageId}/versions/{version}/{apiType}/groups/{groupName}: a manual group and an Auto group can be deleted, a path prefix group cannot (400).
- New endpoint, GET /api/v1/packages/{packageId}/versions/{version}/operations/extensions: returns extensions[] with apiType, name, valuesListable and values for the specifications of the version. The elements of an array of strings are separate values.
- Get package version, GET /api/v3/packages/{packageId}/versions/{version} with includeGroups=true: operationGroups[] items carry isAutoGroup and rule for an Auto group.
- Publish, POST /api/v2/packages/{packageId}/publish, and its status, GET /api/v2/packages/{packageId}/publish/{publishId}/status: the groups are inherited and calculated as a part of the publication, and the status complete is reported only after the calculation.
- New schemas AutoGroupRule, AutoGroupCondition and OperationExtension, and the new error examples AutoGroupDuplicateCondition and AutoGroupConflictingConditions.

### **Component**

None of the changes below is implemented yet. The components are those of portal-backend that the current code uses for operation groups.

- Group create, update and delete (OperationGroupService): accept and validate the rule, check that the API
  type is rest or asyncapi, check the package for a path prefix and the version for operations of the type,
  reject operations for an Auto group, calculate the operations of an Auto group for the current revision
  after create and update. The current name check looks the group up by revision, API type and name and is
  skipped on update when the name is not changed.
- Package (PackageService, the view of the package): the new field hasAutoGroups, and the rejection of a non-empty restGroupingPrefix when the package has an Auto group. The recalculation of the path prefix groups is in PackageService.RecalculateOperationGroups.
- Publication (PublishedService.RecalculateOperationGroups, PublishedRepositoryPG.propagatePreviousOperationGroups): inherit the groups with their rules from the newest revision of the previous version for a new version, and from the preceding revision for a new revision of a version, and calculate them before the revision is exposed as published and before the publish status is complete.
- Version (VersionService.getVersionOperationGroups): return isAutoGroup and rule in operationGroups[].
- Dashboards: the endpoint of the extensions and the calculation of an Auto group take the operations of the
  referenced package versions that are not excluded and not deleted, as the list of operations and the summary
  of the operation types of a dashboard version already do. The extensions are stored with each operation
  (custom_tags), and the links of a group to operations of the references are stored in grouped_operation, as
  for a manual group of a dashboard.
- New endpoint of the extensions of a version: a controller, a service and a repository query that read the extensions of the operations of the version. The way to read the values is TBD.
- Error codes (exception/ErrorCodes.go): the codes 6018 and 6019 are not defined yet.
- Route registration (main.go): the new route of the extensions.

## **Mockups**

[Mockups in Figma](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7939-569416)
