# Java API fixtures

Minimal, hand-written, anonymized fixtures in jdiff format for `JavaClassViewer`.
All four documents describe `com.example:example-catalog-library`; they are not cut from a real library.

## Categories

| File | jdiff mode | Content |
| --- | --- | --- |
| `api-report.json` | `api-report` | Version `1.1.0`, 7 types, 39 rows |
| `api-diff.json` | `api-diff` | `1.0.0` → `1.1.0`, 4 types, 13 rows |
| `api-report-enriched.json` | `api-report` | Version `2.0.0`, 7 types, 31 rows, 12 local type references |
| `api-diff-enriched.json` | `api-diff` | `2.0.0` → `2.1.0`, 7 types, 13 rows, 8 local type references |

### Legacy fixtures

`api-report.json` and `api-diff.json` omit the new optional metadata fields. Keep both files unchanged: existing
data-layer tests assert their legacy behavior.

The legacy report contains these types under `com.example.catalog.`:

- `client.KeyValueClient`: class with 3 fields, 1 constructor, and 4 methods (9 rows).
- `model.OrderStatus`: enum with 3 constants, `valueOf`, and `values` (6 rows).
- `repository.OrderRepository`: interface with 4 methods, including an in-document `Order` return type (5 rows).
- `model.Order`: enclosing class with 2 constructors, a builder factory, 2 getters, and 2 setters (8 rows).
- `model.Order$OrderBuilder`: nested class with `build`, 2 fluent setters, and `toString` (5 rows).
- `client.BulkImportClient`: class with `MAX_ITEMS`, `importAll`, `summarize`, and `cancel` (5 rows).
- `client.BulkImportClient$ImportSummary`: nested class linked from `summarize` (1 row).

Counts include one type row per class. References to external types such as `java.util.Optional` remain unlinked.
The diff contains `Order` (5 rows) and its builder (2 rows) for breaking and non-breaking member changes.
It also contains `BulkImportClient` (5 rows) and its summary (1 row). Only `importAll` has a non-breaking
`METHOD_NOW_DEFAULT` change; its enclosing class has an inherited `MODIFIED` status, with no own change codes.
These are the shared samples for data-layer tests, viewer stories, and local mock routes.

### Enriched report

`api-report-enriched.json` contains these types under `com.example.catalog.`:

- `service.LegacyOrderService`: deprecated abstract class with a local superclass, two local interfaces, and external
  `Serializable`. Its three fields cover local enum and class types, `static final`, and deprecated
  `protected transient volatile` metadata. Its deprecated protected constructor accepts the nested `Config` class.
  Five methods cover `synchronized`, `abstract`, `final`, deprecation, local references in parameters and
  return types, a `Priority[]` return type, and external `String` and `Optional` types (10 rows).
- `service.LegacyOrderService$Config`: public static final nested class (1 row).
- `model.Priority`: public final enum implementing local `Ranked` and external `Comparable`. `HIGH` and deprecated
  `LOW` are enum constants. The same-type `DEFAULT` alias has `enumConstant: false`, so it belongs in Fields.
  `valueOf` and `values` are public static methods (6 rows).
- `repository.TransitiveOrderRepository`: public abstract interface with six superinterfaces, mixing local
  `OrderRepository`, `Auditable`, and `Ranked` with external `Serializable`, `Cloneable`, and `Supplier`.
  It has a default method and a deprecated abstract method with local and external signature types (3 rows).
- `model.OrderSummary`: public final `RECORD` implementing `Serializable` with two component fields, canonical
  constructor, and two accessor methods (6 rows).
- `audit.Audited`: public abstract `ANNOTATION` declaration with `value()` and `required()` elements (3 rows).
- `service.OrderSummaryFacade`: class with a method accepting and returning the local `OrderSummary` record (2 rows).

### Enriched diff

`api-diff-enriched.json` covers class-level changes with metadata and hierarchy under `com.example.catalog.`:

- `service.OrderServiceImpl`: modified class with superclass, interface, and modifier changes
  (`SUPERCLASS_MODIFIED_INCOMPATIBLE`, `INTERFACE_ADDED`, `INTERFACE_REMOVED`, `CLASS_NOW_FINAL`) and explanatory
  `details`, plus one unchanged method (2 rows).
- `service.RemovedLegacyClient`: removed class (`CLASS_REMOVED`, breaking) (1 row).
- `audit.DeprecatedAuditMarker`: unchanged class with `ANNOTATION_DEPRECATED_ADDED` (`annotation` severity) (1 row).
- `service.NewCatalogClient`: added class (`CLASS_ADDED`, non-breaking) and an added method (2 rows).
- `model.OrderPriorityDiff`: modified enum with an added constant, a breaking field type change, a breaking method
  return type change, and an annotation-only deprecation on an unchanged method (5 rows).
- `repository.CatalogRepository`: interface whose `MODIFIED` status reflects its nested class change (1 row).
- `repository.CatalogRepository$Cursor`: nested class with explicit non-breaking severity on its summary row (1 row).

Across the enriched fixtures, the top-level `typeRefs` arrays supply all five `typeKind` values
(`CLASS`, `INTERFACE`, `ENUM`, `ANNOTATION`, and `RECORD`). References such as `AbstractOrderService` in the report
and `BaseService` in the diff receive local links and kind icons without stub class rows.
External types remain plain, unlinked text.

An `api-report` compares a version with itself, so every element is `UNCHANGED`, compatible, and `semver: NONE`.

## Accepted jdiff input

The Java builder accepts an object with `artifacts`, an array of objects whose `changes` arrays contain flat element
rows. Rows from all artifacts are combined and grouped by `className`; use one artifact's document when binary names
overlap. The transformer reads these fields:

| Field | Values and use |
| --- | --- |
| `mode` | `api-report` or `api-diff`; not read by the builder |
| `artifacts[].changes` | Array of type and member rows |
| `className` | Binary class name, such as `org.example.Outer$Inner`; the class lookup key |
| `elementType` | `CLASS`, `INTERFACE`, `ENUM`, `ANNOTATION`, `RECORD`, `FIELD`, `CONSTRUCTOR`, or `METHOD` |
| `member` | Absent on type rows; field or executable signature on member rows |
| `status` | `UNCHANGED`, `NEW`, `REMOVED`, or `MODIFIED` |
| `changeTypes` | Change codes, such as `METHOD_REMOVED` or `ANNOTATION_REMOVED`; defaults to `[]` when missing |
| `details` | Optional explanatory text; retained in metadata and used to detect an own type change |
| `binaryCompatible` | Boolean retained in compatibility metadata for additional information |
| `sourceCompatible` | Boolean retained in compatibility metadata for additional information |
| `breaking` | Boolean; reportable rows are breaking when true; otherwise annotation or non-breaking (see below) |
| `semver` | `NONE`, `PATCH`, `MINOR`, or `MAJOR`; retained in metadata without affecting severity |

The enriched fixtures also cover these optional fields:

| Field | Values and use |
| --- | --- |
| `modifiers` | Modifier strings on types and members, displayed in declaration order |
| `deprecated` | Boolean on types and members; `true` displays deprecation metadata |
| `name` | Explicit field name; overrides the name parsed from `member` |
| `type` | Explicit field type; overrides the type parsed from `member` |
| `enumConstant` | Boolean on fields; `true` selects Enum constants, `false` selects Fields |
| `severity` | `breaking`, `non-breaking`, or `annotation`. Overrides derived severity on reportable rows and can be preserved on nested-class summary rows. |
| `superclass` | Qualified superclass name on a type row |
| `interfaces` | Qualified interface names on a type row, including transitive interfaces |
| `typeRefs` | Top-level local type references, independent of rows in `artifacts[].changes` |

Each `typeRefs` entry has a `qualifiedName` and may supply a binary `className` for navigation and a `typeKind`
(`CLASS`, `INTERFACE`, `ENUM`, `ANNOTATION`, or `RECORD`) for its icon. These fixture entries provide all three fields.
Array types resolve their component type, so `Priority[]` retains its enum link and icon.

Other fields, including tool metadata, artifact coordinates, versions, and `semverVerdict`, are not interpreted.
Unknown type kinds default to `CLASS`; unknown member kinds do not produce tree members.

### Names and signatures

The package of `org.example.Outer$Inner` is `org.example`; its display name is `Outer.Inner` and its enclosing class
is `org.example.Outer`. Nested types also appear in the enclosing class's nested-classes section. An explicit
`enumConstant` boolean determines the field's section. When it is absent, legacy enum fields whose type exactly
equals the enum's binary name become enum constants; other fields remain ordinary fields.

Fixtures normally use erased types with fully qualified reference names. The builder also accepts generic arguments
and splits parameters at commas outside `<...>`. It splits the return type and method name at the last space in
the executable's head. The viewer shortens Java names within generic arguments while preserving array and varargs
suffixes. Parameters contain types only.

```text
java.lang.String NAME
Outer(java.lang.String, int[])
void clear()
org.example.Outer$Inner[] entries(java.lang.String[], int)
```

### Changes and validation

An `UNCHANGED` row with no change codes has no severity. A `MODIFIED` type row with no member, change codes,
or details has no severity as a root. When shown as a nested class summary, such a row can retain explicit
severity. Other reportable rows honor explicit severity when supplied. Otherwise, `breaking: true` takes
precedence, rows with only `ANNOTATION_` change codes have `annotation` severity, and the rest are non-breaking.

Rows require a non-blank string `className`, a string `elementType`, and a recognized `JdiffStatus`
(`UNCHANGED`, `NEW`, `REMOVED`, or `MODIFIED`). The builder skips rows that fail these checks. Compatibility
fields (`binaryCompatible`, `sourceCompatible`, and `semver`) are optional metadata. Missing `breaking` defaults
to `false`, and missing `changeTypes` defaults to `[]`.

A document with missing `artifacts` or no accepted rows produces no class-tree root and a warning through the supplied
logger. An unknown class key also produces no root and a warning. The default logger is silent.

## Storybook and screenshot tests

Stories:

- [Java Class Viewer](../../api-doc-viewer/src/stories/javaapi-suite/java-class-viewer.stories.tsx): classes, enums,
  nested types, diffs, metadata, hierarchy, and type references.
- [Java API Class Browser](../../api-doc-viewer/src/stories/javaapi-suite/java-class-browser-debug.stories.tsx): a Debug
  story with `report`, `diff`, `enriched`, and `diff-enriched` sample options; no screenshot test.

Screenshot ITs pair all 23 Java Class Viewer stories in one suite:

- [Java Class Viewer ITs](../../api-doc-viewer/src/it/javaapi-suite/java-class-viewer.it-test.ts)

The eight legacy stories remain unchanged:

1. `ClassWithFieldsConstructorAndMethods`: legacy class fields, constructor, and methods.
2. `ClassWithNestedClasses`: legacy enclosing class and nested-class summary.
3. `DiffBreakingAndNonBreakingMembers`: legacy member changes and severity.
4. `EnumWithConstants`: legacy enum-constant inference.
5. `InterfaceWithMethods`: legacy interface methods and local return-type link.
6. `NestedClass`: legacy nested class and enclosing-class link.
7. `NarrowClassWithWrappedSignatures`: legacy report at 320px.
8. `NarrowDiffWithWrappedSignatures`: legacy diff at 320px.

Seven stories use `api-report-enriched.json`:

1. `ClassWithMetadataHierarchyAndTypeRefs` shows `LegacyOrderService` metadata, hierarchy, and references to four
   local type kinds (`CLASS`, `INTERFACE`, `ENUM`, and `ANNOTATION`).
2. `ClassWithMetadataNoHeading`: the same class with `noHeading: true`, retaining member and hierarchy coverage.
3. `EnumWithAliasField`: `Priority`, including deprecated `LOW` and the `DEFAULT` alias in Fields.
4. `NarrowInterfaceWithSuperinterfaces`: `TransitiveOrderRepository` at 320px with six wrapping superinterfaces.
5. `RecordWithComponents`: `OrderSummary` record declaration with fields, canonical constructor, and accessors.
6. `AnnotationWithElements`: `Audited` annotation declaration with `value()` and `required()` elements.
7. `ClassReferencingRecord` adds `RECORD` coverage with compact icons on the parameter and return type links.

Seven stories use `api-diff-enriched.json`:

1. `DiffClassHierarchyAndModifiers`: `OrderServiceImpl` with superclass/interface/modifier changes in the class header.
2. `DiffRemovedClass`: `RemovedLegacyClient` whole-class removal (`CLASS_REMOVED`).
3. `DiffAnnotationChange`: `DeprecatedAuditMarker` with `ANNOTATION_DEPRECATED_ADDED` (`annotation` severity).
4. `DiffAddedClass`: `NewCatalogClient` with an added class and method.
5. `DiffEnumAndFieldChanges`: `OrderPriorityDiff` with enum constant, field, breaking method, and deprecation changes.
6. `DiffInterfaceWithNestedChange`: `CatalogRepository` with a highlighted nested `Cursor` summary.
7. `DiffClassWithMetadataNoHeading`: `OrderServiceImpl` hierarchy and change details with the heading hidden.

`DiffNestedClassRoot` uses the legacy diff to show changes on the `Order.OrderBuilder` class page.

`NarrowClassWithWrappedSignatures` and `NarrowDiffWithWrappedSignatures` show `BulkImportClient` in a 320px
decorator. The width targets a wrapped `importAll` signature and a single-line `summarize(String)` whose linked
`BulkImportClient.ImportSummary` return type starts on the next line. The short method and field stay on one line.
The diff also covers the highlighted method and its change information rows. These two ITs capture the viewer
inside the decorator, because the default screenshot target, `#storybook-root`, can fill the 1800px viewport.
When generating baselines, check both wrapping cases, the return-type link, and the absence of empty page space.

The enriched narrow interface story uses the same viewer-only capture because its ID starts with `narrow-`.
Check that its six superinterfaces wrap within 320px, preserving local links and external plain text.

With a working container engine, run from `packages/api-doc-viewer`:

```bash
pnpm run regenerate-screenshots-single-suite javaapi-suite
pnpm run screenshot-test-single-suite javaapi-suite
```

## Regenerate

Extend the enriched fixtures for new coverage. Keep the legacy report and diff intact, including their
signatures and row order. Preserve the document envelope, one artifact per file, and Jackson pretty-print layout
(`"key" : value` and `[ {` array openers).

Validate all four JSON files and run the Java data-layer tests. Keep story exports paired with the screenshot IT
story IDs. Generate enriched screenshot baselines separately in an environment with a container engine, checking
metadata, hierarchy, all five local type-kind icons, the enum alias's Fields section, and narrow wrapping.
