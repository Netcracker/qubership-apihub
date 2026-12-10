# DI-Portal-GF-011 New version notification in UI

**Design Item ID**: DI-Portal-GF-011  
**Design Item Name**: New version notification in UI  

**Related Design Items**:

- [Activity History](../package-version/di-portal-pkgver-012-activity-history.md) — toast body wording and link
  targets
- [Publication notifications](../package-version/publication-notifications.md) — backend SSE contract (delivery
  in [PR #1192](https://github.com/Netcracker/qubership-apihub/pull/1192))

**Related API**:

- Stream package publication events (GET /api/v1/packages/{packageId}/events, SSE; operation
  `streamPackageEvents` in `APIHUB_API_internal.yaml`)
- Get package metadata as today when the Portal needs `{packageName}` and `{kind}` for toast text (existing
  package read APIs)
- Activity history (GET /api/v4/packages/{packageId}/activity) remains the catalogue of past events; the Portal
  does **not** poll it to detect new publications

**Revision History:**

| Date       | Description |
| ---------- | ----------- |
| 17.11.2026 | Initial version. |
| 08.12.2026 | Publication signal uses package events SSE (PR #1192) instead of polling activity or version content. |
| 10.12.2026 | Publication info toast is not shown to the user who initiated that publish in the Portal. |

***

## Description

### Scope

This item describes **Portal UI behavior**: publication **info** toasts, global snackbar dismiss rules, and how
the UI reacts to backend publication signals.

Wire format, clustering, security, and nginx limits for the stream live in
[Publication notifications](../package-version/publication-notifications.md). That document is aimed at
implementers; this one is the functional design shown as external product documentation.

### User problem

While a user works inside a **package** or **dashboard**, they do not see when someone else publishes a **new
version** or **new revision** in that same entity. The Portal shows an **info** toast at the **bottom center**
for such publishes only when the event belongs to the **entity the user is in now**. Toast header and body
follow Activity history wording, with an extra header line for publication toasts. Version and revision names in
the body are **inline links**, same targets as Activity history.

### Who sees the publication toast

The publication **info** toast is for **collaborators** in the same package or dashboard. The Portal **does not**
show it to the user who **initiated** that publication in the Portal (the publish flow that produced the same
`version` and `revision` as the SSE event). For that user, a successful publish already navigates to the new
version or revision Overview; a separate success toast for publish is out of scope for this design item.

### Global toast dismiss behaviour

This design also changes **dismiss behaviour for all Portal toasts** (success, error, info, warning): a toast
stays until the user closes it with **X** or, for publication toasts, follows a version/revision link. Clicks
outside the toast, tab switches, navigation, and elapsed time do **not** dismiss it.

### Out of scope for publication toasts

- Publication toasts do **not** appear on the Main page without an open package/dashboard context.
- Publishes in another accessible package while the user stays elsewhere do **not** produce these toasts
  (Activity history still lists them).
- The stream does **not** replay missed events after reconnect; a publication that happens while the user is
  offline or disconnected may never produce a toast. That is acceptable for this convenience notification (see
  backend limitations in [Publication notifications](../package-version/publication-notifications.md)).

### Relation to existing revision UI

Today the version page can detect a newer revision by **polling** package version content every five minutes and
showing the **Outdated revision** confirmation dialog. Publication toasts in this design use the **SSE stream**
as the realtime signal. The frontend change that implements GF-011 should use the stream for toasts and may
retire or narrow that polling path as part of the same work; until then both mechanisms can coexist.

## Flow 1 — Global toast dismiss behaviour

### Start Point

1. User navigates to APIHUB Portal (any page where a toast can appear).

### Execution

1. The system shows a toast at the **bottom center** (success, error, info, or warning).
2. The toast stays visible while the user continues work (clicks controls, switches tabs, opens an operation,
   navigates to Workspaces or another route).
3. The toast does **not** close after a timeout.
4. The toast does **not** close when the user clicks outside the toast (**click-away** is ignored).
5. User closes the toast with **X** on the toast, unless a specific toast defines another explicit dismiss (Flow
   3, step 7, for publication links).

## Flow 2 — Package events stream in the Portal

### Start Point

1. User navigates to APIHUB Portal → workspace → group → **package** (or **dashboard**) → any sub-route of that
   entity (version tabs, operation view, settings, and so on).

### Execution

1. The Portal opens one **Server-Sent Events** connection to
   `GET /api/v1/packages/{packageId}/events` for the **current** `packageId` from the URL (entity **N**).
   - Authentication and read permission match other package APIs.
   - The server sends **no** event on connect; it may send `: ping` keep-alive comments about every 25
     seconds.
   - The server closes the stream after at most **30 minutes** or when the session JWT expires; the Portal
     **reconnects** while the user remains in **N**.
2. If the user navigates to another package, dashboard, or leaves entity context, the Portal **closes** the
   stream for the previous `packageId` and opens a new one when a new entity context applies.
3. If connect fails with `401`, the Portal refreshes the session when possible and retries. If connect fails
   with `404` or `403`, the Portal does not retry until context or credentials change. If UI nginx returns
   `503` (stream limit), the Portal backs off and retries.
4. When the stream delivers `event: new-version`, the payload is JSON
   `{"version","revision":1,"status"}` (`status` is `draft` or `release`). The Portal treats this like Activity
   history `publish_new_version` for **N**.
5. When the stream delivers `event: new-revision`, the payload is JSON
   `{"version","revision":>1,"status"}`. The Portal treats this like Activity history `publish_new_revision` for
   **N**.
6. Events for other packages never arrive on this stream; no extra client-side filter by entity is required
   beyond subscribing to the correct `packageId`.
7. If the current user initiated that publication in the Portal, the Portal **does not** enqueue a publication
   toast for the matching event (see [Who sees the publication toast](#who-sees-the-publication-toast)).
8. For each other accepted event, the Portal enqueues **one** publication toast (Flow 3). Duplicate events for
   the same publication are not expected from the backend; if they occur, the Portal may collapse or ignore
   duplicates (implementation detail).

## Flow 3 — Publication toast content and queue

### Start Point

1. Flow 2 delivered a `new-version` or `new-revision` event for entity **N** while the user is still in **N**.

### Execution

1. When a **new version** is published in **N**, the system enqueues one publication toast:
   - **Header:** **New version published**
   - **Body:** Published **{version}** version in {status} status in the {packageName} {kind} (same template as
     Activity history; `{version}` is a link to that version Summary). Use `version` and `status` from the SSE
     payload; resolve `{packageName}` and `{kind}` from package context already loaded in the Portal.
   - UI (Mockup): see [Mockups](#mockups) (new version published).
2. When a **new revision** is published in **N**, the system enqueues one publication toast:
   - **Header:** **New revision published**
   - **Body:** Published **{@revision}** revision of **{versionKey}** version in {status} status in the
     {packageName} {kind} (same links as Activity history: `{@revision}` → revision Summary; `{versionKey}` →
     version Summary). Map `revision` and `version` from the SSE payload to `{@revision}` and `{versionKey}`.
   - UI (Mockup): see [Mockups](#mockups) (new revision published).
3. Each toast uses the **info** icon (blue).
4. If several publishes occur in **N**, the system shows at most **three** toasts at once, stacked (**newest on
   top**). Further events wait in a queue. When the user dismisses one visible toast, the next queued event
   appears so up to three remain visible.
   - UI (Mockup): see [Mockups](#mockups) (stack of publication toasts).
5. User may keep working on the version/revision they already opened; the toast does not switch context
   automatically.
6. User closes one publication toast with **X**; only that toast is removed; others stay (Flow 1, step 5).
7. User clicks a **version** or **revision** link in the toast body. The system navigates to the linked Summary
   (same routes as Activity history) and **removes that toast** from the stack; other toasts remain.

## Mockups

Figma task page: [13705 — New version notification in UI](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7846-556077)

- [New version published](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7846-556078)
- [New revision published](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7846-556962)
- [Stack of publication toasts](https://www.figma.com/design/Yh7cjYj1FpHeDWt1hYMAkT/-APIHUB--Tasks?node-id=7937-568550)
