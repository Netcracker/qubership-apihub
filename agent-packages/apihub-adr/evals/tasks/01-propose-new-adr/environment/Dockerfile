FROM ghcr.io/alagishev/sandbox-base-polyglot:latest

COPY fixtures/ /workspace/

WORKDIR /workspace
RUN git init --quiet \
    && git config user.email "ci@qubership.org" \
    && git config user.name "APIHUB CI" \
    && git add . \
    && git commit -m "chore: initial fixture" --quiet
