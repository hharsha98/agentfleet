# Agent Fleet architecture, in short

This is a short summary of the project's README and ARCHITECTURE notes, written so you can ask questions about it.

## What it is

Agent Fleet is a self-hostable multi-agent platform. You can chat with a roster of tool-using agents, hand the orchestrator a goal and watch it run as a live task graph with human approval gates, and manage the fleet with evals, cost budgets and guardrails.

## Agent runtime

The default agent runtime is built on LangGraph. A model node and a tools node are linked by a conditional edge: tool calls loop back to the model, and a plain answer ends the turn. The original hand-built streaming loop is kept as a fallback that can be switched on with an environment setting.

## Database

One Postgres database, with the pgvector extension, holds everything: app state, agent checkpoints, vector embeddings and the audit log. The reason is simplicity: one database means one backup and one migration tool. The trade-off is that a dedicated vector database would win at very large scale.

## Documents and search

Uploaded documents are cut into chunks of 1000 characters with an overlap of 150 characters. Each chunk is turned into a vector on the server's CPU using fastembed with the BAAI/bge-small-en-v1.5 model (384 dimensions). Nothing is sent to a model provider for this step.

Retrieval is dense only: the closest chunks by cosine distance are returned, with no keyword search and no reranking yet. Agents reach this through the search_documents tool.

## Guardrails

Every tool result is scanned for text that tries to give the model new instructions (prompt injection) before the model sees it. A separate step masks personal data such as emails, card numbers, IBANs, SSNs and phone numbers. Both are deterministic pattern checks and use no language model.

## Evals

The Eval Center runs golden cases against an agent. Each case can require words in the reply, forbid words, and add an LLM judge with a rubric. A CI workflow runs the checks on every pull request.

## Model providers

All model calls go through an OpenAI-compatible provider layer, so the provider can change through configuration. Free providers are used for development and can answer with rate-limit errors when busy.

## Tracing

Langfuse tracing is optional and only turns on when both Langfuse keys are set.

## Frontend

The web app is Next.js 16 with TypeScript and Tailwind v4. It talks to a FastAPI backend over REST and server-sent events.
