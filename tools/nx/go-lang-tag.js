/*
 * Tags every Go module `lang:go`. nx-go sets no tags, and without this plugin each module would need a
 * project.json for one tag. CI's `go` job selects the tag and the `js` job excludes it. Nx merges this
 * with what nx-go infers for the same root.
 *
 * portal-backend also bundles Agent Skills from root `agent-packages/`, so those skill directories are
 * added to its `default` named input for `nx affected` and caching.
 */
const { dirname } = require('node:path')

const portalBackendSkillInputs = [
  '{workspaceRoot}/agent-packages/apihub-create-package/.apm/skills/apihub-create-package/**/*',
  '{workspaceRoot}/agent-packages/apihub-publish-version/.apm/skills/apihub-publish-version/**/*',
]

module.exports.createNodesV2 = [
  '**/go.mod',
  async (files) =>
    files.map((file) => {
      const root = dirname(file).replaceAll('\\', '/')
      const project = { tags: ['lang:go'] }
      if (root === 'backend/portal-backend') {
        project.namedInputs = {
          default: ['{projectRoot}/**/*', ...portalBackendSkillInputs, 'sharedGlobals'],
        }
      }
      return [file, { projects: { [root]: project } }]
    }),
]
