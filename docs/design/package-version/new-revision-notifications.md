# New revision notifications

Audience: backend engineers who implement or maintain the feature, and frontend engineers who integrate the Portal
with it.

Scope: the backend solution and the contract between the Portal and the backend. Where and how the Portal shows the
notification is out of scope. Wire-level details are in
[`APIHUB_API_internal.yaml`](../../../backend/portal-backend/docs/api/APIHUB_API_internal.yaml), operation
`streamVersionEvents`.

## 1. Problem and solution

A user has a package version page open. Someone publishes a new revision of that version. The page has to learn about
it at once, so that it can offer the new revision. Today the page polls: every 5 minutes it requests the version again
and compares revision numbers.

The solution replaces the poll with a signal from the server:

- **The page holds one SSE stream for the version it shows.** SSE is a plain HTTP `GET` whose response the server
  keeps open and extends as events happen. The flow is one-way, so a two-way channel is not needed, and an ordinary
  HTTP request works with the existing authentication. The stream URL names the package and the version, so any
  backend instance can serve it and no instance keeps subscription state apart from the stream.
- **The first event of every stream is the latest revision number, read from the database.** A page is therefore up to
  date after every connect, whatever happened before it.
- **A publication reaches every backend instance through the existing Olric topic `version-published`.** Olric is the
  in-memory cluster library that `portal-backend` and `api-linter-service` already use. The backend already publishes
  one message to this topic for every published revision, and Olric delivers it to every member of the cluster. Each
  backend instance writes the new revision number to the streams that follow that version.
- **A stream exists only on an instance that receives the topic messages.** An instance accepts streams when the
  cluster knows it, and closes them when it finds that it dropped out of the cluster. The page then connects again
  and is brought up to date by the first event.

## 2. Architecture overview

```text
┌───────────────────────────┐                  ┌───────────────────────────┐
│ Portal (browser)          │                  │ Builder                   │
│ open version page         │                  │ sends a build result      │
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
│  Events service         accepts the stream, writes events and pings      │
│  Subscription registry  package and version → open streams               │
│  Topic listener         passes the new revision to the streams           │
│  Event sender           publishes the message after a revision is saved  │
│  Readiness monitor      decides whether the instance may hold streams    │
└───────┬──────────────────────────────────────┬───────────────────────────┘
        │ revisions, permissions               │ publish and receive
        ▼                                      ▼
┌───────────────────┐        ┌─────────────────────────────────────────────┐
│ PostgreSQL        │        │ Olric cluster, topic "version-published"    │
└───────────────────┘        │ members: every portal-backend instance and  │
                             │ every api-linter-service instance           │
                             └──────────────────────┬──────────────────────┘
                                                    │ the same message
                                                    ▼
                             ┌─────────────────────────────────────────────┐
                             │ api-linter-service (not changed)            │
                             └─────────────────────────────────────────────┘
```

Responsibilities:

- **Events service.** Authenticates the request, checks read permission, subscribes the stream, sends the first
  event from the database, and then writes events and keep-alive lines. It is the only component that writes to a
  stream.
- **Subscription registry.** An in-memory map of one instance: package and version to the open streams that follow
  them.
- **Topic listener.** One function per instance, registered on the topic. For a received message it finds the streams
  of that package and version in the registry and passes the new revision number to each of them. It does not write
  to the network: the events service sends the event.
- **Event sender.** Publishes the message to the topic after a revision is saved.
- **Readiness monitor.** Tracks whether the instance is a member of the cluster that the other members know.
- **UI nginx.** Passes the stream without compression and buffering, and limits the number of streams.

The linter keeps its listener and its behavior. The message format of the topic does not change.

## 3. Flows

### 3.1 Opening a stream

```mermaid
sequenceDiagram
    participant P as Portal page
    participant N as UI nginx
    participant E as Events service
    participant R as Subscription registry
    participant DB as PostgreSQL

    P->>N: GET version events
    N->>E: pass without buffering
    E->>E: authenticate the request
    alt the instance is not ready
        E-->>P: 503 with Retry-After
    else the instance is ready
        E->>DB: check read permission and that the version exists
        E->>R: subscribe the stream to the package and version
        E->>DB: read the latest revision
        E-->>P: 200 and the first event, latest-revision 4
        loop while the stream is open
            E-->>P: keep-alive line every 25 seconds
        end
    end
```

The events service subscribes first and reads the database second. A revision published between the two steps is then
either returned by the read or delivered through the subscription. In the opposite order it would be missed.

### 3.2 Publication of a revision

```mermaid
sequenceDiagram
    participant B as Builder
    participant S as Backend 1, publication
    participant DB as PostgreSQL
    participant O as Olric topic
    participant L as Linter
    participant T as Backend 2, topic listener
    participant E as Backend 2, events service
    participant P as Portal page

    B->>S: build result
    S->>DB: save revision 5
    S-->>B: response
    S->>O: publish the message in the background
    O->>L: message
    O->>T: message
    T->>E: pass revision 5 to the streams of the package and version
    E->>E: check that access is still allowed
    E-->>P: event latest-revision 5
```

Olric also delivers the message to the instance that published it, so a stream on the publishing instance gets its
event the same way.

Inside one stream the events service sends an event only when its number is greater than the last number it sent. A
repeated or late message therefore produces no event.

### 3.3 End of a stream

The server ends a stream in the cases below. After that the page sends the request again.

| Why the server ends the stream | Response to the new request |
|--------------------------------|-----------------------------|
| The stream reached its maximum lifetime of 30 minutes | `200` and a new stream |
| The JWT that opened the stream expired | `401`; after the page refreshes its session, `200` and a new stream |
| The JWT was revoked | `401` |
| The user lost read permission for the package | `404` |
| The instance dropped out of the Olric cluster | `200` and a new stream from another instance, or `503` if the request reaches the same instance |
| The instance stopped or restarted | `200` and a new stream from another instance |

## 4. HTTP contract

```text
GET /api/v1/packages/{packageId}/versions/{version}/events
```

Request:

- `version` is the version name. A revision suffix is ignored: `1.0@3` is handled as `1.0`, because a stream always
  follows the whole version.
- Authentication is the same as for other endpoints: the session cookie of the Portal, a bearer JWT, an API key, or
  a personal access token.
- The user needs read permission for the package, as for `GET /api/v3/packages/{packageId}/versions/{version}`.

Response `200`, `Content-Type: text/event-stream; charset=utf-8`:

```text
event: latest-revision
data: {"revision":4}

: ping

event: latest-revision
data: {"revision":5}
```

- There is one event type, `latest-revision`. Its data has one field, `revision`: the number of the latest revision of
  the version.
- An event states the current fact, "the latest revision is N". The page compares the number with the revision it
  shows.
- The first event is sent as soon as the stream is accepted. Later events are sent when a revision is published.
- `: ping` is a keep-alive line, sent every 25 seconds without an event. It keeps proxies from closing an idle stream
  and lets the page detect a dead one.
- The server ends a stream after 30 minutes at most. The client then sends the request again.

Errors are returned before the stream starts, as the usual JSON error body:

| Status | Code | When |
|--------|------|------|
| `301` | none | The package was moved; `Location` is set, as for the version `GET` |
| `400` | `6` | The `version` path parameter cannot be unescaped |
| `401` | none | The request has no valid credentials |
| `403` | `1900` | The API key's roles do not include read permission for the package |
| `404` | `22` | The package does not exist, or the user has no read permission for it |
| `404` | `49` | The version does not exist or has no published revision |
| `503` | `8900` | The instance is not ready to hold streams; the response has `Retry-After` |

The `debug` field of the `503` response names the reason: Olric has not started, the listener is not registered, or
some members do not list the instance. The backend returns `debug` only where debug output is enabled, so it writes
the same reason to its log.

## 5. Event delivery between instances

### 5.1 The topic

Olric delivers a topic message to every member of the cluster, and each member calls every listener registered on it.
One published message therefore reaches all backend instances and the linter. A listener is local to its instance, so
a listener in the backend does not change what the linter receives.

Two rules follow from how the topic works:

- **The backend listener returns at once.** The publisher waits until the listeners of all members return. The
  listener only passes the revision number to the streams in memory; the events service does the network and
  database work.
- **Only publication events go to this topic.** The linter creates a lint task from every message. Another kind of
  event needs another topic.

Delivery is best effort. Olric does not store messages, and it sends a message only to the members that the publisher
knows at that moment. An instance misses a message if it has just started, if it does not answer, or if the cluster
removed it for a while. Sections 5.2 to 5.4 cover these cases. The first event from the database covers every case in
which the stream itself ends.

### 5.2 Sending the message

The event sender publishes the message in the background, after the revision is saved:

- Publication does not wait for the other cluster members. A member that does not answer would otherwise delay the
  response to the builder.
- Each message is sent on its own, so a slow send does not delay the next message.
- If the send fails with a network error, the sender repeats it with the same event ID. The error stops when the
  member answers or when the cluster removes it. A 3-minute limit prevents an endless loop.

A repeated message is safe. The linter has a unique index on the event ID and skips a duplicate. A stream ignores a
revision number that it has already sent.

The sender and the listener start when Olric is ready, and keep trying until they succeed.

### 5.3 Instance readiness

An instance accepts a stream only when all three conditions hold:

1. Olric has started on the instance.
2. The topic listener is registered.
3. Every other member of the cluster lists this instance as a member.

Until then the events endpoint answers `503`. Other endpoints are not affected.

The third condition is needed because a publisher sends a message only to the members it knows. A new instance has
its listener ready before the other members learn about it, and a message published in between does not reach it. The
instance checks the condition by asking each member for its member list. A member that does not answer is skipped.

### 5.4 Leaving the cluster

A running instance can lose its place in the cluster while its streams stay open: the other members remove it, stop
sending it messages, and later add it back. When the instance detects this, it closes all its streams and accepts new
ones only after the three conditions hold again. The pages connect again, most of them to healthy instances.

Olric does not tell an instance that it was removed, so the readiness monitor uses three signals:

| Signal | Case it covers |
|--------|----------------|
| A member disappeared from the instance's own member list without confirmation from the remaining members | The instance lost the network to the other members |
| A timer that fires every second fired more than 3 seconds late | The process was paused, for example by a long garbage collection or CPU throttling |
| A periodic check found a member that does not list this instance | The other members lost this instance, but it still reaches them |

When a member disappears from the instance's own member list, the monitor uses the member lists returned by the
remaining members in the same check. If at least one remaining member answered and no answer lists the disappeared
member, the remaining members confirm that it left the cluster and the streams stay open. If an answer still lists
the disappeared member, or if no remaining member exists or answers, the instance closes all its streams.

## 6. Security

- **At connect.** The events service authenticates the user and checks read permission for the package. A user
  without read permission gets `404` with code `22`, so a private package is not revealed, and no subscription is
  created.
- **Delivery by subscription.** An event is written only to the streams that follow that package and version. There is
  no stream of all events that a client filters.
- **Before every event.** The events service checks again that the user still has read permission and, for a JWT,
  that the token is not revoked. If a check fails, it sends nothing and closes the stream. The permission check is
  one query per stream per event, the same query that every ordinary request to a package runs.
- **Stream lifetime.** No stream lives longer than 30 minutes, the same limit as for the AI chat stream. A stream
  opened with a JWT also ends when that JWT expires. A new stream goes through authentication again, so an API key
  or a personal access token that was revoked stops working when its stream reaches the limit.
- **Event content.** An event carries only a revision number. The page loads everything else with ordinary requests,
  which check permissions again.

## 7. Operational concerns

### 7.1 Request path

A long-lived response needs the same exceptions that the AI chat stream has:

| Layer | Setting for the events endpoint |
|-------|---------------------------------|
| Backend response compression | Off, so that events are not held in the compression buffer |
| Backend write deadline | The 30-minute streaming deadline of the AI chat stream instead of the 5-minute deadline of an ordinary response |
| Backend request timeout | Not applied |
| UI nginx | Served by the streaming location: compression and buffering are off |
| UI nginx stream limit | `limit_conn` on the endpoint |
| Ingress | No change: the keep-alive line keeps the stream within the existing 3600-second timeouts |

The backend sets no limit on the number of streams. The limit is in nginx, which receives every request first.

### 7.2 Parameters

| Parameter | Value |
|-----------|-------|
| Keep-alive interval | 25 seconds |
| `Retry-After` of the `503` response | 5 seconds |
| Limit for repeating a failed send | 3 minutes |
| Pause between repeated sends | 5 seconds |
| Interval of the periodic membership check | 5 seconds |
| Stream limit per UI nginx instance | 1000 by default, set by an environment variable of the UI image |
| UI nginx `worker_connections` | 4096; one stream holds two nginx connections |
| Maximum stream lifetime | 30 minutes; a stream opened with a JWT ends earlier if the JWT expires |

### 7.3 Metrics

The backend exposes the number of open streams, the number of events sent, the number of failed sends, and the
readiness state of the instance.

### 7.4 Upgrade

An upgrade is done in a maintenance window, with no publication running. The feature has no mode for a cluster of old
and new instances.

## 8. Limitations

- **Only publication is signaled.** A page learns about a deleted revision or version on its next connect.
- **A crash between saving the revision and sending the message loses the message.** Pages learn the revision on their
  next connect.
- **A short removal from the cluster can go unnoticed.** If the other members remove an instance and add it back
  between two membership checks, and the instance was neither paused nor cut off, its streams miss the events of that
  interval. Those pages catch up when their stream reaches its maximum lifetime.
- **A group of two or more members that is cut off from the rest can keep its streams open.** Its members confirm
  to each other that the others left, so the streams miss the publications made outside the group until each
  stream reaches its maximum lifetime.

## 9. Open questions

- **Message after a failed changelog step.** After a revision is saved, the publication code creates changelog rebuild
  tasks and sends the message only if that step succeeds. If the step fails, the revision exists but pages get no
  event and the linter does not check the revision. Sending the message before that step fixes both, but it changes
  what the linter receives, so it is decided separately.
- **Periodic check against the database.** A stream that missed an event catches up only when it ends, which can take
  up to 30 minutes (see [Limitations](#8-limitations)). Decide whether each instance also needs a background job
  that reads the latest revisions of the versions with open streams more often than that and sends an event where
  the number changed.

## 10. References

- Issue: [#1060](https://github.com/Netcracker/qubership-apihub/issues/1060).
- OpenAPI: [`APIHUB_API_internal.yaml`](../../../backend/portal-backend/docs/api/APIHUB_API_internal.yaml), operation
  `streamVersionEvents`.
