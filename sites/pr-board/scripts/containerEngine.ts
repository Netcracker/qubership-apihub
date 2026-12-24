import { basename } from 'node:path'

// Flags of `run` that differ between the supported engines: Docker, Podman, and wslc (WSL containers).
export function containerEngineArguments(engine: string): string[] {
  const name = basename(engine).toLowerCase().replace(/\.exe$/, '')
  if (name === 'wslc') {
    // wslc has no --init and --ipc, so Chromium gets its shared memory from --shm-size.
    return ['--shm-size', '1g']
  }
  const args = ['--init', '--ipc=host']
  // Host networking bypasses the Podman bridge, whose traffic Docker or Kubernetes rules can drop.
  return name === 'podman' ? [...args, '--network=host'] : args
}
