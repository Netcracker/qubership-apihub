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
| `NODE_AGGREGATION_FINISHED` | Constant | `-1` | Sentinel stored in `visitStateByNode` once a node's SCC is finalized and popped from `unresolvedNodesStack`. |

### Shared traversal state variables

These variables live in `aggregateDiffsWithRollup` and are shared across all recursive calls to `depthFirstSearch`:

| Identifier | Type | Description |
| --- | --- | --- |
| `nextDiscoveryIndex` | `number` | Monotonic counter assigning each newly discovered node a unique non-negative DFS discovery index. |
| `visitStateByNode` | `Map<Record<PropertyKey, unknown>, number>` | Visit state per node: absent (`undefined`) = unvisited; `>= 0` = discovery index while on `unresolvedNodesStack`; `NODE_AGGREGATION_FINISHED` (`-1`) = aggregation finalized. |
| `unresolvedNodesStack` | `Record<PropertyKey, unknown>[]` | Tarjan's SCC stack holding active DFS nodes and unfinished cycle-group nodes waiting for their SCC root to close. |
| `aggregatedDiffsByNode` | `Map<Record<PropertyKey, unknown>, Set<Diff>>` | Call-local map of finalized non-empty `Set<Diff>` results produced during the current invocation, isolating the run from any stale `aggregatedDiffProperty` left by earlier calls. |

### Per-call `depthFirstSearch(currentNode)` variables

| Identifier | Type | Description |
| --- | --- | --- |
| `currentNode` | `Record<PropertyKey, unknown>` | Object or array currently visited by `depthFirstSearch`. |
| `discoveryIndex` | `number` | Discovery index assigned to `currentNode` when `depthFirstSearch(currentNode)` starts (`nextDiscoveryIndex++`). |
| `lowlink` | `number` | Tarjan's low-link value: smallest `discoveryIndex` reachable from `currentNode` via descendant edges and back-edges to nodes still on `unresolvedNodesStack`. |
| `childValue` | `unknown` | Current element iterated from `getDirectChildValues(currentNode)` (or `getDirectChildValues(cycleGroupNode)`), narrowed to an object by `isObject(childValue)`. |
| `childVisitState` | `number \| undefined` | Value of `visitStateByNode.get(childValue)` before descending into `childValue`. |
| `childLowlink` | `number` | Return value of `depthFirstSearch(childValue)`. |
| `childAggregatedDiffs` | `Set<Diff> \| undefined` | Finalized diff set read from `aggregatedDiffsByNode.get(childValue)` during `depthFirstSearch`. |
| `childrenDiffSets` | `Set<Diff>[]` | Non-empty finalized child diff sets collected during `depthFirstSearch(currentNode)`; passed to `finalizeSingletonNode` if `currentNode` closes as a singleton SCC. |

### SCC finalization variables

| Identifier | Scope | Type | Description |
| --- | --- | --- | --- |
| `node` | `finalizeSingletonNode` | `Record<PropertyKey, unknown>` | Singleton SCC node passed from `depthFirstSearch`. |
| `hasOwnDiffs` | `finalizeSingletonNode` | `boolean` | Result of `hasAnyOwnDiff(node, diffProperty)`. |
| `childDiffs` | `finalizeSingletonNode` | `Set<Diff>` | Current element iterated from `childrenDiffSets` while building `aggregatedDiffs`. |
| `aggregatedDiffs` | `finalizeSingletonNode` and `finalizeCycleGroupNodes` | `Set<Diff>` | Newly allocated union of child diff sets and own diffs. |
| `singleChildDiffs` | `finalizeSingletonNode` | `Set<Diff>` | Sole entry of `childrenDiffSets` reused directly when `node` has no own diffs and `childrenDiffSets.length === 1`. |
| `cycleGroupRoot` | `finalizeCycleGroupNodes` | `Record<PropertyKey, unknown>` | Root node of the closed multi-node SCC passed from `depthFirstSearch`. |
| `cycleGroupStartIndex` | `finalizeCycleGroupNodes` | `number` | Index in `unresolvedNodesStack` where `cycleGroupRoot` sits; used to slice all cycle-group nodes off the top of `unresolvedNodesStack`. |
| `cycleGroupNodes` | `finalizeCycleGroupNodes` | `Record<PropertyKey, unknown>[]` | All nodes belonging to the closed cycle group (`unresolvedNodesStack.splice(cycleGroupStartIndex)`). |
| `cycleGroupNodeSet` | `finalizeCycleGroupNodes` | `Set<Record<PropertyKey, unknown>>` | Membership lookup set built from `cycleGroupNodes` to separate internal cycle edges from external children. |
| `cycleGroupNode` | `finalizeCycleGroupNodes` | `Record<PropertyKey, unknown>` | Current node iterated from `cycleGroupNodes`. |
| `cycleGroupNodeHasOwnDiffs` | `finalizeCycleGroupNodes` (flowchart) | `boolean` | Result of `hasAnyOwnDiff(cycleGroupNode, diffProperty)` while scanning `cycleGroupNodes`. |
| `externalChildAggregatedDiffs` | `finalizeCycleGroupNodes` | `Set<Diff> \| undefined` | Finalized diff set read from `aggregatedDiffsByNode.get(childValue)` for a child outside `cycleGroupNodeSet`. |
| `externalChildrenDiffSets` | `finalizeCycleGroupNodes` | `Set<Set<Diff>>` | Distinct non-empty finalized `Set<Diff>` results reachable from `cycleGroupNodes` via children outside `cycleGroupNodeSet`. |
| `externalChildDiffs` | `finalizeCycleGroupNodes` | `Set<Diff>` | Current element iterated from `externalChildrenDiffSets` while building `aggregatedDiffs`. |
| `cycleGroupHasOwnDiffs` | `finalizeCycleGroupNodes` | `boolean` | `true` if at least one `cycleGroupNode` in `cycleGroupNodes` has own diffs under `diffProperty`. |
| `cycleGroupAggregatedDiffs` | `finalizeCycleGroupNodes` | `Set<Diff> \| undefined` | Final `Set<Diff>` assigned to every `cycleGroupNode` in `cycleGroupNodes`, or `undefined` if the cycle group has no reachable diffs. |
| `singleExternalChildDiffs` | `finalizeCycleGroupNodes` | `Set<Diff>` | Sole entry of `externalChildrenDiffSets` reused directly when `!cycleGroupHasOwnDiffs` and `externalChildrenDiffSets.size === 1`. |

### Functions and helper subroutines

| Function | Description |
| --- | --- |
| `aggregateDiffsWithRollup(obj, diffProperty, aggregatedDiffProperty)` | Public entry point. Initializes traversal state, invokes `depthFirstSearch(obj)`, and returns `aggregatedDiffsByNode.get(obj)`. |
| `depthFirstSearch(currentNode)` | Recursive Tarjan DFS step. Explores `currentNode`, updates `lowlink`, delegates SCC finalization when `lowlink === discoveryIndex`, and returns `lowlink`. |
| `finalizeSingletonNode(node, childrenDiffSets)` | Pops a singleton SCC from `unresolvedNodesStack`, computes or reuses its `Set<Diff>`, writes or deletes `node[aggregatedDiffProperty]`, and records it in `aggregatedDiffsByNode`. |
| `finalizeCycleGroupNodes(cycleGroupRoot)` | Pops a multi-node SCC rooted at `cycleGroupRoot`, collects all own diffs and external child diff sets, and assigns one shared `Set<Diff>` (or clears stale entries) on every node in the cycle group. |
| `getDirectChildValues(node)` | Returns `node` itself when `Array.isArray(node)` is `true`, otherwise `Object.values(node)`. |
| `isObject(value)` | Returns `true` when `typeof value === 'object' && value !== null` (covers plain objects and arrays). |
| `hasAnyOwnDiff(node, diffProperty)` | Returns `true` if `diffProperty in node`, `node[diffProperty]` is an object, and it contains at least one own enumerable key whose value is not `undefined`. |
| `addOwnDiffs(node, diffProperty, targetDiffs)` | Copies every defined own enumerable `Diff` value from `node[diffProperty]` into `targetDiffs`. |

## Algorithm

`aggregateDiffsWithRollup` runs a single-pass Tarjan's Strongly Connected Components (SCC) traversal with a fast path
for singleton SCCs. In a directed graph, two nodes belong to the same SCC if and only if each is reachable from the
other; consequently, every node in an SCC reaches the exact same set of diffs (the union of own diffs inside the SCC
and finalized diff sets of all external children leaving the SCC).

Key mechanics:

1. **Three-state tracking in `visitStateByNode`:** Every node starts unvisited (`undefined`), receives a non-negative
   `discoveryIndex` when pushed onto `unresolvedNodesStack`, and transitions to `NODE_AGGREGATION_FINISHED` (`-1`) only
   after its entire SCC is finalized. Returning `lowlink` directly from `depthFirstSearch(currentNode)` avoids
   allocating separate `lowlink` or `onStack` maps.
2. **Deferred finalization inside cycles:** If `lowlink < discoveryIndex` after inspecting all children of
   `currentNode`, some descendant reached an earlier ancestor still on `unresolvedNodesStack`. `currentNode` is not the
   SCC root, so it stays on `unresolvedNodesStack` without writing `aggregatedDiffProperty` and returns `lowlink` to its
   caller.
3. **SCC root detection (`lowlink === discoveryIndex`):** When `lowlink === discoveryIndex`, `currentNode` is the root
   of a maximal SCC.
   - **Singleton SCC fast path (`finalizeSingletonNode` when
     `unresolvedNodesStack[unresolvedNodesStack.length - 1] === currentNode`):** Applies to every acyclic node and to a
     1-node self-loop (`a.self = a`) with no other cycle members. Because no other node sits above `currentNode` on
     `unresolvedNodesStack`, all non-self children have already finished and been collected in `childrenDiffSets`. When
     `node` has no own diffs and exactly one non-empty child diff set, `node` reuses that `Set<Diff>` reference
     directly.
   - **Multi-node SCC path (`finalizeCycleGroupNodes` when
     `unresolvedNodesStack[unresolvedNodesStack.length - 1] !== currentNode`):** Pops `cycleGroupRoot` and every node
     above it on `unresolvedNodesStack` into `cycleGroupNodes` and marks all of them `NODE_AGGREGATION_FINISHED`. Every
     child `childValue` returned by `getDirectChildValues(cycleGroupNode)` with `!cycleGroupNodeSet.has(childValue)` is
     guaranteed to be `NODE_AGGREGATION_FINISHED` already (otherwise `cycleGroupNode` would have reached a node deeper
     on `unresolvedNodesStack` with index `< discoveryIndex`, contradicting `lowlink === discoveryIndex`). Scanning
     `cycleGroupNodes` therefore gathers all own diffs and all finalized external child diff sets into one shared
     `cycleGroupAggregatedDiffs`, which is written to every node in `cycleGroupNodes` (or clears stale
     `aggregatedDiffProperty` keys if empty).
4. **Re-run isolation via `aggregatedDiffsByNode`:** Reading child diff sets from the call-local `aggregatedDiffsByNode`
   map instead of `childValue[aggregatedDiffProperty]` ensures a second invocation on the same mutated graph cannot read
   stale entries left behind by a prior call.

### Flowchart 1: Entry point (`aggregateDiffsWithRollup`)

```mermaid
flowchart TD
    Start(["Start: aggregateDiffsWithRollup"])
    Input[/"Input: obj, diffProperty, aggregatedDiffProperty"/]
    CheckRoot{"isObject(obj)?"}
    RetUndef(["Return undefined"])
    InitState{{"nextDiscoveryIndex = 0; visitStateByNode = new Map(); unresolvedNodesStack = []; aggregatedDiffsByNode = new Map()"}}
    CallRootDfs[["depthFirstSearch(obj)"]]
    Output[/"Output: aggregatedDiffsByNode.get(obj)"/]
    EndNode(["End"])

    Start --> Input --> CheckRoot
    CheckRoot -- "No" --> RetUndef
    CheckRoot -- "Yes" --> InitState --> CallRootDfs --> Output --> EndNode
```

### Flowchart 2: Recursive Tarjan DFS (`depthFirstSearch(currentNode)`)

```mermaid
flowchart TD
    Enter(["Start: depthFirstSearch(currentNode)"])
    AssignIndex["discoveryIndex = nextDiscoveryIndex++; lowlink = discoveryIndex"]
    MarkOnStack["visitStateByNode.set(currentNode, discoveryIndex); unresolvedNodesStack.push(currentNode)"]
    PrepLoop{{"childrenDiffSets = []"}}
    NextChild{"Next childValue in getDirectChildValues(currentNode)?"}
    IsChildObj{"isObject(childValue)?"}
    ReadState["childVisitState = visitStateByNode.get(childValue)"]
    StateSwitch{"childVisitState"}

    CallChildDfs[["childLowlink = depthFirstSearch(childValue)"]]
    CmpChildLow{"childLowlink < lowlink?"}
    SetLowChild["lowlink = childLowlink"]
    CheckChildDone{"visitStateByNode.get(childValue) === NODE_AGGREGATION_FINISHED?"}

    CmpBackEdge{"childVisitState < lowlink?"}
    SetLowBack["lowlink = childVisitState"]

    C1(("C1"))
    GetChildRollup["childAggregatedDiffs = aggregatedDiffsByNode.get(childValue)"]
    CheckChildRollup{"childAggregatedDiffs !== undefined and childAggregatedDiffs.size > 0?"}
    PushChildRollup["childrenDiffSets.push(childAggregatedDiffs)"]

    CheckSccRoot{"lowlink === discoveryIndex?"}
    RetNonRoot(["Return lowlink"])
    CheckSingleton{"unresolvedNodesStack[unresolvedNodesStack.length - 1] === currentNode?"}
    CallSingleton[["finalizeSingletonNode(currentNode, childrenDiffSets) (Flowchart 3)"]]
    CallMulti[["finalizeCycleGroupNodes(currentNode) (Flowchart 4)"]]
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

    StateSwitch -- "NODE_AGGREGATION_FINISHED (-1)" --> C1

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

### Flowchart 3: Finalize singleton SCC (`finalizeSingletonNode(node, childrenDiffSets)`)

Invoked from Flowchart 2 when `lowlink === discoveryIndex` and
`unresolvedNodesStack[unresolvedNodesStack.length - 1] === currentNode`.

```mermaid
flowchart TD
    SStart(["Start: finalizeSingletonNode(node, childrenDiffSets)"])
    SPop["unresolvedNodesStack.pop(); visitStateByNode.set(node, NODE_AGGREGATION_FINISHED)"]
    SCallHasOwn[["hasOwnDiffs = hasAnyOwnDiff(node, diffProperty)"]]
    SNeedMerge{"hasOwnDiffs or childrenDiffSets.length > 1?"}

    SInitSet{{"aggregatedDiffs = new Set()"}}
    SNextChildSet{"Next childDiffs in childrenDiffSets?"}
    SAddChildSet["aggregatedDiffs.add(each diff in childDiffs)"]
    SCheckOwn{"hasOwnDiffs?"}
    SCallAddOwn[["addOwnDiffs(node, diffProperty, aggregatedDiffs)"]]
    SCheckSize{"aggregatedDiffs.size > 0?"}
    SWriteNew["node[aggregatedDiffProperty] = aggregatedDiffs; aggregatedDiffsByNode.set(node, aggregatedDiffs)"]

    SCheckSingle{"childrenDiffSets.length === 1?"}
    SWriteReuse["singleChildDiffs = childrenDiffSets[0]; node[aggregatedDiffProperty] = singleChildDiffs; aggregatedDiffsByNode.set(node, singleChildDiffs)"]

    D1(("D1"))
    SHasStale{"aggregatedDiffProperty in node?"}
    SDeleteStale["delete node[aggregatedDiffProperty]"]
    SEnd(["End: Return to depthFirstSearch"])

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

### Flowchart 4: Finalize multi-node SCC (`finalizeCycleGroupNodes(cycleGroupRoot)`)

Invoked from Flowchart 2 when `lowlink === discoveryIndex` and
`unresolvedNodesStack[unresolvedNodesStack.length - 1] !== currentNode`.

```mermaid
flowchart TD
    MStart(["Start: finalizeCycleGroupNodes(cycleGroupRoot)"])
    MInitStart{{"cycleGroupStartIndex = unresolvedNodesStack.length - 1"}}
    MFindRoot{"unresolvedNodesStack[cycleGroupStartIndex] !== cycleGroupRoot?"}
    MDecStart["cycleGroupStartIndex--"]
    MSplice["cycleGroupNodes = unresolvedNodesStack.splice(cycleGroupStartIndex); cycleGroupNodeSet = new Set(cycleGroupNodes)"]

    MNextMark{"Next cycleGroupNode in cycleGroupNodes?"}
    MMarkDone["visitStateByNode.set(cycleGroupNode, NODE_AGGREGATION_FINISHED)"]

    MInitScan{{"externalChildrenDiffSets = new Set(); cycleGroupHasOwnDiffs = false"}}
    MNextScan{"Next cycleGroupNode in cycleGroupNodes?"}
    MCheckOwnYet{"!cycleGroupHasOwnDiffs?"}
    MCallHasOwn[["cycleGroupNodeHasOwnDiffs = hasAnyOwnDiff(cycleGroupNode, diffProperty)"]]
    MCheckHasOwn{"cycleGroupNodeHasOwnDiffs?"}
    MSetOwnTrue["cycleGroupHasOwnDiffs = true"]
    MNextVal{"Next childValue in getDirectChildValues(cycleGroupNode)?"}
    MCheckExt{"isObject(childValue) and !cycleGroupNodeSet.has(childValue)?"}
    MGetExtRollup["externalChildAggregatedDiffs = aggregatedDiffsByNode.get(childValue)"]
    MCheckExtSize{"externalChildAggregatedDiffs !== undefined and externalChildAggregatedDiffs.size > 0?"}
    MAddExt["externalChildrenDiffSets.add(externalChildAggregatedDiffs)"]

    MInitRollup{{"cycleGroupAggregatedDiffs = undefined"}}
    MCheckReuse{"!cycleGroupHasOwnDiffs and externalChildrenDiffSets.size === 1?"}
    MReuseExt["[singleExternalChildDiffs] = externalChildrenDiffSets; cycleGroupAggregatedDiffs = singleExternalChildDiffs"]
    MCheckMerge{"cycleGroupHasOwnDiffs or externalChildrenDiffSets.size > 1?"}
    MInitMerged{{"aggregatedDiffs = new Set()"}}
    MNextExtSet{"Next externalChildDiffs in externalChildrenDiffSets?"}
    MAddExtSet["aggregatedDiffs.add(each diff in externalChildDiffs)"]
    MCheckAddOwn{"cycleGroupHasOwnDiffs?"}
    MNextOwnMember{"Next cycleGroupNode in cycleGroupNodes?"}
    MCallAddOwn[["addOwnDiffs(cycleGroupNode, diffProperty, aggregatedDiffs)"]]
    MCheckMergedSize{"aggregatedDiffs.size > 0?"}
    MSetMerged["cycleGroupAggregatedDiffs = aggregatedDiffs"]

    W1(("W1"))
    MNextWrite{"Next cycleGroupNode in cycleGroupNodes?"}
    MHasRollup{"cycleGroupAggregatedDiffs !== undefined?"}
    MWriteMember["cycleGroupNode[aggregatedDiffProperty] = cycleGroupAggregatedDiffs; aggregatedDiffsByNode.set(cycleGroupNode, cycleGroupAggregatedDiffs)"]
    MHasStale{"aggregatedDiffProperty in cycleGroupNode?"}
    MDeleteStale["delete cycleGroupNode[aggregatedDiffProperty]"]
    MEnd(["End: Return to depthFirstSearch"])

    MStart --> MInitStart --> MFindRoot
    MFindRoot -- "Yes" --> MDecStart --> MFindRoot
    MFindRoot -- "No" --> MSplice --> MNextMark

    MNextMark -- "Yes" --> MMarkDone --> MNextMark
    MNextMark -- "No" --> MInitScan --> MNextScan

    MNextScan -- "Yes" --> MCheckOwnYet
    MCheckOwnYet -- "Yes" --> MCallHasOwn --> MCheckHasOwn
    MCheckHasOwn -- "Yes" --> MSetOwnTrue --> MNextVal
    MCheckHasOwn -- "No" --> MNextVal
    MCheckOwnYet -- "No" --> MNextVal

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
        Offering["Offering (discoveryIndex = 0, lowlink = 0)"]
        Props["properties (discoveryIndex = 1, lowlink = 0)"]
        OneOf["oneOf (discoveryIndex = 2, lowlink = 0)"]
        Holder["Holder (discoveryIndex = 3, lowlink = 0)"]
        HProps["Holder.properties (discoveryIndex = 4, lowlink = 0)"]
        Box["box (discoveryIndex = 5, lowlink = 0)"]
        BProps["box.properties (discoveryIndex = 6, lowlink = 0)"]

        Offering --> Props --> OneOf --> Holder --> HProps --> Box --> BProps
        BProps -- "back-edge (childVisitState = 0)" --> Offering
    end

    subgraph External["Finished singleton SCC (popped before Offering)"]
        Changed["changedVariant (discoveryIndex = 7, lowlink = 7, own diff)"]
    end

    OneOf --> Changed
```

1. `depthFirstSearch` descends from `Offering` (`discoveryIndex = 0`) through `Holder` and `box` to
   `box.properties.offering`, which hits `Offering` on `unresolvedNodesStack` (`childVisitState = 0`).
2. `box.properties`, `box`, `Holder.properties`, and `Holder` each compute `lowlink = 0 < discoveryIndex`, so all four
   remain on `unresolvedNodesStack` without writing empty rollups.
3. `oneOf` then visits `oneOf[1]` (`changedVariant`). Because `changedVariant` has no back-edge, it closes immediately
   via `finalizeSingletonNode` (Flowchart 3) with `Set{ diff }` and transitions to `NODE_AGGREGATION_FINISHED` (`-1`).
4. Control returns to `Offering` (`lowlink === discoveryIndex === 0`). Because
   `unresolvedNodesStack[unresolvedNodesStack.length - 1]` is `box.properties` (not `Offering`), `Offering` calls
   `finalizeCycleGroupNodes` (Flowchart 4): it pops all seven cycle-group nodes together, reads the finalized
   `Set{ diff }` from external child `changedVariant`, and assigns that shared `Set` to `Offering`, `Holder`, `box`,
   and the intermediate containers.

## Guarantees and trade-offs

| Property | Behavior |
| --- | --- |
| Non-cyclic graphs | Every node takes the singleton SCC fast path (Flowchart 3). Output, single-child `Set` reuse (`childrenDiffSets.length === 1`), and serialized snapshot layout match the previous implementation. |
| Shared `Set` safety | Finalized `Set<Diff>` instances are never mutated after assignment, so single-child reuse and SCC-wide `Set` sharing cannot corrupt unrelated subtrees. Consumers must treat attached `Set<Diff>` instances as read-only. |
| Order independence | Every member of an SCC receives the exact union of own diffs inside the SCC and diffs reachable from external children, regardless of DFS entry point or object key order. |
| Re-run idempotency | Reading finalized child diff sets from the call-local `aggregatedDiffsByNode` map and deleting `aggregatedDiffProperty` on zero-diff nodes prevents stale rollups when callers run the function more than once on the same graph. |
| Complexity | `O(V + E)` graph traversal time and `O(V)` traversal-state space (`visitStateByNode`, `unresolvedNodesStack`, `aggregatedDiffsByNode`). Merging diff sets adds `O(E * D)` worst-case time and `O(V * D)` worst-case space for `D` distinct diffs (for example, `O(V^2)` on a chain where every node adds an own diff); single-child and SCC-wide `Set` reuse avoids copying when no merge is needed. Adjacency lists are not stored separately; only nodes inside a multi-node SCC re-read their direct values when the SCC closes. |
