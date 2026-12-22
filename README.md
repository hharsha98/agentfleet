# AgentFleet

**A self-hostable multi-agent operations platform** — chat with a fleet of tool-using agents, hand the orchestrator a goal and watch it execute as a live task DAG, and run the whole thing with production-grade evals, cost governance, and guardrails.

![CI](https://github.com/hharsha98/agentfleet/actions/workflows/evals.yml/badge.svg)
![Tests](https://img.shields.io/badge/tests-606%20API%20%2B%20835%20web%20%2B%2042%20browser-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)
![Self-hosted](https://img.shields.io/badge/deploy-self--hosted-informational)

## What it is

AgentFleet is a self-hostable multi-agent operations platform: chat with a roster of tool-using agents, hand the orchestrator a goal and watch it decompose into a live task DAG with human-approval gates, and manage the fleet — publishing, versioning, cost budgets, red-teaming, and CI-gated evals — from one dashboard. Every call is metered, traced, and guarded by design, not bolted on after the fact.

## Screenshots

| | |
|---|---|
| ![Front page](docs/screenshots/landing.jpg) **Front page**: seventeen agents, thirteen rooms, one click to go in | ![System Architect](docs/screenshots/architect.jpg) **System Architect**: build a system from blocks, send a request through it, break a part, then ask for the plan |
| ![Missions](docs/screenshots/missions.jpg) **Missions**: one goal becomes a plan, and a team of agents works through it on a live board | ![Lab](docs/screenshots/lab.jpg) **Lab**: an agent tries, gets marked, learns and tries again; a person decides if the new version ships |
| ![Chat](docs/screenshots/chat.jpg) **Chat**: every step an agent takes is visible, charts and drawings appear inside the answer | ![Evals](docs/screenshots/evals.jpg) **Evals**: give an agent an exam; the same checks gate every push in CI |

*(captured from a running instance; follow the [demo script](docs/DEMO.md) to see the same pages)*

## How it feels to use

Every section is a **room**: a page for one kind of work with a live picture on top that shows what is really running. There is one job at a time behind two to four tabs, and the technical details are one click further. Each built-in agent has its own desk instead of an empty text box: the System Architect a table of building blocks, the Fact Checker evidence for and against, the Data Analyst a chart you can switch. Everything works on a phone, with a keyboard and with reduced motion. Recorded runs and sample data are labelled as such.

## Architecture

```mermaid
flowchart TD
    Browser["Browser<br/>(Next.js 16, App Router)"]

    subgraph API["FastAPI backend"]
        AgentRuntime["Agent runtime<br/>(streaming tool-call loop + salvage path)"]
        Orchestrator["Orchestrator<br/>(in-process async DAG executor)"]
        RAGService["RAG service<br/>(chunk + embed + retrieve)"]
        Guardrails["Guardrails<br/>(prompt-injection screen + PII mask)"]
        CostMetering["Cost metering<br/>(per-message tokens/$ + budgets)"]
        EvalRunner["Eval runner<br/>(LLM-as-judge + deterministic checks)"]
    end

    subgraph Tools["Tool registry"]
        WebSearch["web_search"]
        DocSearch["search_documents"]
        ExtMCP["external MCP servers<br/>(per-agent, user-configured)"]
    end

    ProviderAbstraction["Provider abstraction<br/>(OpenAI-compatible client)"]
    FreeProxy[("Free multi-provider proxy<br/>(dev)")]
    PaidProviders[("Groq / NVIDIA /<br/>Anthropic-compatible (demo)")]

    Postgres[("Postgres + pgvector")]
    Langfuse["Langfuse<br/>(traces, optional)"]
    SearXNG[("SearXNG<br/>meta-search")]

    FleetMCP["AgentFleet as an MCP server<br/>(mcp/server.py)"]
    MCPClients["Claude Desktop / Claude Code / IDE clients"]

    Browser -->|REST + SSE| API
    AgentRuntime --> Tools
    Orchestrator -->|drives tasks through| AgentRuntime
    WebSearch --> SearXNG
    DocSearch --> Postgres
    AgentRuntime --> Guardrails
    AgentRuntime --> CostMetering
    AgentRuntime --> ProviderAbstraction
    Orchestrator --> ProviderAbstraction
    EvalRunner --> ProviderAbstraction
    ProviderAbstraction --> FreeProxy
    ProviderAbstraction --> PaidProviders
    ProviderAbstraction -.->|traces| Langfuse
    RAGService --> Postgres
    CostMetering --> Postgres
    Orchestrator --> Postgres
    EvalRunner --> Postgres
    API -->|invoke published agents via REST| FleetMCP
    MCPClients -->|MCP protocol| FleetMCP
```

Full trade-off records (context → decision → why → what we gave up) live in [ARCHITECTURE.md](ARCHITECTURE.md).

## Features

| Pillar | What it does |
|---|---|
| Multi-agent chat | Streaming chat with a roster of specialized agents, each with its own tools, model, and system prompt |
| Tool-using agents | Hand-built agentic tool loop — streaming + tool calls + a salvage path for providers that abort mid-stream on a malformed call |
| Document intelligence | Upload text/PDFs → chunked, embedded locally (fastembed), retrieved with citations via pgvector |
| Orchestration | Hand the orchestrator a goal; an in-process async DAG executor plans it into parallel agent tasks with human-approval gates |
| Runtime agent builder | Build, publish (share URL / REST / MCP tool), version, and roll back agents without redeploying |
| Agent interop (MCP) | Consumes external MCP servers as tools **and** exposes the whole fleet as an MCP server for Claude/IDE clients |
| Ops layer | Eval Center, cost budgets, guardrails, red-team suite, versioned rollback — see below |

## The ops layer (what makes it different)

Most agent demos stop at "it can call a tool." AgentFleet treats an agent like a production service: every reply is metered for tokens/cost/latency and checked against per-agent and global budget caps; the Eval Center runs deterministic checks plus an LLM-as-judge over golden cases and a red-team suite (prompt-injection, jailbreak, secret-exfiltration attempts) — the deterministic checks run in CI on every push, while the LLM-judged eval currently runs only when a provider key is present and is **not yet blocking** (`.github/workflows/evals.yml`); every tool result is scanned for injected instructions before it reaches the model; and every agent config change can be published as a version and rolled back with one click. The story isn't "an agent that works" — it's "an agent fleet you could actually run."

**Status (2026-08-05):** The claim above is now out of date — that was the honest temporary state, and the real gate has since landed. `.github/workflows/evals.yml` runs the eval gate as two blocking jobs: **`evals-offline`** (deterministic checks plus judge-parsing against a recorded stub LLM, no secrets required, runs on every PR including forks) and **`evals-live`** (the real provider, on pushes to `main` and manual `workflow_dispatch` only — not on PRs). `evals-live` distinguishes a genuine eval regression from a dead free-tier provider: the latter emits a `::warning::` and passes, rather than failing `main` for a reason unrelated to agent quality. Neither job uses `continue-on-error`.

## Tech stack

**Backend** — Python 3.12 · FastAPI (async) · Pydantic v2 · SQLAlchemy 2 (async) · Alembic · PostgreSQL + pgvector

**LLM & agents** — OpenAI-compatible client against a pluggable provider (free multi-provider proxy for dev; Groq / NVIDIA / Anthropic-compatible via env) · in-house tiered planner/executor model routing · LangGraph StateGraph agent runtime (model↔tools, conditional edges, checkpointing) — with a hand-built streaming loop as an env-switchable fallback · fastembed (local, CPU, BAAI/bge-small) for embeddings · custom in-process async DAG executor for orchestration (plan → task graph → parallel execution → human-in-the-loop approvals) · MCP in both directions

**Observability & ops** — Langfuse tracing (optional, env-gated) · per-message token/cost/latency metering · Eval Center (LLM-as-judge + deterministic checks) with a GitHub Actions regression gate · per-agent + global cost budgets with hard caps · per-visitor rate limits (missions, workflows, evals, the Lab and the playground share one hourly and daily allowance; chat has its own) · guardrails (prompt-injection screening + PII masking) + red-team suite · versioned agent publishing with one-click rollback

**Frontend** — Next.js 16 (App Router, Turbopack) · TypeScript · Tailwind v4 (hand-rolled dark design system) · Auth.js v5 (Google OAuth)

**Infra** — Docker + one-command Docker Compose · Kubernetes manifests ([k8s/](k8s/README.md)) · GitHub Actions CI (tests against a live pgvector service) · **606 API tests, 835 web unit tests and 42 Playwright browser tests**, plus lint and typecheck gates

## Quick start (local)

**One command, full stack** (api + web + postgres + redis + searxng, all in Docker):

```bash
cp .env.example .env          # fill in your keys
docker compose -f docker/compose.full.yaml up --build
# open http://localhost:3002
```

A one-shot `migrate` service applies migrations, and `api`/`worker` wait on it via
`service_completed_successfully` — deliberately, so that with more than one replica
they never race `alembic upgrade head`. The api container then seeds the built-in
agent roster on boot (idempotent). See the header of
[`apps/api/docker-entrypoint.sh`](apps/api/docker-entrypoint.sh) for why migrations
are *not* in the entrypoint.

**Dev mode** (infra in Docker, api/web run locally with hot reload):

```bash
cp .env.example .env          # fill in your keys
docker compose -f docker/compose.yaml up -d
cd apps/api && uv sync && uv run uvicorn app.main:app --reload
cd apps/web && npm install && npm run dev
# open http://localhost:3002
```

Both paths serve the web app on **3002** (3000 is taken on this machine). If you
move that port, the Google OAuth callback URI has to move with it — register
`http://localhost:<port>/api/auth/callback/google` in the Google console, or
sign-in fails with `redirect_uri_mismatch`. `CORS_ORIGINS` in
`apps/api/app/config.py` already lists both 3002 and 3010 so the API keeps
answering either way.

K8s manifests for a local kind/k3d/minikube cluster live in [k8s/](k8s/README.md).

Deploying publicly — owned Cloudflare Worker `agentfleet-api` (API) +
OpenNext Worker `agentfleet-app` (web), or the free-tier fallback Neon +
Hugging Face Spaces — is covered in [docs/DEPLOY.md](docs/DEPLOY.md).
**Do not use `agentfleet.pages.dev` or `agentfleet.vercel.app`**; those are
not this project. Do not point studio DNS at the demo until
[docs/DEPLOY.md](docs/DEPLOY.md) §5 is green on the live URLs.

Want to see it running before you set it up? Follow the [demo script](docs/DEMO.md).

## Model routing

All LLM calls go through one OpenAI-compatible provider abstraction (ADR-005 in [ARCHITECTURE.md](ARCHITECTURE.md)). Dev work rides a free multi-provider proxy — Groq's `gpt-oss-120b` by default, with an 11-provider quota cascade — so iterating costs nothing; pointing `FREE_LLM_BASE_URL`/`FREE_LLM_KEY` at a paid endpoint switches demos to a stronger model with zero code changes. On top of that, the Orchestrator's planning call can use a separate, stronger `PLANNER_MODEL` while per-task execution stays on the cheap default — a tiered planner/executor split that keeps spend proportional to how much a call actually matters, with every call metered either way.

## Roadmap

> **Picking up work with no context?** [`docs/ROADMAP.md`](docs/ROADMAP.md) is the
> self-contained handoff: what is next and why, the exact bugs with file and line,
> the verification commands, and — importantly — **which checks a given environment
> can actually run**. The test suite needs a live Postgres, so a cloud VM without
> Docker cannot run it; that is a missing dependency, not a regression.

**Shipped:**
- [x] P1 Foundation — repo, compose stack, schema, auth, design tokens
- [x] P2 + P2b — agent runtime, streaming chat, tools (web search, tool-call cards, agentic-loop salvage)
- [x] LangGraph agent runtime (ADR-001) — StateGraph model↔tools loop with checkpointing, now the default; hand-built loop kept as an `AGENT_RUNTIME=native` fallback
- [x] P4 — document RAG + deep research (local pgvector embeddings)
- [x] P5 — DAG orchestration + Kanban + HITL approvals
- [x] P6 — agent builder + publish (share/API/MCP) + templates + external MCP
- [x] P7 — ops layer: Eval Center + CI gate, cost budgets, guardrails + red-team, versioned rollback
- [x] Local prod packaging — one-command Docker Compose + Kubernetes manifests
- [x] Landing page + design polish

**Next:**
- [ ] P8 — extra roster agents beyond the built-in set
- [x] Redis/arq durable task execution (ADR-004) — `ORCHESTRATOR_MODE=arq` enqueues to
      the worker; verified by killing the API mid-run and watching the run complete
- [ ] Cloud deploy — GCP (Cloud Run + Terraform + Workload Identity Federation), with
      the manifests in [k8s/](k8s/README.md) validated on a kind cluster in CI

**Intentionally not wired yet** (see [ARCHITECTURE.md](ARCHITECTURE.md) for the full trade-offs):
- Temporal as the longer-term durable-execution answer, noted in ADR-004 as the scale-up path
- Hybrid retrieval (sparse + dense with reranking) — retrieval is dense-only today; see ADR-002's dated status block
- OpenTelemetry GenAI tracing — see ADR-003's dated status block for what is and is not wired

## License

MIT — see [LICENSE](LICENSE).
