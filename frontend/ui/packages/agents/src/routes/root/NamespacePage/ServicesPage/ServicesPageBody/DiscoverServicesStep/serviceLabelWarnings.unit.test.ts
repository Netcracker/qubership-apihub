import {
  getServiceLabelWarning,
  MISSING_API_DOCUMENTS_LABEL_WARNING,
  UNEXPECTED_API_DOCUMENTS_LABEL_WARNING,
} from './serviceLabelWarnings'

const DOCUMENT = { name: 'Linter Service API' }

describe('getServiceLabelWarning', () => {
  test('warns that API documents are missing when a backend has none', () => {
    expect(getServiceLabelWarning({ specs: [], labels: createComponentLabel('backend') }))
      .toBe(MISSING_API_DOCUMENTS_LABEL_WARNING)
  })

  test('does not warn when a backend has API documents', () => {
    expect(getServiceLabelWarning({ specs: [DOCUMENT], labels: createComponentLabel('backend') })).toBeUndefined()
  })

  test('warns of unexpected API documents when a frontend has them', () => {
    expect(getServiceLabelWarning({ specs: [DOCUMENT], labels: createComponentLabel('frontend') }))
      .toBe(UNEXPECTED_API_DOCUMENTS_LABEL_WARNING)
  })

  test('does not warn when a frontend has no API documents', () => {
    expect(getServiceLabelWarning({ specs: [], labels: createComponentLabel('frontend') })).toBeUndefined()
  })

  test('does not warn for another component type', () => {
    expect(getServiceLabelWarning({ specs: [], labels: createComponentLabel('database') })).toBeUndefined()
    expect(getServiceLabelWarning({ specs: [DOCUMENT], labels: createComponentLabel('database') })).toBeUndefined()
  })
})

function createComponentLabel(component: string): Record<string, string> {
  return { 'app.kubernetes.io/component': component }
}
