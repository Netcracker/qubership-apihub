'use strict'
/**
 * Renders the AI Autonomous weekly report as an email-client-safe HTML document with inline styles.
 *
 * Uses table-based layout, inline CSS, and Outlook MSO conditional wrappers so the report renders cleanly across
 * Outlook, Gmail, and Apple Mail. Shows issues, pull requests, execution levels, attempt outcomes, and detailed AI
 * cost and token breakdowns by model, flow, and task (issue or pull request). Contains no people's names or logins.
 */

const stops = require('./lib/stops')
const usage = require('./lib/usage')
const { levelOfLabels } = require('./levels')
const { agentIssueOf } = require('./route')

const FLOW_ORDER = ['review', 'analyze', 'implement', 'ci-fix', 'ci-check', 'chat']
const MAX_PR_ROWS = 20
const MAX_MERGED_ROWS = 15
const MAX_ISSUE_ROWS = 20
const MAX_REVIEWED_ROWS = 15
const MAX_TASK_COST_ROWS = 25

const LABEL_SUITABLE = 'ai:suitable'
const LABEL_UNSUITABLE = 'ai:unsuitable'
const LABEL_COMPLETED = 'agent:completed'
const LABEL_APPROVAL = stops.labelOf('approval-required')

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const LEVEL_META = {
  'ai:l0-assistant': { label: 'L0 Assistant', color: '#6b7a99', bg: '#eef1f7' },
  'ai:l1-executor': { label: 'L1 Executor', color: '#2758c5', bg: '#e8f0fe' },
  'ai:l2-agent': { label: 'L2 Agent', color: '#7c3aed', bg: '#f3ebff' },
  'ai:l3-autonomous': { label: 'L3 Autonomous', color: '#078776', bg: '#ddf6f0' },
  null: { label: 'No level', color: '#9aa7bc', bg: '#f1f4f8' },
}

const ATTEMPT_META = {
  'ci-green': { label: 'ci-green', color: '#078776', bg: '#ddf6f0' },
  'pr-opened': { label: 'pr-opened', color: '#2758c5', bg: '#e8f0fe' },
  draft: { label: 'draft', color: '#5c6b84', bg: '#eef1f6' },
  unrelated: { label: 'unrelated', color: '#7c3aed', bg: '#f3ebff' },
  blocked: { label: 'blocked', color: '#b45309', bg: '#fef3c7' },
  'ci-red': { label: 'ci-red', color: '#c83a47', bg: '#fdecee' },
  error: { label: 'error', color: '#b91c1c', bg: '#fee2e2' },
  stopped: { label: 'stopped', color: '#64748b', bg: '#f1f5f9' },
}

const FLOW_COLORS = {
  implement: '#2758c5',
  review: '#7c3aed',
  analyze: '#0d9488',
  'ci-fix': '#d97706',
  'ci-check': '#0284c7',
  chat: '#64748b',
}

const MODEL_PALETTE = ['#2758c5', '#0d9488', '#7c3aed', '#d97706', '#dc2626', '#0284c7', '#4f46e5', '#64748b']

const labelNames = (item) => (item?.labels ?? []).map((l) => (typeof l === 'string' ? l : l?.name)).filter(Boolean)
const hasLabel = (item, name) => labelNames(item).includes(name)
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const usd = (n) => `$${usage.formatUsd(n)}`
const pct = (fraction) => `${Math.round(num(fraction) * 100)}%`
const intFmt = (n) => Math.round(num(n)).toLocaleString('en-US')

/** Escapes HTML special characters for safe interpolation in text and attribute values. */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Formats a token count compactly (`1.2M`, `45.3k`, `820`). */
function formatTokens(n) {
  const value = Math.max(0, Math.round(num(n)))
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`
  return String(value)
}

/** Formats an ISO date prefix (`YYYY-MM-DD`) as `17 Oct 2026` or `17 Oct`. */
function shortDate(iso, withYear = true) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  const mon = MONTHS[(m ?? 1) - 1] ?? ''
  return withYear ? `${d} ${mon} ${y}` : `${d} ${mon}`
}

/** Formats the report period for the email header. */
function formatDateRange(period) {
  const sameYear = String(period.from).slice(0, 4) === String(period.to).slice(0, 4)
  const start = shortDate(period.from, !sameYear)
  const end = shortDate(period.to, true)
  const unit = period.days === 1 ? 'day' : 'days'
  return `${start} &ndash; ${end} UTC &nbsp;&middot;&nbsp; ${period.days} ${unit}`
}

/** Formats the email subject line. */
function formatSubject(period, repo) {
  const from = String(period.from).slice(0, 10)
  const to = String(period.to).slice(0, 10)
  const name = repo ? repo.split('/').pop() : 'AI Autonomous'
  return `[${name}] AI Autonomous weekly report (${from} to ${to} UTC)`
}

/** Builds a GitHub URL for an issue or pull request when `html_url` is not already present. */
function itemUrl(repo, kind, number, htmlUrl) {
  if (typeof htmlUrl === 'string' && /^https?:\/\//i.test(htmlUrl)) return htmlUrl
  if (!repo || !number) return ''
  const segment = kind === 'pull' ? 'pull' : 'issues'
  return `https://github.com/${repo}/${segment}/${number}`
}

function inPeriod(at, period) {
  if (typeof at !== 'string') return false
  const t = Date.parse(at)
  return Number.isFinite(t) && t >= Date.parse(period.from) && t <= Date.parse(period.to)
}

const modelOf = (r) => `${r?.model ?? 'unknown'}${r?.variant ? `:${r.variant}` : ''}`

function addTokens(bucket, r) {
  bucket.calls += 1
  bucket.input += num(r?.input)
  bucket.cached += num(r?.cached)
  bucket.output += num(r?.output)
  bucket.reasoning += num(r?.reasoning)
  bucket.usd += num(r?.usd)
}

/**
 * Aggregates cost and token usage within `period` by model, by flow, and by task (issue or pull request).
 *
 * @param {object[]} states parsed state comments
 * @param {{ from: string, to: string, days: number }} period
 * @param {Map<number, { title?: string, html_url?: string, kind?: string }>} [itemsByNumber]
 * @param {string} [repo]
 */
function costBreakdown(states, period, itemsByNumber = new Map(), repo = '') {
  const modelMap = new Map()
  const flowMap = new Map()
  const taskMap = new Map()
  const total = { calls: 0, input: 0, cached: 0, output: 0, reasoning: 0, usd: 0 }

  for (const st of states ?? []) {
    const number = st?.number
    const kind = st?.kind === 'pull' ? 'pull' : 'issue'
    for (const r of st?.costs ?? []) {
      if (!inPeriod(r?.at, period)) continue
      addTokens(total, r)

      const mKey = modelOf(r)
      const mRow = modelMap.get(mKey) ?? { model: mKey, calls: 0, input: 0, cached: 0, output: 0, reasoning: 0, usd: 0 }
      addTokens(mRow, r)
      modelMap.set(mKey, mRow)

      const fKey = r?.flow ?? 'unknown'
      const fRow = flowMap.get(fKey) ?? { flow: fKey, calls: 0, input: 0, cached: 0, output: 0, reasoning: 0, usd: 0 }
      addTokens(fRow, r)
      flowMap.set(fKey, fRow)

      if (number != null) {
        const tKey = `${kind}:${number}`
        const meta = itemsByNumber.get(number) ?? {}
        const tRow = taskMap.get(tKey) ?? {
          number,
          kind,
          title: meta.title ?? '',
          url: itemUrl(repo, kind, number, meta.html_url),
          flows: new Set(),
          calls: 0,
          input: 0,
          cached: 0,
          output: 0,
          reasoning: 0,
          usd: 0,
        }
        tRow.flows.add(fKey)
        addTokens(tRow, r)
        taskMap.set(tKey, tRow)
      }
    }
  }

  const shareOf = (row) => (total.usd > 0 ? row.usd / total.usd : total.calls > 0 ? row.calls / total.calls : 0)
  const flowRank = (f) => (FLOW_ORDER.includes(f) ? FLOW_ORDER.indexOf(f) : FLOW_ORDER.length)

  const models = [...modelMap.values()]
    .map((r) => ({ ...r, share: shareOf(r) }))
    .sort((a, b) => b.usd - a.usd || b.calls - a.calls || byName(a.model, b.model))

  const flows = [...flowMap.values()]
    .map((r) => ({ ...r, share: shareOf(r) }))
    .sort((a, b) => flowRank(a.flow) - flowRank(b.flow) || byName(a.flow, b.flow))

  const tasks = [...taskMap.values()]
    .map((r) => ({
      ...r,
      flows: [...r.flows].sort((a, b) => flowRank(a) - flowRank(b) || byName(a, b)),
      share: shareOf(r),
    }))
    .sort((a, b) => b.usd - a.usd || b.calls - a.calls || b.number - a.number)

  return { models, flows, tasks, total }
}

// ---------------------------------------------------------------------------------------------------------------
// HTML primitives (email-client-safe inline styles)
// ---------------------------------------------------------------------------------------------------------------

function table(rows, style = '') {
  return (
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ' +
    `style="border-collapse:collapse;${style}">${rows}</table>`
  )
}

function link(url, label, style = 'color:#2758c5;text-decoration:none;font-weight:bold') {
  if (!url) return `<span style="${style}">${escapeHtml(label)}</span>`
  return `<a href="${escapeHtml(url)}" style="${style}">${escapeHtml(label)}</a>`
}

function badge(text, color, bg) {
  return (
    `<span style="display:inline-block;border-radius:4px;padding:2px 7px;font-size:11px;font-weight:bold;` +
    `line-height:16px;white-space:nowrap;background:${bg};color:${color}">${escapeHtml(text)}</span>`
  )
}

function section(title, subtitle, content) {
  const sub = subtitle
    ? `<span style="font-size:13px;font-weight:normal;color:#64748b;margin-left:8px">${subtitle}</span>`
    : ''
  return (
    '<tr><td class="pad" style="padding:24px 32px;border-top:1px solid #e2e8f0">' +
    `<h2 style="margin:0 0 14px;font-size:17px;line-height:22px;color:#0f172a">${title}${sub}</h2>` +
    `${content}</td></tr>`
  )
}

function stackedBar(segments) {
  const total = segments.reduce((s, seg) => s + seg.value, 0)
  if (total <= 0) return ''
  const cells = segments
    .filter((seg) => seg.value > 0)
    .map(
      (seg) =>
        `<td bgcolor="${seg.color}" width="${((seg.value * 100) / total).toFixed(2)}%" height="10" ` +
        'style="line-height:10px;font-size:1px">&nbsp;</td>',
    )
    .join('')
  return table(`<tr>${cells}</tr>`, 'border-radius:4px;overflow:hidden;margin-bottom:10px;')
}

function miniBar(share, color) {
  const width = Math.max(share > 0 ? 4 : 0, Math.min(100, Math.round(share * 100)))
  return (
    '<table role="presentation" width="76" cellpadding="0" cellspacing="0" border="0" ' +
    'style="border-collapse:collapse;background:#eef2f7;display:inline-table;vertical-align:middle">' +
    `<tr><td bgcolor="${color}" width="${width}%" height="6" style="line-height:6px;font-size:1px">&nbsp;</td>` +
    `<td width="${100 - width}%" height="6" style="line-height:6px;font-size:1px">&nbsp;</td></tr></table>`
  )
}

function thCell(label, align = 'left') {
  return (
    `<th align="${align}" style="padding:7px 8px;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;` +
    `color:#64748b;border-bottom:2px solid #e2e8f0;font-weight:bold;white-space:nowrap">${label}</th>`
  )
}

function prStatusBadge(pr) {
  if (pr?.pull_request?.merged_at || pr?.merged_at) return badge('Merged', '#065f46', '#d1fae5')
  const stopList = stops.stopLabels(labelNames(pr))
  const waiting = stopList.filter((name) => name !== LABEL_APPROVAL)
  if (waiting.length > 0) {
    const reason = waiting[0].replace(/^needs-human:/, '')
    return badge(reason, '#9a3412', '#ffedd5')
  }
  if (hasLabel(pr, LABEL_APPROVAL)) return badge('Waiting approval', '#1d4ed8', '#dbeafe')
  if (hasLabel(pr, LABEL_COMPLETED)) return badge('Completed', '#0f766e', '#ccfbf1')
  if (pr?.draft === true) return badge('Draft', '#475569', '#e2e8f0')
  return badge(pr?.state === 'closed' ? 'Closed' : 'Open', '#475569', '#f1f5f9')
}

function issueStatusBadges(issue) {
  const out = []
  if (hasLabel(issue, LABEL_UNSUITABLE)) out.push(badge('Unsuitable', '#991b1b', '#fee2e2'))
  else if (hasLabel(issue, LABEL_SUITABLE)) out.push(badge('Suitable', '#065f46', '#d1fae5'))
  else out.push(badge('Not assessed', '#475569', '#f1f5f9'))

  const stopList = stops.stopLabels(labelNames(issue)).filter((name) => name !== LABEL_APPROVAL)
  if (stopList.length > 0) {
    out.push(badge(stopList[0].replace(/^needs-human:/, ''), '#9a3412', '#ffedd5'))
  }
  return out.join(' ')
}

function levelBadge(level) {
  const meta = LEVEL_META[level] ?? LEVEL_META[null]
  return badge(meta.label, meta.color, meta.bg)
}

function tokenSummary(row) {
  const inputTokens = num(row.input) + num(row.cached)
  const outputTokens = num(row.output) + num(row.reasoning)
  if (inputTokens === 0 && outputTokens === 0) return '<span style="color:#94a3b8">&mdash;</span>'
  const cachedPart = num(row.cached) > 0 ? ` (${formatTokens(row.cached)} cached)` : ''
  return (
    `<span style="font-size:12px;color:#475569;white-space:nowrap">` +
    `${formatTokens(inputTokens)} in${cachedPart} &middot; ${formatTokens(outputTokens)} out</span>`
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Section renderers
// ---------------------------------------------------------------------------------------------------------------

function renderHero({ repo, period, issues, levels, agentPrs, reviewed, breakdown }) {
  const kpis = [
    {
      value: usd(breakdown.total.usd),
      label: 'AI cost (est.)',
      sub: `${intFmt(breakdown.total.calls)} ${breakdown.total.calls === 1 ? 'call' : 'calls'}`,
    },
    {
      value: intFmt(agentPrs.opened),
      label: 'Agent PRs opened',
      sub: `${intFmt(agentPrs.merged)} merged &middot; ${intFmt(agentPrs.completed)} completed`,
    },
    {
      value: intFmt(issues.total),
      label: 'Issues created',
      sub: `${intFmt(issues.suitable)} suitable &middot; ${intFmt(issues.unsuitable)} unsuitable`,
    },
    {
      value: intFmt(reviewed),
      label: 'PRs reviewed',
      sub: `${intFmt(levels.total)} total PRs merged`,
    },
  ]
  const kpiCells = kpis
    .map(
      (k) =>
        '<td class="kpi" width="25%" valign="top" style="padding:14px 8px 0 0;color:#cbd5e1;font-size:12px">' +
        `<div style="font-size:24px;line-height:30px;font-weight:bold;color:#ffffff">${k.value}</div>` +
        `<div style="font-weight:bold;color:#e2e8f0;margin-top:2px">${k.label}</div>` +
        `<div style="font-size:11px;color:#94a3b8;margin-top:2px">${k.sub}</div></td>`,
    )
    .join('')

  const repoLine = repo ? ` &nbsp;&middot;&nbsp; ${escapeHtml(repo)}` : ''
  return (
    '<tr><td class="pad" bgcolor="#13264b" ' +
    'style="padding:28px 32px;background:#13264b;border-top:5px solid #40d2b3">' +
    '<div style="font-size:11px;letter-spacing:1.5px;font-weight:bold;color:#5eead4;text-transform:uppercase">' +
    `Qubership APIHUB &nbsp;/&nbsp; AI Autonomous</div>` +
    '<h1 style="font-size:26px;line-height:32px;margin:10px 0 4px;color:#ffffff">Weekly Report</h1>' +
    `<div style="color:#cbd5e1;font-size:13px;margin-bottom:20px">${formatDateRange(period)}${repoLine}</div>` +
    table(`<tr>${kpiCells}</tr>`, 'border-top:1px solid #334a73;') +
    '</td></tr>'
  )
}

function renderAgentPrsSection({ repo, agentPrs, agentPrItems, taskCostByKey }) {
  const pills = [
    `Opened: <b>${intFmt(agentPrs.opened)}</b>`,
    `Completed: <b>${intFmt(agentPrs.completed)}</b>`,
    `Merged: <b>${intFmt(agentPrs.merged)}</b>`,
    `Waiting approval: <b>${intFmt(agentPrs.waitingApproval ?? 0)}</b>`,
    `Draft / needs-human: <b>${intFmt(agentPrs.draftOrNeedsHuman)}</b>`,
  ].join(' &nbsp;&middot;&nbsp; ')
  const summaryLine = `<div style="font-size:13px;color:#475569;margin-bottom:14px;line-height:20px">${pills}</div>`

  const list = [...(agentPrItems ?? [])].sort((a, b) => (b.number ?? 0) - (a.number ?? 0))
  if (list.length === 0) {
    return section(
      'Agent pull requests',
      '0 opened',
      summaryLine + '<div style="font-size:13px;color:#64748b">No pull requests were opened by the agent in this period.</div>',
    )
  }

  const rows = list.slice(0, MAX_PR_ROWS).map((pr) => {
    const issueNum = agentIssueOf(pr.body)
    const prCost = (taskCostByKey.get(`pull:${pr.number}`)?.usd ?? 0) + (issueNum ? (taskCostByKey.get(`issue:${issueNum}`)?.usd ?? 0) : 0)
    const level = levelOfLabels(pr.labels)
    const prLink = link(itemUrl(repo, 'pull', pr.number, pr.html_url), `#${pr.number}`)
    const issuePart = issueNum
      ? `Closes ${link(itemUrl(repo, 'issue', issueNum), `issue #${issueNum}`, 'color:#64748b;text-decoration:none;font-weight:bold')}`
      : ''
    const levelPart = level ? ` &nbsp;${levelBadge(level)}` : ''
    const metaLine = issuePart || levelPart ? `<div style="font-size:12px;color:#64748b;margin-top:3px">${issuePart}${levelPart}</div>` : ''
    const costCell = prCost > 0 ? `<span style="font-weight:bold;color:#0f172a">${usd(prCost)}</span>` : '<span style="color:#94a3b8">&mdash;</span>'
    return (
      '<tr>' +
      `<td valign="top" style="padding:10px 8px 10px 0;border-bottom:1px solid #f1f5f9;white-space:nowrap">${prStatusBadge(pr)}</td>` +
      `<td valign="top" style="padding:10px 8px;border-bottom:1px solid #f1f5f9;line-height:20px;overflow-wrap:anywhere;word-break:break-word">` +
      `${prLink} &nbsp;<span style="color:#0f172a">${escapeHtml(pr.title || `Pull request #${pr.number}`)}</span>${metaLine}</td>` +
      `<td valign="top" align="right" style="padding:10px 0 10px 8px;border-bottom:1px solid #f1f5f9;white-space:nowrap;font-size:13px">${costCell}</td>` +
      '</tr>'
    )
  })

  const overflow =
    list.length > MAX_PR_ROWS
      ? `<div style="font-size:12px;color:#64748b;margin-top:8px">Showing ${MAX_PR_ROWS} of ${list.length} agent pull requests.</div>`
      : ''

  const tbl = table(
    `<thead><tr>${thCell('Status')}${thCell('Pull request')}${thCell('Cost', 'right')}</tr></thead><tbody>${rows.join('')}</tbody>`,
  )
  return section('Agent pull requests', `${intFmt(agentPrs.opened)} opened`, summaryLine + tbl + overflow)
}

function renderLevelsSection({ repo, levels, mergedItems }) {
  const bar = stackedBar(
    levels.rows.map((r) => ({
      value: r.count,
      color: (LEVEL_META[r.level] ?? LEVEL_META[null]).color,
    })),
  )

  const rows = levels.rows
    .map((r) => {
      const meta = LEVEL_META[r.level] ?? LEVEL_META[null]
      const code = r.level ? `<code style="font-size:12px;color:#475569">${escapeHtml(r.level)}</code>` : '<span style="color:#64748b">No level</span>'
      return (
        '<tr>' +
        `<td style="padding:7px 8px 7px 0;border-bottom:1px solid #f1f5f9"><b style="color:${meta.color}">&#9632;</b> &nbsp;${code}</td>` +
        `<td align="right" style="padding:7px 8px;border-bottom:1px solid #f1f5f9;font-weight:bold;color:#0f172a">${intFmt(r.count)}</td>` +
        `<td align="right" style="padding:7px 0 7px 8px;border-bottom:1px solid #f1f5f9;color:#475569;white-space:nowrap">${miniBar(r.share, meta.color)} &nbsp;${pct(r.share)}</td>` +
        '</tr>'
      )
    })
    .join('')

  const summaryTable = table(
    `<thead><tr>${thCell('Execution level')}${thCell('Merged PRs', 'right')}${thCell('Share', 'right')}</tr></thead><tbody>${rows}</tbody>`,
  )

  const leveledMerged = [...(mergedItems ?? [])]
    .filter((pr) => levelOfLabels(pr.labels) !== null)
    .sort((a, b) => (b.number ?? 0) - (a.number ?? 0))

  let prListHtml = ''
  if (leveledMerged.length > 0) {
    const items = leveledMerged
      .slice(0, MAX_MERGED_ROWS)
      .map((pr) => {
        const level = levelOfLabels(pr.labels)
        return (
          '<tr>' +
          `<td valign="top" style="padding:6px 8px 6px 0;border-bottom:1px solid #f1f5f9;white-space:nowrap">${levelBadge(level)}</td>` +
          `<td valign="top" style="padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;line-height:19px;overflow-wrap:anywhere;word-break:break-word">` +
          `${link(itemUrl(repo, 'pull', pr.number, pr.html_url), `#${pr.number}`)} &nbsp;${escapeHtml(pr.title || `Pull request #${pr.number}`)}</td>` +
          '</tr>'
        )
      })
      .join('')
    const extra =
      leveledMerged.length > MAX_MERGED_ROWS
        ? `<div style="font-size:12px;color:#64748b;margin-top:6px">Showing ${MAX_MERGED_ROWS} of ${leveledMerged.length} leveled merged pull requests.</div>`
        : ''
    prListHtml =
      '<div style="margin-top:16px;font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:0.5px;color:#64748b">Merged PRs with execution level</div>' +
      table(items, 'margin-top:6px;') +
      extra
  }

  return section('Merged pull requests by execution level', `${intFmt(levels.total)} merged`, bar + summaryTable + prListHtml)
}

function renderIssuesSection({ repo, issues, issueItems }) {
  const bar = stackedBar([
    { value: issues.suitable, color: '#078776' },
    { value: issues.unsuitable, color: '#dc5560' },
    { value: issues.unlabeled, color: '#cbd5e1' },
  ])
  const pills = [
    `<b style="color:#078776">&#9632;</b> Suitable: <b>${intFmt(issues.suitable)}</b>`,
    `<b style="color:#dc5560">&#9632;</b> Unsuitable: <b>${intFmt(issues.unsuitable)}</b>`,
    `<b style="color:#94a3b8">&#9632;</b> Not assessed: <b>${intFmt(issues.unlabeled)}</b>`,
    `Waiting for a person: <b>${intFmt(issues.needsHuman)}</b>`,
  ].join(' &nbsp;&middot;&nbsp; ')
  const summaryLine = `<div style="font-size:13px;color:#475569;margin-bottom:14px;line-height:20px">${pills}</div>`

  const list = [...(issueItems ?? [])].sort((a, b) => (b.number ?? 0) - (a.number ?? 0))
  if (list.length === 0) {
    return section(
      'Issues created (Bug &amp; Task)',
      '0 created',
      summaryLine + '<div style="font-size:13px;color:#64748b">No Bug or Task issues were created in this period.</div>',
    )
  }

  const rows = list
    .slice(0, MAX_ISSUE_ROWS)
    .map(
      (issue) =>
        '<tr>' +
        `<td valign="top" style="padding:8px 8px 8px 0;border-bottom:1px solid #f1f5f9;white-space:nowrap">${issueStatusBadges(issue)}</td>` +
        `<td valign="top" style="padding:8px 0;border-bottom:1px solid #f1f5f9;font-size:13px;line-height:19px;overflow-wrap:anywhere;word-break:break-word">` +
        `${link(itemUrl(repo, 'issue', issue.number, issue.html_url), `#${issue.number}`)} &nbsp;${escapeHtml(issue.title || `Issue #${issue.number}`)}</td>` +
        '</tr>',
    )
    .join('')

  const overflow =
    list.length > MAX_ISSUE_ROWS
      ? `<div style="font-size:12px;color:#64748b;margin-top:8px">Showing ${MAX_ISSUE_ROWS} of ${list.length} issues created in the period.</div>`
      : ''

  return section('Issues created (Bug &amp; Task)', `${intFmt(issues.total)} created`, bar + summaryLine + table(rows) + overflow)
}

function renderReviewedSection({ repo, reviewed, reviewedItems, taskCostByKey }) {
  const list = [...(reviewedItems ?? [])].sort((a, b) => (b.number ?? 0) - (a.number ?? 0))
  if (list.length === 0) {
    return section(
      'Pull requests reviewed by the agent',
      '0 reviewed',
      '<div style="font-size:13px;color:#64748b">No pull requests were reviewed by the agent in this period.</div>',
    )
  }

  const rows = list
    .slice(0, MAX_REVIEWED_ROWS)
    .map((pr) => {
      const cost = taskCostByKey.get(`pull:${pr.number}`)?.usd ?? 0
      const costCell = cost > 0 ? `<span style="font-weight:bold;color:#0f172a">${usd(cost)}</span>` : '<span style="color:#94a3b8">&mdash;</span>'
      return (
        '<tr>' +
        `<td valign="top" style="padding:8px 8px 8px 0;border-bottom:1px solid #f1f5f9;white-space:nowrap">${prStatusBadge(pr)}</td>` +
        `<td valign="top" style="padding:8px 8px;border-bottom:1px solid #f1f5f9;font-size:13px;line-height:19px;overflow-wrap:anywhere;word-break:break-word">` +
        `${link(itemUrl(repo, 'pull', pr.number, pr.html_url), `#${pr.number}`)} &nbsp;${escapeHtml(pr.title || `Pull request #${pr.number}`)}</td>` +
        `<td valign="top" align="right" style="padding:8px 0 8px 8px;border-bottom:1px solid #f1f5f9;white-space:nowrap;font-size:13px">${costCell}</td>` +
        '</tr>'
      )
    })
    .join('')

  const overflow =
    list.length > MAX_REVIEWED_ROWS
      ? `<div style="font-size:12px;color:#64748b;margin-top:8px">Showing ${MAX_REVIEWED_ROWS} of ${list.length} reviewed pull requests.</div>`
      : ''

  const tbl = table(
    `<thead><tr>${thCell('Status')}${thCell('Pull request')}${thCell('Cost', 'right')}</tr></thead><tbody>${rows}</tbody>`,
  )
  return section('Pull requests reviewed by the agent', `${intFmt(reviewed)} reviewed`, tbl + overflow)
}

function renderAttemptsSection({ attempts }) {
  if (attempts.total === 0) {
    return section(
      'Implementation attempts',
      '0 attempts',
      '<div style="font-size:13px;color:#64748b">No implementation attempts were recorded in this period.</div>',
    )
  }

  const bar = stackedBar(
    attempts.results.map((r) => ({
      value: r.count,
      color: (ATTEMPT_META[r.result] ?? { color: '#64748b' }).color,
    })),
  )

  const rows = attempts.results
    .map((r) => {
      const meta = ATTEMPT_META[r.result] ?? { label: r.result, color: '#475569', bg: '#f1f5f9' }
      const share = attempts.total > 0 ? r.count / attempts.total : 0
      return (
        '<tr>' +
        `<td style="padding:7px 8px 7px 0;border-bottom:1px solid #f1f5f9">${badge(meta.label, meta.color, meta.bg)}</td>` +
        `<td align="right" style="padding:7px 8px;border-bottom:1px solid #f1f5f9;font-weight:bold;color:#0f172a">${intFmt(r.count)}</td>` +
        `<td align="right" style="padding:7px 0 7px 8px;border-bottom:1px solid #f1f5f9;color:#475569;white-space:nowrap">${miniBar(share, meta.color)} &nbsp;${pct(share)}</td>` +
        '</tr>'
      )
    })
    .join('')

  const note = `<div style="font-size:13px;color:#475569;margin-top:10px">Total: <b>${intFmt(attempts.total)}</b> ${attempts.total === 1 ? 'attempt' : 'attempts'}, <b>${intFmt(attempts.forced)}</b> forced.</div>`
  const tbl = table(
    `<thead><tr>${thCell('Outcome')}${thCell('Attempts', 'right')}${thCell('Share', 'right')}</tr></thead><tbody>${rows}</tbody>`,
  )
  return section('Implementation attempts', `${intFmt(attempts.total)} total`, bar + tbl + note)
}

function renderCostsSection({ breakdown }) {
  if (breakdown.total.calls === 0) {
    return section(
      'AI spend &amp; token breakdown',
      '$0.00',
      '<div style="font-size:13px;color:#64748b">No AI calls were recorded in this period.</div>',
    )
  }

  // 1. By Model
  const modelBar = stackedBar(
    breakdown.models.map((m, idx) => ({
      value: breakdown.total.usd > 0 ? m.usd : m.calls,
      color: MODEL_PALETTE[idx % MODEL_PALETTE.length],
    })),
  )
  const modelRows = breakdown.models
    .map((m, idx) => {
      const color = MODEL_PALETTE[idx % MODEL_PALETTE.length]
      return (
        '<tr>' +
        `<td style="padding:8px 8px 8px 0;border-bottom:1px solid #f1f5f9"><b style="color:${color}">&#9632;</b> &nbsp;<code style="font-size:12px;color:#0f172a">${escapeHtml(m.model)}</code></td>` +
        `<td align="right" style="padding:8px 8px;border-bottom:1px solid #f1f5f9;color:#475569">${intFmt(m.calls)}</td>` +
        `<td align="right" style="padding:8px 8px;border-bottom:1px solid #f1f5f9">${tokenSummary(m)}</td>` +
        `<td align="right" style="padding:8px 8px;border-bottom:1px solid #f1f5f9;font-weight:bold;color:#0f172a;white-space:nowrap">${usd(m.usd)}</td>` +
        `<td align="right" style="padding:8px 0 8px 8px;border-bottom:1px solid #f1f5f9;color:#64748b;white-space:nowrap">${pct(m.share)}</td>` +
        '</tr>'
      )
    })
    .join('')
  const modelTable =
    '<div style="font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;margin-bottom:8px">Spend by model</div>' +
    modelBar +
    table(
      `<thead><tr>${thCell('Model')}${thCell('Calls', 'right')}${thCell('Tokens', 'right')}${thCell('USD', 'right')}${thCell('Share', 'right')}</tr></thead>` +
        `<tbody>${modelRows}</tbody>`,
    )

  // 2. By Flow
  const flowRows = breakdown.flows
    .map((f) => {
      const color = FLOW_COLORS[f.flow] ?? '#64748b'
      return (
        '<tr>' +
        `<td style="padding:8px 8px 8px 0;border-bottom:1px solid #f1f5f9"><b style="color:${color}">&#9632;</b> &nbsp;<span style="font-weight:bold;color:#0f172a">${escapeHtml(f.flow)}</span></td>` +
        `<td align="right" style="padding:8px 8px;border-bottom:1px solid #f1f5f9;color:#475569">${intFmt(f.calls)}</td>` +
        `<td align="right" style="padding:8px 8px;border-bottom:1px solid #f1f5f9">${tokenSummary(f)}</td>` +
        `<td align="right" style="padding:8px 8px;border-bottom:1px solid #f1f5f9;font-weight:bold;color:#0f172a;white-space:nowrap">${usd(f.usd)}</td>` +
        `<td align="right" style="padding:8px 0 8px 8px;border-bottom:1px solid #f1f5f9;color:#64748b;white-space:nowrap">${pct(f.share)}</td>` +
        '</tr>'
      )
    })
    .join('')
  const flowTable =
    '<div style="font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;margin:20px 0 8px">Spend by flow</div>' +
    table(
      `<thead><tr>${thCell('Flow')}${thCell('Calls', 'right')}${thCell('Tokens', 'right')}${thCell('USD', 'right')}${thCell('Share', 'right')}</tr></thead>` +
        `<tbody>${flowRows}</tbody>`,
    )

  // 3. By Task (Issue / PR)
  let taskTable = ''
  if (breakdown.tasks.length > 0) {
    const taskRows = breakdown.tasks
      .slice(0, MAX_TASK_COST_ROWS)
      .map((t) => {
        const kindBadge = t.kind === 'pull' ? badge('PR', '#1d4ed8', '#dbeafe') : badge('Issue', '#0f766e', '#ccfbf1')
        const titlePart = t.title ? ` &nbsp;<span style="color:#334155">${escapeHtml(t.title)}</span>` : ''
        const flowsLine = `<div style="font-size:11px;color:#64748b;margin-top:2px">${escapeHtml(t.flows.join(', '))}</div>`
        return (
          '<tr>' +
          `<td valign="top" style="padding:8px 8px 8px 0;border-bottom:1px solid #f1f5f9;line-height:19px;overflow-wrap:anywhere;word-break:break-word">` +
          `${kindBadge} &nbsp;${link(t.url, `#${t.number}`)}${titlePart}${flowsLine}</td>` +
          `<td valign="top" align="right" style="padding:8px 8px;border-bottom:1px solid #f1f5f9;color:#475569;white-space:nowrap">${intFmt(t.calls)}</td>` +
          `<td valign="top" align="right" style="padding:8px 8px;border-bottom:1px solid #f1f5f9;font-weight:bold;color:#0f172a;white-space:nowrap">${usd(t.usd)}</td>` +
          `<td valign="top" align="right" style="padding:8px 0 8px 8px;border-bottom:1px solid #f1f5f9;color:#64748b;white-space:nowrap">${pct(t.share)}</td>` +
          '</tr>'
        )
      })
      .join('')
    const overflow =
      breakdown.tasks.length > MAX_TASK_COST_ROWS
        ? `<div style="font-size:12px;color:#64748b;margin-top:8px">Showing top ${MAX_TASK_COST_ROWS} of ${breakdown.tasks.length} tasks by spend.</div>`
        : ''
    taskTable =
      '<div style="font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;margin:20px 0 8px">Spend by task (issue / PR)</div>' +
      table(
        `<thead><tr>${thCell('Task')}${thCell('Calls', 'right')}${thCell('USD', 'right')}${thCell('Share', 'right')}</tr></thead>` +
          `<tbody>${taskRows}</tbody>`,
      ) +
      overflow
  }

  const totalBox =
    '<div style="margin-top:16px;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:13px;color:#334155">' +
    `<b>Total: ${usd(breakdown.total.usd)}</b> across <b>${intFmt(breakdown.total.calls)}</b> ${breakdown.total.calls === 1 ? 'call' : 'calls'}` +
    (breakdown.total.input + breakdown.total.cached + breakdown.total.output + breakdown.total.reasoning > 0
      ? ` &nbsp;&middot;&nbsp; ${tokenSummary(breakdown.total)}`
      : '') +
    '<div style="font-size:11px;color:#64748b;margin-top:4px">Costs are estimates from the opencode price table; the OpenAI bill is the authority.</div>' +
    '</div>'

  return section('AI spend &amp; token breakdown', `${usd(breakdown.total.usd)} total`, modelTable + flowTable + taskTable + totalBox)
}

function renderFooter({ repo, sources, summaryUrl, reportIssue }) {
  const sourceNote = sources
    ? `State comments read: ${intFmt(sources.read)}.` +
      (sources.unreadable > 0 ? ` ${intFmt(sources.unreadable)} could not be read and were left out.` : '')
    : ''
  const target = summaryUrl || (repo ? `https://github.com/${repo}/actions` : '')
  const buttonLabel = summaryUrl ? 'View workflow run &amp; summary' : 'View GitHub Actions'
  const primaryBtn = target
    ? `<a href="${escapeHtml(target)}" style="color:#ffffff;background:#2454bc;padding:11px 20px;display:inline-block;` +
      `border-radius:6px;font-weight:bold;font-size:14px;text-decoration:none">${buttonLabel} &rarr;</a>`
    : ''
  const issueBtn =
    reportIssue && repo
      ? ` &nbsp; <a href="${escapeHtml(itemUrl(repo, 'issue', reportIssue))}" ` +
        'style="color:#2454bc;background:#ffffff;border:1px solid #cbd5e1;padding:10px 16px;display:inline-block;' +
        `border-radius:6px;font-weight:bold;font-size:14px;text-decoration:none">Tracking issue #${reportIssue}</a>`
      : ''

  return (
    '<tr><td align="center" bgcolor="#eef3fc" style="padding:24px 32px;border-top:1px solid #e2e8f0">' +
    (primaryBtn || issueBtn ? `<div style="margin-bottom:${sourceNote ? '12px' : '0'}">${primaryBtn}${issueBtn}</div>` : '') +
    (sourceNote ? `<div style="font-size:12px;color:#64748b">${escapeHtml(sourceNote)}</div>` : '') +
    '</td></tr>'
  )
}

/**
 * Renders the complete weekly report as a standalone HTML document ready for email delivery.
 */
function renderEmailHtml({
  repo = '',
  period,
  issues,
  levels,
  agentPrs,
  reviewed,
  attempts,
  sources,
  issueItems = [],
  mergedItems = [],
  agentPrItems = [],
  reviewedItems = [],
  states = [],
  summaryUrl = '',
  reportIssue = null,
}) {
  const itemsByNumber = new Map()
  for (const item of [...issueItems, ...mergedItems, ...agentPrItems, ...reviewedItems]) {
    if (item?.number != null && !itemsByNumber.has(item.number)) {
      itemsByNumber.set(item.number, {
        title: item.title ?? '',
        html_url: item.html_url ?? '',
      })
    }
  }

  const breakdown = costBreakdown(states, period, itemsByNumber, repo)
  const taskCostByKey = new Map(breakdown.tasks.map((t) => [`${t.kind}:${t.number}`, t]))

  const body =
    renderHero({ repo, period, issues, levels, agentPrs, reviewed, breakdown }) +
    renderAgentPrsSection({ repo, agentPrs, agentPrItems, taskCostByKey }) +
    renderLevelsSection({ repo, levels, mergedItems }) +
    renderIssuesSection({ repo, issues, issueItems }) +
    renderReviewedSection({ repo, reviewed, reviewedItems, taskCostByKey }) +
    renderAttemptsSection({ attempts }) +
    renderCostsSection({ breakdown }) +
    renderFooter({ repo, sources, summaryUrl, reportIssue })

  const cardStyle =
    'max-width:720px;text-align:left;background:#ffffff;font:14px/1.5 Arial,Helvetica,sans-serif;color:#1e293b;'

  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<title>${escapeHtml(formatSubject(period, repo))}</title>` +
    '<style>@media only screen and (max-width:560px){' +
    '.pad{padding:20px 16px!important}.outer{padding:0!important}' +
    '.kpi{display:block!important;width:100%!important;padding:10px 0!important}}' +
    '</style></head>' +
    '<body style="margin:0;background:#edf1f7;color:#1e293b;font:14px/1.5 Arial,Helvetica,sans-serif">' +
    '<div class="outer" style="padding:28px 10px"><center>' +
    '<!--[if mso]><table width="720" role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->' +
    table(body, cardStyle) +
    '<!--[if mso]></td></tr></table><![endif]-->' +
    '</center></div></body></html>\n'
  )
}

module.exports = {
  escapeHtml,
  formatTokens,
  formatDateRange,
  formatSubject,
  costBreakdown,
  renderEmailHtml,
}
