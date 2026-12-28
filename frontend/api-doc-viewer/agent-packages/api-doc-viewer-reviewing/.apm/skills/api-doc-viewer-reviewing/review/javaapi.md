# Review the Java API stack

Use this brief with the shared [review rules](../SKILL.md). Java API has one direct tree and one
viewer for jdiff reports and diffs. The design references are `docs/design/javaapi/display-coverage.md`,
`docs/design/javaapi/architecture/data-model.md`, and `docs/design/javaapi/architecture/viewer.md`.

## Data model

Paths in this section start at `packages/next-data-model/src/`.

| Area | Files and responsibilities |
| --- | --- |
| Entry point | `index.ts` exports `JavaApiTreeBuilder`, `JavaApiTreeBuilderParams`, `JavaApiTypeKind`, `JavaApiMemberKind`, `JavaApiModifier`, and `JavaApiNavigationLinkBuilder`. |
| Tree construction | `building-service/javaapi/tree/builder.ts` creates a class root and its section and member nodes directly. |
| Normalization | `building-service/javaapi/shared/javaapi-spec-transformer.ts` validates rows, indexes class names and nesting, and resolves the selected class. |
| Row compatibility | `model/javaapi/tree/node-value.ts` holds node values. `model/javaapi/tree/property-row-diffs.ts` supplies `JavaApiRowDiffs`. |
| Input access | `shared/javaapi/jdiff-changes.ts` contains `JdiffChanges`. `shared/javaapi/guards/jdiff.ts` narrows status, severity, type kind, and modifiers. |
| Names and references | `shared/javaapi/type-names.ts`, `member-signatures.ts`, and `type-references.ts` contain `JavaTypeNames`, `JavaMemberSignatures`, and `JavaTypeReferences`. |

- Check type row selection, normalized field and method signatures, and the Javadoc section order. Confirm that
  explicit `enumConstant: false` keeps same-type enum fields in Fields.
- Check that hidden diff chrome follows the severity policy. An unchanged row with no change codes and an
  inherited `MODIFIED` root carry no severity. A nested summary can retain explicit severity for the same
  `MODIFIED` type row. Annotation-only changes with change codes can highlight an `UNCHANGED` row.
- Check that reference aliases retain binary navigation targets and known kinds. Include inner types, package
  segments containing `$`, and array or varargs suffixes when verifying name and signature handling.

## Viewer and public entry point

Paths in this section start at `packages/api-doc-viewer/src/`.

- `components/JavaClassViewer/JavaClassViewer.tsx` exports `JavaClassViewer` and `JavaClassViewerProps`.
  Its context lives in `JavaClassViewerContext.ts` beside it. The root uses document layout for both modes.
- `ClassNodeViewer.tsx`, `SectionNodeViewer.tsx`, and `MemberNodeViewer.tsx` render the tree. Check that
  `noHeading` leaves eligible class metadata and that `ChangeInfoRows.tsx` uses normalized compatibility.
- `TypeReference.tsx` renders a plain label or passes the resolved URL to the configured navigation component.
  Check that linking requires both a binary target and a URL. The kind supplies an optional compact icon.
- `JavaElementIcon.tsx` exports the standalone icon and `JavaElementIconKind`.
  Check the mapping in `utils/javaapi/element-icon-config.ts`, the direct import of `styles/JavaElementIcon.css`,
  and the icon and link colors in `components/shared-styles/colors/javaapi.css`.
- `index.ts` exposes the viewer and icon, `ClassKey`, `JavaApiTypeKind`, `JavaApiMemberKind`,
  `JavaApiModifier`, and `JavaApiNavigationLinkBuilder`. Verify the published `dist/index.d.ts` resolves
  from an installed package.

## Verification references

- Tree and type reference tests are in `packages/next-data-model/tests/unit-tests/javaapi-*.test.ts`.
- `packages/api-doc-viewer/tests/java-class-viewer-render.test.tsx` checks class and member diff backgrounds,
  navigation markup, and empty classes in Node.
- `packages/api-doc-viewer/tests/javaapi-change-info.test.ts` covers the compatibility visibility predicate.
  `packages/api-doc-viewer/tests/javaapi-viewer-config.test.ts` checks icon colors and link rules.
- The existing `packages/api-doc-viewer/src/it/javaapi-suite/java-class-viewer.it-test.ts` cases cover plain and diff
  rendering using the four fixtures cataloged in `packages/samples/javaapi/README.md`.
