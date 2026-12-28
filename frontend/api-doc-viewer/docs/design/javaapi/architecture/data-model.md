# Java API data model

`JavaApiTreeBuilder` creates one tree for both jdiff modes. It extends the shared `TreeBuilder` and creates
simple class, section, and member nodes directly. Java API has no json-crawl stage or separate with-diffs
builder. See the [shared architecture](../../shared/architecture/).

```mermaid
flowchart TB
  subgraph Abstract["Abstract (shared)"]
    BuilderBase["TreeBuilder"]
    Nodes["Simple tree nodes"]
  end
  Source["jdiff api-report or api-diff"]
  Reader["JdiffChanges.read"]
  Builder["JavaApiTreeBuilder"]
  Transformer["JavaApiSpecTransformer"]
  Helpers["jdiff guards · JavaTypeNames · JavaMemberSignatures"]
  Spec["Class value and ordered member sections"]
  Tree["JavaApiTree<br/>class → section → member"]
  RowDiffs["JavaApiRowDiffs<br/>background, severity, change information"]
  References["JavaTypeReferences<br/>binary names and explicit aliases"]

  BuilderBase --> Builder
  Source --> Reader
  Reader --> Transformer
  Reader --> References
  Source -->|typeRefs| References
  Builder --> Transformer
  Transformer --> Helpers
  Transformer --> Spec
  Spec --> Tree
  Builder --> Tree
  Tree --> Nodes
  Tree --> RowDiffs
```

The transformer visits the wire changes once to validate and normalize each row and build class indexes. The
selected class specification combines the type row, supported member rows, and immediate nested summaries.
Members are sorted within each section. `JavaMemberSignatures` splits executable parameters at top-level
commas. `JavaTypeNames` handles binary, display, enclosing, and reference names.

Compatibility stays on node values. The transformer applies the root and nested-summary severity policy
described in [display coverage](../display-coverage.md#displayed-with-diffs). `JavaApiRowDiffs` derives the
background and severity from normalized compatibility and checks whether change information has content.
The reference lookup is independent of tree construction and incorporates explicit aliases from `typeRefs`.
