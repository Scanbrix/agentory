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

Apply the three migrations in `supabase/migrations/` in order (`supabase db push`, or paste
them into the SQL editor). Tables are prefixed `gather_` so they can share a project with
other apps.

Demo chat can use a server-side **Kira** key (`DEMO_KIRA_KEY`). Otherwise Agentory is
bring-your-own-key: each user adds a Kira key or any OpenAI-compatible endpoint in the app.
The browser key stays in that browser, is sent per request to the server, forwarded once to
the provider, and never stored or logged.

| Script | What it does |
|---|---|
| `npm test` | Vitest unit tests: retrieval, as-of, branches, extraction parsing, prompt assembly |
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

## Known limits

- **Search is lexical.** It matches words, not meaning: *"are we launching in the US"* misses
  *"No expansion into the US market"*. Wecord's browser-embeddings path was not copied. This
  is recorded as an expected-failure test, so it is visible rather than hidden.
- **Desktop-first.** Below roughly 1100px the memory panel and the thread panel overlap the room.
- Identity is a nickname in `localStorage`; two tabs in one browser are the same person.
  Use a private window for a second user.
- The room canvas pauses while its tab is hidden (browsers throttle animation frames).
- Pooled API keys, the original stretch goal, are not built.

## Licences

Next.js, React, `@supabase/supabase-js`, Tailwind CSS, Vitest: MIT. Vercel AI SDK: Apache-2.0.
No GPL or AGPL code. Wecord code is my own.
