# APIHUB API Management agents backend

Go service that registers and lists [API Management agent](../api-management-agent/README.md)
instances. It uses PostgreSQL and is an optional portal-backend extension
(`name` / `pathPrefix`: `api-management-agents-backend`). Image:
`qubership-apihub-api-management-agents-backend`.

## Build and test

```bash
pnpm exec nx run api-management-agents-backend:build
pnpm exec nx run api-management-agents-backend:test
```

## Config

Copy [`config.template.yaml`](config.template.yaml) to `config.yaml`. Set
`API_MANAGEMENT_AGENTS_BACKEND_CONFIG_FOLDER` to the folder that contains it.
Registration requires a portal System administrator API key in
`technicalParameters.apihub.accessToken`. The same key is sent to the agent as
`api-key` when this service calls CIP collect.

## CIP collect

`POST /api/v2/agents/{agentId}/cip/collect` resolves the registered agent and
returns `202` when the agent starts an inbound CIP http-trigger collect.
`GET` the same path to poll `status` until `complete` or `error`. The JSON body
is the agent payload (`triggers`, `warnings`, `totals`). `404` means the agent
id is unknown. `409` means that agent is already collecting. `424` means the
agent has no CIP settings.

## NiFi collect

`POST /api/v2/agents/{agentId}/nifi/collect` and `GET /api/v2/agents/{agentId}/nifi/collect` proxy the NiFi
api-usage collect on the agent the same way as CIP.

Portal callers use the extension prefix `/api-management-agents-backend`.
Smoke steps are in the [agent README](../api-management-agent/README.md#smoke).
