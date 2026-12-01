// Corner cases. Comments: review summaries, comment popovers, and long bot reports.

import { conn, PULLS_URL, requested, team, user } from '../builders.ts'
import type { FixtureEntry } from '../builders.ts'
import { caseKit } from './kit.ts'

const FIRST_NUMBER = 9500

export function commentCases(now: number): FixtureEntry[] {
  const { node, ago } = caseKit(now, FIRST_NUMBER)
  return [
    node('The newest text is a review summary, not an issue comment. Empty and whitespace-only comments are skipped.', {
      title: 'test(api-unifier): cover channel fixtures without an address',
      author: user('hana-docs'),
      createdAt: ago(1, 5),
      updatedAt: ago(0, 1),
      comments: conn([
        { createdAt: ago(0, 3), author: user('anna-dev'), body: 'Rebased on main.' },
        { createdAt: ago(0, 2), author: user('boris-k'), body: '   \n  ' },
      ]),
      reviews: conn([
        { submittedAt: ago(0, 1), author: user('chen-li'), body: 'Two nits inline, otherwise fine.' },
        { submittedAt: ago(0, 0, 30), author: user('chen-li'), body: '' },
      ]),
    }),
    node('Two full comments in the popover, with links to GitHub. One reviewer was asked but has not answered.', {
      title: 'feat(portal-backend): add a package export endpoint',
      author: user('gleb-be'),
      createdAt: ago(3),
      updatedAt: ago(0, 1),
      reviewRequests: conn([requested('chen-li'), team('widgets-backend')]),
      comments: conn([
        {
          createdAt: ago(0, 5),
          author: user('anna-dev'),
          url: PULLS_URL,
          body:
            'Thanks! Two questions:\n\n1. Do we stream the archive or build it in memory?\n2. What happens for packages with more than 1000 versions?',
        },
        {
          createdAt: ago(0, 1),
          author: user('gleb-be'),
          url: PULLS_URL,
          body: '1. Streamed, see `ExportService.writeZip`.\n2. Paginated by 100, covered by `TestExportManyVersions`.',
        },
      ]),
    }),
    node('A bot report longer than 4000 characters is cut in prs.json; the popover says so and links to GitHub.', {
      title: 'test(ui-tests): stabilize snapshot comparison on CI',
      author: user('boris-k'),
      createdAt: ago(1),
      updatedAt: ago(0, 3),
      comments: conn([{
        createdAt: ago(0, 3),
        author: user('acme-release-bot'),
        url: PULLS_URL,
        body: `### Snapshot report\n\n${
          Array.from(
            { length: 120 },
            (_, i) => `- \`snapshot-${i + 1}.png\`: pixel difference 0.0${i % 10}% (within threshold)`,
          ).join('\n')
        }`,
      }]),
    }),
  ]
}
