# Copyright 2024-2025 NetCracker Technology Corporation
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

# Note: this uses host platform for the build, and we ask go build to target the needed platform, so we do not spend time on qemu emulation when running "go build"
FROM --platform=$BUILDPLATFORM docker.io/golang:1.27.2-alpine3.23 AS builder
ARG BUILDPLATFORM
ARG TARGETOS
ARG TARGETARCH

WORKDIR /workspace

# Built from backend/, so that `replace ... => ../commons-go` in go.mod resolves to
# /workspace/commons-go.
COPY commons-go ./commons-go
COPY libraries-backend ./libraries-backend

WORKDIR /workspace/libraries-backend

# GOWORK=off: the image builds this module alone, so go.mod must hold the versions
# `go work sync` writes; CI checks that.
RUN GOWORK=off GOSUMDB=off CGO_ENABLED=0 GOFLAGS=-mod=readonly go mod download && GOWORK=off GOOS=${TARGETOS} GOARCH=${TARGETARCH} go build -o qubership-apihub-libraries-backend .


FROM ghcr.io/netcracker/qubership-core-base:2.5.10@sha256:51173b982248bb866b236f504579b71c0a9c4a41975b957595f9faa9ab3fb5d6

# CI adds ref metadata to branch tags with tools/ci/ref-overlay; local builds can set these args directly.
ARG GIT_BRANCH
ARG GIT_HASH
ARG COMMIT_TIME

ENV GIT_BRANCH=${GIT_BRANCH} \
    GIT_HASH=${GIT_HASH} \
    COMMIT_TIME=${COMMIT_TIME}

WORKDIR /app/qubership-apihub-libraries-backend

COPY --chown=10001:0 --chmod=555 --from=builder /workspace/libraries-backend/qubership-apihub-libraries-backend ./qubership-apihub-libraries-backend
COPY --chown=10001:0 --chmod=555 --from=builder /workspace/libraries-backend/resources ./resources
COPY --chown=10001:0 --chmod=555 libraries-backend/docs/api ./api

USER 10001:10001

CMD ["./qubership-apihub-libraries-backend"]
