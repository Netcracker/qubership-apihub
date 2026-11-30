import type { RepoGroup } from './board/groups.ts'

export const SERVICE_ACCOUNT = 'NetcrackerCLPLCI'

// A group is a named repository list; isDefault checks it when the URL has no group selection.
// These build defaults are replaced by PR_BOARD_GROUPS and overridden by saved browser settings.
// Settings → Reset to defaults restores the active build's groups. To add a repository, append it to
// the right group and keep alphabetical order. To compare with the repositories that carry the apihub
// topic, run this once with archived:false and once with archived:true:
// gh api "search/repositories?q=topic:apihub+org:Netcracker+archived:false&per_page=100" --jq '.items[].name'
const OWNER = 'Netcracker'

export const OFFICIAL_REPO_GROUPS: RepoGroup[] = [
  {
    name: 'Archived',
    repos: [
      'qubership-api-linter-service',
      'qubership-apihub-agent',
      'qubership-apihub-agents-backend',
      'qubership-apihub-api-data-model',
      'qubership-apihub-api-diff',
      'qubership-apihub-api-doc-viewer',
      'qubership-apihub-api-processor',
      'qubership-apihub-api-unifier',
      'qubership-apihub-api-visitor',
      'qubership-apihub-apispec-view',
      'qubership-apihub-backend',
      'qubership-apihub-build-task-consumer',
      'qubership-apihub-class-view',
      'qubership-apihub-commons-go',
      'qubership-apihub-compatibility-suites',
      'qubership-apihub-ddlapi',
      'qubership-apihub-graphapi',
      'qubership-apihub-http-spec',
      'qubership-apihub-java-task-consumer',
      'qubership-apihub-jest-chrome-in-docker-environment',
      'qubership-apihub-json-crawl',
      'qubership-apihub-npm-gitflow',
      'qubership-apihub-postman-collections',
      'qubership-apihub-protobufjs-research',
      'qubership-apihub-rest-playground',
      'qubership-apihub-sniffer-agent',
      'qubership-apihub-test-service',
      'qubership-apihub-traffic-analyzer',
      'qubership-apihub-ui',
      'qubership-apihub-ui-tests',
    ].map((repo) => `${OWNER}/${repo}`),
  },
  {
    name: 'Monorepo & Co',
    isDefault: true,
    repos: [
      'qubership-apihub',
      'qubership-apihub-aux-tools',
      'qubership-apihub-ci',
      'qubership-apihub-nodejs-dev-image',
      'qubership-apihub-vscode',
    ].map((repo) => `${OWNER}/${repo}`),
  },
]
