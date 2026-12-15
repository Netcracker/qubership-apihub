import { createGraphApiTree, GraphApiTreeNode, graphSchemaNodeKind } from '@netcracker/qubership-apihub-api-data-model'
import { DiffAction, unclassified } from '@netcracker/qubership-apihub-api-diff'
import { normalize } from '@netcracker/qubership-apihub-api-unifier'
import { buildFromSchema } from '@netcracker/qubership-apihub-graphapi'
import { buildSchema } from 'graphql'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { buildNodeTitleData } from '../../builders/nodes'
import { ChangeSeverityFiltersContext } from '../../contexts/ChangeSeverityFiltersContext'
import { CHANGED_LAYOUT_SIDE } from '../../types/internal/LayoutSide'
import { DOCUMENT_LAYOUT_MODE, INLINE_DIFFS_LAYOUT_MODE } from '../../types/LayoutMode'
import { DirectivesSubtitle } from './internal/layout/HeaderRow/DirectivesSubtitle'

describe('GraphSchemaViewer repeatable directives display', () => {
  it('uses the directive name without occurrence suffix for repeated directive usage nodes', () => {
    const sdl = `
      directive @tag(name: String!) repeatable on FIELD_DEFINITION
      type Query {
        product: Product
      }
      type Product {
        name: String @tag(name: "public") @tag(name: "beta")
      }
    `
    const graphApi = normalize(buildFromSchema(buildSchema(sdl, { noLocation: true })), {
      validate: true,
      unify: true,
    })
    const tree = createGraphApiTree(graphApi, 6)

    const outputNode = tree.root!
      .children().find(child => child.kind === 'query')!
      .children().find(child => child.kind === graphSchemaNodeKind.output)!
    const fieldNode = outputNode.children().find(child => child.kind === graphSchemaNodeKind.method)!
    const usedDirectivesNode = fieldNode.children().find(child => child.kind === graphSchemaNodeKind.usedDirectives)!
    const directiveUsages = usedDirectivesNode.children().filter(
      (child): child is GraphApiTreeNode => child.kind === graphSchemaNodeKind.directiveUsage,
    )

    expect(directiveUsages).toHaveLength(2)
    const titles = directiveUsages.map(usage =>
      buildNodeTitleData({
        node: usage,
        nodeValue: usage.value(),
        nodeMeta: usage.meta,
      }).title
    )

    expect(titles).toEqual(['tag', 'tag'])
  })

  it('strips occurrence suffix when rendering DirectivesSubtitle while preserving diff lookup by occurrence key', () => {
    const html = renderToStaticMarkup(
      createElement(
        ChangeSeverityFiltersContext.Provider,
        { value: [unclassified] },
        createElement(DirectivesSubtitle, {
          values: ['key', 'key#2'],
          layoutMode: INLINE_DIFFS_LAYOUT_MODE,
          layoutSide: CHANGED_LAYOUT_SIDE,
          $metaChanges: {
            directives: {
              'key#2': {
                action: DiffAction.add,
                type: unclassified,
                scope: 'directive-usages',
                description: '',
                afterValue: {},
                afterDeclarationPaths: [['components', 'objects', 'Product', 'directives', 'key#2']],
              },
            },
          },
        }),
      ),
    )

    expect(html).not.toContain('@key#2')
    expect(html.match(/@key(?=<)/g)).toHaveLength(2)
    // Diff highlighting for the second occurrence must still resolve against $metaChanges.directives['key#2']
    expect(html).toContain('diffs-highlighter_green')
  })

  it('strips occurrence suffix in document layout mode', () => {
    const html = renderToStaticMarkup(
      createElement(DirectivesSubtitle, {
        values: ['tag', 'tag#2', 'tag#3'],
        layoutMode: DOCUMENT_LAYOUT_MODE,
        layoutSide: CHANGED_LAYOUT_SIDE,
      }),
    )

    expect(html).not.toContain('#2')
    expect(html).not.toContain('#3')
    expect(html.match(/@tag(?=<)/g)).toHaveLength(3)
  })
})
