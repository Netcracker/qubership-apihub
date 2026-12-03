import type { LayoutSide } from "@apihub/types/internal/LayoutSide"
import type {
  ChangedPropertyMetaData,
  DiffHighlightingApplicationMode, DiffHiglightingApplicationArea,
  NodeDescendantDiffs,
  NodeDiffsSeverities
} from "@netcracker/qubership-apihub-next-data-model/model/abstract/tree-with-diffs/tree-node.interface"
import type { ReactElement } from "react"
import { TextValueVariant } from "../TextValue/types"
import { WithFramePositionProps } from "../Frame/types"
import { WithDdlListLastRowProps, WithPrecededByProps } from "../WithPrecededByProps"

export enum TitleRowUsage {
  Default = 'default',
  AsyncApiJsoSection = 'async-api-jso-section',
  JsoProperty = 'jso-property',
  PropertyTableSection = 'property-table-section',
  PropertyTableEntry = 'property-table-entry',
  JsonSchemaProperty = 'json-schema-property',
  /** A collapsible section title: the default row with a fixed-width expander column (`TitleRow.css`). */
  CollapsibleSection = 'collapsible-section',
}

export type TitleRowProps = WithPrecededByProps & WithDdlListLastRowProps & WithFramePositionProps & {
  value?: string // Document Mode
  titleContent?: ReactElement | ((layoutSide: LayoutSide) => ReactElement | null)
  expandable: boolean
  expanded?: boolean
  isRoot?: boolean
  onClickExpander?: () => void
  variant: TextValueVariant
  enableHeader?: boolean
  enableHeaderValue?: boolean
  subheader?: (layoutSide: LayoutSide) => ReactElement
  usage?: TitleRowUsage
  highlightingMode?: Map<DiffHiglightingApplicationArea, DiffHighlightingApplicationMode>
  // diffs
  diff?: ChangedPropertyMetaData
  descendantDiffs?: NodeDescendantDiffs
  diffsSeverities?: NodeDiffsSeverities
  hideLevelIndicatorWhenSideEmpty?: boolean
}

export type TitleRowContentProps = TitleRowProps & {
  layoutSide: LayoutSide
}
