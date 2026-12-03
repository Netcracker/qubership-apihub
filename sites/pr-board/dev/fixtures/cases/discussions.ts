// Corner cases. Markdown comments and long discussions.

import { checks, conn, PULLS_URL, rollup, run, user } from '../builders.ts'
import type { FixtureEntry } from '../builders.ts'
import { REPO_URL } from '../people.ts'
import { caseKit } from './kit.ts'

const FIRST_NUMBER = 9503
const DISCUSSION_AUTHORS = ['anna-dev', 'gleb-be', 'chen-li']

export function discussionCases(now: number): FixtureEntry[] {
  const { node, ago } = caseKit(now, FIRST_NUMBER)
  return [
    node('A long multi-line Markdown comment collapses to a short plain-text preview; click it for the full text.', {
      title: 'fix(agent): retry discovery when the API server is throttling',
      author: user('farah-ui'),
      baseRefName: 'develop',
      mergeable: 'CONFLICTING',
      commits: rollup(
        'ERROR',
        checks([run('agent-unit', 'TIMED_OUT', 'Backend'), run('agent-lint', 'SUCCESS', 'Backend')]),
      ),
      createdAt: ago(8),
      updatedAt: ago(0, 20),
      comments: conn([{
        createdAt: ago(0, 20),
        author: user('acme-release-bot'),
        body:
          '### CI failed on `agent-unit`\n\n```\n--- FAIL: TestDiscoveryRetry (3.02s)\n    discovery_test.go:118: expected 3 retries, got 1\n```\n\n**Likely cause:** the backoff resets on every 429.',
      }]),
    }),
    node(
      'Markdown in comments: a table, a task list, a quote, a link, and inline HTML. Scripts, event handlers, and javascript: links are removed.',
      {
        title: 'feat(ui-tests): report visual diffs as a table',
        author: user('boris-k'),
        createdAt: ago(1),
        updatedAt: ago(0, 1),
        comments: conn([
          {
            createdAt: ago(0, 2),
            author: user('acme-release-bot'),
            url: PULLS_URL,
            body:
              '## Visual diff report\n\n| Story | Diff | Status |\n| --- | ---: | :---: |\n| `Button/Primary` | 0.00% | ✅ |\n'
              + '| `Table/Sticky header` | 0.42% | ⚠️ |\n\n<details><summary>Environment</summary>\n\nChrome 141, 1280×800\n\n</details>\n\n'
              + `> Threshold is **0.1%**. See [the test guide](${REPO_URL}).`,
          },
          {
            createdAt: ago(0, 1),
            author: user('anna-dev'),
            url: PULLS_URL,
            body:
              'Before merging:\n- [x] update baselines\n- [ ] check dark theme\n\nLine one\nline two on its own line.\n\n'
              + '<script>alert("xss")</script><img src="x" onerror="alert(1)"> [harmless text](javascript:alert%281%29)',
          },
        ]),
      },
    ),
    node('A long discussion: the table shows the latest two comments, and the panel loads all of them over REST.', {
      title: 'feat(portal-backend): import packages from an OpenAPI registry',
      author: user('gleb-be'),
      createdAt: ago(9),
      updatedAt: ago(0, 1),
      comments: conn(Array.from({ length: 14 }, (_, i) => ({
        createdAt: ago(8 - Math.floor(i / 2), (i % 2) * 5),
        author: user(DISCUSSION_AUTHORS[i % DISCUSSION_AUTHORS.length]),
        url: PULLS_URL,
        body: `Discussion comment ${i + 1}${
          i % 4 === 0 ? ':\n\n- [ ] check the **registry** timeout\n- [x] add `retry`' : '.'
        }`,
      }))),
      reviews: conn([
        {
          submittedAt: ago(3),
          author: user('chen-li'),
          url: PULLS_URL,
          body: 'Requesting changes: see the inline notes on the importer.',
        },
        { submittedAt: ago(2), author: user('anna-dev'), body: '' },
      ]),
    }),
  ]
}
