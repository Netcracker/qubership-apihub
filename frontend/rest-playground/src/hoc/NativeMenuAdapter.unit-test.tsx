import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'jotai'
import type { PropsWithChildren, ReactNode } from 'react'

import { RequestSamples } from '../components/RequestSamples/RequestSamples'
import { requestSampleConfigs } from '../components/RequestSamples/requestSampleConfigs'
import { NativeMenuAdapter } from './NativeMenuAdapter'

jest.mock('@stoplight/mosaic', () => {
  const Container = ({ children }: PropsWithChildren) => <div>{children}</div>
  return {
    Box: Container,
    CopyButton: () => null,
    Panel: Object.assign(Container, {
      Titlebar: ({ children, rightComponent }: PropsWithChildren<{ rightComponent?: ReactNode }>) => (
        <div>{children}{rightComponent}</div>
      ),
      Content: Container,
    }),
  }
})

jest.mock('@stoplight/mosaic-code-viewer', () => ({
  CodeViewer: () => null,
}))

jest.mock('../components/RequestSamples/convertRequestToSample', () => ({
  convertRequestToSample: () => 'Request sample',
}))

describe('NativeMenuAdapter', () => {
  it.each(['Preview', 'Raw'])('lists each response view once when the title is %s', async title => {
    const user = userEvent.setup()
    const onChange = jest.fn()
    render(
      <NativeMenuAdapter
        title={title}
        menuItems={[{ id: 'preview', title: 'Preview' }, { id: 'raw', title: 'Raw' }]}
        onChange={onChange}
      />,
    )

    const selector = screen.getByRole('combobox')
    expect(screen.getByDisplayValue(title)).toBe(selector)
    expect(within(selector).getAllByRole('option').map(option => option.textContent)).toEqual(['Preview', 'Raw'])

    await user.selectOptions(selector, title === 'Preview' ? 'raw' : 'preview')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0].target.value).toBe(title === 'Preview' ? 'raw' : 'preview')
    expect(within(selector).getAllByRole('option').map(option => option.textContent)).toEqual(['Preview', 'Raw'])
  })

  it('preserves the RequestSamples title and language choices across repeated selections', async () => {
    localStorage.clear()
    const user = userEvent.setup()
    render(
      <Provider>
        <RequestSamples
          request={{
            url: 'https://example.com',
            method: 'GET',
            bodySize: 0,
            cookies: [],
            headers: [],
            headersSize: 0,
            httpVersion: 'HTTP/1.1',
            queryString: [],
          }}
        />
      </Provider>,
    )

    const selector = screen.getByRole('combobox')
    expect(screen.getByDisplayValue('Request Sample: Shell')).toBe(selector)
    expect(within(selector).getAllByRole('option').map(option => option.textContent)).toEqual(
      Object.keys(requestSampleConfigs),
    )

    for (const language of ['Python', 'Shell']) {
      await user.selectOptions(selector, language)

      expect(screen.getByDisplayValue(`Request Sample: ${language}`)).toBe(selector)
      expect(within(selector).getAllByRole('option').map(option => option.textContent)).toEqual(
        Object.keys(requestSampleConfigs),
      )
    }
  })
})
