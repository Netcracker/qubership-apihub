import { renderToStaticMarkup } from 'react-dom/server'

import { JavaClassViewer } from '../src/components/JavaClassViewer/JavaClassViewer'
import { JavaElementIcon } from '../src/components/JavaClassViewer/JavaElementIcon'

const classKey = { className: 'example.Widget' }
const classRow = { className: classKey.className, elementType: 'CLASS', status: 'UNCHANGED' }

describe('JavaClassViewer static rendering', () => {
  it.each([false, true])('renders a semantic h1 and accessible kind icon without text kind label (deprecated: %s)', deprecated => {
    const source = { artifacts: [{ changes: [{ ...classRow, deprecated }] }] }
    const markup = renderToStaticMarkup(<JavaClassViewer source={source} classKey={classKey} />)

    expect(markup).toMatch(/<h1\b[^>]*class="[^"]*api-doc-viewer-java-class-title[^"]*"[^>]*>/)
    const icon = markup.match(/<span\b[^>]*data-testid="java-element-icon"[^>]*>.*?<\/span><\/span>/)?.[0]
    expect(icon).toContain('role="img"')
    expect(icon).toContain('aria-label="Class"')
    expect(icon).toContain('title="Class"')
    expect(icon).toContain('<span aria-hidden="true">C</span>')
    expect(markup).toContain('>Widget</span>')
    expect(markup).not.toContain('>Class<')
    expect(markup.includes('data-testid="java-class-deprecated"')).toBe(deprecated)
  })

  it.each([
    { status: 'NEW', color: 'green', changeTypes: [] },
    { status: 'REMOVED', color: 'red', changeTypes: [] },
    { status: 'MODIFIED', color: 'yellow', changeTypes: ['CLASS_NOW_ABSTRACT'] },
    { status: 'UNCHANGED', color: 'yellow', changeTypes: ['ANNOTATION_ADDED'] },
  ])('highlights class and member rows for $status in $color', ({ status, color, changeTypes }) => {
    const source = {
      artifacts: [{
        changes: [
          { ...classRow, status, changeTypes },
          {
            className: classKey.className,
            elementType: 'METHOD',
            member: 'void reset()',
            status,
            changeTypes: status === 'MODIFIED' ? ['METHOD_NOW_ABSTRACT'] : changeTypes,
          },
        ],
      }],
    }

    const markup = renderToStaticMarkup(<JavaClassViewer source={source} classKey={classKey} />)
    const classes = Array.from(markup.matchAll(/<div\b[^>]*\bclass="([^"]+)"/g), match => match[1].split(' '))

    for (const rowClass of ['api-doc-viewer-java-class-header', 'api-doc-viewer-java-member-node-viewer']) {
      const row = classes.find(classNames => classNames.includes(rowClass))
      expect(row?.filter(className => className.startsWith('api-doc-viewer-diffs-background_')))
        .toEqual([`api-doc-viewer-diffs-background_${color}`])
    }
  })

  it('keeps class highlighting and member content when noHeading hides the title', () => {
    const source = {
      artifacts: [{
        changes: [
          { ...classRow, status: 'MODIFIED', changeTypes: ['CLASS_NOW_ABSTRACT'] },
          { ...classRow, elementType: 'METHOD', member: 'void reset()', status: 'NEW' },
        ],
      }],
    }

    const markup = renderToStaticMarkup(<JavaClassViewer source={source} classKey={classKey} noHeading={true} />)

    expect(markup).not.toMatch(/<h1\b/)
    expect(markup).toContain('api-doc-viewer-diffs-background_yellow')
    expect(markup).toContain('api-doc-viewer-diffs-background_green')
    expect(markup).toContain('reset')
  })

  const referenceSource = {
    artifacts: [{
      changes: [
        { ...classRow, superclass: 'example.Base' },
        { elementType: 'CLASS', className: 'example.Base', status: 'UNCHANGED' },
      ],
    }],
  }

  it('renders a local type reference as plain text when navigation is disabled', () => {
    const markup = renderToStaticMarkup(
      <JavaClassViewer source={referenceSource} classKey={classKey} navigationLinkBuilder={undefined} />,
    )

    expect(markup).toContain('<span title="example.Base">Base</span>')
    expect(markup).not.toMatch(/<a\b/)
  })

  it('links a local type reference when a navigation builder is provided', () => {
    const markup = renderToStaticMarkup(
      <JavaClassViewer
        source={referenceSource}
        classKey={classKey}
        navigationLinkBuilder={className => `/classes/${className}`}
      />,
    )

    expect(markup).toMatch(/<a\b[^>]*href="\/classes\/example\.Base"[^>]*title="example\.Base"[^>]*>.*Base<\/a>/)
  })

  it('renders an empty class in plain mode without member sections or diff backgrounds', () => {
    const source = { artifacts: [{ changes: [classRow] }] }

    const markup = renderToStaticMarkup(<JavaClassViewer source={source} classKey={classKey} />)

    expect(markup).toContain('data-testid="java-class-viewer"')
    expect(markup).toContain('>Widget</span>')
    expect(markup).not.toContain('data-testid="java-section-node-viewer"')
    expect(markup).not.toContain('data-testid="java-member-node-viewer"')
    expect(markup).not.toContain('api-doc-viewer-diffs-background_')
  })
})

describe('JavaElementIcon static rendering', () => {
  it('renders an accessible standalone compact class icon', () => {
    const markup = renderToStaticMarkup(<JavaElementIcon kind="CLASS" size="compact" />)

    expect(markup).toContain('role="img"')
    expect(markup).toContain('aria-label="Class"')
    expect(markup).toContain('title="Class"')
    expect(markup).toContain('api-doc-viewer-java-element-icon-compact')
    expect(markup).toContain('<span aria-hidden="true">C</span>')
  })
})
