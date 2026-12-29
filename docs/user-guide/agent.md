# APIHUB Agent user guide

Use **Cloud services** in APIHUB Agent to find API documents in a Kubernetes namespace, compare them with a release,
and publish a new version to APIHUB Portal. You can stop after the comparison or promote selected services.

1. [Discover services](#step-1-discover-services) in a cloud and namespace.
2. [Create a snapshot](#step-2-create-snapshot) to publish drafts for review.
3. [Review changes and promote a version](#step-3-promote-version) for one or more services.

You can create several snapshots and promote services in several batches without repeating discovery.
To revisit a comparison later, open [Snapshots](#snapshot-history).

## Before you start

- You need access to a cloud with a running agent, a namespace, and a destination workspace in the Portal.
- To promote a service, you need a **baseline package** in that workspace. The agent matches the Kubernetes service
name to **Service Name** in the [package settings](portal.md#general). Check **View Package** before you publish.
If several packages use the same service name, you cannot choose between them in the wizard.
- Ask the package owner for permission to publish drafts or releases, depending on the status you need.
You can have permission for one status but not the other.

Keep the browser tab open until publication finishes. The browser processes the API documents, so closing or
reloading the tab can interrupt publication. You can visit other steps or pages of the same namespace while you wait.

## Step 1: Discover Services

1. Open APIHUB Agent. Under **From**, select a **Cloud**, then a **Namespace** in that cloud.
2. Under **To**, select the **Portal Workspace** where you want to publish. Check any preselected workspace.
3. Open **Cloud services**. If you see **No Services Discovered Yet**, click **Run Discovery**.
If the agent has kept an earlier result, you can use it or click **Restart Discovery** to refresh it.
4. Wait for **Success**. Expand a service under **Service / Documentation** and click a document name to inspect it.
5. Check the linked packages and click **Next**.

Selecting a workspace does not start discovery. Changing the cloud, namespace, or workspace, or clicking
**Restart Discovery**, clears steps 2 and 3 without confirmation. Published data stays in the Portal.
While a snapshot or promotion is in progress, you cannot change these selections or restart discovery.

![Run Discovery after selecting the cloud, namespace, and workspace](../images/user-guide/agent_discover_services.png)

### Read the discovery results

- **Services with Baseline Package** have API documents and a linked package. Use **View Package** on the service
row to check the package in the Portal.
- **Services without a Baseline Package** have documents. You can take a snapshot with **No previous version**,
but you need a linked package to promote the service.
- **Services without API Documents** cannot go into a snapshot, even if they have a linked package.
See [Make a service discoverable](agent-discovery.md) to check how the agent finds specifications.

Click a section header to collapse or expand it. Empty sections are hidden. On any step, **Search** matches part of
a service name, a baseline package name or ID, or a label such as `team: payments`. Search ignores case.
Only step 1 displays the **Labels** column, but you can search by label on all three steps.

An amber triangle next to a service means its `app.kubernetes.io/component` label disagrees with discovery:

- `backend`: the agent found no API documents.
- `frontend`, `job`, `operator`, or `mesh-gateway`: the agent found documents where it expected none.

Hover over the triangle for details. The documents found determine whether you can select the service.
The warning appears only if the agent forwards this label through `discovery.groupingLabels`.
The agent also publishes forwarded labels as version labels when you promote a service.

![Discovered services grouped by baseline package and API documents](../images/user-guide/agent_discovery_results.png)

### If discovery returns no results

- **No Services Found** means discovery completed but found no services. Check the cloud and namespace, then click
**Try Again**. A successful run with no services does not enable **Next**.
- **Discovery failed** means the agent could not complete discovery or the UI could not load the result.
Check that the agent is running, then click **Try Again**.
- If discovery could not start, the current view stays open. Check the error notification and retry the action.
- **No search results** means the filter hid all rows. Clear **Search** to see the results again

## Step 2: Create Snapshot

A snapshot publishes the selected services as drafts in the workspace. A **Baseline Version** is the release
you want to compare them with. It can differ from one snapshot to another.

1. In **Snapshot Version**, enter a name. Use letters, digits, dots, underscores,
tildes, or hyphens. Choose a name different from the baseline and from other snapshots in this workflow.
2. In **Baseline Version**, type to filter the list and select a release. Choose **No previous version** if you
want to skip comparison, for example, when publishing a service for the first time.
3. Once both fields have values, select services in **Matching Baseline Version**. Use the header checkbox to
select all available services in the section. You select whole services, not individual documents.
4. Click **Create Snapshot**. Wait for the **Publication Status** of each service.
5. Hover over a published service and click **View Snapshot** to open its draft in the Portal.
6. To include other services, enter another snapshot version and baseline, then repeat steps 3 and 4.
Click **Next** when you are ready to review the results.

![Three services selected for a snapshot against baseline 2025.3](../images/user-guide/agent_create_snapshot.png)

For example, if `orders` has release `2026.3` and `billing` has only `2026.2`, select `2026.3` for the first
snapshot and include `orders`. Create a second snapshot for `billing` with `2026.2`. Both services appear on
step 3 with their own baselines. You do not need to reset the wizard between snapshots.

### Check the publication result

Each snapshot has its own section. Check the service rows even if the step says **Success**.

- **Published successfully**: the draft is available in the Portal.
- **Published with errors**: the draft exists. A red dot marks document errors. Expand the service and click
**View Details** on a document to open **Document Notifications**. Hover over a service error icon to check
for a comparison error. The list of changes may be incomplete.
- **Publication failed**: the service did not publish. Click **View Details** on the service to open
**Error Details**. The message applies to the service and may not identify a particular document.

The snapshot header shows the worst result, including the publication of the dashboard that groups the services.
If only the dashboard fails, the drafts still exist, but the comparison summary may be unavailable.
The step shows **Success** if at least one service was published across all snapshots.

![Snapshot publication status for each service](../images/user-guide/agent_snapshot_results.png)

### Start the snapshot step over

A service stays in its snapshot section even if publication failed. To select it again with the same discovery,
click **Reset** on step 2. This clears both steps 2 and 3, including all selections, filters, and result sections.
You keep the discovery result and can reuse a snapshot name. Reusing a published name can create a new revision.

If you corrected a specification, deploy the fix and use **Restart Discovery** on step 1 before taking a new snapshot.
**Reset** alone does not refresh discovery.

## Step 3: Promote Version

This step lists services from all snapshots in this workflow. A service appears here only if its draft was
published and the service has a baseline package.
Review **Baseline Version**, **Changes**, and **BWC Status** before choosing what to publish.

### Review backward compatibility

**Backward incompatible** means the comparison found at least one breaking change.
**Backward compatible** means it found no breaking changes. With **No previous version**, the wizard also shows
**Backward compatible**, but leaves **Baseline Version** and **Changes** blank. No comparison took place.
If a baseline is present but the status is blank, the comparison summary is unavailable.

Click a compatibility counter to filter the list. Click it again to clear the filter.
The counters show totals across all services on the step, even when you filter or search. A zero counter is disabled.

The **Changes** column groups changes by severity:

- **Breaking**: existing clients can break, for example, if you remove an operation or require a new parameter.
- **Requires Attention**: the impact depends on the client. This also includes breaking changes to operations
marked `no-BWC`.
- **Deprecated**: a deprecation marker was added or removed.
- **Non-breaking**: existing clients remain compatible, for example, when you add an optional parameter.
- **Annotation**: a description or example changed without changing API behavior.
- **Unclassified**: the change does not fit another category.

The counts are not links. For a detailed comparison, use **Snapshots** > **View Changes**, or return to step 2
and open **View Snapshot**. See [API changes in a package version](portal.md#api-changes-in-package-version).

![Baseline 2025.3 selected for comparison with snapshot 2025.4](../images/user-guide/agent_create_snapshot.png)

### Publish to the baseline packages

**Promotion reads the latest discovery and fetches documents from the running services.** It does not copy the
draft you reviewed. Avoid deployments, discovery in another tab, and **Security Reports** checks for the same
namespace and workspace while you work. The wizard does not detect another discovery. If the source changed,
restart discovery and review a new snapshot before promoting.

1. Choose **Status**. Use **Draft** for review or **Release** to publish a release that can serve as a future
baseline. A service published with errors can go into a draft but not a release.
2. Enter **Version** using the same characters as for **Snapshot Version**. For **Release**, check
**Version Pattern** for each package. For example, `2026.4` matches `YYYY.Q`, while `2.1.0` matches `X.Y.Z`.
The pattern `.*` accepts any valid name. Hover over a truncated expression to read it in full.
**Draft** skips the package pattern check.
3. Select services in **Matching Promotion Version**. The version must differ from the baseline of each selected
service. Clear filters to review your full selection before publishing.
4. Click **Promote Version** and wait for the service results. Hover over a published row and click
**View Version** to verify the version in the Portal.
5. To publish more services, choose a status and version again. Each batch has its own section.
You can reuse the same version for another batch.
6. Click **Finish** after at least one service has been promoted and publication has finished.
You return to step 1 with the last discovery result. The wizard clears steps 2 and 3.

If only some services publish, check the remaining rows in **Services to Promote**. For **Publication failed**,
open **View Details** on the service and resolve the problem. If a batch could not start, its services can remain
in the list without a publication status. Enter the status and version again and reselect the affected services.
You can retry the same version. There is no **Reset** on step 3.

![Promotion results and services available for another promotion](../images/user-guide/agent_promote_version.png)

## Why can't I select a service or continue?

- **No checkboxes**: fill in both fields on the step. Only matching sections have checkboxes.
If you already selected a service, search and compatibility filters can hide it without clearing the selection.
- **Not Matching Baseline Version**: the service has no linked package or its package lacks that release.
Choose a different release, create a separate snapshot, or select **No previous version** to skip comparison.
- **A red exclamation mark in Baseline Version**: at least one package reports document errors, comparison errors,
or a different API processor version for that release. This blocks the release for the whole snapshot.
Choose another baseline or ask the package owner to resolve the problem.
- **Next is disabled on step 2**: wait for publication to finish and clear any blocked baseline selection.
At least one published service must have a baseline package. If you just linked one, restart discovery.
- **Not Matching Promotion Version**: choose a release version that matches the package pattern or use **Draft**.
- **A lock icon**: you lack permission to publish with the selected status. Ask the owner of the baseline package
for access. A matching version alone does not grant permission.
- **A disabled release row with an error marker**: hover over the marker. Choose **Draft** or fix the errors,
deploy the updated service, and repeat discovery and snapshot creation. A breaking change alone does not
disable the checkbox.

### If a publication cannot start or does not finish

On **Snapshot creation failed** or **Promote version failed**, check agent availability and workspace access.
**Try Again** resets the failed step. It does not resubmit your request. On step 2, it clears both steps 2 and 3.
On step 3, it keeps the snapshots and clears only step 3. Check the Portal for earlier publications before retrying.

If a status stays **In Progress**, the agent may have lost access to a document or the Portal may have rejected
publication without returning a final status. Check the Portal and contact your administrator before retrying.
Reloading starts the wizard over. Published snapshots and versions remain in the Portal.

## Snapshot history

1. Open **Snapshots** for the selected namespace and workspace.
2. Find the snapshot by name, publication date, or baseline version. Expand it to see the services and their changes.
3. Hover over a service and click **View Changes** to open the comparison in the Portal.

If the baseline version was not found, **View Changes** is unavailable. **Comparison incomplete** means the
comparison has errors. Review the draft before relying on the counts.

## Snapshot automation

If your installation includes **Automation**, you can schedule daily discovery and snapshot creation.
The field names on this page differ from those in **Create Snapshot**.

1. Open **Automation** and select **On schedule** under **Start Auto Discovery**.
2. Enter **Snapshot Name** and **Baseline (Release Version)**.
3. Set **Discovery Time**. If you want email notifications, enable them and add recipients.
4. Click **Save**.

To stop scheduled discovery, select **None** and click **Save**.
