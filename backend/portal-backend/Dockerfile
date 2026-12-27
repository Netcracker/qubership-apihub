# Note: this uses host platform for the build, and we ask go build to target the needed platform, so we do not spend time on qemu emulation when running "go build"
FROM --platform=$BUILDPLATFORM docker.io/golang:1.27.2-alpine3.23 AS builder
ARG BUILDPLATFORM
ARG TARGETOS
ARG TARGETARCH

WORKDIR /workspace

# Built from the repository root, so that `replace ... => ../commons-go` in go.mod
# resolves to /workspace/commons-go and bundled MCP skills come straight from
# agent-packages/ without duplicating them under static/.
COPY backend/commons-go ./commons-go
COPY backend/portal-backend ./portal-backend

WORKDIR /workspace/portal-backend

# GOWORK=off: the image builds this module alone, so go.mod must hold the versions
# `go work sync` writes; CI checks that.
RUN GOWORK=off GOSUMDB=off CGO_ENABLED=0 GOFLAGS=-mod=readonly go mod download && GOWORK=off GOOS=${TARGETOS} GOARCH=${TARGETARCH} go build -o qubership-apihub-service .

FROM ghcr.io/netcracker/qubership-core-base:2.6.2@sha256:e8f95ea40d06ac086ab2e378d610ffd1e8df1c79bbd475af299800551de7a766

# GIT_BRANCH, GIT_HASH, and COMMIT_TIME are added to the branch tag by tools/ci/ref-overlay, not to this image.

WORKDIR /app/qubership-apihub-service

COPY --chown=10001:0 --chmod=555 --from=builder /workspace/portal-backend/qubership-apihub-service ./qubership-apihub-service
COPY --chown=10001:0 --chmod=555 backend/portal-backend/static ./static
COPY --chown=10001:0 --chmod=555 backend/portal-backend/resources ./resources
COPY --chown=10001:0 --chmod=555 backend/portal-backend/docs/api ./api
COPY --chown=10001:0 --chmod=555 agent-packages/apihub-create-package/.apm/skills/apihub-create-package ./static/templates/resources/mcp/skills/apihub-create-package
COPY --chown=10001:0 --chmod=555 agent-packages/apihub-publish-version/.apm/skills/apihub-publish-version ./static/templates/resources/mcp/skills/apihub-publish-version

USER 10001:10001

CMD ["./qubership-apihub-service"]

