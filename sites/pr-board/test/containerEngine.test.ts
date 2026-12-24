import assert from 'node:assert/strict'
import { test } from 'node:test'
import { containerEngineArguments } from '../scripts/containerEngine.ts'

const EXPECTED_ARGUMENTS = {
  docker: ['--init', '--ipc=host'],
  podman: ['--init', '--ipc=host', '--network=host'],
  'podman.exe': ['--init', '--ipc=host', '--network=host'],
  wslc: ['--shm-size', '1g'],
  'wslc.exe': ['--shm-size', '1g'],
}

for (const [engine, expected] of Object.entries(EXPECTED_ARGUMENTS)) {
  test(`${engine} runs with ${expected.join(' ')}`, () => {
    assert.deepEqual(containerEngineArguments(engine), expected)
  })
}
