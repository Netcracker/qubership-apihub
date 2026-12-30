# APIHUB API Management agent

Stateless agent that registers itself with
[api-management-agents-backend](../api-management-agents-backend/README.md) via a
keepalive loop (portal extension `api-management-agents-backend`). Image:
`qubership-apihub-api-management-agent`.

## Build and test

```bash
pnpm exec nx run api-management-agent:build
pnpm exec nx run api-management-agent:test
```

## Config

Copy [`config.template.yaml`](config.template.yaml) to `config.yaml`. Set
`API_MANAGEMENT_AGENT_CONFIG_FOLDER` to the folder that contains it. Required
fields: `technicalParameters.apihub.{url,accessToken}`, `agentUrl`, `cloudName`,
`namespace`.

Inbound CIP collect is optional. Set `technicalParameters.cip.baseUrl` (a non-empty `CIP_BASE_URL` overrides it)
and the five identity provider variables `CIP_IDP_URL`, `CIP_IDP_USERNAME`, `CIP_IDP_PASSWORD`, `CIP_IDP_REALM`,
and `CIP_IDP_CLIENT_ID`. The agent reads the identity provider variables from the environment only, never from
`config.yaml`, and uses them for a Keycloak password grant at
`{CIP_IDP_URL}/auth/realms/{CIP_IDP_REALM}/protocol/openid-connect/token`. Without all five, collect is disabled.
On Kubernetes they come from Secret `api-management-agent-backend-credentials` (keys `cip_idp_url`,
`cip_idp_username`, `cip_idp_password`, `cip_idp_realm`, `cip_idp_client_id`) when the chart sets
`cipCredentialsSecret.enabled: true`.

ABAC triggers take their `roles` from Access Control. Set the five variables `ACCESS_CONTROL_IDP_URL`,
`ACCESS_CONTROL_IDP_USERNAME`, `ACCESS_CONTROL_IDP_PASSWORD`, `ACCESS_CONTROL_IDP_REALM`, and
`ACCESS_CONTROL_IDP_CLIENT_ID`. The agent reads them from the environment only. The URL serves the password grant
and the rules. By default export and policy GETs use the same host as the token; set
`accessControl.apiViaService: true` to reach the in-cluster Access Control service (`apiBaseUrl`).
`technicalParameters.accessControl.tenantId` is optional. On Kubernetes, the same Secret carries
the keys `access_control_idp_url`, `access_control_idp_username`, `access_control_idp_password`,
`access_control_idp_realm`, and `access_control_idp_client_id`.
Without Access Control, ABAC triggers keep empty roles and the collect reports a warning.

Control Plane gateway exposure is optional. Set `CONTROL_PLANE_IDP_URL`, `CONTROL_PLANE_IDP_USERNAME`,
`CONTROL_PLANE_IDP_PASSWORD`, `CONTROL_PLANE_IDP_REALM`, and `CONTROL_PLANE_IDP_CLIENT_ID`. Route-configs use
`CONTROL_PLANE_IDP_URL` as the gateway host unless `technicalParameters.controlPlane.baseUrl` or env
`CONTROL_PLANE_BASE_URL` overrides it. On Kubernetes they come
from the same credentials Secret (keys `control_plane_idp_*`). When configured, collect adds `gatewayExposure` on
external `/cip-routes` triggers from route-configs; when not configured, the collect response is unchanged.

The agent then accepts:

- `POST /api/v2/cip/collect` returns `202` and walks CIP
  `POST /api/v1/cip/catalog/chains/roles`, then `GET /api/v1/cip/catalog/chains/{id}`
  for each chain. By default both calls use the same gateway (`cip.baseUrl` or `CIP_BASE_URL`).
  Set `cip.rolesViaEngine: true` to page roles against `cip.rolesBaseUrl` (for example the in-cluster CIP engine).
- `GET /api/v2/cip/collect` returns `status` (`idle`, `running`, `complete`, `error`)
  and the last `triggers` list.

Both routes require an APIHUB `api-key` header. A second `POST` while a run is in
progress returns `409`. Missing CIP settings return `424`.

NiFi api-usage collect (mutual TLS) uses `NIFI_HOST` and mounted `ca.crt`, `tls.crt`, and `tls.key` in PEM
(`technicalParameters.nifi` paths, default `/etc/nifi-data/*`, same layout as the platform NiFi client secret):

- `POST /api/v2/nifi/collect` returns `202` and walks NiFi REST (`/flow/about`, variable registry on 1.x,
  top-level process groups, per-group flow download) to build inbound/outbound `groups`.
- `GET /api/v2/nifi/collect` returns `status` and the last `groups` list when complete.

Missing NiFi settings return `424`.

## Smoke

1. Register the agent (keepalive) so api-management-agents-backend has its URL.
2. `POST /api-management-agents-backend/api/v2/agents/{agentId}/cip/collect` with a
   portal credential. Expect `202`.
3. `GET` the same path until `status` is `complete` or `error`.
4. `complete` carries `triggers` (http-trigger path, methods, access control, folder).
   A failed chain-by-id read is a `warnings` entry, not a failed run.

Direct agent check, from a host that can reach the agent:

```bash
curl -s -D - -o /dev/null -X POST -H "api-key: $APIHUB_ACCESS_TOKEN" \
  "$AGENT_URL/api/v2/cip/collect"
curl -s -H "api-key: $APIHUB_ACCESS_TOKEN" "$AGENT_URL/api/v2/cip/collect"
```

Compose does not start the agent with the default stack. From `deploy/docker-compose/apihub-generic`,
set `technicalParameters.cip.baseUrl` in `qubership-apihub-api-management-agent-config.yaml` and write the five
identity provider values into the files `secrets/cip_idp_url`, `secrets/cip_idp_username`,
`secrets/cip_idp_password`, `secrets/cip_idp_realm`, and `secrets/cip_idp_client_id`. The overlay mounts them as
file secrets and the agent reads them as `CIP_IDP_*`, so the password never reaches a config file.
Run the stack envsubst, then:

```bash
podman compose -f docker-compose.yml -f docker-compose.api-management-agent.yml up -d \
  qubership-apihub-api-management-agent
```

The overlay publishes host port `8094`. Leave `cip.insecure` false unless the stand certificate
is not in the trust store.

Standalone Helm chart:
[`helm-templates/qubership-apihub-api-management-agent`](helm-templates/qubership-apihub-api-management-agent).
