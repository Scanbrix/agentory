# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Small, non-technical business teams: D2C brands, real-estate agencies, marketing agencies and similar. Owners, marketers, agents and coordinators who use AI daily but do not write code, configure models or read logs. They arrive in an office their team (or an owner) set up, usually from a shared link, often mid-workday alongside Gmail, Slack, Drive and Notion.

Their job inside the product: see what their teammates and the team's AI agents are working on, talk to those agents, build their own agents, and share them with the team.

## Product Purpose

Agentory is a virtual office where a team and its AI agents work in one visible place. People walk around a spatial room, agents sit at desks with their teams, and anyone can walk up to an agent, talk to it, see what it is doing, build a new one, or share one with the team.

AI tools today are single-player: every person has a private chat and nobody sees what anyone else's agents know or do. Success is a team that treats its agents like colleagues it can see: a new person lands in the office, understands within seconds who and what is working on what, and joins in.

## Positioning

The only place where a team's people and its AI agents share one visible, spatial office and one shared memory. Agents are not tabs or chat histories; they are characters at desks that everyone in the room can see working, walk up to, and reuse.

## Operating Context

- Entry is a shared room URL; there are no accounts yet. Identity is a nickname stored in the browser.
- The first-minutes goal for a newcomer (confirmed): land in a busy office, see the team's agents working and what on, then join in.
- Rooms are live and multiplayer (Supabase Realtime presence and sync). Opening the same room in two browsers shows both people moving.
- Agents are organised in groups ("tables"/pods) with shared group memory; bots take tasks, call tools, and pause for a person's approval on anything that changes the room or leaves it.
- A demo room (Farlane Travel Cover, fictional) is seeded for instant exploration.

## Capabilities and Constraints

- Built: spatial isometric office (canvas), walk with WASD or click; agent groups with multiple agents and personas; threaded chat with branching; company memory (pinned notes); decision memory with review gate, supersession and as-of dates; bots with tools, schedules, webhooks, approvals and optional E2B sandboxes; portable bot files (Markdown); BYOK or server-side model key; traces and an Inspector that runs self-checks; activity feed; invite by link.
- Confirmed direction for non-technical teams: the technical layer (decision memory internals, Inspector checks, traces, dry runs, BYOK keys, as-of dates, sandbox ids) stays working but moves out of the main path, behind "details". Plain words up front; the receipts one click away.
- Stack: Next.js 16 (App Router, breaking changes vs. older Next), React 19, Tailwind CSS 4, Supabase. Canvas 2D drawing for the office (`src/lib/hq/*`).
- Desktop-first today; below ~1100px panels overlap the room.
- Not built: accounts/auth, real connectors (Gmail, Drive, Slack, Notion are an aspiration, not shipped), pooled keys, agent marketplace.

## Brand Commitments

- Name: Agentory.
- The user named three binding references for the feel: Gather.town (fun, quirky visuals of an office you can walk around), Claude (the interaction, animation and AI-first feel), and Grok (premium, simple, to the point). The product has a lot happening at once, so polish and restraint are required, not optional.
- Must stay simple for non-technical teams; nothing should feel like a developer tool.

## Evidence on Hand

- Demo room content: Farlane Travel Cover (`src/lib/demo.ts`), explicitly fictional and labelled so in the product.
- Integration logos in `public/logos/` (Gmail, Drive, Slack, Notion, Granola, Linear, GitHub, Figma, Calendar, Zoom, Confluence, Teams, Jira, Intercom, OpenAI, Anthropic). Connectors are not built; logos must not imply live integrations.
- No customers, testimonials, pricing, or usage metrics exist. Do not invent them.

## Product Principles

1. Show, don't configure. What an agent is doing should be visible in the office before anyone opens a panel.
2. Plain words first, receipts one click away. Every technical guarantee stays true and inspectable, never in the way.
3. Agents are colleagues. They have a desk, a name, a face and a state; talking to one should feel like walking up to a teammate.
4. A person decides. Anything an agent does that changes the room or leaves the building waits for a human, and that moment is designed, not buried.
5. Calm under load. Many people and agents act at once; the interface stays quiet enough to read.
