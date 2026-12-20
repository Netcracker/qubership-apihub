# APIHUB agent Helm chart

This folder contains the `qubership-apihub-api-management-agent` Helm chart. It deploys the [APIHUB agent](../README.md) to a
Kubernetes cluster.

Each agent release publishes the chart as `oci://ghcr.io/netcracker/charts/qubership-apihub-api-management-agent`, with the chart
version and the image tag equal to the agent version, and attaches the `.tgz` to the
[agent release](https://github.com/Netcracker/qubership-apihub/releases). The sources in this folder use the `dev`
image tag: install from them only for development.

## Third-party dependencies

| Name | Version | Mandatory/Optional | Comment |
| ---- | ------- |------------------- | ------- |
| Kubernetes | 1.23+ | Mandatory |  |
| Qubership APIHUB | any | Mandatory |  |

## HWE

|     | CPU request | CPU limit | RAM request | RAM limit |
| --- | ----------- | --------- | ----------- | --------- |
| Default values | 30m | 1 | 256Mi | 256Mi |

## Prerequisites

1. `kubectl` installed and configured for cluster access. Cluster admin permissions are required, because the chart
   creates a ClusterRoleBinding for the `ClusterView` role.
2. Helm 3.8 or later (OCI registry support)

## Set up values.yaml

1. Print the values of the agent version you install:
   `helm show values oci://ghcr.io/netcracker/charts/qubership-apihub-api-management-agent --version <X.Y.Z>`
2. Review [`config.template.yaml`](../config.template.yaml) for the full list of configuration parameters and their
   descriptions. The [configuration reference](../../../docs/configuration-reference.md) covers the whole product.
3. Write a `values.yaml` with your deploy parameters; leave `image.tag` out to keep the pinned agent version:
   - Helm-specific settings (image, resources, `goMemLimit`) are at the top level under `qubershipApihubApiManagementAgent`
   - Application configuration is under `qubershipApihubApiManagementAgent.env` and follows the structure of
     `config.template.yaml`
   - Keep `goMemLimit` below `resource.memory.limit` (~80% of the limit in chart defaults)

## Execute helm install

To deploy the agent to your cluster, run:

```bash
helm install qubership-apihub-api-management-agent -n qubership-apihub-api-management-agent --create-namespace -f values.yaml \
  oci://ghcr.io/netcracker/charts/qubership-apihub-api-management-agent --version <X.Y.Z>
```

From the chart sources, for development:

```bash
helm install qubership-apihub-api-management-agent -n qubership-apihub-api-management-agent --create-namespace -f ./qubership-apihub-api-management-agent/values.yaml ./qubership-apihub-api-management-agent
```

To uninstall the agent, run:

```bash
helm uninstall qubership-apihub-api-management-agent -n qubership-apihub-api-management-agent
```

## Dev cases

### Installation to local k8s cluster

The file `local-k8s-values.yaml` holds deploy parameters for a local cluster on your machine, such as the one in
[Kind quickstart](../../../docs/development/local-run.md#kind-quickstart).

Prerequisites:

- APIHUB installed in the cluster
- A value for `accessToken` in `local-k8s-values.yaml`

Deploy the agent:

```bash
helm install qubership-apihub-api-management-agent -n qubership-apihub-api-management-agent --create-namespace -f ./qubership-apihub-api-management-agent/local-k8s-values.yaml ./qubership-apihub-api-management-agent
```

## Custom CA certificates

The agent runtime image is based on `ghcr.io/netcracker/qubership-core-base`. The base image entrypoint loads custom CA
certificates from `/tmp/cert/` into the system trust store before the application starts.

1. Create a Kubernetes Secret with one or more `.crt`, `.cer`, or `.pem` files.
2. Enable the optional Helm mount:

```yaml
qubershipApihubApiManagementAgent:
  customCa:
    enabled: true
    secretName: apihub-agent-custom-ca
```

Example:

```bash
kubectl create secret generic apihub-agent-custom-ca \
  --from-file=company-ca.pem=./company-ca.pem \
  -n qubership-apihub-api-management-agent
```

The default is `customCa.enabled: false`, which mounts nothing.

## CIP credentials

The agent gets its CIP access token with a Keycloak password grant. Ops creates the Secret
`api-management-agent-backend-credentials` in the agent namespace. The chart does not create it. All five keys
are mandatory:

| Secret key | Pod env | Meaning |
| ---------- | ------- | ------- |
| `cip_idp_url` | `CIP_IDP_URL` | Identity provider URL the token is requested from |
| `cip_idp_username` | `CIP_IDP_USERNAME` | User of the password grant |
| `cip_idp_password` | `CIP_IDP_PASSWORD` | Password of the password grant |
| `cip_idp_realm` | `CIP_IDP_REALM` | Keycloak realm |
| `cip_idp_client_id` | `CIP_IDP_CLIENT_ID` | Keycloak client id |

The agent requests the token with `POST {cip_idp_url}/auth/realms/{cip_idp_realm}/protocol/openid-connect/token`.
There is no static token option and no default realm or client id. The CIP gateway for `GET /api/v1/cip/catalog/chains/{id}` uses `env.technicalParameters.cip.baseUrl` or the env
`CIP_BASE_URL`. `POST /api/v1/cip/catalog/chains/roles` always uses
`https://cloud-integration-platform-engine-v1:8080`.

A Kubernetes Secret name allows only lowercase letters, digits, `-`, and `.`. Underscores are valid in key names
only, which is why the keys use `cip_idp_*` and the Secret name does not.

1. Create the Secret:

```bash
kubectl create secret generic api-management-agent-backend-credentials \
  --from-literal=cip_idp_url='https://idp.example' \
  --from-literal=cip_idp_username='cip-user' \
  --from-literal=cip_idp_password='cip-password' \
  --from-literal=cip_idp_realm='cloud-common' \
  --from-literal=cip_idp_client_id='frontend' \
  -n qubership-apihub-api-management-agent
```

1. Enable the mount and set the CIP gateway URL:

```yaml
qubershipApihubApiManagementAgent:
  cipCredentialsSecret:
    enabled: true
    name: api-management-agent-backend-credentials
  env:
    technicalParameters:
      cip:
        baseUrl: 'https://private-gateway.example'
```

Set `cipCredentialsSecret.keys.*` only if the key names differ from the defaults. The default is
`cipCredentialsSecret.enabled: false`, and then CIP collect stays disabled.

### Access Control credentials for ABAC roles

The same Secret carries the Access Control keys. They are injected with `optional: true`, so a Secret
without them still starts the agent; ABAC triggers then keep empty roles. ABAC roles need all five keys:

| Secret key | Pod env | Meaning |
| ---------- | ------- | ------- |
| `access_control_idp_url` | `ACCESS_CONTROL_IDP_URL` | Keycloak URL for the Access Control password grant |
| `access_control_idp_username` | `ACCESS_CONTROL_IDP_USERNAME` | User of the password grant |
| `access_control_idp_password` | `ACCESS_CONTROL_IDP_PASSWORD` | Password of the password grant |
| `access_control_idp_realm` | `ACCESS_CONTROL_IDP_REALM` | Keycloak realm |
| `access_control_idp_client_id` | `ACCESS_CONTROL_IDP_CLIENT_ID` | Keycloak client id |
| `access_control_tenant_id` | `ACCESS_CONTROL_TENANT_ID` | Access Control tenant for `tenant_id` query parameters |

The agent never reads these values from `config.yaml`. There is no static token option and no default realm or
client id. The tenant comes from `ACCESS_CONTROL_TENANT_ID`, then `env.technicalParameters.accessControl.tenantId`
in config, then the `tenant-id` claim of the token.

`GET /access/v1/config/export` and domain policies always use `https://access-control-v1:8080`.

Add the keys to the Secret with `kubectl patch`, for example:

```bash
kubectl patch secret api-management-agent-backend-credentials -n qubership-apihub-api-management-agent \
  --type merge -p '{"stringData":{"access_control_idp_url":"https://ac.example",
"access_control_idp_username":"ac-user","access_control_idp_password":"ac-password",
"access_control_idp_realm":"cloud-common","access_control_idp_client_id":"frontend"}}'
```

Set `cipCredentialsSecret.keys.accessControl` only if the key names differ from the defaults.

### Control Plane credentials for gateway exposure

Optional enrichment after CIP collect: when all five Control Plane identity provider keys are set, the agent calls
`GET /api/v1/control-plane/routes/route-configs` and sets `gatewayExposure` on external `/cip-routes` triggers.
When Control Plane is not configured, collect is unchanged and `gatewayExposure` is omitted.

The same Secret carries the Control Plane keys. They are injected with `optional: true`:

| Secret key | Pod env | Meaning |
| ---------- | ------- | ------- |
| `control_plane_idp_url` | `CONTROL_PLANE_IDP_URL` | Gateway and Keycloak host for token and route-configs |
| `control_plane_idp_username` | `CONTROL_PLANE_IDP_USERNAME` | User of the password grant |
| `control_plane_idp_password` | `CONTROL_PLANE_IDP_PASSWORD` | Password of the password grant |
| `control_plane_idp_realm` | `CONTROL_PLANE_IDP_REALM` | Keycloak realm |
| `control_plane_idp_client_id` | `CONTROL_PLANE_IDP_CLIENT_ID` | Keycloak client id |

Set `env.technicalParameters.controlPlane.baseUrl` only when route-configs use a different host than
`CONTROL_PLANE_IDP_URL`. A fetch or parse
failure adds a warning and sets `gatewayExposure.state` to `unknown` on affected external triggers; collect still
completes.

Set `cipCredentialsSecret.keys.controlPlane` only if the key names differ from the defaults.
