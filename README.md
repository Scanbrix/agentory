# Agentory

A **multiplayer ChatGPT for a company**: people and agent groups in one room, sharing the
same memory, able to walk into each other's work and spin up more agents.

ChatGPT and Claude are single-player. Their "memory" is a pile of pasted notes, every agent
gets a different slice of it, and nobody can see what actually reached the model. Agentory
puts teammates and named agent groups in one spatial room and gives them one company memory
layer — decisions, pinned notes, group context — so everyone is working from the same record.
You can join a teammate's thread, fork it, or stand at reception and create another agent
group. Agents only ever see decisions a person has confirmed, and every answer can be traced
back to the exact records it was given.

The decision-memory layer is copied from **Wecord**, my decision-memory product, and adapted
to live inside Agentory rooms. See [What came from Wecord](#what-came-from-wecord).

---

## Try it in two minutes, no API key needed

1. `npm install && npm run dev`, then open **http://localhost:3000** and click
   **Open the demo room**. It seeds a fictional travel insurer, *Farlane Travel Cover*.
2. Click **Inspector → Run all checks**. Ten checks pass without a key; the two that need a
   model or a completed agent turn are skipped and say why.
3. Walk to the **Claims** pod (or click it). Type *"What is our auto-approval limit for
   claims?"* and press **Dry run**. The Context tab shows:
   - **DEC-0006** (the €250 limit) sent to the agent,
   - **DEC-0001** (the old €500 rule) held back as *superseded by DEC-0006*,
   - the full system prompt, section by section, with token sizes.
4. In **Memory → Decisions**, set **As of** to `2024-12-01`. The €500 rule is back in force,
   because that is what governed on that date.
5. Add a key (Kira or any OpenAI-compatible URL) and send the same question. The
   reply cites DEC-0006, and **Trace** on the message shows time to first token, duration,
   prompt size and the retrieval breakdown.

> Farlane Travel Cover is fictional. Every person, number, date and decision in the demo is
> invented. Its purpose is to exercise the memory layer: three supersession chains, a
> decision whose reasoning was never recorded, candidates waiting for review, and an
> AI-proposed link nobody has confirmed.

## What it guarantees, and how to check each claim

| Claim | See it in the app | Automated evidence |
|---|---|---|
| A replaced decision never reaches an agent; its successor does | Dry run the auto-approval question | `retrieval.test.ts`, inspector *Replaced decisions stay out* |
| "As of" a past date, the rule that governed *then* is used | Memory → As of `2024-12-01` | `retrieval.test.ts` *as-of view* |
| Extracted decisions are invisible to agents until a person confirms them | Review tab; query a candidate by its exact title | `retrieval.test.ts`, inspector *Review gate holds on live data* |
| A missing "why" is flagged, never invented | Open DEC-0008; the prompt says `Reasoning: NOT RECORDED` | `prompt.test.ts`, inspector *Missing reasoning is flagged* |
| Unconfirmed AI-proposed links do not change what counts as current | Graph: dashed amber edge | `retrieval.test.ts` |
| Branches inherit their parent's messages only up to the fork point | Branch any message | `threads.test.ts`, inspector *Branches inherit* |
| The public context API returns exactly what the in-room agent is given | — | inspector *Server and browser retrieve the same records* |
| A reply is saved even if the tab closes mid-answer | Close the tab while an agent streams | inspector *Agent replies are saved by the server* |
| A bot cannot change the room without a person | Give a bot `pin_note` and ask it to pin something | `botTools.test.ts` *what counts as guarded* |
| A bot's fetch tool cannot be aimed at the server's own network | — | `botTools.test.ts` *the fetch tool's address guard* |
| A visitor's spent key never falls back onto the deployment's credit | — | `llmRouting.test.ts` *which providers a request may use* |
| A bot's sandbox survives an approval pause, and dies with the run | Approve a `shell` call and watch `sandbox_id` on the run | — |
| Realtime sync and presence work | Open the room in two browsers | inspector *Broadcast round trip*, *Live database sync* |

The inspector labels every check **logic** (pure code on the bundled fixture, the same
records the demo is seeded with), **live** (real round trips against Supabase and this
deployment's API) or **model** (needs your key). *Copy report* produces a plain-text result.

## How it works

```
 question ──► hybrid search ──► retrieval rules ──► prompt ──► your model ──► reply
               (TF-IDF +         review gate          pinned notes            saved by the
                fuzzy keywords)  supersession swap    decision memory         server, with
                                 as-of date           group notes             a trace row
                                 relevance cutoff     branch history
```

**Retrieval rules** (`src/lib/decisions/retrieval.ts`)

1. Only human-confirmed decisions are retrievable. Candidates are reported as *awaiting review*.
2. A match that was replaced is swapped for the decision governing its chain at the as-of date.
3. A match must clear a relevance cutoff — an absolute floor and a fraction of the best
   match — before it costs prompt tokens. Everything below is reported, not dropped silently.

Every included and held-back record is recorded with its score and the reason, which is what
the Context tab and the trace viewer render.

**Traces** (`gather_traces`) — one row per agent turn, dry run or health-check probe: the
question, retrieval breakdown, prompt sections with sizes, model, endpoint host, time to first
token, duration and outcome. The server opens the trace as *running* before calling the
model and closes it in `after()`, so teammates see a turn in progress and a failed turn keeps
its error.

**Replies survive closed tabs.** `/api/chat` streams to the browser, but the server saves the
reply itself from an independent branch of the model stream. Verified by cutting the client
connection before the first byte: the full reply and an `ok` trace were still written.

**Rooms seed atomically.** Room creation and the demo reset are single Postgres transactions
(`0003_atomic_room_seeding.sql`), and clients subscribe to changes *before* loading a
snapshot, buffering and replaying events. A write made while someone is loading the room is
never lost.

## Bots: agents that take a task, not a turn

An agent group answers when it is spoken to. A **bot** is given a job. It plans, calls
tools, and stops dead on anything that would change the room or leave the building until a
person says yes. Create one at **Bots** in the top bar.

```
 task ──► plan ──► tool ──► tool ──► [guarded call] ──► ⏸ a person decides ──► tool runs ──► answer
            └──────── every step is a row, written as it happens ────────┘
```

**A bot stands in the room.** Creating one puts a character on the floor in front of
reception — a squarer silhouette than a person, with an antenna that blinks while it works —
and everyone in the room watches it arrive, live, with its name over its head. Walk up and
press **E**, or click it, to open its panel. Its lamp says what it is doing: green idle,
amber running, amber breathing when it is stopped waiting for someone to approve a call.

**A bot is also a chat you can point at work.** Each bot keeps one thread, and every run
appends to it — the task as a message, the answer as a reply. So a bot's output lands in the
room's transcript, the activity feed and the branch tree like anyone else's, and can be
branched, quoted and cited. Bind a bot to a group and it inherits that group's memory and
files its work there.

**Tools.** The catalog is one list (`src/lib/bots/catalog.ts`), read by both the runner and
the picker, so what a bot may do is never described in two places that can drift.

| Tool | What it does | Guarded |
|---|---|---|
| `search_memory` | Hybrid search over decision memory — the same retrieval rules as chat: confirmed only, replaced records swapped for the one in force | |
| `read_notes` | The room's pinned notes | |
| `read_room` | Recent threads at other tables. Private groups are never returned: a bot has no owner identity | |
| `clock` | Date and time, so a scheduled bot knows when it woke up | |
| `propose_decision` | Files a decision **candidate**. Invisible to every agent, including the bot that filed it, until a person confirms it | |
| `pin_note` | Adds a note injected into every agent prompt in the room | ● |
| `post_message` | Speaks in a group's thread, where teammates read it | ● |
| `shell` | Runs a command on the bot's own Linux box | ● |
| `read_file` / `write_file` / `list_files` | The filesystem on that box | ● |
| `http_fetch` | Reads a public https page. Off unless the deployment sets `NEXT_PUBLIC_BOT_HTTP_ENABLED=1` | ● |

A guarded tool does not run when the model calls it. The call is written down, the run stops,
and the panel shows the exact arguments with **Approve** / **Deny**. Approval is what executes
the tool — server-side, outside the model loop — so what ran is exactly what a person read.
A denial is handed back as a fact the bot has to work around. Set a bot to *run unattended*
and guarded calls go through, still recorded step by step.

**Runs are resumable, because there is no process to hold them.** When a run pauses, the whole
model transcript is written to its row and the request ends; the approval, minutes or hours
later, picks it up from there. The state a resume needs is the same state a teammate reads.

**Three triggers.**

- **You** — type a task and press Run. Uses your BYOK key.
- **A routine** — `every 30m`, `every 2h`, `daily 09:00`. Fired by a scheduler calling
  `/api/bots/cron` (`vercel.json` points a cron at it). The sweep refuses to run without
  `CRON_SECRET`, moves each bot's clock on *before* firing so a slow run is never fired twice,
  and closes out runs whose request died mid-flight.
- **A webhook** — `POST /api/bots/<id>/webhook` with the bot's bearer token. Returns 202
  immediately; the run happens in `after()` and is watched in the room like any other.

Routines and webhooks have no browser behind them, so they need a server-side key
(`DEMO_KIRA_KEY`). Without one the run is still opened and still says, on the record, that it
could not reach a model.

```bash
curl -X POST http://localhost:3000/api/bots/<id>/webhook \
  -H 'Authorization: Bearer <token>' \
  -H 'Content-Type: application/json' \
  -d '{"task":"What did Pricing settle this week?"}'
```

**Bots are portable.** One Markdown file with frontmatter — copy one out of the editor, paste
one in. An import that names a tool this build does not have drops it and says so rather than
failing or inventing it.

```markdown
---
name: Night Watch
avatar: 🦉
tools: [search_memory, read_room, propose_decision]
autonomy: ask
schedule: daily 09:00
schedule_task: Summarise what changed in the room yesterday.
---
File a candidate for anything a person actually settled. Never invent a reason.
```

**Nothing new is trusted.** A bot reads the same confirmed-only memory as every other agent,
writes decisions only as candidates, and cannot see a private group. `http_fetch` refuses
anything that is not https and anything resolving to a loopback, private or link-local
address — including `169.254.169.254` — and can be narrowed to named hosts with
`BOT_HTTP_ALLOWLIST`.

### Each bot gets a computer

With `E2B_API_KEY` set, a run can open its own [E2B](https://e2b.dev) sandbox — a real Debian
box with a shell, a filesystem, python3 and node — and the bot gets `shell`, `read_file`,
`write_file` and `list_files`. The box is isolated from this app and its database, costs
nothing until a tool actually needs it, and is killed when the run ends.

It is created on **first use, after approval**, not at the start of a run: a machine nobody
agreed to spin up never gets spun up. And because a run paused for approval is resumed by a
*later request*, the sandbox id is written to the run row and reconnected to — otherwise the
approved command would land in a fresh machine that had never seen the work leading up to it.

```
write_file /home/user/fib.py  ⏸ approve  →  box created  →  file written
python3 /home/user/fib.py     ⏸ approve  →  same box     →  stdout "144"  →  answer
```

**Still not built:** no GUI, no browser session, and no persistence between runs — each run
starts on a clean box. A run is also bounded by one request, so `max_steps` tops out at 16.

### When a provider runs dry

Kira's free tier stops serving. Set `CODECRAFT_KEY` and a request Kira refuses is retried on
a second OpenAI-compatible router instead of failing:

```
turn ──► Kira ──✗ "reserved for Pro members" ──► CodeCraft · deepseek-v4-flash-0731 ──► reply
```

Only an *exhaustion*-shaped failure moves on — no credit, rate limited, 5xx. A rejected key or
a bad model id is raised, because routing around a configuration mistake hides it.

For chat the decision has to be made before a single byte reaches the browser, so each
provider is asked for its first chunk and only one that produces a token owns the response.
The trace records whoever actually served the turn, and a bot run gets a step saying it
switched — the swap is in the record, not just a server log.

The fallback only ever rescues **this deployment's own key**. A visitor whose own key runs out
is not silently switched onto the owner's credit, and a caller who named their own endpoint is
never rerouted to a service they did not choose.

## Context API for agents outside the room

Wecord's principle is kept: agents **pull** context when they need it; nothing is pushed.

```bash
curl "http://localhost:3000/api/context/search?room=farlane&q=auto-approval+limit"
curl "http://localhost:3000/api/context/search?room=farlane&q=auto-approval+limit&as_of=2024-12-01"
```

`results` follows Wecord's `/api/context/search` contract (id, title, reasoning,
relevance, `superseded`, `superseded_by`, relationships…). Agentory adds `filtered`, so a
caller sees what was held back and why, plus `reason` and `instead_of` on each result.

## What came from Wecord

Copied from Wecord's `app/src/lib/wecord/` and adapted, with the original repo untouched:

| From Wecord | Adapted in Agentory |
|---|---|
| Decision model: status, reasoning, options, evidence, confidence, inferred fields, versions | Scoped to a room; uuid `id` plus a human `ref` (DEC-0006) |
| Hybrid search (TF-IDF + fuzzy keyword) | **Fixed a scoring bug**: stopwords like "a" and "the" were matched as substrings, inflating every record's keyword score. Regression test included. |
| Temporal supersession chains and `as_of` | Handles decisions with no stated date |
| Extraction rules and sanitiser | Returns several decisions per paste; asks for JSON in the prompt instead of `json_schema`, which many OpenAI-compatible endpoints reject |
| Review gate, AI-proposed edges | Proposed links resolve by DEC id or by title |
| `/api/context/search` contract | Adds `filtered`, `reason`, `instead_of`, and a prompt relevance cutoff |

Not carried over: document parsing sidecars (Docling, Whisper), Slack/Drive/Gmail sources,
the Graphiti bridge, on-device models and browser embeddings.

## Setup

```bash
npm install
cp .env.example .env.local   # two Supabase values
npm run dev
```

Apply the five migrations in `supabase/migrations/` in order (`supabase db push`, or paste
them into the SQL editor). Tables are prefixed `gather_` so they can share a project with
other apps. `0004_bots.sql` adds bots and `0005_bot_sandbox.sql` their computers; a room whose database
predates them still opens, and the Bots panel says which migration is missing.

Demo chat can use a server-side **Kira** key (`DEMO_KIRA_KEY`). Otherwise Agentory is
bring-your-own-key: each user adds a Kira key or any OpenAI-compatible endpoint in the app.
The browser key stays in that browser, is sent per request to the server, forwarded once to
the provider, and never stored or logged.

| Script | What it does |
|---|---|
| `npm test` | Vitest unit tests: retrieval, as-of, branches, extraction parsing, prompt assembly, bot routines, portable bots, tool guards, provider failover |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (React Compiler rules on) |
| `npm run build` | Production build |

CI (`.github/workflows/ci.yml`) runs all four on every push and pull request.

## Security posture

This is a demo, not a secured product, and it says so:

- **No authentication.** RLS is enabled on every `gather_*` table, but the policies are open
  to the anonymous role; a room's URL is its only credential. Anyone with the link can read
  and write that room. The first real change would be Supabase Auth with policies scoped to
  room membership.
- **Private groups are hidden in the interface, not by the database.** The UI says this too.
- The demo reset function refuses to run on any room other than the demo.
- BYOK keys are never written to the database, a log line or a trace.
- **A bot's webhook token is shown in the interface**, because there are no accounts to hang
  it off. Anyone with the room's URL can read it, rotate it, and spend model credit as that
  bot. `/api/bots/cron` is the one route that refuses to work without a secret, because a
  scheduler is the only caller that can fire runs on its own.

## Known limits

- **Search is lexical.** It matches words, not meaning: *"are we launching in the US"* misses
  *"No expansion into the US market"*. Wecord's browser-embeddings path was not copied. This
  is recorded as an expected-failure test, so it is visible rather than hidden.
- **Desktop-first.** Below roughly 1100px the memory panel and the thread panel overlap the room.
- Identity is a nickname in `localStorage`; two tabs in one browser are the same person.
  Use a private window for a second user.
- The room canvas pauses while its tab is hidden (browsers throttle animation frames).
- Pooled API keys, the original stretch goal, are not built.
- **A bot's computer has no GUI and no memory between runs.** Each run gets a clean sandbox;
  nothing carries over. A run is also bounded by one request, so a long one can outlive its
  serverless invocation, in which case the sweep closes it out as an error rather than
  leaving it hanging — and its sandbox expires on its own timeout.
- The floor holds six bot characters. A seventh bot still works, and reception says how many
  are off the floor, but it has no character in the room.

## Licences

Next.js, React, `@supabase/supabase-js`, Tailwind CSS, Vitest: MIT. Vercel AI SDK: Apache-2.0.
No GPL or AGPL code. Wecord code is my own.
