# Demo script

A walkthrough of 4 to 6 minutes for a recording or a live call. Each scene names the exact click and what to say. Keep it short and let the pages do the talking: every room opens with a live picture that explains itself.

## Before you record

- [ ] Provider ready: either the free proxy is running and `FREE_LLM_KEY` is set in `.env`, **or** you've switched `FREE_LLM_BASE_URL`/`FREE_LLM_KEY` (or `ANTHROPIC_API_KEY`, see ADR-005) to a paid provider for a smoother take. Free models can be busy in the middle of a recording; the app then switches model and says so.
- [ ] `cp .env.example .env` and fill in keys, if you haven't already. For a **hosted** recording set `DEMO_LOGIN_ENABLED=1` on **both** API and web (see [DEPLOY.md](DEPLOY.md)).
- [ ] `docker compose -f docker/compose.full.yaml up --build` and wait until all containers are healthy. The `migrate` service applies the schema; the api container seeds the built-in agents. For a demo-login walkthrough also run `uv run python -m scripts.seed_demo_user` and `uv run python -m scripts.seed_demo --seed` in `apps/api` (or set `DEMO_LOGIN_ENABLED=1` / `SEED_DEMO_DATA=1` / `RUN_MIGRATIONS_ON_BOOT=1` on a single-instance host).
- [ ] Open `http://localhost:3002` once before you record: the first load can be slow while fastembed downloads its model (about 130 MB, one time).
- [ ] Hosted check (after a redeploy): `AUTH_SECRET=… uv run python -m scripts.demo_smoke --base-url <api-url> --require-seeded` must exit 0 **before** you record.

No AI available, or no time to wait? Three rooms carry real recordings, labelled with their date and true length: **Missions** ("Watch one first"), the **Lab** ("Play the recorded cycle") and the research agents ("Watch a real run").

## Scene 1: the front page (20 s)

1. Open `http://localhost:3002`. Point at the agents around the centre, then scroll to the rooms and point at one: the page takes on that room's light.
2. **Say:** "AgentFleet is a place where AI agents do real jobs: seventeen agents, thirteen rooms, one click to go in. You can host it yourself."

## Scene 2: Home (15 s)

1. Click **Launch the fleet**. On the open demo one click lets you in, without an account.
2. Point at a tile of the map: it shows which rooms work together.
3. **Say:** "Every tile is a room. You type what you want at the top, and it brings you to the agent that can do it."

## Scene 3: one agent at work (60 s)

1. **Agents** → **System Architect**. The **Blueprint table** is open: tap blocks and the links draw themselves. **Quick start** next to it holds requests that run with one click.
2. On the table switch a few blocks on or off and click **Send a request through**. Then click a block in the picture and **What if it breaks?**: the table says who notices.
3. Click **Ask the architect** and watch its steps. In the finished drawing click **Play the flow** and then any part of it.
4. **Say:** "Every agent has its own desk instead of an empty text box. What you see while it works are its real steps, streamed from the server."

Good alternatives: **Fact Checker** (a verdict with the evidence for and against), **Data Analyst** (a chart you can switch between bars, lines and a table), **Code Reviewer** (findings pinned to the lines). Or use **Chat** and ask any agent for a chart or a drawing: it appears inside the answer.

## Scene 4: a team of agents (75 s)

1. **Missions** → pick a card under **Start with one click**, or write your own goal → **Launch the mission**.
2. The board fills: **Up next**, **Working now**, **Done**. Open a card to read what that agent did, or switch from **Board** to **Map** or **Story**.
3. When a step is waiting for your OK, read it and click **Approve and continue**. **Report** shows the finished result.
4. **Say:** "One goal in, a plan out. Steps that don't depend on each other run side by side, a failed step gets a repair plan, and the important step waits for a person."

## Scene 5: your own agent (45 s)

1. **Agents** → **Build your own**. Say the job in one sentence and pick a tone; the agent takes shape on the right.
2. **Try it now**: talk to the draft in the same window before you save it.
3. **Say:** "No prompt engineering needed. You can read and edit the instructions it wrote, and every saved version can be brought back."

## Scene 6: your own files (30 s)

1. **Documents** → **Add something** (a file, a web page or pasted text). Then ask a question.
2. The map lights up the passages that answer it. **Write me an answer from these** turns them into an answer with the sources marked.
3. **Say:** "Files are cut into passages and compared on the server's own processor. Nothing leaves the machine for that."

## Scene 7: can you trust it? (60 s)

1. **Evals** → **Start the exam**. Each question turns green or red as its answer is marked. **Attack test** tries to trick the same agent.
2. **Guardrails** → **Try an attack**: the guard shows which words gave it away.
3. **Lab** → **Play the recorded cycle**: an agent tries, gets marked, learns and tries again. A person decides if the new version ships.
4. **Say:** "Agents get tested like software. Deterministic checks and an AI judge mark every answer, and the same exam runs in CI."

## Scene 8: what it costs (15 s)

1. **Usage** → **Limits**. A hosted demo (`DEMO_LOGIN_ENABLED=1`) shows the limits read-only; on your own copy you can change them and give single agents their own.
2. **Say:** "Every answer is counted. When a limit is reached, the next call stops with a clear message instead of a surprise on the bill."

## Wrap (10 s)

Press **Cmd K** (or **Ctrl K**) and type what you want: every room, agent and task is one search away.

If you need to trim: keep scenes 1, 3, 4 and 7.
