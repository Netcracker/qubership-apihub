# Cycle-complete diff rollup in `aggregateDiffsWithRollup`

**Status:** Implemented (tracks [issue #1140](https://github.com/Netcracker/qubership-apihub/issues/1140))  
**Source:** [`src/utils.ts`](../../src/utils.ts)

## Problem

`aggregateDiffsWithRollup` walks a merged document depth-first and assigns `obj[aggregatedDiffProperty]` after all
children of `obj` finish. The traversal stores visited objects in a single `visited` set and does not distinguish
in-progress ancestors from finished objects.

When a cycle back-edge reaches an ancestor that is still on the call stack, `visited.has(ancestor)` is `true` while
`ancestor[aggregatedDiffProperty]` is still `undefined`. Every object between the cycle entry and the back-edge
finishes without the ancestor's diffs or sibling branches' diffs. This drops change markers on cyclic JSON Schema
combiner options and intermediate rows, and makes `api-processor` operation rollups depend on DFS traversal order
when two operations reference mutually cyclic schemas.

## Proposed algorithm

Use single-pass Tarjan's Strongly Connected Components (SCC) algorithm with a singleton fast-path:

- `nodeIndex: Map<object, number>` tracks visit state (`>= 0` is the discovery index on `stack`; `-1` means finished).
- `stack: object[]` holds active DFS nodes and unfinished SCC members.
- `rolledUp: Map<object, Set<Diff>>` holds finalized non-empty diff sets produced in the current call, so re-running on
  a document that already carries `aggregatedDiffProperty` never reads stale entries.
- The DFS function returns `lowlink` directly as a number, so no separate `lowlink` map or `onStack` set is allocated.

### Algorithm flowchart

```mermaid
flowchart TD
    Start(["aggregateDiffsWithRollup(root, diffProperty, aggregatedDiffProperty)"])
    CheckRoot{"isObject(root)?"}
    ReturnUndefRoot(["Return undefined"])
    Init["Initialize nextIndex = 0, nodeIndex Map, stack, rolledUp Map"]
    CallDfs["dfs(root)"]
    ReturnRoot(["Return rolledUp.get(root)"])

    Start --> CheckRoot
    CheckRoot -- No --> ReturnUndefRoot
    CheckRoot -- Yes --> Init --> CallDfs --> ReturnRoot

    subgraph DFS ["Recursive step: dfs(obj) -> lowlink"]
        Enter["vIndex = nextIndex++, lowlink = vIndex"]
        Mark["nodeIndex.set(obj, vIndex), stack.push(obj)"]
        InitChildren["childrenDiffs = [], iterate array items or Object.values(obj)"]
        HasMore{"More children?"}
        IsChildObj{"isObject(child)?"}

        ChildState{"nodeIndex.get(child)"}
        Unvisited["childLow = dfs(child); lowlink = min(lowlink, childLow)"]
        CollectIfDone{"nodeIndex.get(child) === -1?"}
        CollectDone["Push rolledUp.get(child) to childrenDiffs if non-empty"]
        OnStack["Back-edge: lowlink = min(lowlink, childIndex)"]
        AlreadyDone["Push rolledUp.get(child) to childrenDiffs if non-empty"]

        IsSccRoot{"lowlink === vIndex?"}
        StayOnStack(["Keep obj on stack; return lowlink"])

        IsSingleton{"stack[top] === obj?"}

        subgraph FastPath ["Singleton SCC fast-path (all non-cyclic nodes)"]
            PopSingle["stack.pop(); nodeIndex.set(obj, -1)"]
            SingleAlias{"No own diffs and childrenDiffs.length === 1?"}
            ReuseChild["Alias childrenDiffs[0] onto obj[aggregatedDiffProperty] and rolledUp"]
            NewSingleSet["Union obj[diffProperty] and childrenDiffs; if non-empty, assign to obj and rolledUp"]
        end

        subgraph CyclePath ["Multi-node SCC path (cycle closed)"]
            PopScc["Pop stack down to obj into sccMembers; mark all -1; build sccSet"]
            ScanScc["Collect own diffs across sccMembers and distinct rolledUp sets of children outside sccSet"]
            CycleAlias{"No SCC own diffs and 1 distinct external Set?"}
            ReuseExt["Alias that external Set onto every member in sccMembers and rolledUp"]
            NewSccSet["Allocate one shared Set with union if non-empty; assign to every member and rolledUp"]
        end

        ReturnLow(["Return lowlink"])

        Enter --> Mark --> InitChildren --> HasMore
        HasMore -- Yes --> IsChildObj
        IsChildObj -- No --> HasMore
        IsChildObj -- Yes --> ChildState
        ChildState -- "undefined (unvisited)" --> Unvisited --> CollectIfDone
        CollectIfDone -- Yes --> CollectDone --> HasMore
        CollectIfDone -- No --> HasMore
        ChildState -- ">= 0 (on stack)" --> OnStack --> HasMore
        ChildState -- "-1 (finished)" --> AlreadyDone --> HasMore

        HasMore -- No --> IsSccRoot
        IsSccRoot -- No --> StayOnStack
        IsSccRoot -- Yes --> IsSingleton

        IsSingleton -- Yes --> PopSingle --> SingleAlias
        SingleAlias -- Yes --> ReuseChild --> ReturnLow
        SingleAlias -- No --> NewSingleSet --> ReturnLow

        IsSingleton -- No --> PopScc --> ScanScc --> CycleAlias
        CycleAlias -- Yes --> ReuseExt --> ReturnLow
        CycleAlias -- No --> NewSccSet --> ReturnLow
    end
```

### Worked example: deeper cycle from issue #1140

In the schema below, `oneOf[0]` points to `Holder`, whose nested `box.properties.offering` loops back to `Offering`
while `oneOf[1]` (`changedVariant`) carries the actual diff:

```mermaid
flowchart LR
    subgraph SCC ["Multi-node SCC (popped together when Offering finishes)"]
        Offering["Offering (index 0, lowlink 0)"]
        Props["properties (index 1, lowlink 0)"]
        OneOf["oneOf (index 2, lowlink 0)"]
        Holder["Holder (index 3, lowlink 0)"]
        HProps["Holder.properties (index 4, lowlink 0)"]
        Box["box (index 5, lowlink 0)"]
        BProps["box.properties (index 6, lowlink 0)"]

        Offering --> Props --> OneOf --> Holder --> HProps --> Box --> BProps
        BProps -- "back-edge (index 0 on stack)" --> Offering
    end

    subgraph External ["Finished singleton SCC (popped before Offering)"]
        Changed["changedVariant (index 7, lowlink 7, own diff)"]
    end

    OneOf --> Changed
```

1. DFS descends from `Offering` through `Holder` and `box` to `box.properties.offering`, which hits `Offering` on
   `stack` (`index = 0`).
2. `box.properties`, `box`, `Holder.properties`, and `Holder` each compute `lowlink = 0 < vIndex`, so all four remain
   on `stack` instead of writing empty rollups.
3. `oneOf` then visits `oneOf[1]` (`changedVariant`). Because `changedVariant` has no back-edge, it finishes
   immediately on the singleton fast-path with `Set{ diff }` and is marked `-1`.
4. Control returns to `Offering` (`lowlink === vIndex === 0`). Because `stack[top]` is `box.properties !== Offering`,
   the multi-node SCC path pops all seven cycle members together, reads the finalized `Set{ diff }` from external child
   `changedVariant`, and assigns that `Set` to `Offering`, `Holder`, `box`, and the intermediate containers.

## Guarantees and trade-offs

| Property | Behavior |
| --- | --- |
| Non-cyclic graphs | Every node takes the singleton fast-path. Output, `Set` aliasing (`childrenDiffs.length === 1`), and serialized snapshot layout match the existing implementation. |
| Shared `Set` safety | Finalized `Set<Diff>` instances are never mutated after assignment, so single-child aliasing and SCC-wide set sharing cannot corrupt unrelated subtrees. |
| Order independence | Every node in an SCC receives the exact union of own diffs in the SCC and diffs reachable from external children, regardless of DFS entry point or object key order. |
| Re-run idempotency | Reading finalized child rollups from the call-local `rolledUp` map avoids picking up stale `aggregatedDiffProperty` values when callers run rollup more than once. |
| Complexity | `O(V + E)` time and `O(V)` auxiliary space. Adjacency lists are not stored; only nodes inside a multi-node SCC re-read their immediate values when the SCC closes. |
