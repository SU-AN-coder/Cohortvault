# CohortVault

CohortVault is a privacy-preserving research collaboration workspace for the Shape Rotator hackathon. The current branch is a runnable submission build, not just a blueprint.

## What Works Now

The main product path is live under `/workspaces/[workspaceId]/*` and the current implementation covers:

1. Cookie-backed demo session switching between `owner`, `builder`, and `reviewer`
2. Persistent Postgres storage for `workspaces`, `documents`, `runs`, `receipts`, `secrets`, `audit_events`, and `jobs`
3. File upload to local storage plus queued ingestion jobs
4. Worker-driven chunking and indexing into persistent `document_chunks` with OpenAI embeddings on the main path and zero-vector fallback during local bootstrap when embedding calls are unavailable
5. Secure Run with OpenAI chat completions, pgvector-backed retrieval, output filtering, signed receipt v1 persistence, and secret revocation failure
6. Member invite and role update actions
7. Document delete and reindex actions
8. Reviewer artifact page by `runId`, with run sources re-redacted for the current viewer and full-mode outputs restricted to the run creator or workspace owner
9. Postgres connection pooling plus workspace cleanup support for repeatable smoke tests against a reachable Postgres instance

## Honest MVP Boundaries

- Auth is still a demo session cookie, not Supabase or Clerk
- Retrieval uses OpenAI embeddings plus pgvector in the normal path; local bootstrap falls back to zero vectors when embedding calls are unavailable
- Secret metadata is always persisted, but actual `secretValue` encryption only happens when `COHORTVAULT_API_SECRET_ENCRYPTION_KEY` is configured
- Receipts are signed receipt v1 records with explicit provider metadata. The default provider is `lightweight signed runtime`; an optional `tee-provider stub` path is available for TEE-ready demos, but neither path emits a real SGX/Nitro/dstack quote
- A real secret broker, KMS, capability tokens, and TEE adapter are still future work
- Smoke tests require live Postgres; if `COHORTVAULT_API_OPENAI_API_KEY` is absent they patch chat and embedding calls with stubs. API tests still require a reachable Postgres instance even though they stub model calls

## What It Proves Now

- The signed receipt payload was produced by the CohortVault server and has not been tampered with after persistence
- The recorded provider type, runtime metadata, policy digest, and source scope were bound into the signed receipt payload
- Viewer-side redaction, workspace RBAC, retrieval, audit, and receipt persistence are wired together end to end

## What It Does Not Prove Yet

- It does not prove enclave execution, confidential compute, or remote attestation
- It does not prove SGX, Nitro Enclaves, dstack, or any other hardware-backed runtime identity
- It does not produce a quote, measurement, PCR set, or any other field that could be mistaken for a real TEE evidence package
- If `tee-provider stub` is selected, the UI only shows a TEE-ready provider slot, not a completed provider integration

## Submission Architecture

```mermaid
flowchart LR
    Browser["Next.js web app"] --> API["FastAPI API"]
    Browser --> Session["Session cookie / actor switch"]
    API --> Postgres["Postgres + pgvector"]
    API --> Uploads["Local file storage"]
    API --> Jobs["jobs table"]
    API --> Chat["OpenAI chat API"]
    Worker["Python worker"] --> Jobs
    Worker --> Uploads
    Worker --> Postgres
    Worker --> Embed["OpenAI embeddings API"]
```

For a standalone diagram file, see [ARCHITECTURE_DIAGRAM.md](C:\Users\28119\Desktop\cc\cohortvault\docs\ARCHITECTURE_DIAGRAM.md).

## Repo Layout

```text
cohortvault/
  apps/
    web/
    api/
    worker/
  packages/
    ui/
    config/
    db/
    types/
    prompts/
  infra/
    docker/
    terraform/
  scripts/
    cleanup_generated_workspaces.py
    seed_demo_data.py
    generate_attestation_mock.py
    smoke_test.py
  docs/
    PRD.md
    ARCHITECTURE.md
    PAGES.md
    SUBMISSION_TEMPLATE.md
    DEMO_SCRIPT.md
    SCREENSHOT_SHOTLIST.md
    SUBMISSION_COPY.md
    ARCHITECTURE_DIAGRAM.md
    HUMAN_TASKS.md
  .env.example
  README.md
```

## Local Setup

### Prerequisites

- Node.js 22+
- pnpm 10+
- Python 3.11+
- Postgres 16+ with `pgvector`, or the provided docker compose stack

### Install

```bash
pnpm install
python -m pip install --user -e apps/api
```

### Configure

The repo now reads local env files from both the repo root and `apps/api/` for convenience. Keep the API pointed at your Postgres instance:

```bash
COHORTVAULT_API_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/cohortvault
COHORTVAULT_API_DATABASE_POOL_MIN_SIZE=1
COHORTVAULT_API_DATABASE_POOL_MAX_SIZE=6
COHORTVAULT_API_OPENAI_API_KEY=...
# Optional override for the receipt runtime label and signing key used by signed receipt v1
COHORTVAULT_API_RECEIPT_RUNTIME_ID=cv-runtime-dev-01
COHORTVAULT_API_RECEIPT_SIGNING_KEY=...
# Provider selector for the receipt metadata surface:
# mock-signed-receipt-v1 -> lightweight signed runtime
# tee-provider-stub      -> tee-ready provider slot with no real quote
COHORTVAULT_API_ATTESTATION_ADAPTER=mock-signed-receipt-v1
# Optional but required if you want secret values encrypted at rest
COHORTVAULT_API_SECRET_ENCRYPTION_KEY=...
```

### Run migrations

```bash
pnpm migrate:api
```

### Start the stack

Run these in separate terminals:

```bash
pnpm dev:api
pnpm dev:worker
pnpm dev:web
```

### Docker option

```bash
docker compose -f infra/docker/compose.yml up
```

The compose stack now waits for `postgres` to become healthy, then runs API migrations before marking `api` healthy. `web` and `worker` both wait on the API health check, so first boot can take a little longer than a plain container start. If the stack looks idle on first launch, check `docker compose -f infra/docker/compose.yml logs -f api worker` and wait for `GET /health` to pass.

### Open the app

- `http://localhost:3000/login`
- `http://localhost:3000/workspaces`
- `http://localhost:3000/workspaces/team-atlas`

### Demo flow

1. Go to `/login` and switch between `owner`, `builder`, and `reviewer`
2. As `owner`, create or open a workspace
3. Upload a document from `/workspaces/[workspaceId]/documents`
4. Keep the worker running so the queued ingestion job completes
5. Add or revoke secrets from `/workspaces/[workspaceId]/settings`
6. Run Secure Run from `/workspaces/[workspaceId]/secure-run`
7. Inspect the signed receipt v1 and review artifact; the UI will show either `lightweight signed runtime` or `tee-provider stub` as the current provider type
8. Revoke a secret and run again to show the denial path

For a narrated walkthrough and capture checklist, see [DEMO_SCRIPT.md](C:\Users\28119\Desktop\cc\cohortvault\docs\DEMO_SCRIPT.md) and [SCREENSHOT_SHOTLIST.md](C:\Users\28119\Desktop\cc\cohortvault\docs\SCREENSHOT_SHOTLIST.md).

## Smoke Test

Run the cross-platform smoke test:

```bash
python scripts/smoke_test.py
```

The smoke test now runs only against a real Postgres instance.
If `COHORTVAULT_API_OPENAI_API_KEY` is not set, the smoke test automatically patches LLM and embedding calls with stubs. All permission, revocation, worker, and audit checks still run against real Postgres.

## API Tests

Run the API test suite with:

```bash
python -m pytest apps/api/tests -v
```

Notes:

- API tests stub chat and embedding calls, so they do not require an OpenAI API key
- API tests still require a reachable Postgres instance
- If Postgres is unreachable, the suite will skip because SQLite is no longer supported

If you need to remove older generated workspaces from a shared Postgres branch:

```bash
pnpm cleanup:demo
```

This covers:

- workspace creation
- member invite
- secret creation and revocation
- document upload
- worker ingestion
- reindex
- actor switch
- secure run success
- secure run denial after revoke
- audit retrieval
- document delete

## Current Product Routes

```text
/
/login
/onboarding
/workspaces
/workspaces/[workspaceId]
/workspaces/[workspaceId]/documents
/workspaces/[workspaceId]/secure-run
/workspaces/[workspaceId]/audit
/workspaces/[workspaceId]/settings
/workspaces/[workspaceId]/review/[runId]
```

## Read Next

- [PRD](C:\Users\28119\Desktop\cc\cohortvault\docs\PRD.md)
- [Architecture](C:\Users\28119\Desktop\cc\cohortvault\docs\ARCHITECTURE.md)
- [Pages](C:\Users\28119\Desktop\cc\cohortvault\docs\PAGES.md)
- [Submission Template](C:\Users\28119\Desktop\cc\cohortvault\docs\SUBMISSION_TEMPLATE.md)
- [Demo Script](C:\Users\28119\Desktop\cc\cohortvault\docs\DEMO_SCRIPT.md)
- [Screenshot Shotlist](C:\Users\28119\Desktop\cc\cohortvault\docs\SCREENSHOT_SHOTLIST.md)
- [Submission Copy](C:\Users\28119\Desktop\cc\cohortvault\docs\SUBMISSION_COPY.md)
- [Human Tasks](C:\Users\28119\Desktop\cc\cohortvault\docs\HUMAN_TASKS.md)
