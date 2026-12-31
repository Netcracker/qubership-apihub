# Java API viewer

`JavaClassViewer` uses one rendering stack for a jdiff report or diff. It selects the class with
`ClassKey.className` and presents both modes in document layout. See the
[shared architecture](../../shared/architecture/) for the common viewer primitives.

```mermaid
flowchart TB
  subgraph Abstract["Abstract (shared)"]
    Contexts["LayoutModeContext · LevelContext"]
    Rows["TitleRow · TextRow · AdditionalInfoRow · SubheaderValue"]
    Badge["DiffFloatingBadgeWrapper"]
  end
  Props["source · ClassKey · navigation options · devMode · noHeading"]
  Viewer["JavaClassViewer"]
  Builder["JavaApiTreeBuilder"]
  References["JavaTypeReferences"]
  Context["JavaClassViewerContext"]
  Class["ClassNodeViewer and ClassHierarchy"]
  Section["SectionNodeViewer"]
  Member["MemberNodeViewer"]
  Changes["JavaApiRowDiffs and ChangeInfoRows"]
  Link["TypeReference"]
  Icon["JavaElementIcon"]

  Props --> Viewer
  Viewer --> Builder --> Class
  Viewer --> References --> Context
  Viewer --> Contexts
  Class --> Section --> Member
  Class --> Changes
  Member --> Changes
  Changes --> Rows
  Class --> Badge
  Member --> Badge
  Class --> Link
  Member --> Link
  Context --> Link
  Link --> Icon
  Class --> Icon
  Member --> Icon
```

The viewer renders the selected root and uses the tree's section and member order. `noHeading` suppresses
the title row, while the other class header content can still render. Class and member rows use the same diff
presentation. `TypeReference` resolves link targets through the Java viewer context and uses the supplied
navigation component when the link builder returns a URL. The default navigation component renders an anchor.

`JavaElementIcon` also works outside the viewer tree. Its class selectors and local box sizing work with the
published style sheet, and the icon requires no viewer context. See
[CSS isolation](../../shared/features/css-isolation.md) and [display coverage](../display-coverage.md).
