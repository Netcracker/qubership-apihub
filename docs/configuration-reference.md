# Configuration reference — files, environment variables, and Helm values

This page ties together **what you edit in GitOps** versus **what the processes actually load**. Pair it with
[Installation guide](./installation-guide.md).

---

## Source of truth hierarchy

1. **`qubership-apihub` Helm chart**
   ([`deploy/helm-templates/qubership-apihub/`](../deploy/helm-templates/qubership-apihub/) — **`values.yaml` +
   templates**) is the **canonical delivery contract for Kubernetes**: it defines Secrets, mounts, injected env vars,
   images, probes. Supported production shapes should be expressible **without bypassing** the chart (operators extend
   via values/overlays).

2. **Component source code** is the **authority on runtime behaviour**: which knobs are read from **`config.yaml`**,
   which from **environment**, and exact variable names. This page is a map; where it disagrees with the code, the code
   wins.

3. **`deploy/docker-compose/` stacks** reproduce the **same split** for local rigs; they are **downstream helpers**, not
   replacements for Helm when you argue about cluster installs.

Annotated **YAML schemas** used by file-backed binaries live only where the loader exists today:

| Component | Boot-time YAML template | Loader / pointers |
|-----------|--------------------------|-------------------|
| API Registry | [`config.template.yaml`](../backend/portal-backend/config.template.yaml) (module `backend/portal-backend/`) | `APIHUB_CONFIG_FOLDER` → `config.yaml`; see backend service bootstrap. |
| Kubernetes Agent | [`config.template.yaml`](../backend/agent/config.template.yaml) | Agent image (file-based like backend). |
| **API Linter** | [`config.template.yaml`](../backend/api-linter-service/config.template.yaml) | **`LINTER_CONFIG_FOLDER`** → `config.yaml`. Spectral rulesets stay **data** managed through the linter API/database, separate from this boot config. |
| **Agents-backend** | [`config.template.yaml`](../backend/agents-backend/config.template.yaml) | **`AGENTS_BACKEND_CONFIG_FOLDER`** → `config.yaml`. |
| **API Management Agents-backend** | [`config.template.yaml`](../backend/api-management-agents-backend/config.template.yaml) | **`API_MANAGEMENT_AGENTS_BACKEND_CONFIG_FOLDER`** → `config.yaml`. |
| **API Management Agent** | [`config.template.yaml`](../backend/api-management-agent/config.template.yaml) | **`API_MANAGEMENT_AGENT_CONFIG_FOLDER`** → `config.yaml`. |
| Builders / UI | *(none)* | Env only (builder env / UI nginx wrapper). |

**Golden path for admins:** derive intent from Helm values → rendered manifests → confirm against the Go/TS loaders
above when in doubt.

---

## 1. Configuration model per component

| Service | Primary runtime configuration | Remarks |
|---------|-------------------------------|---------|
| **qubership-apihub-backend** | **`config.yaml` on disk** | **`APIHUB_CONFIG_FOLDER`**; optional **`LOG_LEVEL`**, **`GOMEMLIMIT`**. File-backed: DB, security, SSO, S3, Olric, cleanup, AI, `extensions`. Helm: **`qubershipApihubBackend.env`** → `qubership-apihub-backend-config-secret.yaml`. |
| **qubership-apihub-ui** | Environment variables only | Internal upstream DNS (`*_ADDRESS`). Public URL in backend **`security.apihubExternalUrl`**. See [Installation guide § UI](./installation-guide.md#qubership-apihub-uienv-portal-ui). |
| **qubership-apihub-build-task-consumer** | Environment variables only | **`APIHUB_BACKEND_ADDRESS`** + **`APIHUB_API_KEY`** (aligned with backend **`zeroDayConfiguration.accessToken`** on bootstrap). |
| **qubership-api-linter-service** | **`config.yaml` on disk** | **`LINTER_CONFIG_FOLDER`**; optional **`LOG_LEVEL`**, **`GOMEMLIMIT`**. File-backed: DB, `technicalParameters.apihub.*`, `linters.*`, `olric.*`. Helm: **`qubershipApiLinterService.env`** → `qubership-api-linter-service-config-secret.yaml`. |
| **qubership-apihub-agents-backend** | **`config.yaml` on disk** | **`AGENTS_BACKEND_CONFIG_FOLDER`**; optional **`LOG_LEVEL`**, **`GOMEMLIMIT`**. File-backed: DB, `technicalParameters.apihub.*`, `businessParameters.*`, `security.*`, `cleanup.snapshots.*`. Helm: **`qubershipApihubAgentsBackend.env`** → `qubership-apihub-agents-backend-config-secret.yaml`. |
| **qubership-apihub-api-management-agents-backend** | **`config.yaml` on disk** | **`API_MANAGEMENT_AGENTS_BACKEND_CONFIG_FOLDER`**; optional **`LOG_LEVEL`**, **`GOMEMLIMIT`**. File-backed: DB, `technicalParameters.apihub.*`, `security.*`. Helm: **`qubershipApihubApiManagementAgentsBackend.env`** → `qubership-apihub-api-management-agents-backend-config-secret.yaml`. |

**Kubernetes agent** (optional extension, not started by default Compose bundle): configured like the backend pattern —
**`config.yaml`** from [`config.template.yaml`](../backend/agent/config.template.yaml), plus Ingress for **`agentUrl`**.

**API Management agent** (optional Compose overlay, host port **8094**, not in the default `up`): **`config.yaml`** from
[`config.template.yaml`](../backend/api-management-agent/config.template.yaml), Helm chart
`backend/api-management-agent/helm-templates/qubership-apihub-api-management-agent`.
Inbound CIP collect reads `technicalParameters.cip` (`baseUrl`, `insecure`, `collectWorkers`,
`requestTimeoutSeconds`) and the identity provider environment `CIP_IDP_URL`, `CIP_IDP_USERNAME`,
`CIP_IDP_PASSWORD`, `CIP_IDP_REALM`, and `CIP_IDP_CLIENT_ID`. Collect stays disabled until `baseUrl` and all
five identity provider variables are set. The agent gets its token with a Keycloak password grant at
`{CIP_IDP_URL}/auth/realms/{CIP_IDP_REALM}/protocol/openid-connect/token`; there is no static token option and no
default realm or client id. `insecure: true` skips TLS verification for the CIP and identity provider hosts only.

NiFi api-usage collect (`POST` / `GET /api/v2/nifi/collect` on the agent) reads `technicalParameters.nifi`
(`caCertFile`, `tlsCertFile`, `tlsKeyFile`, `insecure`, `excludedHosts`, `excludedPathRegex`,
`requestTimeoutSeconds`) and `NIFI_HOST` from the environment only. Collect stays disabled until `NIFI_HOST` is
set and the three PEM TLS files exist on disk (defaults `/etc/nifi-data/*` when the NiFi Secret volume is mounted).
Optional `NIFI_EXCLUDED_HOSTS` and `NIFI_EXCLUDED_PATH_REGEX` override the file fields. On Kubernetes, ops creates
Secret `api-management-agent-backend-nifi-data` (the chart does not). Keys `nifi.host`, `ca.crt`, `tls.crt`,
and `tls.key` map to `NIFI_HOST` and a read-only mount when `nifiDataSecret.enabled` is true on the agent chart.

On Kubernetes, ops creates Secret `api-management-agent-backend-credentials` (the chart does not). Keys
`cip_idp_url`, `cip_idp_username`, `cip_idp_password`, `cip_idp_realm`, and `cip_idp_client_id` map to the pod env
above when `cipCredentialsSecret.enabled` is true on the agent chart. The identity provider values are never read
from `config.yaml`. The CIP gateway for catalog `GET /chains/{id}` stays `technicalParameters.cip.baseUrl`; a
non-empty env `CIP_BASE_URL` overrides it. `POST .../catalog/chains/roles` always uses
`https://cloud-integration-platform-engine-v1:8080`.

ABAC roles come from Access Control. The agent reads its location and credentials from the environment only:
`ACCESS_CONTROL_IDP_URL`, `ACCESS_CONTROL_IDP_USERNAME`, `ACCESS_CONTROL_IDP_PASSWORD`,
`ACCESS_CONTROL_IDP_REALM`, and `ACCESS_CONTROL_IDP_CLIENT_ID`. That URL is the password-grant token host.
`GET /access/v1/config/export` and domain policies use `https://access-control-v1:8080`. There is
no static token option and no default realm or
client id. `ACCESS_CONTROL_TENANT_ID` from the same Secret overrides `technicalParameters.accessControl.tenantId`; otherwise
the agent uses the tenant claim of the token. On Kubernetes the Secret `api-management-agent-backend-credentials`
carries the keys `access_control_idp_url`, `access_control_idp_username`, `access_control_idp_password`,
`access_control_idp_realm`, `access_control_idp_client_id`, and `access_control_tenant_id` (`optional: true`, so a
Secret without them still starts the agent). The agent loads the Access Control rules once per
collect run: it reads the tenant domains and their policies, then matches `resource == '<abacResource>'` in a rule's
condition, with the trigger's resourceType (default `CIP-CHAIN`) and operation (default `ALL`). The roles of the
matched rules are returned in `triggers[].roles`. RBAC triggers keep the roles CIP returns. An Access Control failure
(not configured, token, tenant, or read error) does not fail the collect: the affected ABAC triggers get empty roles
and the artifact carries one warning.

Optional Control Plane enrichment runs after a successful CIP walk when the identity provider environment
`CONTROL_PLANE_IDP_URL`, `CONTROL_PLANE_IDP_USERNAME`, `CONTROL_PLANE_IDP_PASSWORD`,
`CONTROL_PLANE_IDP_REALM`, and `CONTROL_PLANE_IDP_CLIENT_ID` are all set. Route-configs use `CONTROL_PLANE_IDP_URL`
as the gateway host unless `technicalParameters.controlPlane.baseUrl` or env `CONTROL_PLANE_BASE_URL` overrides it.
The agent calls
`GET /api/v1/control-plane/routes/route-configs` and sets `triggers[].gatewayExposure` for external `/cip-routes`
paths. When Control Plane is not configured, enrichment is skipped. A fetch or parse failure adds a warning and sets
`gatewayExposure.state` to `unknown` on external triggers; collect still completes. On Kubernetes the same Secret
`api-management-agent-backend-credentials` carries the keys `control_plane_idp_url`, `control_plane_idp_username`,
`control_plane_idp_password`, `control_plane_idp_realm`, and `control_plane_idp_client_id` (`optional: true` on the
chart).

---

## 2. Helm — mapping `values.yaml` → runtime (integration first)

Chart: **[`deploy/helm-templates/qubership-apihub/`](../deploy/helm-templates/qubership-apihub/)**. File:
**`values.yaml`** with inline semantics.

| `values.yaml` root key | Produced runtime configuration |
|------------------------|-------------------------------|
| `qubershipApihubBackend.env` | Rendered **as YAML** into Secret `config.yaml`, mounted under **`/app/qubership-apihub-service/etc/`** with **`APIHUB_CONFIG_FOLDER=/app/qubership-apihub-service/etc/`**. Olric **`namespace`** / **`replicaCount`** patched from Helm. Same schema as **`config.template.yaml`**. |
| `qubershipApihubBackend.customCa` | Optional Kubernetes Secret mounted at **`/tmp/cert`** on the backend pod. Used with the [qubership-core-base](https://github.com/Netcracker/qubership-core-base-images) runtime image: the entrypoint loads PEM files into the system trust store before the app starts (OIDC, SAML, playground proxy, AI chat). Set **`enabled: true`** and **`secretName`**. |
| `qubershipApihubBackend.goMemLimit` | Pod env **`GOMEMLIMIT`** (Go runtime soft limit; not part of `config.yaml`). Default **`410MiB`** (~80% of default **`resource.memory.limit`** `512Mi`). |
| `qubershipApihubBuildTaskConsumer.env` | Pod env (**`APIHUB_API_KEY`**, etc.). Address often mirrors **`qubershipApihubUi.env.apihubBackendAddress`**. **`accessToken`** must match backend **`zeroDayConfiguration.accessToken`** on clean install. |
| `qubershipApihubUi.env` + `apihubUrl`, ingress TLS | UI env + public **`apihubUrl`** (keep equal to **`security.apihubExternalUrl`**). |
| `qubershipApiLinterService.env` | Rendered **as YAML** into Secret `config.yaml`, mounted under **`/app/qubership-api-linter-service/etc/`** with **`LINTER_CONFIG_FOLDER`** (`qubership-api-linter-service-config-secret.yaml`). Olric **`namespace`**/**`replicaCount`** patched from Helm. |
| `qubershipApiLinterService.customCa` | Optional Kubernetes Secret mounted at **`/tmp/cert`** on the linter pod. Same [qubership-core-base](https://github.com/Netcracker/qubership-core-base-images) contract for HTTPS outbound calls to APIHUB and OpenAI. Set **`enabled: true`** and **`secretName`**. |
| `qubershipApiLinterService.goMemLimit` | Pod env **`GOMEMLIMIT`**. Default **`800MiB`** (~80% of default **`resource.memory.limit`** `1000Mi`). |
| `qubershipApihubAgentsBackend.env` | Rendered **as YAML** into Secret `config.yaml`, mounted under **`/app/qubership-apihub-agents-backend/etc/`** with **`AGENTS_BACKEND_CONFIG_FOLDER`** (`qubership-apihub-agents-backend-config-secret.yaml`). |
| `qubershipApihubAgentsBackend.customCa` | Optional Kubernetes Secret mounted at **`/tmp/cert`** on the agents-backend pod. Same [qubership-core-base](https://github.com/Netcracker/qubership-core-base-images) contract for HTTPS outbound calls to APIHUB and remote agents. Set **`enabled: true`** and **`secretName`**. |
| `qubershipApihubAgentsBackend.goMemLimit` | Pod env **`GOMEMLIMIT`**. Default **`205MiB`** (~80% of default **`resource.memory.limit`** `256Mi`). |
| `qubershipApihubApiManagementAgentsBackend.env` | Rendered **as YAML** into Secret `config.yaml`, mounted under **`/app/qubership-apihub-api-management-agents-backend/etc/`** with **`API_MANAGEMENT_AGENTS_BACKEND_CONFIG_FOLDER`**. |
| `qubershipApihubApiManagementAgentsBackend.customCa` | Optional Kubernetes Secret mounted at **`/tmp/cert`**. Same [qubership-core-base](https://github.com/Netcracker/qubership-core-base-images) contract. |
| `qubershipApihubApiManagementAgentsBackend.goMemLimit` | Pod env **`GOMEMLIMIT`**. Default **`205MiB`**. |
| `qubershipApihubUi.env.apihubApiManagementAgentsBackendAddress` | UI nginx upstream for **`/api-management-agents-backend`** (`APIHUB_API_MANAGEMENT_AGENTS_BACKEND_ADDRESS`). |

Default **`extensions`** URLs use cluster DNS (`http://qubership-api-linter-service:8080`, …); Compose substitutes
**`host.docker.internal`** — keep both sides coherent.

Commands: [Installation guide — Helm](./installation-guide.md#helm-kubernetes). Template reference:
**`templates/qubership-*-deployment.yaml`** in the chart.

### Custom CA Kubernetes Secret (Helm)

When **`customCa.enabled: true`**, create the Secret **before** `helm install` / `helm upgrade`. Each key under
**`data`** or **`stringData`** becomes a filename under **`/tmp/cert`** (use **`.crt`**, **`.cer`**, or **`.pem`**
suffixes). One Secret per service is typical; PEM contents may be identical across backend, linter, and agents-backend.

**Backend** — save as `apihub-backend-custom-ca-secret.yaml`, set **`namespace`** to your APIHUB release namespace, then
`kubectl apply -f apihub-backend-custom-ca-secret.yaml`:

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: apihub-backend-custom-ca
  namespace: qubership-apihub
type: Opaque
stringData:
  company-root-ca.pem: |
    -----BEGIN CERTIFICATE-----
    # paste PEM body from your corporate CA
    -----END CERTIFICATE-----
```

**Linter** — same shape; change **`metadata.name`** to match **`qubershipApiLinterService.customCa.secretName`** (for
example `apihub-linter-custom-ca`).

**Agents-backend** — same shape; change **`metadata.name`** to match
**`qubershipApihubAgentsBackend.customCa.secretName`** (for example `apihub-agents-backend-custom-ca`).

Enable the mount in **`values.yaml`** (defaults keep **`enabled: false`**):

```yaml
qubershipApihubBackend:
  customCa:
    enabled: true
    secretName: apihub-backend-custom-ca
```

Alternative:
`kubectl create secret generic apihub-backend-custom-ca --from-file=company-root-ca.pem=./company-root-ca.pem -n qubership-apihub`.

MinIO/S3 endpoint CA stays in **`s3Storage.crt`** inside the backend config Secret — not in **`/tmp/cert`**.

---

## 3. Compose — which file to edit

Repository path: **[`deploy/docker-compose/apihub-generic/`](../deploy/docker-compose/apihub-generic/)** (standalone)
and **`deploy/docker-compose/with-keycloak/`** (Keycloak SSO example). The stack in
**[`deploy/docker-compose/backend-debug/`](../deploy/docker-compose/backend-debug/)**
runs everything except the backend, so that you can debug the backend from an IDE.

| File | Service | Role |
|------|---------|------|
| `qubership-apihub-backend-config.yaml` | Backend | Mounted as `config.yaml`. Uses **`${JWT_PRIVATE_KEY}`**, **`${APIHUB_ACCESS_TOKEN}`**, **`${APIHUB_ADMIN_EMAIL}`**, **`${APIHUB_ADMIN_PASSWORD}`** for `generate_env_and_up_compose.sh`. **`extensions[].baseUrl`** must be reachable from browsers and backend (see Compose readme — often `host.docker.internal`). |
| `certs/` (optional) | Backend, linter, agents-backend | Corporate CA **`.crt`/`.cer`/`.pem`** in **`certs/`**; uncomment **`./certs:/tmp/cert:ro`** in **`docker-compose.yml`**. [qubership-core-base](https://github.com/Netcracker/qubership-core-base-images) **`/tmp/cert`** contract. MinIO/S3 CA stays in backend **`s3Storage.crt`**. |
| `docker-compose.yml` (`qubership-apihub-backend` `environment`) | Backend | **`APIHUB_CONFIG_FOLDER`**, **`GOMEMLIMIT`** (Go runtime soft limit; default **`800MiB`** for Compose **`memory: 1G`** limit). |
| `qubership-apihub-ui.env` | Portal UI | Internal upstream addresses (`APIHUB_BACKEND_ADDRESS`, `API_LINTER_SERVICE_ADDRESS`, …). |
| `qubership-apihub-build-task-consumer.env` | Builder | **`APIHUB_API_KEY`**, **`APIHUB_BACKEND_ADDRESS`**. Compose uses **`host.docker.internal:8090`** so the worker reaches the backend through the published host port. |
| `qubership-api-linter-service-config.yaml` | Linter | Mounted as `config.yaml`: DB, **`technicalParameters.apihub.{url,accessToken}`** (`${APIHUB_ACCESS_TOKEN}`), **`linters.spectral.*`**, **`linters.ai.*`**. Compose sets **`LINTER_CONFIG_FOLDER`**, **`GOMEMLIMIT`** (default **`1600MiB`** for **`memory: 2G`**). |
| `qubership-apihub-agents-backend-config.yaml` | Agents backend | Mounted as `config.yaml`: DB, **`technicalParameters.apihub.{url,accessToken}`**, **`businessParameters.defaultWorkspaceId`**, **`security.*`**, **`cleanup.snapshots.*`**. Compose sets **`AGENTS_BACKEND_CONFIG_FOLDER`**, **`GOMEMLIMIT`** (default **`205MiB`** for **`memory: 256M`**). |
| `qubership-apihub-api-management-agents-backend-config.yaml` | API Management agents backend | Mounted as `config.yaml`: DB, **`technicalParameters.apihub.{url,accessToken}`**, **`security.*`**. Compose sets **`API_MANAGEMENT_AGENTS_BACKEND_CONFIG_FOLDER`**, **`GOMEMLIMIT`** (default **`205MiB`** for **`memory: 256M`**), host port **`8093`**. |
| `qubership-apihub-api-management-agent-config.yaml` | API Management agent | Mounted as `config.yaml`: **`technicalParameters.apihub.*`**, **`agentUrl`**, identity, **`technicalParameters.cip.*`**, and optional **`technicalParameters.controlPlane.*`**. Host port **`8094`**. The identity provider parameters stay out of the file: `docker-compose.api-management-agent.yml` mounts the file secrets `secrets/cip_idp_url`, `cip_idp_username`, `cip_idp_password`, `cip_idp_realm`, and `cip_idp_client_id` and starts the agent with them as **`CIP_IDP_*`**. Five more files `secrets/access_control_idp_*` (URL, username, password, realm, client_id; create them empty without Access Control) become **`ACCESS_CONTROL_IDP_*`**. Optional `secrets/access_control_tenant_id` becomes **`ACCESS_CONTROL_TENANT_ID`**. Five optional files `secrets/control_plane_idp_*` become **`CONTROL_PLANE_IDP_*`**; **`CONTROL_PLANE_BASE_URL`** overrides `controlPlane.baseUrl` when set. Set `cip.baseUrl` (or env **`CIP_BASE_URL`**) for the catalog calls. |
| `scripts/init-db/init.sql` | PostgreSQL init | Creates users/DBs: `apihub_backend`, `api_linter`, `agents_backend`, `api_management_agents_backend`. |

Secrets helper: **`generate_jwt_pkey.sh`** (JWT private key PEM → base64 for YAML), **`generate_env_and_up_compose.sh`**
(random token/admin + `envsubst`). **Important:** running `generate_env_and_up_compose.sh` **overwrites** the processed
`.env` files and every `*-config.yaml` with substituted values — use version control if you care about reproducible
templates.

---

## 4. Cross-cutting token and URL consistency

These must stay **aligned across files/env**:

1. **`zeroDayConfiguration.accessToken`** (backend YAML) = **`APIHUB_API_KEY`** (builder env) =
   **`technicalParameters.apihub.accessToken`** (linter, agents-backend, and api-management-agents-backend
   `config.yaml`) on greenfield Compose/Helm.
2. **`security.apihubExternalUrl`** (backend) = public HTTPS/HTTP origin users open = **`apihubUrl`** (Helm UI) ≈
   Compose example **`http://host.docker.internal:8081`** (only for local desktops).
3. **`technicalParameters.apihub.url`** for linter and agents backends is **the Portal base URL reachable from inside
   their containers** (`http://qubership-apihub-ui:8080` in-cluster; `http://host.docker.internal:8081`-style patterns
   on Compose with published UI port). Portal **`extensions`** must include **`api-management-agents-backend`** with a
   reachable **`baseUrl`** and **`pathPrefix: api-management-agents-backend`**.
4. **`GOMEMLIMIT`** on Go backends (backend, linter, agents-backend, api-management-agents-backend) should stay
   **below the container memory limit** — chart and Compose defaults use ~80% of the paired
   **`resource.memory.limit`** / Compose **`deploy.resources.limits.memory`**. When you raise memory limits, update
   **`goMemLimit`** (Helm) or **`GOMEMLIMIT`** (Compose) in the same change.

### MinIO (S3 storage)

The backend can keep relatively large binary files, such as build results, in MinIO or any other S3-compatible
storage. Enable it with **`s3Storage.enabled`** in the backend `config.yaml`, and set **`s3Storage.url`**,
**`s3Storage.username`**, **`s3Storage.password`**, and **`s3Storage.bucketName`**. Set **`s3Storage.crt`** when the
endpoint uses a private CA. **`s3Storage.storeOnlyBuildResult`** limits the storage to build results. The
[`config.template.yaml`](../backend/portal-backend/config.template.yaml) describes every option.

The backend reaches MinIO through the S3 API. You can also browse the buckets in the MinIO web console. Take the
console credentials from the backend's Kubernetes secret if you have access to the cluster.

---

## 5. Where to drill deeper by topic

| Topic | Prefer |
|-------|--------|
| Auth / SAML / OIDC model | Backend [security-model.md](administration/security-model.md), **`security.externalIdentityProviders`** in **`config.template.yaml`** |
| Data retention / cleanup jobs | Backend **`cleanup`** section + [data-maintenance](administration/data-maintenance.md) |
| End user workflows | Portal & Agents Markdown guides ([Portal User Guide](user-guide/portal.md), [Agent User Guide](user-guide/agent.md)) + [design items](design/) |
