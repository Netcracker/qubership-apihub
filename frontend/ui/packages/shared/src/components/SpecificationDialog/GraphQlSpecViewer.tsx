import type { FC } from 'react'
import { memo, useMemo } from 'react'
import type { SpecViewMode } from '../SpecViewToggler'
import { DOC_SPEC_VIEW_MODE, INTROSPECTION_SPEC_VIEW_MODE, SCHEMA_SPEC_VIEW_MODE } from '../SpecViewToggler'
import { RawSpecView } from './RawSpecView'
import { GraphqlApiSpecView } from './GraphqlApiSpecView'
import type { Spec } from '../../entities/specs'
import type { ProxyServer } from '../../entities/services'
import { CONTENT_PLACEHOLDER_AREA, Placeholder } from '../Placeholder'
import { transformGraphQlSpec } from './transformGraphQlSpec'

export type GraphQlSpecViewerProps = {
  view: SpecViewMode
  spec: Spec
  value: string
  proxyServer?: ProxyServer
  header?: string
}

export const GRAPHQL_VIEW_MODES: SpecViewMode[] = [DOC_SPEC_VIEW_MODE, SCHEMA_SPEC_VIEW_MODE, INTROSPECTION_SPEC_VIEW_MODE]

export const GraphQlSpecViewer: FC<GraphQlSpecViewerProps> = /* @__PURE__ */ memo<GraphQlSpecViewerProps>(({
  view,
  spec,
  value,
  proxyServer,
  header,
}) => {
  const transformed = useMemo(() => transformGraphQlSpec(value, spec.extension, view), [spec.extension, value, view])

  if (view === DOC_SPEC_VIEW_MODE) {
    return (
      <GraphqlApiSpecView
        value={value}
        fetchDataUrl={proxyServer?.url}
        header={header}
      />
    )
  }

  if (transformed.error) {
    return <Placeholder invisible={false} area={CONTENT_PLACEHOLDER_AREA} message={transformed.error} />
  }

  return (
    <RawSpecView
      sx={{ mx: 0, height: '100%' }}
      value={transformed.value}
      type={spec.type}
      extension={transformed.extension}
    />
  )
})
