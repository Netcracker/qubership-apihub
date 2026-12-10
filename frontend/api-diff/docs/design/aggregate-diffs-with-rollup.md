# Cycle-complete diff rollup in `aggregateDiffsWithRollup`

**Status:** Implemented (closes [issue #1140](https://github.com/Netcracker/qubership-apihub/issues/1140))  
**Source:** [`src/utils.ts`](../../src/utils.ts)  
**Tests:** [`test/utils.test.ts`](../../test/utils.test.ts)

## Context and consumer contract

`apiDiff` compares two normalized API specifications (such as OpenAPI, AsyncAPI, GraphAPI, or DDL documents) and
returns a merged JavaScript object graph. When a property or array item changes, `apiDiff` attaches a map of `Diff`
records on the owning object under a metadata key (typically `DIFF_META_KEY`). Because resolved `$ref` schemas can
refer back to ancestor objects, the merged graph can contain cycles.

Downstream consumers (such as `api-doc-viewer` for collapsed row markers and combiner option dots, and `api-processor`
for per-operation change summaries) need to know which diffs occur anywhere inside a given subtree without re-traversing
the entire graph on every read. `aggregateDiffsWithRollup(obj, diffProperty, aggregatedDiffProperty)` computes that
bottom-up rollup once in place:

- **Non-object root:** returns `undefined` without modifying the input.
- **In-place mutation:** for every reachable object that has own diffs or reaches at least one descendant diff, sets
  `target[aggregatedDiffProperty]` to a `Set<Diff>` containing all reachable diffs.
- **Zero-diff cleanup:** if a reachable object has no own diffs and no reachable descendant diffs, deletes any
  pre-existing `target[aggregatedDiffProperty]` property so re-running after diffs change never leaves stale data.
- **Parent-owned add/remove diffs:** adding or removing an object itself is recorded under `parent[diffProperty][key]`
  on the parent object, not on the added or removed object itself. Callers that need whole-node add/remove diffs read
  them from the parent.
- **Read-only `Set<Diff>` contract:** callers must not mutate returned or attached `Set<Diff>` instances. Single-child
  chains and multi-node cycles intentionally share the same `Set<Diff>` reference to avoid redundant allocations.
- **Return value:** returns the `Set<Diff>` rolled up for `obj`, or `undefined` when no diffs are reachable from `obj`.

## Problem (previous implementation)

Previously, `aggregateDiffsWithRollup` walked the merged document depth-first using a single `visited` `Set` and
assigned `obj[aggregatedDiffProperty]` after visiting all children. It did not distinguish an ancestor still on the DFS
call stack from a node whose traversal had already finished.

When a cycle back-edge reached an in-progress ancestor, `visited.has(ancestor)` returned `true` while
`ancestor[aggregatedDiffProperty]` was still `undefined`. Every intermediate object between the cycle entry and the
back-edge then finished without the ancestor's own diffs or sibling branches' diffs. In `api-doc-viewer`, this dropped
change summary markers on circular JSON Schema combiner options and collapsed intermediate rows; in `api-processor`, it
made operation rollups depend on DFS traversal order when two operations referenced mutually cyclic schemas.

## Legend

### ISO 5807 flowchart symbols

The diagrams below follow ISO 5807 (Information processing — Documentation symbols and conventions for data, program
and system flowcharts):

| ISO 5807 symbol | Mermaid syntax | Meaning |
| --- | --- | --- |
| Terminator | `(["..."])` | Entry point, exit point, or return statement |
| Data (Input/Output) | `[/"..."/]` | Function parameters or returned output |
| Preparation | `{{"..."}}` | Initialization of state variables or loop inputs before processing |
| Process | `["..."]` | Concrete assignment, collection update, or property mutation |
| Predefined process | `[["..."]]` | Call to a named function, recursive subroutine, or sub-flowchart |
| Decision | `{"..."}` | Boolean predicate or multi-way branch; every outgoing edge carries its condition |
| Connector | `(("..."))` | On-page junction merging multiple flowlines into a shared step |

### Parameters and constants

| Identifier | Kind | Type / value | Description |
| --- | --- | --- | --- |
| `obj` | Parameter | `unknown` | Root value passed to `aggregateDiffsWithRollup` (typically a merged document or schema object). |
| `diffProperty` | Parameter | `PropertyKey` | Metadata key holding own diffs on an object (a map `{ [key]: Diff }`, typically `DIFF_META_KEY`). |
| `aggregatedDiffProperty` | Parameter | `PropertyKey` | Metadata key where rolled-up `Set<Diff>` results are stored (typically `DIFFS_AGGREGATED_META_KEY`). |
| `ROLLUP_NODE_FINISHED` | Constant | `-1` | Sentinel stored in `nodeIndex` once an object's SCC is finalized and popped from `stack`. |

### Shared DFS state variables

These variables live in `aggregateDiffsWithRollup` and are shared across all recursive calls to `dfs`:

| Identifier | Type | Description |
| --- | --- | --- |
| `nextIndex` | `number` | Monotonic counter assigning each newly discovered object a unique non-negative DFS discovery index. |
| `nodeIndex` | `Map<Record<PropertyKey, unknown>, number>` | Visit state per object: absent (`undefined`) = unvisited; `>= 0` = discovery index while on `stack`; `ROLLUP_NODE_FINISHED` (`-1`) = SCC finalized. |
| `stack` | `Record<PropertyKey, unknown>[]` | Tarjan's SCC stack holding active DFS nodes and unfinished SCC members waiting for their SCC root to close. |
| `rolledUp` | `Map<Record<PropertyKey, unknown>, Set<Diff>>` | Call-local map of finalized non-empty `Set<Diff>` results produced during the current invocation, isolating the run from any stale `aggregatedDiffProperty` left by earlier calls. |

### Per-call `dfs(current)` variables

| Identifier | Type | Description |
| --- | --- | --- |
| `current` | `Record<PropertyKey, unknown>` | Object or array currently visited by `dfs`. |
| `vIndex` | `number` | Discovery index assigned to `current` when `dfs(current)` starts (`nextIndex++`). |
| `lowlink` | `number` | Smallest discovery index reachable from `current` through tree edges and back-edges to nodes still on `stack`. |
| `childValues` | `unknown[]` | Direct values of `current`: `current` itself when `Array.isArray(current)` is `true`, otherwise `Object.values(current)`. |
| `child` | `unknown` | Current element iterated from `childValues` (or `memberValues`). |
| `childState` | `number \| undefined` | Value of `nodeIndex.get(child)` before descending into `child`. |
| `childLowlink` | `number` | Return value of `dfs(child)`. |
| `childRollup` | `Set<Diff> \| undefined` | Finalized rollup read from `rolledUp.get(child)`. |
| `childrenDiffs` | `Set<Diff>[]` | Non-empty finalized child rollups collected during `dfs(current)`; used only if `current` closes as a singleton SCC. |

### SCC finalization variables

| Identifier | Scope | Type | Description |
| --- | --- | --- | --- |
| `hasOwnDiffs` | Singleton SCC | `boolean` | Result of `hasAnyOwnDiff(current, diffProperty)`. |
| `childDiffs` | Singleton SCC | `Set<Diff>` | Current element iterated from `childrenDiffs` while building `aggregatedDiffs`. |
| `aggregatedDiffs` | Singleton SCC | `Set<Diff>` | Newly allocated union of `childrenDiffs` and own diffs of `current`. |
| `singleChildDiffs` | Singleton SCC | `Set<Diff>` | Sole entry of `childrenDiffs` reused directly when `current` has no own diffs and `childrenDiffs.length === 1`. |
| `sccStart` | Multi-node SCC | `number` | Index in `stack` where `current` sits; used to slice all SCC members off the top of `stack`. |
| `sccMembers` | Multi-node SCC | `Record<PropertyKey, unknown>[]` | All objects belonging to the closed SCC (`stack.splice(sccStart)`). |
| `sccSet` | Multi-node SCC | `Set<Record<PropertyKey, unknown>>` | Membership lookup set built from `sccMembers` to separate internal cycle edges from external children. |
| `member` | Multi-node SCC | `Record<PropertyKey, unknown>` | Current object iterated from `sccMembers`. |
| `memberHasOwnDiffs` | Multi-node SCC | `boolean` | Result of `hasAnyOwnDiff(member, diffProperty)` while scanning `sccMembers`. |
| `memberValues` | Multi-node SCC | `unknown[]` | Direct values of `member` (`Array.isArray(member) ? member : Object.values(member)`). |
| `externalSets` | Multi-node SCC | `Set<Set<Diff>>` | Distinct non-empty finalized `Set<Diff>` rollups reachable from `sccMembers` via children outside `sccSet`. |
| `externalSet` | Multi-node SCC | `Set<Diff>` | Current element iterated from `externalSets` while building `mergedDiffs`. |
| `sccHasOwnDiffs` | Multi-node SCC | `boolean` | `true` if at least one `member` in `sccMembers` has own diffs under `diffProperty`. |
| `sccRollup` | Multi-node SCC | `Set<Diff> \| undefined` | Final `Set<Diff>` assigned to every `member` in `sccMembers`, or `undefined` if the SCC has no reachable diffs. |
| `singleExternalSet` | Multi-node SCC | `Set<Diff>` | Sole entry of `externalSets` reused directly when `!sccHasOwnDiffs` and `externalSets.size === 1`. |
| `mergedDiffs` | Multi-node SCC | `Set<Diff>` | Newly allocated union of all sets in `externalSets` and all own diffs across `sccMembers`. |

### Functions and helper subroutines

| Function | Description |
| --- | --- |
| `aggregateDiffsWithRollup(obj, diffProperty, aggregatedDiffProperty)` | Public entry point. Initializes traversal state, invokes `dfs(obj)`, and returns `rolledUp.get(obj)`. |
| `dfs(current)` | Recursive Tarjan DFS step. Explores `current`, updates `lowlink`, finalizes the SCC when `lowlink === vIndex`, and returns `lowlink`. |
| `isObject(value)` | Returns `true` when `typeof value === 'object' && value !== null` (covers plain objects and arrays). |
| `hasAnyOwnDiff(target, diffProperty)` | Returns `true` if `diffProperty in target`, `target[diffProperty]` is an object, and it contains at least one own enumerable key whose value is not `undefined`. |
| `addOwnDiffs(target, diffProperty, out)` | Copies every defined own enumerable `Diff` value from `target[diffProperty]` into `out`. |

## Algorithm

`aggregateDiffsWithRollup` runs a single-pass Tarjan's Strongly Connected Components (SCC) traversal with a fast path
for singleton SCCs. In a directed graph, two nodes belong to the same SCC if and only if each is reachable from the
other; consequently, every node in an SCC reaches the exact same set of diffs (the union of own diffs inside the SCC
and finalized rollups of all external children leaving the SCC).

Key mechanics:

1. **Three-state tracking in `nodeIndex`:** Every object starts unvisited (`undefined`), receives a non-negative
   discovery index `vIndex` when pushed onto `stack`, and transitions to `ROLLUP_NODE_FINISHED` (`-1`) only after its
   entire SCC is finalized. Returning `lowlink` directly from `dfs(current)` avoids allocating separate `lowlink` or
   `onStack` maps.
2. **Deferred finalization inside cycles:** If `lowlink < vIndex` after inspecting all children of `current`, some
   descendant reached an earlier ancestor still on `stack`. `current` is not the SCC root, so it stays on `stack`
   without writing `aggregatedDiffProperty` and returns `lowlink` to its caller.
3. **SCC root detection (`lowlink === vIndex`):** When `lowlink === vIndex`, `current` is the root of a maximal SCC.
   - **Singleton SCC fast path (`stack[stack.length - 1] === current`):** Applies to every acyclic node and to a 1-node
     self-loop (`a.self = a`) with no other cycle members. Because no other node sits above `current` on `stack`, all
     non-self children have already finished and been collected in `childrenDiffs`. When `current` has no own diffs and
     exactly one non-empty child rollup, `current` reuses that `Set<Diff>` reference directly.
   - **Multi-node SCC path (`stack[stack.length - 1] !== current`):** Pops `current` and every node above it on `stack`
     into `sccMembers` and marks all of them `ROLLUP_NODE_FINISHED`. Every child `child` of any `member` with
     `!sccSet.has(child)` is guaranteed to be `ROLLUP_NODE_FINISHED` already (otherwise `member` would have reached a
     node deeper on `stack` with index `< vIndex`, contradicting `lowlink === vIndex`). Scanning `sccMembers` therefore
     gathers all own diffs and all finalized external child rollups into one shared `sccRollup`, which is written to
     every member (or clears stale `aggregatedDiffProperty` keys if empty).
4. **Re-run isolation via `rolledUp`:** Reading child rollups from the call-local `rolledUp` map instead of
   `child[aggregatedDiffProperty]` ensures a second invocation on the same mutated graph cannot read stale entries left
   behind by a prior call.

### Flowchart 1: Entry point (`aggregateDiffsWithRollup`)

```mermaid
flowchart TD
    Start(["Start: aggregateDiffsWithRollup"])
    Input[/"Input: obj, diffProperty, aggregatedDiffProperty"/]
    CheckRoot{"isObject(obj)?"}
    RetUndef(["Return undefined"])
    InitState{{"nextIndex = 0; nodeIndex = new Map(); stack = []; rolledUp = new Map()"}}
    CallRootDfs[["dfs(obj)"]]
    Output[/"Output: rolledUp.get(obj)"/]
    EndNode(["End"])

    Start --> Input --> CheckRoot
    CheckRoot -- "No" --> RetUndef
    CheckRoot -- "Yes" --> InitState --> CallRootDfs --> Output --> EndNode
```

### Flowchart 2: Recursive Tarjan DFS (`dfs(current)`)

```mermaid
flowchart TD
    Enter(["Start: dfs(current)"])
    AssignIndex["vIndex = nextIndex++; lowlink = vIndex"]
    MarkOnStack["nodeIndex.set(current, vIndex); stack.push(current)"]
    PrepLoop{{"childrenDiffs = []; childValues = Array.isArray(current) ? current : Object.values(current)"}}
    NextChild{"Next child in childValues?"}
    IsChildObj{"isObject(child)?"}
    ReadState["childState = nodeIndex.get(child)"]
    StateSwitch{"childState"}

    CallChildDfs[["childLowlink = dfs(child)"]]
    CmpChildLow{"childLowlink < lowlink?"}
    SetLowChild["lowlink = childLowlink"]
    CheckChildDone{"nodeIndex.get(child) === ROLLUP_NODE_FINISHED?"}

    CmpBackEdge{"childState < lowlink?"}
    SetLowBack["lowlink = childState"]

    C1(("C1"))
    GetChildRollup["childRollup = rolledUp.get(child)"]
    CheckChildRollup{"childRollup !== undefined and childRollup.size > 0?"}
    PushChildRollup["childrenDiffs.push(childRollup)"]

    CheckSccRoot{"lowlink === vIndex?"}
    RetNonRoot(["Return lowlink"])
    CheckSingleton{"stack[stack.length - 1] === current?"}
    CallSingleton[["Finalize singleton SCC (Flowchart 3)"]]
    CallMulti[["Finalize multi-node SCC (Flowchart 4)"]]
    RetRoot(["Return lowlink"])

    Enter --> AssignIndex --> MarkOnStack --> PrepLoop --> NextChild
    NextChild -- "Yes" --> IsChildObj
    IsChildObj -- "No" --> NextChild
    IsChildObj -- "Yes" --> ReadState --> StateSwitch

    StateSwitch -- "undefined" --> CallChildDfs --> CmpChildLow
    CmpChildLow -- "Yes" --> SetLowChild --> CheckChildDone
    CmpChildLow -- "No" --> CheckChildDone
    CheckChildDone -- "Yes" --> C1
    CheckChildDone -- "No" --> NextChild

    StateSwitch -- "ROLLUP_NODE_FINISHED (-1)" --> C1

    StateSwitch -- ">= 0" --> CmpBackEdge
    CmpBackEdge -- "Yes" --> SetLowBack --> NextChild
    CmpBackEdge -- "No" --> NextChild

    C1 --> GetChildRollup --> CheckChildRollup
    CheckChildRollup -- "Yes" --> PushChildRollup --> NextChild
    CheckChildRollup -- "No" --> NextChild

    NextChild -- "No" --> CheckSccRoot
    CheckSccRoot -- "No" --> RetNonRoot
    CheckSccRoot -- "Yes" --> CheckSingleton
    CheckSingleton -- "Yes" --> CallSingleton --> RetRoot
    CheckSingleton -- "No" --> CallMulti --> RetRoot
```

### Flowchart 3: Finalize singleton SCC

Invoked from Flowchart 2 when `lowlink === vIndex` and `stack[stack.length - 1] === current`.

```mermaid
flowchart TD
    SStart(["Start: Finalize singleton SCC"])
    SPop["stack.pop(); nodeIndex.set(current, ROLLUP_NODE_FINISHED)"]
    SCallHasOwn[["hasOwnDiffs = hasAnyOwnDiff(current, diffProperty)"]]
    SNeedMerge{"hasOwnDiffs or childrenDiffs.length > 1?"}

    SInitSet{{"aggregatedDiffs = new Set()"}}
    SNextChildSet{"Next childDiffs in childrenDiffs?"}
    SAddChildSet["aggregatedDiffs.add(each diff in childDiffs)"]
    SCheckOwn{"hasOwnDiffs?"}
    SCallAddOwn[["addOwnDiffs(current, diffProperty, aggregatedDiffs)"]]
    SCheckSize{"aggregatedDiffs.size > 0?"}
    SWriteNew["current[aggregatedDiffProperty] = aggregatedDiffs; rolledUp.set(current, aggregatedDiffs)"]

    SCheckSingle{"childrenDiffs.length === 1?"}
    SWriteReuse["singleChildDiffs = childrenDiffs[0]; current[aggregatedDiffProperty] = singleChildDiffs; rolledUp.set(current, singleChildDiffs)"]

    D1(("D1"))
    SHasStale{"aggregatedDiffProperty in current?"}
    SDeleteStale["delete current[aggregatedDiffProperty]"]
    SEnd(["End: Return to dfs"])

    SStart --> SPop --> SCallHasOwn --> SNeedMerge
    SNeedMerge -- "Yes" --> SInitSet --> SNextChildSet
    SNextChildSet -- "Yes" --> SAddChildSet --> SNextChildSet
    SNextChildSet -- "No" --> SCheckOwn
    SCheckOwn -- "Yes" --> SCallAddOwn --> SCheckSize
    SCheckOwn -- "No" --> SCheckSize
    SCheckSize -- "Yes" --> SWriteNew --> SEnd
    SCheckSize -- "No" --> D1

    SNeedMerge -- "No" --> SCheckSingle
    SCheckSingle -- "Yes" --> SWriteReuse --> SEnd
    SCheckSingle -- "No" --> D1

    D1 --> SHasStale
    SHasStale -- "Yes" --> SDeleteStale --> SEnd
    SHasStale -- "No" --> SEnd
```

### Flowchart 4: Finalize multi-node SCC

Invoked from Flowchart 2 when `lowlink === vIndex` and `stack[stack.length - 1] !== current`.

```mermaid
flowchart TD
    MStart(["Start: Finalize multi-node SCC"])
    MInitStart{{"sccStart = stack.length - 1"}}
    MFindRoot{"stack[sccStart] !== current?"}
    MDecStart["sccStart--"]
    MSplice["sccMembers = stack.splice(sccStart); sccSet = new Set(sccMembers)"]

    MNextMark{"Next member in sccMembers?"}
    MMarkDone["nodeIndex.set(member, ROLLUP_NODE_FINISHED)"]

    MInitScan{{"externalSets = new Set(); sccHasOwnDiffs = false"}}
    MNextScan{"Next member in sccMembers?"}
    MCheckOwnYet{"!sccHasOwnDiffs?"}
    MCallHasOwn[["memberHasOwnDiffs = hasAnyOwnDiff(member, diffProperty)"]]
    MCheckHasOwn{"memberHasOwnDiffs?"}
    MSetOwnTrue["sccHasOwnDiffs = true"]
    MPrepMemberVals{{"memberValues = Array.isArray(member) ? member : Object.values(member)"}}
    MNextVal{"Next child in memberValues?"}
    MCheckExt{"isObject(child) and !sccSet.has(child)?"}
    MGetExtRollup["childRollup = rolledUp.get(child)"]
    MCheckExtSize{"childRollup !== undefined and childRollup.size > 0?"}
    MAddExt["externalSets.add(childRollup)"]

    MInitRollup{{"sccRollup = undefined"}}
    MCheckReuse{"!sccHasOwnDiffs and externalSets.size === 1?"}
    MReuseExt["[singleExternalSet] = externalSets; sccRollup = singleExternalSet"]
    MCheckMerge{"sccHasOwnDiffs or externalSets.size > 1?"}
    MInitMerged{{"mergedDiffs = new Set()"}}
    MNextExtSet{"Next externalSet in externalSets?"}
    MAddExtSet["mergedDiffs.add(each diff in externalSet)"]
    MCheckAddOwn{"sccHasOwnDiffs?"}
    MNextOwnMember{"Next member in sccMembers?"}
    MCallAddOwn[["addOwnDiffs(member, diffProperty, mergedDiffs)"]]
    MCheckMergedSize{"mergedDiffs.size > 0?"}
    MSetMerged["sccRollup = mergedDiffs"]

    W1(("W1"))
    MNextWrite{"Next member in sccMembers?"}
    MHasRollup{"sccRollup !== undefined?"}
    MWriteMember["member[aggregatedDiffProperty] = sccRollup; rolledUp.set(member, sccRollup)"]
    MHasStale{"aggregatedDiffProperty in member?"}
    MDeleteStale["delete member[aggregatedDiffProperty]"]
    MEnd(["End: Return to dfs"])

    MStart --> MInitStart --> MFindRoot
    MFindRoot -- "Yes" --> MDecStart --> MFindRoot
    MFindRoot -- "No" --> MSplice --> MNextMark

    MNextMark -- "Yes" --> MMarkDone --> MNextMark
    MNextMark -- "No" --> MInitScan --> MNextScan

    MNextScan -- "Yes" --> MCheckOwnYet
    MCheckOwnYet -- "Yes" --> MCallHasOwn --> MCheckHasOwn
    MCheckHasOwn -- "Yes" --> MSetOwnTrue --> MPrepMemberVals
    MCheckHasOwn -- "No" --> MPrepMemberVals
    MCheckOwnYet -- "No" --> MPrepMemberVals

    MPrepMemberVals --> MNextVal
    MNextVal -- "Yes" --> MCheckExt
    MCheckExt -- "No" --> MNextVal
    MCheckExt -- "Yes" --> MGetExtRollup --> MCheckExtSize
    MCheckExtSize -- "Yes" --> MAddExt --> MNextVal
    MCheckExtSize -- "No" --> MNextVal
    MNextVal -- "No" --> MNextScan

    MNextScan -- "No" --> MInitRollup --> MCheckReuse
    MCheckReuse -- "Yes" --> MReuseExt --> W1
    MCheckReuse -- "No" --> MCheckMerge
    MCheckMerge -- "No" --> W1
    MCheckMerge -- "Yes" --> MInitMerged --> MNextExtSet
    MNextExtSet -- "Yes" --> MAddExtSet --> MNextExtSet
    MNextExtSet -- "No" --> MCheckAddOwn
    MCheckAddOwn -- "Yes" --> MNextOwnMember
    MNextOwnMember -- "Yes" --> MCallAddOwn --> MNextOwnMember
    MNextOwnMember -- "No" --> MCheckMergedSize
    MCheckAddOwn -- "No" --> MCheckMergedSize
    MCheckMergedSize -- "Yes" --> MSetMerged --> W1
    MCheckMergedSize -- "No" --> W1

    W1 --> MNextWrite
    MNextWrite -- "Yes" --> MHasRollup
    MHasRollup -- "Yes" --> MWriteMember --> MNextWrite
    MHasRollup -- "No" --> MHasStale
    MHasStale -- "Yes" --> MDeleteStale --> MNextWrite
    MHasStale -- "No" --> MNextWrite
    MNextWrite -- "No" --> MEnd
```

### Worked example: multi-hop cycle from issue #1140

In the merged schema below, `oneOf[0]` points to `Holder`, whose nested `box.properties.offering` loops back to
`Offering`, while `oneOf[1]` (`changedVariant`) carries the actual diff:

```mermaid
flowchart LR
    subgraph SCC["Multi-node SCC (popped together when Offering finishes)"]
        Offering["Offering (vIndex = 0, lowlink = 0)"]
        Props["properties (vIndex = 1, lowlink = 0)"]
        OneOf["oneOf (vIndex = 2, lowlink = 0)"]
        Holder["Holder (vIndex = 3, lowlink = 0)"]
        HProps["Holder.properties (vIndex = 4, lowlink = 0)"]
        Box["box (vIndex = 5, lowlink = 0)"]
        BProps["box.properties (vIndex = 6, lowlink = 0)"]

        Offering --> Props --> OneOf --> Holder --> HProps --> Box --> BProps
        BProps -- "back-edge (childState = 0)" --> Offering
    end

    subgraph External["Finished singleton SCC (popped before Offering)"]
        Changed["changedVariant (vIndex = 7, lowlink = 7, own diff)"]
    end

    OneOf --> Changed
```

1. `dfs` descends from `Offering` (`vIndex = 0`) through `Holder` and `box` to `box.properties.offering`, which hits
   `Offering` on `stack` (`childState = 0`).
2. `box.properties`, `box`, `Holder.properties`, and `Holder` each compute `lowlink = 0 < vIndex`, so all four remain
   on `stack` without writing empty rollups.
3. `oneOf` then visits `oneOf[1]` (`changedVariant`). Because `changedVariant` has no back-edge, it closes immediately
   via Flowchart 3 (singleton SCC fast path) with `Set{ diff }` and transitions to `ROLLUP_NODE_FINISHED` (`-1`).
4. Control returns to `Offering` (`lowlink === vIndex === 0`). Because `stack[stack.length - 1]` is `box.properties`
   (not `Offering`), `Offering` runs Flowchart 4 (multi-node SCC path): it pops all seven cycle members together, reads
   the finalized `Set{ diff }` from external child `changedVariant`, and assigns that shared `Set` to `Offering`,
   `Holder`, `box`, and the intermediate containers.

## Guarantees and trade-offs

| Property | Behavior |
| --- | --- |
| Non-cyclic graphs | Every node takes the singleton SCC fast path (Flowchart 3). Output, single-child `Set` reuse (`childrenDiffs.length === 1`), and serialized snapshot layout match the previous implementation. |
| Shared `Set` safety | Finalized `Set<Diff>` instances are never mutated after assignment, so single-child reuse and SCC-wide `Set` sharing cannot corrupt unrelated subtrees. Consumers must treat attached `Set<Diff>` instances as read-only. |
| Order independence | Every member of an SCC receives the exact union of own diffs inside the SCC and diffs reachable from external children, regardless of DFS entry point or object key order. |
| Re-run idempotency | Reading finalized child rollups from the call-local `rolledUp` map and deleting `aggregatedDiffProperty` on zero-diff nodes prevents stale rollups when callers run the function more than once on the same graph. |
| Complexity | `O(V + E)` time and `O(V)` auxiliary space. Adjacency lists are not stored separately; only nodes inside a multi-node SCC re-read their direct values when the SCC closes. |
