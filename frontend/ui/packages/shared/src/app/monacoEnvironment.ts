// Monaco reads MonacoEnvironment when it starts a language worker. Vite serves the worker files imported
// with ?worker from the app assets, so their URLs carry the content hash of the build and the browser
// fetches a new worker after an upgrade even while nginx caches the assets as immutable.
//
// The shared package declares "sideEffects": false, so a bare import of this module would be dropped and
// the workers with it. Each host calls this function once at startup instead, before any editor starts a worker:
// the Portal and the Agents in src/index.tsx, Storybook in .storybook/preview.tsx of this package.
// MonacoEnvironment is global, so it also covers the copy of Monaco in the rest-playground bundle of Try It.
import type { Environment } from 'monaco-editor'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'

const MONACO_JSON_WORKER_LABEL = 'json'

export function configureMonacoEnvironment(): void {
  const environment: Environment = {
    getWorker(_, label) {
      const options = { name: label }
      return label === MONACO_JSON_WORKER_LABEL ? new JsonWorker(options) : new EditorWorker(options)
    },
  }

  self.MonacoEnvironment = environment
}
