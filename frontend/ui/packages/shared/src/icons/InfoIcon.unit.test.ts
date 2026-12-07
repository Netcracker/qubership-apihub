import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { InfoIcon } from './InfoIcon'

describe('InfoIcon', () => {
  test('preserves the default test ID, small size, and subdued action color', () => {
    const markup = renderToStaticMarkup(createElement(InfoIcon))

    expect(markup).toContain('data-testid="InfoIcon"')
    expect(markup).toContain('MuiSvgIcon-fontSizeSmall')
    expect(markup).toContain('MuiSvgIcon-colorAction')
    expect(markup).toContain('opacity="0.9"')
    expect(markup).toContain('viewBox="0 0 20 20"')
    expect(markup.match(/<path /g)).toHaveLength(3)
  })

  test('allows consumers to override the test ID, size, and color', () => {
    const markup = renderToStaticMarkup(createElement(InfoIcon, {
      'data-testid': 'CustomInfoIcon',
      fontSize: 'large',
      color: 'error',
    }))

    expect(markup).toContain('data-testid="CustomInfoIcon"')
    expect(markup).not.toContain('data-testid="InfoIcon"')
    expect(markup).toContain('MuiSvgIcon-fontSizeLarge')
    expect(markup).toContain('MuiSvgIcon-colorError')
    expect(markup).not.toContain('opacity=')
  })
})
