# Java API display coverage

## Sources

- [Fixture catalog](../../../packages/samples/javaapi/README.md) for the jdiff envelope and sample documents.
- [Transformer](../../../packages/next-data-model/src/building-service/javaapi/shared/javaapi-spec-transformer.ts).
- [JavaClassViewer](../../../packages/api-doc-viewer/src/components/JavaClassViewer/JavaClassViewer.tsx).

## Scope

`JavaClassViewer` renders one Java type selected by its binary class name in `ClassKey.className`. It accepts
jdiff `api-report` and `api-diff` documents as `source` and renders a single column in document layout.

## Pipeline

`JdiffChanges` reads flat rows from `artifacts[].changes`. `JavaApiSpecTransformer` validates and normalizes
the rows, indexes them by class name, and builds the selected class specification. `JavaApiTreeBuilder` creates
the class, section, and member nodes directly. The same tree carries compatibility for reports and diffs.
`JavaTypeReferences` builds a separate lookup from the rows and optional top-level `typeRefs`.

## Classification tags

| Tag | Meaning |
| --- | --- |
| `shared` | Both jdiff modes use the same rendering |
| `diff` | Rendering depends on row compatibility |
| `optional` | Source metadata or a viewer prop enables the display |

## Displayed (plain)

| Display | Tag | Behavior |
| --- | --- | --- |
| Type heading | `shared` | Simple type name and kind icon. The kind name appears only in the icon tooltip. |
| Class context | `optional` | Package, enclosing type, superclass under Extends, and interfaces under Interfaces or Superinterfaces |
| Metadata | `optional` | Supported modifier badges in input order and a Deprecated badge for types and members |
| Member sections | `shared` | Nonempty sections in Javadoc order: Nested classes, Enum constants, Fields, Constructors, and Methods |
| Member kinds | `shared` | `NESTED_CLASS`, `ENUM_CONSTANT`, `FIELD`, `CONSTRUCTOR`, and `METHOD`, with a kind icon and the applicable name, parameters, and type |
| Type references | `optional` | Simple labels and qualified tooltips. With a navigation builder, local references with a resolved binary class name can link. Compact icons appear only on linked local references with a known kind |
| Heading suppression | `optional` | `noHeading` hides the title row, including the class-level `Deprecated` badge. Package, enclosing type, modifiers, hierarchy, change information, and member sections remain eligible to render |
| Standalone icon | `shared` | `JavaElementIcon` renders a kind in default or compact size with the published style sheet |

The heading supports `CLASS`, `INTERFACE`, `ENUM`, `ANNOTATION`, and `RECORD`.
The transformer recognizes `public`, `protected`, `abstract`, `static`, `final`, `default`, `synchronized`,
`transient`, and `volatile`. A nested summary uses the nested type's kind icon. For enum fields, an explicit
`enumConstant` flag takes precedence over same-type inference, so a same-type alias can still appear in Fields.

## Displayed (with diffs)

The viewer retains the plain sections and reads compatibility on class and member nodes. `JavaApiRowDiffs`
uses green for `NEW`, red for `REMOVED`, and yellow for `MODIFIED` or reportable `UNCHANGED` rows.
The floating marker uses the row severity. Eligible change information shows details, change codes,
binary and source compatibility flags, and the semantic version verdict.

An `UNCHANGED` row without change codes has no severity. A `MODIFIED` type row without a member, change codes,
or details has no severity when viewed as a class root. Its nested summary can retain an explicit severity.
Neither case removes the declaration. Other reportable rows use explicit severity when present, then
`breaking: true`, then annotation severity for a nonempty list of only `ANNOTATION_*` codes. The fallback is
non-breaking.

## Not displayed

- Side-by-side before and after documents, or a separate `WithDiffs` viewer.
- `displayMode: 'simple'`, change filtering, or an option to hide unchanged rows.
- Inferred navigation URLs for external types or references without a resolved binary class name.
- Raw tool metadata and artifact coordinates.

## Triage rules

- For an empty viewer, check `ClassKey.className` against the accepted wire rows. The builder uses the binary
  name, including `$` for nesting. A `typeRefs` entry can enable a link even when the target has no class rows.
- For missing diff chrome, check the normalized status, change codes, details, and severity before changing CSS.
  A nested summary and its class root can legitimately render different diff chrome.
- For a missing label or icon, check the reference lookup and the URL returned by `navigationLinkBuilder`.
  References render as plain text when the builder is absent or supplies no URL.

## Regression coverage

- [Tree-builder unit tests](../../../packages/next-data-model/tests/unit-tests/javaapi-tree-builder.test.ts)
  cover section order, fixture metadata, and the root and nested-summary severity rules.
- [Static rendering tests](../../../packages/api-doc-viewer/tests/java-class-viewer-render.test.tsx) cover
  prefixed diff backgrounds, linked and plain references, and an empty class.
- [Color config tests](../../../packages/api-doc-viewer/tests/javaapi-viewer-config.test.ts) check icon colors
  and type-reference link selectors.
- [Java API screenshot suite](../../../packages/api-doc-viewer/src/it/javaapi-suite/java-class-viewer.it-test.ts)
  pairs 23 stories with 23 captures.

## Related documents

- [Data model architecture](architecture/data-model.md)
- [Viewer architecture](architecture/viewer.md)
- [CSS isolation](../shared/features/css-isolation.md)
- [Color config](../shared/features/color-config.md)
