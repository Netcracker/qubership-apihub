'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const {
  escapeHtml,
  formatTokens,
  formatDateRange,
  formatSubject,
  costBreakdown,
  renderEmailHtml,
} = require('./report-email')
const { periodOf, issueCounts, levelCounts, agentPrCounts, attemptCounts } = require('./report')

const NOW = new Date('2026-10-24T06:00:00Z')
const period = periodOf(NOW, 7)
const IN = '2026-10-20T10:00:00Z'
const BEFORE = '2026-10-01T10:00:00Z'
const labeled = (number, labels, extra = {}) => ({ number, labels: labels.map((name) => ({ name })), ...extra })

test('escapeHtml escapes HTML special characters', () => {
  assert.equal(escapeHtml(`<script>"a" & 'b'</script>`), '&lt;script&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/script&gt;')
})

test('formatTokens formats compactly across scales', () => {
  assert.equal(formatTokens(0), '0')
  assert.equal(formatTokens(850), '850')
  assert.equal(formatTokens(12_400), '12.4k')
  assert.equal(formatTokens(2_350_000), '2.4M')
})

test('formatDateRange and formatSubject format the period cleanly', () => {
  assert.equal(formatDateRange(period), '17 Oct &ndash; 24 Oct 2026 UTC &nbsp;&middot;&nbsp; 7 days')
  assert.equal(
    formatSubject(period, 'Netcracker/qubership-apihub'),
    '[qubership-apihub] AI Autonomous weekly report (2026-10-17 to 2026-10-24 UTC)',
  )
})

test('costBreakdown groups costs and tokens by model, flow, and task within the period', () => {
  const states = [
    {
      kind: 'issue',
      number: 200,
      costs: [
        { flow: 'implement', model: 'openai/model-a', variant: 'high', input: 10000, cached: 5000, output: 2000, reasoning: 500, usd: 1.5, at: IN },
        { flow: 'analyze', model: 'openai/model-a', variant: 'medium', input: 4000, cached: 0, output: 800, reasoning: 0, usd: 0.25, at: IN },
        { flow: 'implement', model: 'openai/model-a', variant: 'high', input: 99999, usd: 9.99, at: BEFORE },
      ],
    },
    {
      kind: 'pull',
      number: 70,
      costs: [
        { flow: 'review', model: 'openai/model-b', variant: null, input: 20000, cached: 10000, output: 1500, reasoning: 0, usd: 2.0, at: IN },
      ],
    },
  ]
  const items = new Map([
    [200, { title: 'Fix crash on empty spec', html_url: 'https://github.com/o/r/issues/200' }],
    [70, { title: 'Handle empty spec gracefully', html_url: 'https://github.com/o/r/pull/70' }],
  ])

  const b = costBreakdown(states, period, items, 'o/r')
  assert.equal(b.total.calls, 3)
  assert.equal(b.total.usd, 3.75)
  assert.equal(b.total.input, 34000)
  assert.equal(b.total.cached, 15000)
  assert.equal(b.total.output, 4300)
  assert.equal(b.total.reasoning, 500)

  // Models sorted by USD desc
  assert.deepEqual(b.models.map((m) => m.model), ['openai/model-b', 'openai/model-a:high', 'openai/model-a:medium'])
  // Flows in canonical order
  assert.deepEqual(b.flows.map((f) => f.flow), ['review', 'analyze', 'implement'])
  // Tasks sorted by USD desc with links and titles
  assert.equal(b.tasks.length, 2)
  assert.equal(b.tasks[0].number, 70)
  assert.equal(b.tasks[0].kind, 'pull')
  assert.equal(b.tasks[0].url, 'https://github.com/o/r/pull/70')
  assert.equal(b.tasks[1].number, 200)
  assert.deepEqual(b.tasks[1].flows, ['analyze', 'implement'])
})

test('renderEmailHtml renders links, status badges, spend breakdowns, and escapes untrusted titles', () => {
  const issueItems = [
    labeled(200, ['ai:suitable', 'needs-human:stuck'], {
      title: 'Fix <script>alert(1)</script> bug',
      html_url: 'https://github.com/o/r/issues/200',
    }),
    labeled(201, ['ai:unsuitable'], {
      title: 'Manual architecture spike',
      html_url: 'https://github.com/o/r/issues/201',
    }),
  ]
  const agentPrItems = [
    labeled(70, ['agent:completed', 'ai:l1-executor'], {
      title: 'Fix XSS in parser',
      body: 'Closes #200.\n\n<!-- ai-autonomous-agent issue=200 -->',
      html_url: 'https://github.com/o/r/pull/70',
      draft: false,
      pull_request: { merged_at: IN },
    }),
  ]
  const mergedItems = [agentPrItems[0]]
  const reviewedItems = [
    labeled(76, ['agent:pr-reviewed'], {
      title: 'Add health check endpoint',
      html_url: 'https://github.com/o/r/pull/76',
      state: 'open',
    }),
  ]
  const states = [
    {
      kind: 'issue',
      number: 200,
      forced: true,
      attempts: [{ n: 1, result: 'ci-green', at: IN }],
      costs: [{ flow: 'implement', model: 'openai/model-a', variant: 'high', input: 5000, cached: 1000, output: 500, usd: 1.25, at: IN }],
    },
    {
      kind: 'pull',
      number: 76,
      costs: [{ flow: 'review', model: 'openai/model-b', variant: null, input: 8000, cached: 0, output: 600, usd: 0.75, at: IN }],
    },
  ]

  const html = renderEmailHtml({
    repo: 'o/r',
    period,
    issues: issueCounts(issueItems),
    levels: levelCounts(mergedItems),
    agentPrs: agentPrCounts(agentPrItems),
    reviewed: reviewedItems.length,
    attempts: attemptCounts(states.filter((s) => s.kind !== 'pull'), period),
    sources: { read: 2, unreadable: 1 },
    issueItems,
    mergedItems,
    agentPrItems,
    reviewedItems,
    states,
    summaryUrl: 'https://github.com/o/r/actions/runs/42',
    reportIssue: 9,
  })

  assert.ok(html.startsWith('<!doctype html>'))
  assert.ok(html.includes('https://github.com/o/r/pull/70'))
  assert.ok(html.includes('https://github.com/o/r/issues/200'))
  assert.ok(html.includes('https://github.com/o/r/pull/76'))
  assert.ok(html.includes('https://github.com/o/r/actions/runs/42'))
  assert.ok(html.includes('https://github.com/o/r/issues/9'))
  assert.ok(html.includes('openai/model-a:high'))
  assert.ok(html.includes('openai/model-b'))
  assert.ok(html.includes('$2.00'))
  assert.ok(html.includes('Spend by model'))
  assert.ok(html.includes('Spend by flow'))
  assert.ok(html.includes('Spend by task (issue / PR)'))
  assert.ok(html.includes('State comments read: 2. 1 could not be read and were left out.'))
  // Untrusted title must be escaped
  assert.ok(!html.includes('<script>alert(1)</script>'))
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
})

test('renderEmailHtml handles an empty period cleanly', () => {
  const html = renderEmailHtml({
    repo: 'o/r',
    period,
    issues: issueCounts([]),
    levels: levelCounts([]),
    agentPrs: agentPrCounts([]),
    reviewed: 0,
    attempts: attemptCounts([], period),
    sources: { read: 0, unreadable: 0 },
  })
  assert.ok(html.includes('No pull requests were opened by the agent in this period.'))
  assert.ok(html.includes('No Bug or Task issues were created in this period.'))
  assert.ok(html.includes('No AI calls were recorded in this period.'))
})

test('renderEmailHtml does not let a zero-cost model crowd out a priced model in the spend bar', () => {
  const html = renderEmailHtml({
    repo: 'o/r',
    period,
    issues: issueCounts([]),
    levels: levelCounts([]),
    agentPrs: agentPrCounts([]),
    reviewed: 0,
    attempts: attemptCounts([], period),
    states: [
      {
        kind: 'issue',
        number: 1,
        costs: [
          { flow: 'implement', model: 'openai/priced', usd: 1.0, at: IN },
          { flow: 'chat', model: 'openai/free', usd: 0, at: IN },
        ],
      },
    ],
  })
  assert.ok(html.includes('width="100.00%"'))
})
