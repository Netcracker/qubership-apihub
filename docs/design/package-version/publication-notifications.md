# Publication notifications

Audience: backend engineers who implement or maintain the feature, and frontend engineers who integrate the Portal
with it.

Scope: the backend design and the HTTP contract between the Portal and the backend. The UI design for showing the
toast notification is covered separately in functional design `DI-Portal-GF-011`
([PR #1107](https://github.com/Netcracker/qubership-apihub/pull/1107)). Wire-level details are in
[`APIHUB_API_internal.yaml`](../../../backend/portal-backend/docs/api/APIHUB_API_internal.yaml), operation
`streamPackageEvents`.

## 1. Problem and solution

A user has a package or dashboard open in the Portal. Someone else publishes a new version or a new revision in that
package. The UI shows an info toast notification without waiting for the user to reload or for a periodic poll.

The backend delivers these notifications over Server-Sent Events (SSE):

- **One SSE stream per package.** SSE is a plain HTTP `GET` whose response the server keeps open and extends as
  publications happen. Because the flow is one-way, an ordinary HTTP request works with the existing authentication.
  The request carries everything the stream needs: the package ID in the URL and the user's credentials. A load
  balancer can send it to any backend instance, with no sticky sessions and no cluster-wide subscription registry:
  each instance keeps in memory only the subscriptions of the streams it holds.
- **Two event types.** A stream emits `new-version` when revision `1` of a version is published and `new-revision`
  when a higher revision is published, matching Activity history (`publish_new_version` and `publish_new_revision`).
- **Delivery through Olric topics.** Olric is the in-memory cluster library that `portal-backend` and
  `api-linter-service` already use. After a publication succeeds, the backend publishes one message on
  `version-published`, and each backend instance that receives it forwards the event to that package's open streams,
  except those of the publisher. After a package or dashboard is moved or renamed, or a package, dashboard, group, or
  workspace is deleted, the backend publishes a message on `package-lifecycle`, and each backend instance closes open
  streams for that package ID and its descendants so clients reconnect and receive `301` or `404`.
- **Best-effort delivery.** The toast is a convenience, so a missed or late notification is acceptable. The backend
  uses Olric DTopic as is: a message is published once and is not stored for replay.

## 2. Architecture overview

```text
┌───────────────────────────┐                  ┌───────────────────────────┐
│ Portal (browser)          │                  │ Builder                   │
│ open package or dashboard │                  │ sends a build result      │
└─────────────┬─────────────┘                  └─────────────┬─────────────┘
              │ GET .../events (SSE)                         │
              ▼                                              │
┌───────────────────────────┐                                │
│ Ingress → UI nginx        │                                │
│ passes the stream without │                                │
│ buffering, limits the     │                                │
│ number of open streams    │                                │
└─────────────┬─────────────┘                                │
              ▼                                              ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ portal-backend (every instance runs the same components)                 │
│                                                                          │
│  Events controller      checks read permission, writes SSE frames/pings  │
│  Events service         checks existence, enforces access and lifetime   │
│  Subscription registry  package ID → open streams and their principals   │
│  Topic listeners        forward publications, close streams on lifecycle │
│  Notification sender    publishes version and lifecycle messages         │
└───────┬──────────────────────────────────────┬───────────────────────────┘
        │ permissions, package check           │ publish and receive
        ▼                                      ▼
┌───────────────────┐        ┌─────────────────────────────────────────────┐
│ PostgreSQL        │        │ Olric cluster                               │
└───────────────────┘        │ topics "version-published" and              │
                             │ "package-lifecycle" (best effort)           │
                             └─────────────────────────────────────────────┘
```

Responsibilities:

- **Events controller.** Runs after the request is authenticated. Checks read permission, subscribes through the
  events service, sends the `200` headers immediately, and writes SSE frames and keep-alive lines.
- **Events service.** Checks that the package exists, enforces the stream lifetime and JWT expiry, checks read access
  and personal access token validity in PostgreSQL per publication, checks JWT revocation in Olric for JWT streams, and
  maps each publication to `new-version` or `new-revision`.
- **Subscription registry.** An in-memory map on each backend instance from package ID to its open streams. Each stream
  keeps a buffered event channel, the principal ID, and, for a personal access token stream, the token hash.
- **Topic listeners.** Two listeners per backend instance: one on `version-published` and one on `package-lifecycle`.
  For each `version-published` message, the listener takes the package's open streams without those whose principal ID
  matches `CreatedBy` and hands them to the events service, which checks access and performs a non-blocking send to the
  allowed streams in the background. If a stream buffer is full, the event is dropped for that slow stream. For each
  `package-lifecycle` message, the listener closes all open streams for that package ID and any descendant whose ID
  starts with `<packageId>.`.
- **Notification sender.** Attempts to publish `version-published` messages synchronously after a version is saved,
  before scheduling dependent changelog builds. The message includes the `Status` and `CreatedBy` fields;
  `api-linter-service` unmarshals into its own struct and ignores unknown fields. Also publishes `package-lifecycle`
  messages asynchronously after a package or dashboard move succeeds or a package, dashboard, group, or workspace is
  deleted.
- **UI nginx.** Proxies the endpoint without compression or buffering and limits concurrent streams per UI replica.

## 3. Flows

### 3.1 Opening a stream

```mermaid
sequenceDiagram
    participant P as Portal
    participant N as UI nginx
    participant C as Events controller
    participant E as Events service
    participant R as Subscription registry
    participant DB as PostgreSQL

    P->>N: GET /api/v1/packages/{packageId}/events
    N->>C: pass without buffering
    C->>DB: check read permission
    C->>E: subscribe to packageId
    E->>DB: check package existence
    E->>R: register stream for packageId
    C-->>P: 200 OK with SSE headers (no initial event)
    loop while the stream is open
        C-->>P: keep-alive line every 25 seconds
    end
```

### 3.2 Publication of a version or revision

```mermaid
sequenceDiagram
    participant B as Builder
    participant S as Backend 1 (publication)
    participant DB as PostgreSQL
    participant O as Olric
    participant T as Backend 2 (topic listener)
    participant E as Backend 2 (events service)
    participant C as Backend 2 (events controller)
    participant P as Portal

    B->>S: build result
    S->>DB: save version and its comparison data
    S--)DB: schedule async activity history write
    S->>O: publish message on version-published (best effort)
    O->>T: message (before publish returns)
    T--)E: snapshot non-publisher streams, start async delivery
    par Backend 1 finishes request
        S->>DB: enqueue dependent changelog builds (best effort)
        S-->>B: 204 No Content
    and Backend 2 checks access and forwards SSE event
        E->>DB: bulk check read access for subscribed principals
        opt personal access token streams present
            E->>DB: bulk check active personal access tokens
        end
        E->>E: close denied streams, enqueue event on allowed streams
        opt JWT stream
            E->>O: check JWT revocation
        end
        E->>C: send new-version or new-revision event
        C-->>P: SSE frame
    end
```

Olric also delivers the message to the publishing instance, so streams attached to Backend 1 receive the event the
same way.

### 3.3 End of a stream

The server closes a stream in the cases below. After that, the client reconnects.

| Why the server closes the stream | Response to the reconnect request |
|----------------------------------|-----------------------------------|
| The stream reached its maximum lifetime of 30 minutes | `200` and a new stream |
| The JWT that opened the stream expired | `401`; after the session refreshes, `200` and a new stream |
| The JWT or API key was revoked, or the personal access token was deleted or expired (checked on the next event) | `401` |
| The caller lost read permission for the package (checked on the next event) | `404` for a user or personal access token, `403` for an API key |
| The package or dashboard was moved or renamed | `301` to the new package ID |
| The package or dashboard was deleted, directly or together with its parent group or workspace | `404` |
| The backend instance stopped or restarted | `200` and a new stream from another instance |

## 4. HTTP contract

```text
GET /api/v1/packages/{packageId}/events
```

Request:

- Authentication is the same as for other endpoints: the `apihub-access-token` session cookie, a bearer JWT, an API
  key, or a personal access token.
- The caller needs read permission for the package, as for `GET /api/v2/packages/{packageId}`.

Response `200`, `Content-Type: text/event-stream; charset=utf-8`:

```text
event: new-version
data: {"version":"2026.4","revision":1,"status":"draft"}

: ping

event: new-revision
data: {"version":"2026.3","revision":4,"status":"release"}
```

- `new-version` is sent when the published revision is `1`. `new-revision` is sent when the published revision is
  greater than `1`.
- Each `data:` line is a JSON object with `version` (string), `revision` (integer, at least 1), and `status`
  (`draft` or `release`).
- A stream does not receive publications made by the user or API key that opened it. A publication made with a personal
  access token counts as made by the token's owner; publications made with an API key still reach user sessions.
- No initial event is sent on connect; headers are flushed immediately.
- `: ping` is a keep-alive comment sent every 25 seconds without an event. It keeps proxies from closing an idle
  stream and lets the client detect a broken connection.
- The server ends a stream after 30 minutes at most, or earlier when the JWT expires.

Backend errors (`401`, `403`, `404`, `500`) are returned before the stream starts as a standard JSON error body. `301`
is a redirect without a body, and `503` comes from the UI proxy stream limit without the API error body:

| Status | Code | When |
|--------|------|------|
| `301` | none | The package was moved; `Location` points to the new package ID |
| `401` | none | The request has no valid credentials |
| `403` | `1900` | The API key's roles do not include read permission for the package |
| `404` | `22` | The package does not exist, or the user has no read permission for it |
| `500` | standard | Internal server error before streaming starts |
| `503` | none | Returned by UI nginx when its concurrent stream limit is reached |

## 5. Event delivery between instances

`portal-backend` uses two Olric DTopics to fan out events across instances:

- `version-published`: carries version and revision publications. `portal-backend` forwards them to open SSE streams,
  and `api-linter-service` creates a lint task for each message.
- `package-lifecycle`: carries package lifecycle notifications with two event types, `package-moved` and
  `package-deleted`. Each `portal-backend` instance closes open streams for the notified package ID and its
  descendants. `api-linter-service` registers a listener on this topic that does nothing because Olric returns an
  error to the publisher if any cluster member has no listener for the topic.

When a message is published on either topic, Olric attempts to send it to the cluster members the publisher knows at
that moment, and each receiving member invokes its local listeners.

Two rules follow from how Olric DTopic works:

- **Backend listeners return immediately.** The publisher waits until all member listeners return, so the
  `version-published` listener only snapshots the package's non-publisher streams from the in-memory registry and hands
  delivery off to a background goroutine, and the `package-lifecycle` listener only closes matching streams and removes
  them from the registry. Access checks happen outside the listener in the events service, and network writes happen in
  the controller.
- **Lifecycle publishes run asynchronously.** Olric waits for every cluster member and takes no context, so
  `package-lifecycle` messages are published in a background goroutine. Delete requests and transition status updates
  do not wait for cluster delivery.

Delivery is best effort. Olric does not store messages and sends only to the cluster members the publisher knows at
the moment of publication:

- A backend instance that has just started (before its listeners are registered or before peers learn about it), did
  not answer the publisher's request, or was removed from the cluster misses the message.
- The publisher logs a publish error and does not retry.
- If a bulk access check query fails or reaches its 30-second timeout, the backend logs one error, skips the event, and
  keeps open streams connected so clients do not reconnect at once against a failing database.
- A missed notification is accepted by design: for `version-published`, the user misses a toast; for
  `package-lifecycle`, an open stream stays open until its 30-minute lifetime or JWT expiry.

## 6. Security

- **At connect.** The request is authenticated like any other. The controller checks read permission for the package,
  and the events service verifies that the package exists (so a sysadmin or an all-packages API key gets `404` code
  `22`, or `301` if moved, for a missing package). A regular user without read permission gets `404` code `22`, so
  private packages are not revealed and no subscription is created.
- **Delivery by subscription.** Events are routed only to streams subscribed to that `packageId`. There is no global
  firehose stream that clients filter. Skipping the publishing principal's streams suppresses redundant notifications
  and is not an access control.
- **Before every event.** For each publication, the events service checks read access for all subscribed principals of
  the package except the publisher in one PostgreSQL query. A user, or the owner of a personal access token, needs read
  permission through a default role or a member role of the package or its ancestors, or the system administrator role,
  which is read from the database and not from the JWT. An API key must not be revoked and needs the system
  administrator role, or read permission and a scope that covers the package. If any stream was opened with a personal
  access token, a second PostgreSQL query checks that those tokens are not deleted or expired. The events service closes
  the streams that fail either check, without the event and without the events that still wait in their buffers. For a
  stream opened with a JWT, it also checks in Olric that the JWT is not revoked before it sends the event, and closes
  the stream if the JWT is revoked or the check fails. For an idle stream, lost permission or an invalid credential is
  detected when the next event arrives.
- **Stream lifetime.** No stream lives longer than 30 minutes, matching the 30-minute streaming write deadline. A
  stream opened with a JWT also closes when the JWT expires.
- **Minimal payload.** Events contain only `version`, `revision`, and `status`. The Portal fetches full version data
  through ordinary authenticated requests.

## 7. Operational concerns

### 7.1 Request path

| Layer | Setting for the package events endpoint |
|-------|-----------------------------------------|
| Backend response compression | Off, so events are not held in the compression buffer |
| Backend write deadline | 30-minute streaming write deadline instead of the 5-minute default |
| Backend request timeout | Exempt (`RequestTimeoutMiddleware` skips the route) |
| UI nginx | Served by a dedicated streaming location with compression and buffering off |
| UI nginx stream limit | `limit_conn package_events ${PACKAGE_EVENTS_STREAM_LIMIT}` in that location |
| Ingress | No change: `: ping` every 25 seconds stays within existing idle timeouts |

The backend sets no stream count limit; UI nginx enforces the cap per UI replica.

### 7.2 Parameters

| Parameter | Value |
|-----------|-------|
| Keep-alive interval | 25 seconds |
| Maximum stream lifetime | 30 minutes, or JWT expiry if earlier |
| Per-stream channel buffer | 10 events (drops new events when full) |
| Bulk access check timeout | 30 seconds |
| Stream limit per UI nginx replica | 1000 by default (`PACKAGE_EVENTS_STREAM_LIMIT` / `qubershipApihubUi.env.packageEventsStreamLimit`) |
| UI nginx `worker_connections` | 4096; one SSE stream holds two nginx connections |

### 7.3 Metrics

The backend exposes two Prometheus metrics:

- `apihub_package_events_open_streams` (gauge): current number of open package events streams on the instance.
- `apihub_package_events_sent_total` (counter): total publication events written to package events streams.

### 7.4 Upgrade

Upgrade `portal-backend` in a maintenance window with no publication running. The feature has no mixed-version
compatibility mode between instances with and without the `Status` and `CreatedBy` fields in `PublishNotification`.
Upgrade `api-linter-service` in the same window, because an instance without the `package-lifecycle` listener causes
every publish to that topic to log an error.

## 8. Limitations

- **No replay on reconnect.** Publications that happen while a client is disconnected or reconnecting are not
  replayed.
- **Deleted versions are not signaled.** Only version and revision publications emit events.

## 9. References

- Issue: [#1060](https://github.com/Netcracker/qubership-apihub/issues/1060)
- Functional design (UI): `DI-Portal-GF-011` ([PR #1107](https://github.com/Netcracker/qubership-apihub/pull/1107))
- OpenAPI: [`APIHUB_API_internal.yaml`](../../../backend/portal-backend/docs/api/APIHUB_API_internal.yaml), operation
  `streamPackageEvents`
