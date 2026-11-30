import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Stage the workspace so Linux never rewrites the host's node_modules.
const moduleRoot = fileURLToPath(new URL('../', import.meta.url))
const workspaceRoot = resolve(moduleRoot, '../..')
const modulePackage = JSON.parse(readFileSync(join(moduleRoot, 'package.json'), 'utf8'))
const workspacePackage = JSON.parse(readFileSync(join(workspaceRoot, 'package.json'), 'utf8'))
const image = `mcr.microsoft.com/playwright:v${modulePackage.devDependencies['@playwright/test']}-noble`
const engine = process.env.DOCKER_BINARY || (process.platform === 'win32' ? 'podman' : 'docker')
const stagingDirectory = mkdtempSync(join(tmpdir(), 'pr-board-linux-'))
const stagedModuleRoot = join(stagingDirectory, 'sites/pr-board')
const ignoredDirectories = new Set([
  'node_modules',
  'dist',
  '.logs',
  'test-results',
  'playwright-report',
  '__screenshots__',
])
const snapshots = join(moduleRoot, 'e2e/__screenshots__')
const artifacts = join(moduleRoot, '.logs/linux')
mkdirSync(artifacts, { recursive: true })

try {
  stageWorkspace()
  const result = spawnSync(engine, [
    'run',
    '--rm',
    '--init',
    '--ipc=host',
    '-e',
    'CI',
    '--mount',
    `type=bind,source=${stagingDirectory},target=/source,readonly`,
    '--mount',
    `type=bind,source=${snapshots},target=/work/sites/pr-board/e2e/__screenshots__`,
    '--mount',
    `type=bind,source=${artifacts},target=/artifacts`,
    '-w',
    '/work',
    image,
    'bash',
    '-c',
    'set -euo pipefail\n'
    + 'cp -r /source/. /work/\n'
    + 'npm install --global "$1" --ignore-scripts\n'
    + 'pnpm install --filter @netcracker/qubership-apihub-pr-board --frozen-lockfile --ignore-scripts\n'
    + 'cd sites/pr-board\n'
    + 'trap \'cp -r test-results playwright-report /artifacts/ 2>/dev/null || true\' EXIT\n'
    + 'shift\n'
    + 'pnpm exec playwright test "$@"',
    '--',
    workspacePackage.packageManager,
    ...process.argv.slice(2),
  ], { stdio: 'inherit' })
  if (result.error) {
    throw result.error
  }
  process.exitCode = result.status ?? 1
} finally {
  rmSync(stagingDirectory, { recursive: true, force: true })
}

function stageWorkspace(): void {
  for (const file of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'patches']) {
    cpSync(join(workspaceRoot, file), join(stagingDirectory, file), { recursive: true })
  }
  cpSync(moduleRoot, stagedModuleRoot, {
    recursive: true,
    filter: (path) => !ignoredDirectories.has(basename(path)),
  })
  mkdirSync(join(stagedModuleRoot, 'e2e/__screenshots__'))
}
