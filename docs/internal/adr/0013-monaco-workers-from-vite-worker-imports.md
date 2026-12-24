# Monaco workers from the Vite worker imports

## Status

Proposed

<!-- markdownlint-disable MD001 -->

#### Date

#### Owner

@vOrigins

#### Participants and approvers

APIHUB UI maintainers (@vOrigins)

#### Related ADRs

None.

<!-- markdownlint-enable MD001 -->

## Context

The UI nginx sends `Cache-Control: public, max-age=604800, immutable` for every `.js` file of the Portal and the
Agents ([`nginx.conf.template`](../../../frontend/ui/nginx/nginx.conf.template)). A browser may keep such a file for
a week and does not ask the server whether it changed.

Monaco Editor runs its language services in web workers. Until this change the UI built the workers with
`vite-plugin-monaco-editor`, which has had no release since 2022. The plugin ran esbuild itself, wrote the workers
to `dist/monacoeditorwork` under fixed names such as `json.worker.bundle.js`, and injected an inline
`MonacoEnvironment` script into `index.html` that mapped a language label to such a name. The Vite chunks of the
app carried the hash of their content; the worker files did not. After an upgrade the browser therefore kept the
worker of the previous release, and the new app ran against it.

The inline script set `MonacoEnvironment` for the whole page. Besides the editors of `ui-shared`, the Portal runs a
second copy of Monaco: `@netcracker/qubership-apihub-rest-playground` bundles `monaco-editor` for the JSON examples of
Try It, has no worker setup of its own, and started its workers through the same script.

[Issue #82](https://github.com/Netcracker/qubership-apihub-ui/issues/82) reported the stale workers, and
[PR #89](https://github.com/Netcracker/qubership-apihub-ui/pull/89), "configure HTTP caching for the UI", added the
caching headers together with a workaround: `frontend/ui/vite-plugins/monaco-worker-hash.ts` ran after the plugin,
renamed each worker to `<name>-<hash of its content>.js`, and rewrote the names in `index.html`. Only the Portal ran
it. The Agents served its workers under the fixed names, such as `/agents/monacoeditorwork/json.worker.bundle.js`,
with the same `immutable` header.

That workaround carried three costs:

- Node 25 made the `recursive` option of `fs.rmdirSync` End-of-Life
  ([DEP0147](https://nodejs.org/api/deprecations.html#dep0147-fsrmdirpath--recursive-true)). The plugin clears
  `node_modules/.monaco` with that call, so on Node 25 and later both dev servers stopped before Vite started, with
  `ERR_INVALID_ARG_VALUE`, whenever that directory existed. CI pins Node 24 and did not see it; a local checkout
  needed a one-line pnpm patch of the plugin.
- The workers were built outside the Vite pipeline: they were not part of the module graph, took their hash from a
  second plugin that rewrote the output of the first, and were not optimized like the rest of the app.
- The plugin built YAML and GraphQL workers that nothing could request, because no code registered the
  `monaco-yaml` or `monaco-graphql` language service.

Vite builds a worker from an import with the `?worker` suffix: it bundles the worker in the same build, writes it to
`assets/` with the hash of its content in the name, and returns a constructor. `MonacoEnvironment.getWorker` can
return such a worker, and the app no longer states any worker URL.

## Decision

We will build the Monaco workers with the `?worker` imports of Vite and set `MonacoEnvironment` when each app
starts.

- `frontend/ui/packages/shared/src/app/monacoEnvironment.ts` imports the editor and JSON
  workers from `monaco-editor/esm` with `?worker` and exports `configureMonacoEnvironment()`, which sets
  `self.MonacoEnvironment` with a `getWorker` that returns the JSON worker for `json` and the editor worker for every
  other label. It is a function rather than a module with a side effect, because `ui-shared` declares
  `"sideEffects": false` and a bare import would be dropped.
- Each host calls `configureMonacoEnvironment()` once at startup: `src/index.tsx` of the Portal and of the Agents
  before it renders the app, and `.storybook/preview.tsx` of `ui-shared` for the stories. The environment then covers
  every copy of Monaco in the page, as the inline script of the plugin did.
- `vite-plugin-monaco-editor` leaves the three `package.json` files and both Vite configs, and
  `frontend/ui/vite-plugins/monaco-worker-hash.ts` is deleted.
- The YAML and GraphQL workers leave with `monaco-yaml` and `monaco-graphql`.

### Justification

- The URL of a worker now carries the hash of its content, like every other asset of the app. An upgrade downloads
  a worker only when the worker changed, and the immutable caching keeps working for everything else.
- The UI build is one Vite build again: the workers are chunks with the same hashing, minification, and build id as
  the rest, and no plugin rewrites the output of another.
- The dev servers start on Node 25 and later without a patch, because the plugin is no longer loaded.
- The apps set the environment at startup because the REST playground reads the same global. Set only by the editor
  elements, it was missing on an operation page opened with the Examples panel, and the JSON language service of the
  playground failed with `Cannot read properties of undefined (reading 'toUrl')`.
- Rejected: keep the plugin and its hash step. It needs a patch for Node 25, keeps the workers outside the Vite
  pipeline, and builds two workers that nothing requests.
- Rejected: `vite-plugin-monaco-editor-esm` 2.0.3, a maintained fork that calls `fs.rmSync`. It keeps the static
  worker names, so the hash plugin, the YAML and GraphQL workers, and the esbuild step all stay.
- Rejected: keep the plugin and give `/monacoeditorwork` a short cache lifetime in nginx. Every visit would then
  refetch up to 5.4 MB of workers, and a release would still mix workers of two versions during the cache window.
- The approach was checked in a browser before it was adopted. A local server served a built Portal with the headers
  of the UI nginx (`immutable` for `.js`, `no-store` for `index.html`), and Chrome 158 ran the editor. The scenarios
  below replaced the worker file with one that carried a marker and compared what the browser received:
  - With the plugin alone, the worker stayed at `json.worker.bundle.js`: the browser took 860116 bytes from the disk
    cache after the server had 860160 bytes with the marker.
  - With the hash plugin, the URL changed from `json.worker.bundle-56d5bb4d14.js` to
    `json.worker.bundle-5fe04ad283.js`, and the new content arrived.
  - With this decision, a real rebuild with a changed worker source moved the URL from
    `/assets/json.worker-D2bAlhUe.js` to `/assets/json.worker-CkO454W6.js`, and the browser fetched the new worker.
  - The editor rendered in every phase without console errors. `pnpm dev:proxy` started on Node 26.4.0 without
    `ERR_INVALID_ARG_VALUE` and served the workers as `?worker_file&type=module`.

## Consequences

- The four worker files of 5.39 MB became two of 0.65 MB, and `index.html` lost its inline `MonacoEnvironment`
  script. `dist/monacoeditorwork` no longer exists, and nginx needs no rule for it.
- A new language service is a new import in `monacoEnvironment.ts` and a case in `getWorker`; the rest of the app
  does not change. A label without a case falls back to the editor worker.
- The workers are ES modules started with `new Worker(url, { type: 'module' })`, as `worker.format` in both Vite
  configs already specified. The Storybook of `ui-shared` sets the same format, so its published build runs the
  workers as the apps do. The browser requirement stays the same: Monaco 0.52 started the workers of the plugin
  with `{ type: 'module' }` too.
- The Agents get content-hashed worker URLs for the first time, so an upgrade of `monaco-editor` reaches its users
  without a stale worker.
- The `pnpm-lock.yaml` no longer holds `vite-plugin-monaco-editor`, `monaco-yaml`, `monaco-graphql`, or their
  dependencies.
- The YAML and GraphQL documents keep the syntax highlighting of `monaco-editor` and lose nothing: the language
  services of `monaco-yaml` and `monaco-graphql` were never registered.
