from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


# The one shared identity every public-demo visitor signs in as (apps/web/auth.ts,
# scripts/seed_demo_user.py). Defined once here so the rate limiter can tell it
# apart from a real user.
DEMO_ACCOUNT_EMAIL = "demo@agentfleet.local"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://agentfleet:agentfleet@localhost:5432/agentfleet"
    # Postgres schema for app tables + Alembic version + LangGraph checkpoints.
    # Default `public` matches local compose. Cloudflare/Supabase set
    # DATABASE_SCHEMA=agentfleet so we do not collide with other public tables.
    database_schema: str = "public"
    # asyncpg rejects `?sslmode=require` on the DSN. Set DATABASE_SSL=1 so
    # the engine encrypts like libpq sslmode=require (no CA/hostname verify).
    # Leave off for local compose, which has no TLS. Required for the
    # Supabase session pooler used by Worker `agentfleet-api`.
    database_ssl: bool = False
    redis_url: str = "redis://localhost:6379/0"

    # Async engine connection pool (Bug 1, Wave 1 — see app/db.py for
    # pool_pre_ping, which is hardcoded True rather than a setting because
    # there is no deployment where you'd ever want it off).
    #
    # Sizing is derived, not guessed — the arithmetic:
    #
    # Assumed cap: 25 concurrent connections. That's GCP Cloud SQL's
    # documented default max_connections for the db-f1-micro tier (Wave 4's
    # target; GCP sizes the default off the tier's ~0.6GB RAM). Neon's free
    # tier (Wave 2's target) is NOT the binding constraint: its pooled
    # (pgbouncer) endpoint supports far more than 25, so whichever number
    # this app is sized against, Cloud SQL is the tighter one. This is a
    # documented ASSUMPTION pending real numbers once each service is
    # actually provisioned (Wave 2 / Wave 4) — re-derive this arithmetic
    # then rather than trusting it forever.
    #
    # Assumed fleet shape: up to 4 API instances (Cloud Run's eventual
    # autoscale ceiling for a portfolio-scale app — k8s/api.yaml hardcodes
    # replicas: 1 today, so 4 is a forward-looking assumption, not a
    # measurement) + 1 arq worker instance (matches k8s/worker.yaml's
    # replicas: 1 today; the cron poller in worker.py's WorkerSettings also
    # assumes exactly one process, so this one shouldn't be scaled anyway).
    #
    #   API:    (db_pool_size=3 + db_max_overflow=2) x 4 instances = 20
    #   Worker: (worker's own smaller pool, set via env — see app/worker.py
    #            which defaults DB_POOL_SIZE/DB_MAX_OVERFLOW down to 1+1
    #            before importing app.db) x 1 instance              =  2
    #   ---------------------------------------------------------------
    #   Peak = 22, leaving 3 connections of headroom under the 25 cap for a
    #   manual psql/alembic/admin connection.
    #
    # If max_app_instances or the cap changes, redo this arithmetic — these
    # defaults are sized against it, not picked round numbers.
    db_pool_size: int = 3
    db_max_overflow: int = 2
    # Recycle comfortably under Neon's free-tier auto-suspend (assumed 5
    # minutes / 300s of idle compute — confirm at Wave 2; this is the
    # "proxy/DB idle timeout" this must sit under). pool_pre_ping already
    # catches a connection that went stale AFTER a suspend; pool_recycle
    # proactively refreshes connections before they'd have gone stale, so
    # the two are complementary, not redundant.
    db_pool_recycle_seconds: int = 270
    # SQLAlchemy's own library default (30s) — made an explicit, documented
    # setting here rather than an implicit default so it shows up as a real
    # knob during a review, not something to rediscover in the SQLAlchemy
    # source.
    db_pool_timeout_seconds: int = 30

    # How mission runs get dispatched: "inprocess" (default — asyncio.create_task
    # in the API process; dies if the API restarts, but needs no extra
    # service, so `uvicorn` dev flow and the test suite keep working
    # unchanged) or "arq" (durable — enqueued to the Redis-backed arq worker
    # in app/worker.py, survives an API restart; set by compose/k8s).
    orchestrator_mode: str = "inprocess"  # "arq" | "inprocess"

    # Fire due schedules from a background task inside the API process, for
    # deployments with no arq worker/Redis. Ignored when orchestrator_mode is
    # "arq" (the worker's cron job does it). Env: SCHEDULER_INPROCESS=1
    scheduler_inprocess: bool = False
    # Shared demo only (demo_login_enabled): most missions the schedule poller
    # may start per UTC day, across all schedules. Run-now is not counted.
    # Env: DEMO_SCHEDULED_RUNS_PER_DAY
    demo_scheduled_runs_per_day: int = 3

    free_llm_base_url: str = "http://localhost:3001/v1"
    free_llm_key: str = ""
    default_model: str = "openai/gpt-oss-120b"
    # Tiered routing: strong model plans (the "brain"), cheap models execute.
    # Empty -> planning falls back to default_model.
    planner_model: str = ""

    anthropic_api_key: str = ""

    # LLM client timeouts (Bug 2, Wave 1 — see app/providers.py). Asymmetric
    # on purpose: `connect` fails fast because a dead endpoint has no reason
    # to take long; `read` is generous because a large model streaming a
    # long completion can legitimately run past a minute.
    #
    # `read` MUST stay under Cloud Run's request timeout (default 300s,
    # Wave 4's eventual deploy target) — if Cloud Run kills the request
    # first, this timeout never gets the chance to fire. 120s leaves
    # ~2.5x Cloud Run's own margin over a typical long completion while
    # keeping well clear of the 300s ceiling.
    llm_connect_timeout_seconds: float = 5.0
    llm_read_timeout_seconds: float = 120.0
    llm_write_timeout_seconds: float = 10.0
    llm_pool_timeout_seconds: float = 5.0
    # SDK retry cap: kept LOW on purpose. self_heal_deadline_seconds and the
    # escalation ladder above already retry *semantically* (new prompt,
    # escalated model) on top of whatever the SDK does — piling the SDK's
    # own retries underneath that would let a transport hiccup compound
    # into a multi-minute stall exactly while the self-heal clock is
    # already ticking. 1 covers a single transport blip (dropped
    # connection, a bare 5xx) without adding meaningfully to worst-case
    # latency; anything beyond that is self-heal's job, not the SDK's.
    llm_max_retries: int = 1

    # Model failover chain (app/llm_resilience.py). Free-tier models get
    # retired or rate-limited without warning, so every LLM call can walk an
    # ordered list of known-good models instead of failing on the first 503.
    #
    # Comma-separated, best model first, e.g.
    # "cloudflare-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast,cloudflare-ai/@cf/meta/llama-3.1-8b-instruct-fast".
    # EMPTY (default) -> failover is OFF and every call behaves exactly as
    # before this setting existed (one model, errors propagate unchanged).
    llm_model_chain: str = ""
    # Model ids that mean "the router decides" (e.g. OmniRoute's
    # auto/best-chat, which tries dozens of models and often exhausts its own
    # retry budget). When the chain above is non-empty, a request for one of
    # these is served by the chain instead and the alias itself is never
    # called. Comma-separated.
    llm_router_aliases: str = "auto/best-chat"
    # Most models tried for ONE call (the requested model + chain, capped).
    llm_chain_max_attempts: int = 6
    # Short pause before moving to the next model, in seconds. Tests set 0.
    llm_chain_backoff_seconds: float = 0.4
    # Streaming calls: how long to wait for the FIRST chunk from a model
    # before giving up on it and trying the next one. Once a chunk has
    # arrived the stream is committed to that model (no mid-answer switch).
    llm_first_token_timeout_seconds: float = 40.0
    # Output cap for every chat completion whose caller did not set one.
    # Without it the router applies its own tiny default (256 tokens on the
    # free Cloudflare models) and answers are cut mid-sentence. Callers that
    # pass max_tokens / max_completion_tokens themselves keep their value.
    llm_max_output_tokens: int = 1500
    # Comma-separated model-id prefixes whose real token streams are LOSSY:
    # the free router drops stream chunks that are only a number ("2026",
    # "12"), so streamed answers lose digits. For these models a stream=True
    # request is answered with one normal (non-stream) call and replayed to
    # the caller as stream chunks, so the text arrives complete. Empty = off.
    llm_destream_prefixes: str = "cloudflare-ai/"

    # Self-Improving Lab (read with getattr by the lab worker's code): the
    # model that plays the support team, the coach that rewrites the
    # playbook, and the judge that scores replies. Empty -> the lab picks
    # its own default from the chain. cycles_per_day caps how many improve
    # cycles visitors may start per day (each one spends free-model quota).
    lab_team_model: str = ""
    lab_coach_model: str = ""
    lab_judge_model: str = ""
    lab_cycles_per_day: int = 20

    # Shared HS256 JWT signing secret (Phase 12 B): same value the web app
    # uses to mint tokens. Blank -> app.auth.current_user fails CLOSED (503),
    # never open. Env: AUTH_SECRET.
    auth_secret: str = ""

    # Which agent loop implementation runs chat turns: the LangGraph
    # StateGraph runtime (default, ADR-001) or the original hand-built
    # while-loop (services/chat.py), kept as a documented fallback.
    agent_runtime: str = "langgraph"  # "langgraph" | "native"

    # Which LangGraph checkpointer backs graph state: durable Postgres
    # (default; see services/checkpointer.py) or an in-process MemorySaver
    # for environments without a database (the checkpointer also falls back
    # automatically on connection failure — this setting forces it
    # explicitly, e.g. for tests or a DB-less dev laptop).
    checkpointer: str = "postgres"  # "postgres" | "memory"

    searxng_url: str = "http://localhost:8081"

    # search_documents drops passages whose relevance is below this. Relevance is
    # 1 - cosine distance, plus up to 0.1 for words shared with the question
    # (_SHARED_WORDS_BONUS in tools.py). Measured with bge-small-en-v1.5: the
    # best passage for an unrelated question scores 0.42-0.585.
    doc_search_min_relevance: float = 0.6

    # New-agent integrations (Phase 10 H): leave blank to disable that
    # agent's external action — the agent still loads and runs, it just
    # returns a graceful "not configured" message instead of calling out.
    slack_webhook_url: str = ""  # Competitor Monitor's send_slack tool
    hubspot_access_token: str = ""  # Meeting Notes -> CRM's push_to_crm tool

    # Optional dedicated Postgres for the SQL Analytics agent's sql_query
    # tool. Blank (default) -> sql_query reuses the main app database, where
    # scripts/seed_analytics.py seeds the demo analytics_sales /
    # analytics_customers tables. Set to point sql_query at a separate,
    # truly read-only database instead.
    analytics_database_url: str = ""

    # web_search provider routing: "tavily" | "exa" | "searxng". Missing key,
    # a raised error, or zero results for the chosen provider all fall back
    # to SearXNG (see tools.py web_search).
    web_search_provider: str = "searxng"
    tavily_api_key: str = ""
    exa_api_key: str = ""

    # Optional Langfuse tracing — leave empty to run without it.
    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_host: str = "https://cloud.langfuse.com"

    # Comma-separated list of origins allowed to call the API (CORS). Env:
    # CORS_ORIGINS. Default matches the web app's local dev port (3002). 3010 is
    # kept listed because the web app briefly ran there while another tool held
    # 3002, and listing both means moving the web port never breaks CORS.
    cors_origins: str = "http://localhost:3002,http://localhost:3010"

    # Voice agent (Phase 10 N): Vapi bundles browser mic capture, STT, TTS,
    # and telephony behind one web SDK. Blank public key -> GET
    # /api/v1/voice/config returns {"enabled": false} and the frontend shows
    # a "not configured" state instead of attempting a call.
    vapi_public_key: str = ""  # browser SDK uses this to start a call
    vapi_api_key: str = ""  # reserved for server-side Vapi management, unused for now

    # Error monitoring (Phase 11 P): blank DSN -> app.observability.init_sentry()
    # logs one line and skips sentry_sdk.init() entirely — no behavior change.
    sentry_dsn: str = ""
    sentry_environment: str = "dev"

    # Rate limiting (Phase 12 C, app/ratelimit.py): slowapi + `limits`, keyed
    # per-user (JWT email) else per-IP. Applied only to chat send, document
    # upload, and the public invoke endpoint — see ARCHITECTURE.md. Strings
    # use the `limits` ratelimit-string format ("N/second|minute|hour|day").
    rate_limit_chat: str = "30/minute"
    rate_limit_upload: str = "10/minute"
    rate_limit_public: str = "60/minute"
    # Actions that start LLM work (launch a mission, run a workflow, run a
    # schedule now, webhook test/trigger, playground, evals, lab cycle). Two
    # windows at once, `limits` ";"-separated. In the public demo the key is
    # per visitor IP (see app/ratelimit.py). Env: RATE_LIMIT_EXPENSIVE
    # 30 an hour leaves room for a full live walkthrough of every feature
    # (a mission plus its approvals, workflows, evals, lab) from one address.
    rate_limit_expensive: str = "30/hour;100/day"
    # Set to true (env RATE_LIMIT_DISABLED=1) to turn all rate limiting off —
    # used by the test suite (tests/conftest.py) and available for local dev.
    rate_limit_disabled: bool = False
    # Hugging Face Spaces (and any reverse proxy that overwrites
    # X-Forwarded-For) should set TRUST_PROXY_HEADERS=1 so unauthenticated
    # rate limits key on the visitor, not the proxy. Leave off for a
    # directly-exposed API — the header is trivially spoofable.
    trust_proxy_headers: bool = False

    # Public-demo door (paired with apps/web/auth.ts). The API only uses this
    # for /health reporting and the Space boot seed gate; it is not itself
    # an auth bypass. Env: DEMO_LOGIN_ENABLED=1
    demo_login_enabled: bool = False
    # Shared demo only: schedules and webhooks are visible to every visitor,
    # so creating a new one is refused (409) once this many exist.
    demo_max_schedules: int = 25
    demo_max_webhooks: int = 25

    # Deploy safety (Phase 12 F2): load the fastembed model in a background
    # thread at API startup so the first document upload doesn't eat the
    # multi-second cold start. Set EMBEDDINGS_PREWARM=0 to skip (CI/tests —
    # the model is a ~130MB download; tests/conftest.py sets this).
    embeddings_prewarm: str = "1"

    # Self-healing task execution (services/orchestrator.py::_execute_task):
    # a failed attempt is retried as a follow-up turn in the SAME
    # conversation asking the agent to diagnose and try a different
    # approach, instead of giving up. This is a WALL-CLOCK bound on how long
    # that repair loop may keep retrying a single task — deliberately NOT an
    # attempt count (there is no fixed retry cap). The loop also stops early
    # on stall detection (two consecutive attempts hit the same normalized
    # error) or budget exhaustion (services/budget.py::check_budget).
    self_heal_deadline_seconds: int = 300
    # Failure classification (services/orchestrator.py::classify_failure): a
    # "transient" failure (provider 5xx/429/timeout/connection reset) means
    # the approach was fine and infrastructure blipped, so the retry reuses
    # the SAME prompt rather than spending an LLM reasoning turn — but it
    # still needs a brief pause before hammering the provider again. Tests
    # monkeypatch this to 0 so the transient path doesn't slow the suite.
    self_heal_transient_backoff_seconds: float = 1.0

    # Self-heal escalation ladder (services/orchestrator.py::_execute_task,
    # Layer 2): a comma-separated, ORDERED list of progressively stronger
    # model ids, e.g. "openai/gpt-oss-120b,anthropic/claude-sonnet-4". Retrying
    # an "approach"-classified repair on the SAME model that just failed is
    # the weakest available move — a person would bring in something
    # stronger. Only "approach" failures advance one rung on the NEXT
    # attempt (a "transient" provider blip is never the model's fault, so it
    # never consumes a rung); once the ladder is exhausted, repairs keep
    # using the strongest (last) rung rather than stopping — escalation
    # picks WHICH model the next attempt uses, it never introduces a fixed
    # attempt cap (see self_heal_deadline_seconds for the actual stop
    # condition). Tiered routing, same style as planner_model above: strong
    # model repairs, cheap model executes the happy path.
    #
    # Empty (default) -> falls back to a single-rung ladder made of
    # planner_model, if that's set (the "brain" model becomes the
    # escalation target for free); if planner_model is ALSO empty, there is
    # no escalation at all — every attempt uses the agent's own model,
    # identical to the behaviour before this setting existed.
    self_heal_escalation_models: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
