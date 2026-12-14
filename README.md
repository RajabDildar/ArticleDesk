# ArticleDesk

ArticleDesk is a full-stack technical article generation and publishing application powered by LangGraph, FastAPI, React, PostgreSQL, Inngest, and Cloudinary.

Given a single technical prompt on the web or via the CLI, ArticleDesk validates scope and safety through an Intent Gateway, conducts bounded clarification when a topic is ambiguous, researches authoritative sources when required, drafts and reviews structured Markdown sections in parallel, generates supporting diagrams, and publishes sanitized articles backed by PostgreSQL and signed Cloudinary image URLs.

**Live Application:** [articledesk-web.onrender.com](https://articledesk-web.onrender.com)

---

## Core Design

ArticleDesk is structured as a deterministic publishing pipeline rather than a conversational assistant. There is no chat history, conversational memory, or post-generation editing thread:

- **Single Entry Point:** Users submit one technical request (`MAX_USER_INPUT_CHARS=1000`). Once the topic is finalized, all input controls are removed and the interface transitions to live progress tracking and then the finished article.
- **Intent Gateway with Bounded HITL:** Before generation begins, user input is validated deterministically and classified by Gemini (with Groq fallback; fails closed if both are unavailable). Vague prompts trigger at most one clarification round (3 options or 1 custom focus) and, if still broad, a single Proceed/Cancel confirmation via LangGraph `interrupt()`.
- **Checkpointed Durability:** Graph state is checkpointed at every super-step boundary (`PostgresSaver` in web/production, `SqliteSaver` in local CLI), keyed by `run_id == thread_id`. Interrupted, rate-limited, or failed runs resume from the last completed step without repeating finished work.
- **Deterministic Document Ownership:** Python controls the article `#` title, `##` section headings, and the `## Sources` section. Section writers return body Markdown only, and every article passes structural parsing (`markdown-it-py`), formatting (`mdformat`), citation verification, and image integrity validation before publication.

---

## Product Walkthrough

<table>
  <tr>
    <td width="50%">
      <img src=".github/assets/home-composer.png" alt="ArticleDesk homepage with single topic composer and curated topic chips" />
      <p align="center"><em>Homepage: single topic composer, curated suggestions, and public gallery</em></p>
    </td>
    <td width="50%">
      <img src=".github/assets/run-clarification.png" alt="Intent Gateway single-round clarification card" />
      <p align="center"><em>Intent Gateway: bounded one-round clarification for broad requests</em></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src=".github/assets/run-progress.png" alt="Live SSE generation progress timeline" />
      <p align="center"><em>Run view: live SSE stage updates after topic finalization</em></p>
    </td>
    <td width="50%">
      <img src=".github/assets/article-reader.png" alt="Sanitized technical article reader" />
      <p align="center"><em>Article reader: sanitized Markdown output with code blocks and sources</em></p>
    </td>
  </tr>
</table>

---

## System Architecture

The web application separates HTTP request handling (`SERVICE_ROLE=api`) from long-running graph execution (`SERVICE_ROLE=executor`). FastAPI request handlers never execute the LangGraph pipeline in-process; instead, they persist run state in PostgreSQL and dispatch events to Inngest.

```mermaid
flowchart LR
    Web["React SPA (apps/web)"] -->|"REST + Cookies + CSRF"| API["FastAPI API (SERVICE_ROLE=api)"]
    API -->|"SSE /runs/{id}/events"| Web
    API <-->|"App state & run_events"| PG["PostgreSQL"]
    API -->|"run.start / run.resume"| Inngest["Inngest"]
    Inngest -->|"POST /api/inngest"| Exec["FastAPI Executor (SERVICE_ROLE=executor)"]
    Exec -->|"Run / Resume"| Graph["LangGraph Engine (blog_agent)"]
    Graph <-->|"Super-step checkpoints"| PG
    Graph -->|"LLM, Search, Images"| Providers["Gemini / Groq / Tavily / Cloudflare AI"]
    Graph -->|"Upload assets"| Cloud["Cloudinary"]
    API -->|"Signed 307 redirect"| Cloud
```

---

## LangGraph Generation Pipeline

Every run moves through explicit validation and quality gates before reaching storage. Two separate validation boundaries protect output integrity: **Article Validator** verifies Markdown structure before image planning, and **Final Validator** verifies both Markdown and staged image references immediately before saving.

```mermaid
flowchart TD
    Start(["START"]) --> Intent["Intent Gateway (Gemini -> Groq)"]
    Intent -->|"blocked / invalid / cancelled"| TermEnd(["Terminal Node -> END"])
    Intent -->|"vague (max 1 round + confirm)"| HITL["LangGraph interrupt()"]
    HITL -.->|"resume(run_id, human_response)"| Intent
    Intent -->|"safe topic"| Router["Router (Gemini)"]

    Router -->|"needs_research = true"| Research["Research (Tavily + Gemini)"]
    Router -->|"needs_research = false"| Orch["Orchestrator (Plan Sections)"]
    Research --> Orch

    Orch -->|"parallel Send"| Workers["Section Workers (Groq)"]
    Workers --> Merge["Merge + Sources"]
    Merge --> ArtVal["Article Validator"]

    ArtVal -->|"invalid (max 1 repair)"| Repair["Repair (Groq)"]
    Repair --> ArtVal
    ArtVal -->|"valid"| Cite["Citation Verifier"]

    Cite -->|"revision_count == 0"| Editor["Editor Review (Gemini)"]
    Editor -->|"revise sections"| Rev["Revision (Groq) -> Mark Revision"]
    Rev --> Merge

    Editor -->|"approved"| ImgPlan["Image Planner (Gemini)"]
    Cite -->|"revised & gate passed"| ImgPlan
    Cite -->|"unresolved high-severity defect"| GateFail(["Gate Failure -> END"])

    ImgPlan --> ImgGen["Image Generator (Cloudflare AI)"]
    ImgGen --> FinalVal["Final Validator"]
    FinalVal -->|"valid"| Save["Publish (PostgreSQL + Cloudinary / Disk)"]
    FinalVal -->|"invalid"| ValFail(["Validation Failure -> END"])
    Save --> Done(["END"])
```

---

## Tech Stack & Model Roles

| Layer | Technology | Purpose |
| --- | --- | --- |
| Workflow Engine | LangGraph, LangChain, Pydantic | Stateful graph execution, `Send` fan-out, retries, and typed schemas |
| Routing, Planning, Editing | Google Gemini (`GEMINI_MODEL`) | Intent classification, routing, research extraction, planning, editorial review, image planning |
| Writing, Revision, Fallback | Groq (`GROQ_WRITER_MODEL`) | Parallel section drafting, targeted revisions, Markdown repair, Gemini/intent fallback |
| Web Research | Tavily | Source search filtered by relevance score, authority, freshness, and domain caps |
| Image Generation | Cloudflare Workers AI (`CLOUDFLARE_IMAGE_MODEL`) | Up to 3 article-specific technical illustrations per run |
| Markdown Processing | `markdown-it-py`, `mdformat`, `mdformat-gfm` | Structural AST parsing, deterministic repair, and GFM formatting |
| HTTP & Background Jobs | FastAPI, Uvicorn, Inngest | Role-isolated API/executor services, SSE streaming, durable job triggers, hourly cleanup |
| Database & Checkpoints | PostgreSQL, SQLAlchemy 2.0, Alembic | Application tables (`users`, `sessions`, `runs`, `run_events`, `rate_limit_buckets`) + `PostgresSaver` / `SqliteSaver` |
| Asset Storage | Cloudinary (web) / Local Disk (CLI) | Authenticated image storage with signed delivery redirects |
| Frontend | React 19, Vite, TypeScript, Tailwind CSS v4, shadcn/ui | Editorial SPA with `react-markdown`, `remark-gfm`, and `rehype-sanitize` |
| Testing & Tooling | `pytest`, Ruff, Vitest, Testing Library, Playwright, `oxlint` | Deterministic backend/frontend suites, E2E checks, and CI verification |

---

## Repository Structure

```text
ArticleDesk/
├── apps/
│   ├── api/                         # FastAPI backend and Inngest executor
│   │   ├── main.py                  # App factory, SERVICE_ROLE routing, Inngest serve
│   │   ├── config.py                # Pydantic BaseSettings environment configuration
│   │   ├── dependencies.py          # DB session, auth, anonymous cookie, CSRF dependencies
│   │   ├── auth/                    # Google ID token verification, SHA-256 sessions, CSRF
│   │   ├── db/                      # SQLAlchemy models, Alembic migrations, PostgresSaver init
│   │   ├── inngest/                 # Inngest client and run/cleanup functions
│   │   ├── maintenance/             # Expired anonymous run & rate-limit bucket cleanup
│   │   ├── routers/                 # /auth, /runs, /articles, /gallery, /featured
│   │   ├── schemas/                 # Request, response, and normalized error schemas
│   │   └── services/                # Run CRUD, claiming, quotas, diagnostics sink, article repo
│   └── web/                         # React + Vite + TypeScript frontend
│       ├── e2e/                     # Playwright Chromium E2E and responsive tests
│       └── src/                     # Pages, components, AuthContext, API/SSE client
├── blog_agent/                      # Core LangGraph pipeline package (public API: run, resume)
│   ├── config/                      # Provider settings, retry policy, Groq admission control
│   ├── graph/                       # StateGraph definition, routing, run() and resume()
│   ├── nodes/                       # Intent gateway, router, research, planner, workers, validators, save
│   ├── prompts/                     # System prompts per graph stage
│   ├── schemas/                     # State TypedDict, Pydantic models, interaction & context types
│   └── services/                    # Checkpointer, Markdown quality gate, citations, images, storage, diagnostics
├── eval/                            # Multimodal evaluation harness and comparison reporting
├── tests/                           # Deterministic pytest suite covering core, API, and recovery
├── .github/workflows/ci.yml         # CI pipeline (backend, frontend, Docker boundary checks)
├── docker-compose.yml               # Local postgres + api + executor stack
├── Dockerfile.api                   # Non-root API service container
├── Dockerfile.executor              # Non-root Inngest executor container
├── render.yaml                      # Render deployment blueprint (static site + 2 web services)
├── main.py                          # Local CLI entry point (generate and --resume)
└── pyproject.toml                   # Python 3.14+ dependencies and Ruff configuration
```

---

## Local Setup

### Prerequisites

- Python 3.14+ and `uv`
- Node.js 22+ and `npm` (for the frontend and Inngest Dev Server)
- Docker (for local PostgreSQL and container workflows)

### 1. Install Dependencies and Configure Environment

```bash
git clone https://github.com/RajabDildar/ArticleDesk.git
cd ArticleDesk
uv sync
cp .env.example .env
```

Edit `.env` with your credentials. Never commit `.env` or real secrets.

Required for article generation (CLI and Executor):

```env
GROQ_API_KEY=your_groq_api_key
GOOGLE_API_KEY=your_google_api_key
TAVILY_API_KEY=your_tavily_api_key
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
```

Required for the full-stack web application (`apps/api` and `apps/web`):

```env
DATABASE_URL=postgresql+psycopg://postgres:postgrespassword@localhost:5432/blog_agent
TEST_DATABASE_URL=postgresql+psycopg://postgres:postgrespassword@localhost:5432/blog_agent_test
GOOGLE_CLIENT_ID=your_google_client_id.apps.googleusercontent.com
SESSION_SECRET_KEY=a_long_random_string
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000
ENVIRONMENT=development
```

Optional image hosting for web runs (falls back to local disk when unconfigured):

```env
CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret
```

---

## Running the Project

### Option A: Local CLI (No Postgres or Frontend Required)

The CLI uses a local SQLite checkpointer (`CHECKPOINT_SQLITE_PATH`, defaulting to `runs/checkpoints.sqlite`):

```bash
uv run python main.py
```

If a run is interrupted or fails due to a provider outage or rate limit, resume from its last durable checkpoint using the printed `Run ID`:

```bash
uv run python main.py --resume <run_id>
```

CLI artifacts are written locally:

- Final Markdown: `generated_blogs/<slug>.md`
- Published images: `images/<article>/<run_id>/`
- Staged images & diagnostics: `runs/<run_id>/images/` and `runs/<run_id>/diagnostics.json`

### Option B: Full-Stack with Docker Compose

Starts PostgreSQL, the API service (`:8000`, running Alembic migrations and `PostgresSaver` initialization on startup), and the Executor service (`:8001`), paired with the Inngest Dev Server and Vite:

```bash
# 1. Start PostgreSQL, API, and Executor
docker compose up -d --build

# 2. Start the Inngest Dev Server pointing at the executor
npx inngest-cli@latest dev -u http://localhost:8001/api/inngest --no-discovery

# 3. Start the React frontend
cd apps/web
cp .env.example .env.local
npm install
npm run dev
```

### Option C: Host Python Processes + Docker PostgreSQL

```bash
# 1. Start PostgreSQL
docker compose up -d postgres

# 2. Apply application migrations and initialize LangGraph checkpoint tables
uv run alembic upgrade head
uv run python -m apps.api.db.init_checkpointer

# 3. Start API and Executor (or use SERVICE_ROLE=full on a single port)
SERVICE_ROLE=api uv run uvicorn apps.api.main:app --reload --port 8000
SERVICE_ROLE=executor uv run uvicorn apps.api.main:app --reload --port 8001

# 4. Start Inngest Dev Server and Frontend (in separate terminals)
INNGEST_DEV=1 npx inngest-cli@latest dev -u http://localhost:8001/api/inngest --no-discovery
cd apps/web && cp .env.example .env.local && npm install && npm run dev
```

Local URLs: Frontend at `http://localhost:5173`, API at `http://localhost:8000`, Executor at `http://localhost:8001`, Inngest Dev UI at `http://localhost:8288`, and health checks at `GET /healthz`.

---

## Backend API, Auth & Data Model

### Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/auth/google` | Verify Google ID token, claim anonymous runs, issue session and CSRF cookies |
| `GET` | `/auth/csrf` | Issue or echo the double-submit CSRF cookie and `X-CSRF-Token` header |
| `POST` | `/auth/logout` | Revoke active session and clear authentication cookies |
| `GET` | `/auth/me` | Return authenticated user profile |
| `POST` | `/runs` | Validate quotas/rate limits, create a queued run, and emit `ArticleDesk/run.start` |
| `GET` | `/runs` | List runs owned by the current authenticated user or anonymous session |
| `GET` | `/runs/{id}` | Fetch run details (owner) or public completed metadata |
| `PATCH` | `/runs/{id}/visibility` | Toggle `private` / `public` visibility (owner, completed runs only) |
| `PATCH` | `/runs/{id}/feature` | Admin-only toggle for featuring a `public` + `completed` article |
| `POST` | `/runs/{id}/input` | Submit clarification option, custom focus, or Proceed/Cancel confirmation |
| `POST` | `/runs/{id}/resume` | Re-enqueue a `paused` (post-backoff) or resumable `failed` run |
| `GET` | `/runs/{id}/events` | Stream live progress via Server-Sent Events (`Last-Event-ID` supported) |
| `GET` | `/articles/{id}` | Fetch completed article Markdown and metadata (owner or public) |
| `GET` | `/articles/{id}/assets/{filename}` | Authorize caller and return a signed Cloudinary `307` redirect (or local file) |
| `GET` | `/gallery` | Paginated public completed articles |
| `GET` | `/featured` | Admin-curated featured articles (up to 6) |
| `GET/POST/PUT` | `/api/inngest` | Inngest webhook and execution endpoint (`SERVICE_ROLE=executor` or `full`) |
| `GET` | `/healthz` | Service health check reporting `status`, `environment`, and `role` |

### Run Statuses & Persistence

- **Exact Run Statuses:** `queued`, `running`, `awaiting_input`, `paused`, `completed`, `failed`, `blocked`, `invalid`, `cancelled`, `expired`.
- **Application Tables (Alembic):** `users`, `sessions` (stores SHA-256 token hashes only), `runs` (metadata, Markdown, asset manifest), `run_events` (monotonic SSE event log), and `rate_limit_buckets` (HMAC-SHA256 hashed IP/session keys).
- **Checkpoint Tables:** Managed exclusively by LangGraph (`PostgresSaver` / `SqliteSaver`) and excluded from Alembic migrations.
- **Access & Ownership:** Anonymous visitors receive an opaque `blog_anon` cookie (`ANONYMOUS_RETENTION_HOURS=48` before cleanup). Signing in with Google transfers anonymous runs to the user account. Admins cannot read other users' private runs, and featuring requires `visibility=public` and `status=completed`.

### Frontend Routes (`apps/web`)

- `/` — Topic composer, 4 randomly sampled curated topic chips, Featured articles, and Latest public articles
- `/gallery` — Paginated public gallery
- `/runs/:runId` — Run state machine, single clarification/confirmation card, and SSE progress timeline
- `/articles/:articleId` — Sanitized article reader with owner Publish/Unpublish and Google sign-in claim controls
- `/my-generations` — Authenticated user run history

---

## Testing, Linting & Evaluation

### Backend & Core Pipeline

Make sure PostgreSQL is running and migrations are applied to `TEST_DATABASE_URL` when running the full API suite:

```bash
uvx ruff check .
uvx ruff format --check .
uv run pytest
```

### Frontend (`apps/web`)

```bash
cd apps/web
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

### Evaluation Harness

Run reproducible quality benchmarks across the topics in `eval/topics.json` (see [`eval/README.md`](eval/README.md) for experiment flags and comparison reports):

```bash
uv run python -m eval.run_eval --help
```

---

## Deployment & CI/CD

- **GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)):** Runs Ruff lint/format checks, Alembic + `PostgresSaver` bootstrap, `pytest`, frontend typecheck/lint/Vitest/build/Playwright E2E, and Docker image boundary assertions on pushes and PRs to `main` and `v3-development`.
- **Render Blueprint ([`render.yaml`](render.yaml)):** Designed for a zero-cost stack consisting of a Render Static Site (`apps/web`), two Render Free Docker Web Services (`SERVICE_ROLE=api` and `SERVICE_ROLE=executor` with `EXECUTOR_RUN_TIMEOUT_SECONDS=4800`), Neon Free PostgreSQL, Inngest Hobby (`ArticleDesk-start-run`, `ArticleDesk-resume-run`, hourly `ArticleDesk-cleanup-expired-runs`), and Cloudinary Free.

---

## License

Licensed under the MIT License. See [`LICENSE`](LICENSE).
