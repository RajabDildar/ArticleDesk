# ArticleDesk

A full-stack technical article generation and publishing application powered by LangGraph, FastAPI, React, PostgreSQL (Neon), Inngest, and Cloudinary.

Users submit an initial technical request on the web (or via the CLI), pass through an Intent Gateway with safety enforcement and bounded one-round human-in-the-loop clarification, watch live progress without any chatbot composer, and read sanitized Markdown articles backed by PostgreSQL persistence and signed Cloudinary images.

Graph execution is checkpointed at every super-step boundary (`PostgresSaver` in web/production, SQLite in CLI), so a run that pauses for input or fails partway through—a provider outage, a node error, or a container restart—can be resumed from the last completed step instead of starting over.

**Live Production App:** [https://articledesk-web.onrender.com](https://articledesk-web.onrender.com)

## What it does

- Validates user input safety, technical scope, and specificity via the Intent Gateway.
- Supports LangGraph human-in-the-loop clarification for vague topics.
- Routes topics between closed-book and research-backed generation.
- Uses Tavily for web research when required.
- Creates a structured article plan with ordered sections.
- Generates section bodies in parallel with LangGraph `Send`.
- Appends an application-owned `## Sources` section for research-backed articles.
- Validates Markdown structure and repairs formatting deterministically or with LLM assistance.
- Verifies inline citations and final Sources deterministically.
- Reviews the assembled article with a holistic editor and revises selected sections.
- Enforces a deterministic citation release gate that blocks publication on unresolved high-severity citation defects.
- Enforces deterministic H1/H2 ownership in Python.
- Parses Markdown with `markdown-it-py` instead of relying on regex for document structure.
- Formats Markdown with `mdformat` and validates it again afterward.
- Plans up to three article-specific images.
- Generates images with Cloudflare Workers AI and inserts them into the planned sections.
- Stages generated images per run to prevent cross-run contamination.
- Performs a final Markdown and image integrity check before publishing.
- Records per-run diagnostics, including stages, provider attempts, retries, repairs, revisions, image attempts, and failures.
- Persists graph state after every super-step so an in-progress run survives a node failure or process termination.
- Resumes a failed or interrupted run by `run_id` without repeating already-completed work where LangGraph's checkpoint semantics make that possible.
- Exposes a FastAPI HTTP backend with Google authentication, opaque session cookies, CSRF protection, and PostgreSQL-backed application state.

## Workflow

```text
START
  |
  v
Intent Gateway
  |
  +------ blocked / invalid -------> END
  |
  | (safe input)
  |
  +-- clear --+-- vague -----------> interrupt()
  |            |                          |
  |            |                   clarification
  |            |                   user selects
  |            |                   resume(run_id, human_response=...)
  |            |                          |
  |            +----------+---------------+
  |                       |
  |                finalized topic
  |
  v
Router
  |
  +---- Research ----+
  |                  |
  +------------------+
           |
           v
      Orchestrator
           |
           v
    Parallel Workers
           |
           v
     Merge + Sources
           |
           v
   Article Validation
           |
       +---+---+
       |       |
     Valid   Invalid
       |       |
       |     Repair
       |       |
       +---<---+
           |
           v
   Citation Verifier
           |
           v
        Editor (Pass 1)
           |
      +----+----+
      |         |
   Approved   Revise
      |         |
      |      Revision
      |         |
      |    Merge + Sources
      |         |
      |  Article Validation
      |         |
      |  Citation Verifier (Pass 2)
      |         |
      +----+----+
           |
           v
 Citation Release Gate
       +---+---+
       |       |
     Pass    Fail
       |       |
       v       v
 Image Planner Stop
       |
       v
 Image Generator
       |
       v
 Final Validation
       |
   +---+---+
   |       |
 Valid   Invalid
   |       |
   v       v
  Save    Stop
   |
   v
  END
```

Two validation boundaries are intentional.

**Article validation** checks the article before image generation.

**Final validation** checks the completed Markdown and generated image artifacts before publication.

LangGraph checkpoints state at every super-step boundary along this path, so a failure at any node leaves the preceding, successfully-completed nodes durable and available on resume.

## Project structure

```text
ArticleDesk/
├── apps/
│   ├── api/                       # FastAPI backend application & Inngest executor
│   │   ├── __init__.py
│   │   ├── main.py                # FastAPI app factory, Inngest serve, and router registration
│   │   ├── config.py              # Pydantic BaseSettings (env / .env)
│   │   ├── dependencies.py        # FastAPI dependencies: DB, auth, CSRF, anon
│   │   ├── auth/
│   │   │   ├── google.py          # Google Identity Services ID token verification
│   │   │   ├── sessions.py        # Opaque session tokens with SHA-256 DB storage
│   │   │   └── csrf.py            # Double-submit-cookie CSRF + Origin validation
│   │   ├── db/
│   │   │   ├── base.py            # SQLAlchemy DeclarativeBase
│   │   │   ├── init_checkpointer.py # Idempotent LangGraph PostgresSaver schema init
│   │   │   ├── models.py          # User, Session, Run, RunEvent, RateLimitBucket models
│   │   │   ├── session.py         # Pooled engine and get_db generator
│   │   │   └── migrations/        # Alembic (application tables only)
│   │   ├── inngest/
│   │   │   ├── __init__.py
│   │   │   ├── client.py          # Inngest client and event emission
│   │   │   └── functions.py       # start_run_fn, resume_run_fn, cleanup_expired_runs_fn
│   │   ├── maintenance/
│   │   │   └── cleanup_expired_runs.py  # Expired run & rate-limit bucket cleanup task
│   │   ├── routers/
│   │   │   ├── auth.py            # POST /auth/google, POST /auth/logout, GET /auth/me, GET /auth/csrf
│   │   │   ├── runs.py            # POST /runs, GET /runs, POST /runs/{id}/input, SSE /events, ...
│   │   │   ├── articles.py        # GET /articles/{id}, GET /articles/{id}/assets/{filename}
│   │   │   └── gallery.py         # GET /gallery, GET /featured
│   │   ├── schemas/
│   │   │   ├── auth.py            # GoogleAuthRequest, UserResponse
│   │   │   └── runs.py            # RunCreateRequest, RunResponse, GalleryItemResponse, …
│   │   └── services/
│   │       ├── article_repository.py    # PostgreSQL article persistence
│   │       ├── claim_service.py         # Anonymous run transfer on Google login
│   │       ├── diagnostics_sink.py      # PostgreSQL diagnostic event streaming sink
│   │       ├── quota_service.py         # Quota accounting & HMAC IP rate limits (PostgreSQL)
│   │       └── run_service.py           # Run CRUD with strict ownership / invariant enforcement
│   └── web/                       # Phase 6: React + Vite + TypeScript web application
│       ├── e2e/                   # Playwright E2E and responsive tests
│       ├── src/
│       │   ├── components/        # Layout, Navbar, Footer, MarkdownArticle, ProgressTimeline, UI primitives
│       │   ├── context/           # AuthContext (Google Identity Services + session state)
│       │   ├── hooks/             # useFeatureToggle (admin single-click feature control)
│       │   ├── lib/               # API/CSRF client, static topic pool, SSE stage mapper
│       │   └── pages/             # Home, Run, Article, Gallery, My Generations, 404
│       ├── .env.example           # Frontend environment template (VITE_API_BASE_URL, VITE_GOOGLE_CLIENT_ID)
│       ├── package.json
│       ├── playwright.config.ts
│       ├── vite.config.ts
│       └── vitest.config.ts
├── .github/
│   └── workflows/
│       └── ci.yml                 # Phase 7: GitHub Actions (backend, frontend, Docker builds)
├── blog_agent/
│   ├── __init__.py                # public API: run(), resume()
│   ├── config/
│   │   └── settings.py
│   ├── graph/
│   │   └── main_graph.py
│   ├── nodes/
│   │   ├── intent_gateway.py      # Phase 2: first node; safety, scope, HITL
│   │   └── ...                    # router, research, orchestrator, workers, …
│   ├── prompts/
│   │   ├── intent_gateway.py      # Phase 2: intent analysis prompts
│   │   └── ...                    # router, editor, writer, …
│   ├── schemas/
│   │   ├── context.py
│   │   ├── models.py              # IntentAnalysis, IntentHumanResponse, …
│   │   └── state.py               # State with intent/HITL fields
│   └── services/
│       ├── intent_analysis.py     # Phase 2: Gemini → Groq intent service
│       └── ...                    # article_structure, checkpointer, citation, …
├── eval/
├── generated_blogs/
├── images/
├── tests/
├── alembic.ini
├── docker-compose.yml             # Phase 7: postgres + api + executor (no Redis)
├── Dockerfile.api                 # Phase 7: FastAPI web service image
├── Dockerfile.executor            # Phase 7: Inngest executor service image
├── .dockerignore
├── render.yaml                    # Phase 7: Render cardless $0 blueprint reference
├── .env.example
├── .gitignore
├── LICENSE
├── main.py
├── pyproject.toml
└── uv.lock
```

## Technology

| Area                                            | Technology                                              |
| ----------------------------------------------- | ------------------------------------------------------- |
| Language                                        | Python 3.14+                                            |
| Workflow                                        | LangGraph                                               |
| LLM framework                                   | LangChain                                               |
| Writing and revision                            | Groq                                                    |
| Routing, planning, research processing, editing | Gemini                                                  |
| Intent analysis (primary)                       | Gemini                                                  |
| Intent analysis (fallback)                      | Groq                                                    |
| Web research                                    | Tavily                                                  |
| Image generation                                | Cloudflare Workers AI                                   |
| Structured data                                 | Pydantic                                                |
| Markdown parsing                                | markdown-it-py                                          |
| Markdown formatting                             | mdformat + GFM                                          |
| Graph persistence                               | LangGraph checkpointing (`PostgresSaver` in web/prod, SQLite in CLI) |
| Background orchestration                        | Inngest (`Hobby` in prod / Dev Server locally)          |
| Image storage (web/prod)                        | Cloudinary Free (authenticated signed delivery)         |
| HTTP backend                                    | FastAPI (`SERVICE_ROLE=api` / `executor` / `full`)      |
| Application database                            | PostgreSQL (Neon Free in prod) + SQLAlchemy 2.0 + Alembic |
| Authentication                                  | Google Identity Services                                |
| Frontend                                        | React 19 + Vite + TypeScript + Tailwind CSS v4 + shadcn/ui |
| Frontend Markdown                               | react-markdown + remark-gfm + rehype-sanitize           |
| Frontend testing                                | Vitest + React Testing Library + Playwright             |
| Containers & CI/CD                              | Docker, Docker Compose, GitHub Actions                  |
| Hosting (cardless `$0`)                         | Render Static Site + Render Free Web Services           |
| Package management                              | uv (Python) / npm (Frontend)                            |
| Testing                                         | pytest                                                  |

## Models and providers

Model names are configured through environment variables in `blog_agent/config/settings.py`.

The current workflow uses:

- Gemini as the primary intent analysis model (safety, scope, clarification classification).
- Groq as the intent analysis fallback model; also used for section writing and revision/repair.
- Gemini for routing, research extraction, article planning, editorial review, and image planning.
- Tavily for web search.
- Cloudflare Workers AI for image generation.

The repository's `.env.example` contains the current environment variable names and model settings.

## Setup

Clone the repository:

```bash
git clone https://github.com/RajabDildar/ArticleDesk.git
cd ArticleDesk
```

Install the project and development dependencies:

```bash
uv sync
```

Create the environment file:

```bash
cp .env.example .env
```

Fill in the API credentials in `.env`.

Required credentials for the article generation pipeline:

```env
GROQ_API_KEY=your_groq_api_key
GOOGLE_API_KEY=your_google_api_key
TAVILY_API_KEY=your_tavily_api_key
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
```

Required for the FastAPI backend (Phase 3+):

```env
DATABASE_URL=postgresql+psycopg://postgres:password@localhost:5432/blog_agent
TEST_DATABASE_URL=postgresql+psycopg://postgres:password@localhost:5432/blog_agent_test
GOOGLE_CLIENT_ID=your_google_oauth_client_id
SESSION_SECRET_KEY=a_long_random_string
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000
ENVIRONMENT=development
```

Optional configuration:

```env
CHECKPOINT_SQLITE_PATH=runs/checkpoints.sqlite
SESSION_MAX_AGE_SECONDS=604800
SERVICE_ROLE=full
COOKIE_SAMESITE=lax
TRUST_PROXY_HEADERS=true
EXECUTOR_RUN_TIMEOUT_SECONDS=4800
```

`CHECKPOINT_SQLITE_PATH` controls where the LangGraph SQLite checkpoint database is created for local CLI runs. It defaults to `runs/checkpoints.sqlite` if unset.

Never commit `.env` or real API credentials.

### Canonical local development setup

#### Option 1: Docker Compose (`postgres` + `api` + `executor`) + Inngest Dev Server + Vite

The canonical v3 `docker-compose.yml` runs `postgres`, `api` (`SERVICE_ROLE=api` on `:8000`), and `executor` (`SERVICE_ROLE=executor` on `:8001`) without Redis or RQ:

```bash
# 1. Start Postgres, API (runs Alembic + PostgresSaver init automatically), and Executor
docker compose up -d --build

# 2. Point the Inngest Dev Server at the executor /api/inngest endpoint
npx inngest-cli@latest dev -u http://localhost:8001/api/inngest --no-discovery

# 3. Start the React frontend in apps/web
cd apps/web
cp .env.example .env.local
npm install
npm run dev
```

#### Option 2: Host Python processes + Postgres container

```bash
# 1. Start only PostgreSQL in Docker
docker compose up -d postgres

# 2. Apply Alembic migrations (application tables only) and create test DB if running API tests
uv run alembic upgrade head
uv run python -c "import psycopg; conn = psycopg.connect('postgresql://postgres:postgrespassword@localhost:5432/postgres', autocommit=True); conn.execute('CREATE DATABASE blog_agent_test') if not conn.execute(\"SELECT 1 FROM pg_database WHERE datname='blog_agent_test'\").fetchone() else None; conn.close()"
DATABASE_URL=postgresql+psycopg://postgres:postgrespassword@localhost:5432/blog_agent_test uv run alembic upgrade head

# 3. Initialize LangGraph PostgresSaver checkpoint tables
uv run python -m apps.api.db.init_checkpointer

# 4. Start API and Executor (or single combined process with SERVICE_ROLE=full)
SERVICE_ROLE=api uv run uvicorn apps.api.main:app --reload --port 8000
SERVICE_ROLE=executor uv run uvicorn apps.api.main:app --reload --port 8001

# 5. Start Inngest Dev Server pointing at the executor endpoint
INNGEST_DEV=1 npx inngest-cli@latest dev -u http://localhost:8001/api/inngest --no-discovery
```

The API is available at `http://localhost:8000`, the executor at `http://localhost:8001`, the Inngest Dev UI at `http://localhost:8288`, and health endpoints at `GET /healthz`.

## Run (CLI)

Start a new article generation run from the local CLI:

```bash
uv run python main.py
```

Enter your article request when prompted:

```text
Enter blog topic: AI agents in production
```

The run ID is printed immediately after it is generated:

```text
Run ID: 3f9a2c1e4b7d4a9f8c2e1a6b5d3f0c9a
```

The Intent Gateway evaluates the request before generation begins:

- **Clear, safe input** — the topic is finalized immediately and the existing generation pipeline starts.
- **Vague input** — the CLI presents a clarification question with three options. Select one or type a custom response; the graph resumes with the refined topic.
- **Still-vague after clarification** — the system proposes a concrete topic and asks for Proceed or Cancel confirmation.
- **Blocked input** — the request is rejected with a brief explanation and alternative topic suggestions.
- **Invalid / out-of-scope input** — the request is rejected with a message asking for a technical article topic.
- **Intent analysis unavailable** — if both Gemini and Groq intent providers fail, generation is aborted rather than bypassing safety.

A successful run reports the generated title, revision count, image counts, output path, and run diagnostics path.

### Resuming a failed run

If a run fails — a provider error, a validation failure that can't self-heal, or the process being killed — it can be resumed from its last durable checkpoint using the printed run ID:

```bash
uv run python main.py --resume 3f9a2c1e4b7d4a9f8c2e1a6b5d3f0c9a
```

Resume behavior:

- The graph continues from the last completed super-step; nodes that already produced output are not re-executed where LangGraph's pending-write semantics allow it.
- The original topic is not re-submitted; LangGraph replays from its own persisted state.
- A run that already completed successfully cannot be resumed.
- An unknown run ID cannot be resumed.
- Run diagnostics are continued, not overwritten — the original `run_id` and start time are preserved, and a `run_resumed` event is appended to the existing event history.

`run()` never resumes an existing thread implicitly. Supplying a `run_id` that is already in use raises an error instructing you to use `resume()` instead.

`resume(run_id, human_response=...)` is used to deliver a clarification or confirmation response to a graph that is waiting at a LangGraph HITL interrupt.

## FastAPI Backend (Phase 3)

The `apps/api` package provides the HTTP backend for ArticleDesk v3.

### Authentication

Authentication uses Google Identity Services. The frontend sends a Google credential JWT to `POST /auth/google`. The backend verifies signature, audience, issuer, and expiry using Google's public certificates. The raw Google access token is never stored.

On successful authentication:

- A cryptographically random opaque session token is generated.
- Only its SHA-256 hash is stored in the `sessions` PostgreSQL table.
- The raw token is sent as an `HttpOnly`, `SameSite=Lax` cookie named `blog_session`.
- A non-HttpOnly CSRF cookie named `blog_csrf` is issued for the double-submit-cookie CSRF pattern.
- Any anonymous runs from the visitor's browser are transferred to the newly-authenticated user account.

### CSRF Protection

All cookie-authenticated state-changing requests (`POST`, `PATCH`, etc.) must supply:

- The `blog_csrf` cookie value (set automatically by the browser).
- The same value in the `X-CSRF-Token` request header (set by the frontend SPA).
- A valid `Origin` or `Referer` header matching `ALLOWED_ORIGINS`.

Tokens are compared with `hmac.compare_digest` to avoid timing attacks.

### Anonymous visitors

Visitors who have not signed in receive an opaque `blog_anon` cookie (`HttpOnly`, `SameSite=Lax`). This cookie identifies anonymous run ownership. It does not encode any user data.

### Application data model

| Table      | Purpose                                                       |
| ---------- | ------------------------------------------------------------- |
| `users`    | Authenticated users identified by Google `sub`                |
| `sessions` | Hashed opaque session tokens with expiry                      |
| `runs`     | Article generation requests, status, visibility, and outcomes |

Alembic manages only these application tables. LangGraph checkpoint tables are managed exclusively by LangGraph.

Run status vocabulary (exact):

```text
queued | running | awaiting_input | paused | completed |
failed | blocked | invalid | cancelled | expired
```

### API Endpoints

| Method         | Path                    | Description                                                   |
| -------------- | ----------------------- | ------------------------------------------------------------- |
| `POST`         | `/auth/google`          | Authenticate with Google ID token                             |
| `POST`         | `/auth/logout`          | Revoke session and clear cookies                              |
| `GET`          | `/auth/me`              | Return authenticated user profile                             |
| `POST`         | `/runs`                 | Create a new queued article generation run                    |
| `GET`          | `/runs`                 | List runs owned by the current user/session                   |
| `GET`          | `/runs/{id}`            | Fetch a run by ID (owner or public completed only)            |
| `PATCH`        | `/runs/{id}/visibility` | Change visibility (completed runs only)                       |
| `PATCH`        | `/runs/{id}/feature`    | Admin-only: feature a public completed article                |
| `POST`         | `/runs/{id}/input`      | Submit clarification/confirmation input (Phase 4)             |
| `POST`         | `/runs/{id}/resume`     | Resume a failed/paused run (Phase 4)                          |
| `GET`          | `/runs/{id}/events`     | SSE event stream for generation progress (Phase 4)            |
| `GET/POST/PUT` | `/api/inngest`          | Inngest function registration, webhook, and execution handler |
| `GET`          | `/gallery`              | Public gallery of completed articles                          |
| `GET`          | `/featured`             | Admin-curated featured articles                               |
| `GET`          | `/healthz`              | Health check                                                  |

Long-running generation never executes inside request handlers. Inngest triggers handle execution out-of-process via `/api/inngest` while preserving LangGraph `PostgresSaver` checkpoints.

### Ownership rules

- Authenticated users can access only their own private runs.
- Anonymous visitors can access only runs tied to their `blog_anon` cookie and not expired.
- Public completed runs are readable by anyone via gallery/article endpoints.
- Admin status does **not** grant broad read access to arbitrary private user content.
- Only administrators can feature articles, and only when the run is already `visibility=public` and `status=completed`.
- No public admin bootstrap endpoint exists. Admin status is granted manually in PostgreSQL.

## Output (CLI)

Generated Markdown articles are saved under:

```text
generated_blogs/
```

Published generated images are stored under article/run-specific directories:

```text
images/<article>/<run_id>/
```

Each execution also gets a private staging directory:

```text
runs/<run_id>/images/
```

Run diagnostics are written to:

```text
runs/<run_id>/diagnostics.json
```

The LangGraph checkpoint database is written to:

```text
runs/checkpoints.sqlite
```

(or the path set by `CHECKPOINT_SQLITE_PATH`.)

The `runs/` directory is ignored by Git.

## Reliability and validation

The workflow is designed so invalid artifacts do not silently reach the output directory.

### Markdown

Python owns the article H1 and planned H2 structure. Workers return section body Markdown only.

The Markdown layer:

1. parses Markdown structurally with `markdown-it-py`
2. validates the document
3. applies deterministic repairs where safe
4. uses LLM repair only when needed
5. validates the repaired result
6. formats valid Markdown
7. validates the formatted result again
   Code blocks are treated as code rather than article structure.

### Images

Generated images are isolated by `run_id`.

Before publication, the system checks that:

- every generated image was inserted
- each generated image is referenced exactly once
- generated paths are unique
- staged images exist and are non-empty
- published paths match the paths embedded in Markdown
- unrelated local image references exist
- failed image generation does not get silently ignored

### Publication

The final Markdown is written only after final validation succeeds.

Image publication is validated before the Markdown replacement, and the storage layer cleans up newly published images if a later publication step fails.

### Provider failures

LLM model-level retries are disabled. LangGraph owns provider retries through a shared retry policy.

Transient provider failures such as rate limits, timeouts, connection failures, and applicable server errors can be retried. Permanent request or validation errors are not treated as transient.

Cloudflare image generation uses its own small retry policy for transient image-provider failures and avoids retrying permanent request/configuration errors.

### Graph persistence and recovery

The compiled graph is checkpointed with a synchronous SQLite-backed LangGraph saver (`services/checkpointer.py`). Checkpoints are written at every graph super-step boundary, keyed by `thread_id`, using the application `run_id` as the thread identity.

This means:

- A node failure, a provider outage, or a killed process leaves all prior, successfully-completed steps durable.
- `resume(run_id)` picks up from the latest checkpoint instead of restarting the graph.
- External side effects (LLM calls, Tavily calls, image generation) are **not** made transactional by checkpointing — a node may repeat its side effect after a resume. Publication writes remain atomic and safe to repeat regardless.
- The graph itself is unaware of whether it is running for the first time or resuming; only `run()` and `resume()` differ in how they invoke it.

## Run diagnostics

Every run has a unique `run_id`.

Diagnostics record information such as:

```text
current stage
current provider
provider attempts
retry count
Markdown repairs
editorial reviews
editorial revisions
image attempts
final validation failures
failure type and message
```

This makes failed executions inspectable without putting diagnostic data into the graph state. Diagnostics are stored separately from LangGraph's checkpoint state and survive a resume: prior events, start time, and retry counts are preserved, and new events are appended rather than overwriting history.

## Testing

Run the complete test suite:

```bash
uv run pytest
```

The tests cover the main reliability boundaries, including:

- Intent analysis: Gemini primary, Groq fallback, and double-provider failure
- Intent gateway: deterministic pre-validation, safety blocking, scope rejection, nonsense rejection
- LangGraph HITL interrupt and resume for clarification and confirmation flows
- Safety classification: contextual acceptance and blocking across sensitive topics
- Public package API isolation (`run`, `resume`)
- Markdown parsing and validation
- section validation
- deterministic and LLM Markdown repair
- Markdown quality-gate behavior
- image insertion
- final image validation
- run-isolated image generation
- filesystem publication
- partial publication cleanup
- provider retry classification
- LangGraph retry behavior
- provider exception preservation
- run diagnostics (including intent event tracking)
- checkpointer creation and lifecycle
- `run()` / `resume()` contract semantics
- resume recovery for worker, editor, article-repair, and image-generation failures
- resume recovery after real process termination (subprocess kill and restart)
- diagnostics continuity across a resume
- FastAPI application startup and health check
- Google ID token verification (mocked)
- Opaque session lifecycle: creation, lookup, expiry, revocation
- CSRF double-submit-cookie validation and Origin checking
- Run service ownership, visibility, and featured invariants
- Anonymous run claiming on Google login
- Inngest background event orchestration and async function execution
- HITL API input submission and resume endpoint handlers
- Pre-generation quota enforcement (authenticated daily limit, anonymous session limit, PostgreSQL HMAC IP rate limiting)
- Durable application event store (`run_events`) and real-time SSE streaming with `Last-Event-ID` support
- PostgreSQL durable article storage (`runs.article_markdown`, `runs.article_title`, `runs.article_excerpt`, `runs.article_assets`)
- Cloudinary authenticated image storage, signed URL generation, and automatic rollback on failure
- Article and image asset delivery endpoints (`GET /articles/{id}`, `GET /articles/{id}/assets/{filename}`) with strict owner/public authorization
- Gallery and featured article querying with stable pagination and admin featuring rules
- Anonymous expired run artifact cleanup (PostgreSQL Markdown/assets clearing and Cloudinary asset deletion)

**536 tests pass** across Python/API test modules, plus **22 Vitest unit/integration tests** and **4 Playwright E2E tests** in `apps/web/` as of Phase 7.

## Frontend (`apps/web/`)

The React/Vite/TypeScript application provides the editorial publishing experience without chat transcripts or post-finalization prompt boxes.

### Routes

- `/` — Homepage with single topic composer, 4 randomly chosen curated topic chips, Featured articles, and Latest public articles
- `/gallery` — Paginated public gallery (newest first)
- `/runs/:runId` — Run state machine & live SSE progress timeline (single clarification card, Proceed/Cancel-only confirmation, paused/failed retry, blocked alternatives)
- `/articles/:articleId` — Sanitized technical article reader (`react-markdown`, `remark-gfm`, `rehype-sanitize`) with owner-only Publish/Unpublish and anonymous Google sign-in claim flow
- `/my-generations` — Auth-guarded user run history
- `*` — Custom 404 Not Found page

### Local frontend setup and tests

```bash
cd apps/web
cp .env.example .env.local   # Configure VITE_API_BASE_URL and VITE_GOOGLE_CLIENT_ID
npm install
npm run dev                  # Starts Vite dev server at http://localhost:5173
```

Frontend verification commands:

```bash
cd apps/web
npm run typecheck
npm run lint
npm test                     # Vitest + React Testing Library
npm run build
npm run test:e2e             # Playwright Chromium E2E & responsive checks
```

## CI/CD and Cardless Production Architecture (Phase 7)

### Continuous Integration (`.github/workflows/ci.yml`)

GitHub Actions runs on pull requests and pushes to `v3-development` and `main`:

- **Backend & Core (`backend`):** Python 3.14 (`uv sync --frozen`), Ruff lint & format checks, PostgreSQL 16 service container initializing both `blog_agent` and `blog_agent_test` via Alembic + `PostgresSaver`, and the full deterministic `pytest` suite (no live paid provider calls).
- **Frontend (`frontend`):** Node 22 (`npm ci`), `tsc -b`, `oxlint`, Vitest, production Vite build, and Playwright Chromium E2E suite.
- **Containers (`docker`):** Builds `Dockerfile.api` and `Dockerfile.executor` and verifies isolated `SERVICE_ROLE=api` vs `SERVICE_ROLE=executor` route boundaries.

### Cardless `$0/month` Deployment Topology ([`render.yaml`](render.yaml))

- **Live Frontend (`https://articledesk-web.onrender.com`):** Render Static Site (`apps/web`, `VITE_API_BASE_URL=/api`), with `/api/* -> https://articledesk-api.onrender.com/*` rewrite for first-party cookies/CSRF and `/* -> /index.html` SPA rewrite.
- **API (`https://articledesk-api.onrender.com`):** Render Free Web Service (`Dockerfile.api`, `SERVICE_ROLE=api`, `TRUST_PROXY_HEADERS=true`, `Cache-Control: private, no-store` on cookie responses).
- **Executor (`https://articledesk-executor.onrender.com`):** Render Free Web Service (`Dockerfile.executor`, `SERVICE_ROLE=executor`, Inngest `/api/inngest` protected by `INNGEST_SIGNING_KEY`, bounded by `EXECUTOR_RUN_TIMEOUT_SECONDS=4800`).
- **Database & Checkpoints:** Neon Free PostgreSQL (application tables via Alembic + LangGraph `PostgresSaver` checkpoint tables).
- **Orchestration & Cron:** Inngest Hobby (`ArticleDesk-start-run`, `ArticleDesk-resume-run`, `ArticleDesk-cleanup-expired-runs`).
- **Images:** Cloudinary Free authenticated storage served through `/articles/{id}/assets/{filename}` signed redirects.
- **Excluded dependencies:** No Railway, no Redis, no RQ, no Cloudflare R2, no Render Background Worker, and no paid Cron jobs.

### Production User Flow

1. Visit `/` without signing in to browse Featured and Latest public articles or submit a topic from the single composer (or curated topic chips).
2. `POST /api/runs` persists a queued run in Neon and emits `ArticleDesk/run.start` to Inngest, navigating immediately to `/runs/:runId`.
3. If the topic is vague, `/runs/:runId` shows one focused clarification card (3 options or 1 custom input); if still vague, one Proceed/Cancel topic confirmation appears. Once finalized, all input controls disappear permanently.
4. Live progress streams via SSE (`GET /api/runs/:id/events`) with periodic sync fallback until completion redirects to `/articles/:articleId`, where Markdown renders safely and images resolve via signed Cloudinary redirects.
5. Completed articles remain private by default; visitors can sign in with Google to claim anonymous runs, publish/unpublish their own articles to `/gallery`, view `/my-generations`, and (when `is_admin=true` in PostgreSQL) toggle Featured status from the UI.

## Development principles

The project intentionally keeps the workflow small and explicit.

- Let Python own deterministic structure.
- Let the LLM handle generation and judgment.
- Parse Markdown instead of guessing document structure from strings.
- Validate after transformations.
- Separate content failures from provider, filesystem, and programming failures.
- Keep side effects behind validation boundaries.
- Preserve original provider exceptions so retry policy can classify them.
- Prefer focused tests around failure cases rather than relying only on successful generated articles.
- Avoid adding orchestration or abstractions unless the current workflow proves they are needed.
- Keep application identity and LangGraph thread identity aligned (`run_id == thread_id`) rather than introducing a separate mapping layer.
- Never run long-running generation inside FastAPI request handlers.
- Never store raw session tokens in the database; store only their SHA-256 hash.

## Evaluation

The `eval/` directory contains the current evaluation topics and supporting files.

Generated articles in `generated_blogs/` can be reviewed as concrete workflow outputs, while the test suite provides the main regression protection for Markdown and artifact correctness.

## License

This project is licensed under the MIT License. See [`LICENSE`](LICENSE).
