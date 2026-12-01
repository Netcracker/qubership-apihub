// Monaco reads MonacoEnvironment when it starts a language worker. Vite serves the worker files imported
// with ?worker from the app assets, so their URLs carry the content hash of the build and the browser
// fetches a new worker after an upgrade even while nginx caches the assets as immutable.
//
// The shared package declares "sideEffects": false, so a bare import of this module would be dropped and
// the workers with it. The element modules call this function instead.
import type { Environment } from 'monaco-editor'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'
import { LANGUAGE_TYPE_JSON } from '../../types/languages'

export function configureMonacoEnvironment(): void {
  const environment: Environment = {
    getWorker(_, label) {
      return label === LANGUAGE_TYPE_JSON ? new JsonWorker() : new EditorWorker()
    },
  }

  self.MonacoEnvironment = environment
}
