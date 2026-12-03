// DEV panel injected by dev/mock-plugin.ts: scenario switches. Never shipped to Pages.

import { DEV_STATE_PATH, type DevState, type ScenarioOption } from './config.ts'

const COLLAPSED_KEY = 'apihub-pr-board.dev-panel-collapsed'
const PANEL_ID = 'dev-panel'
const COLLAPSED_CLASS = 'collapsed'
const REPORT_SELECT_ID = 'dev-report'
const REFRESH_SELECT_ID = 'dev-refresh'

const style = document.createElement('style')
style.textContent = `
  #${PANEL_ID} { position: fixed; right: 12px; bottom: 12px; z-index: 100; width: 270px; font: 12px/1.4 var(--font-sans);
    background: var(--surface); color: var(--fg); border: 1px dashed var(--example-ink);
    border-radius: 8px; box-shadow: var(--shadow); }
  #${PANEL_ID} header { display: flex; justify-content: space-between; align-items: center; padding: 6px 10px; cursor: pointer;
    color: var(--example-ink); font-weight: 600; letter-spacing: .06em; }
  #${PANEL_ID} .body { display: grid; gap: 8px; padding: 0 10px 10px; }
  #${PANEL_ID} label { display: grid; gap: 3px; color: var(--muted); }
  #${PANEL_ID} select { font: inherit; padding: 4px 6px; border-radius: 4px; border: 1px solid var(--line-strong);
    background: var(--surface); color: var(--fg); }
  #${PANEL_ID}.${COLLAPSED_CLASS} .body { display: none; }
  #${PANEL_ID} .hint { color: var(--muted); }
`
document.head.appendChild(style)

const panel = document.createElement('aside')
panel.id = PANEL_ID
try {
  if (localStorage.getItem(COLLAPSED_KEY) === '1') {
    panel.classList.add(COLLAPSED_CLASS)
  }
} catch { /* ignore */ }
document.body.appendChild(panel)

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

function select(id: string, label: string, options: ScenarioOption[], value: string): string {
  const items = options.map((option) =>
    `<option value="${escapeHtml(option.id)}"${option.id === value ? ' selected' : ''}>${
      escapeHtml(option.label)
    }</option>`
  ).join('')
  return `<label for="${id}">${escapeHtml(label)}<select id="${id}">${items}</select></label>`
}

function render(state: DevState): void {
  panel.innerHTML = `
    <header role="button" tabindex="0" aria-expanded="${!panel.classList.contains(COLLAPSED_CLASS)}"><span>DEV · ${
    state.live ? 'live GitHub data' : 'mock data'
  }</span><span>${panel.classList.contains(COLLAPSED_CLASS) ? '▲' : '▼'}</span></header>
    <div class="body">
      ${
    state.live
      ? '<div class="hint">Scenarios are off. Restart without --mode live to use mocks.</div>'
      : `${
        select(REPORT_SELECT_ID, 'prs.json on page load', state.reportScenarios, state.report)
        + select(REFRESH_SELECT_ID, 'Live loads (GraphQL)', state.refreshScenarios, state.refresh)
      }<div class="hint">Refresh accepts any token in mock mode.</div>`
  }
    </div>`
  const header = panel.querySelector('header')!
  header.onclick = () => {
    panel.classList.toggle(COLLAPSED_CLASS)
    try {
      localStorage.setItem(COLLAPSED_KEY, panel.classList.contains(COLLAPSED_CLASS) ? '1' : '0')
    } catch { /* ignore */ }
    render(state)
    panel.querySelector('header')!.focus()
  }
  header.onkeydown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      header.click()
    }
  }
  const report = panel.querySelector<HTMLSelectElement>(`#${REPORT_SELECT_ID}`)
  const refresh = panel.querySelector<HTMLSelectElement>(`#${REFRESH_SELECT_ID}`)
  if (report) {
    report.onchange = () => update({ report: report.value }, true)
  }
  if (refresh) {
    refresh.onchange = () => update({ refresh: refresh.value }, false)
  }
}

// A dev server that went away says so in the console instead of failing silently.
const failed = (error: Error): void => console.error(`DEV panel: ${error.message}`)

function update(change: Pick<DevState, 'report'> | Pick<DevState, 'refresh'>, reload: boolean): void {
  fetch(DEV_STATE_PATH, { method: 'POST', body: JSON.stringify(change) })
    .then((response): Promise<DevState> => response.json())
    .then((state) => (reload ? window.location.reload() : render(state)))
    .catch(failed)
}

fetch(DEV_STATE_PATH).then((response): Promise<DevState> => response.json()).then(render).catch(failed)
