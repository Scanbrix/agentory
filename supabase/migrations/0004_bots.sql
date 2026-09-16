-- Bots: a named agent you can create, give tools to, and actually run.
--
-- An agent group (0001) is a persona attached to a chat thread — it answers
-- when spoken to. A bot owns a task: it plans, calls tools, pauses for human
-- approval on anything that changes the room or leaves the building, and can
-- be started by a person, a schedule or a webhook.
--
-- Apply after 0003.

create table if not exists public.gather_bots (
  id             uuid primary key default gen_random_uuid(),
  room_id        uuid not null references public.gather_rooms(id) on delete cascade,
  name           text not null,
  avatar         text not null default '🤖',
  accent         text not null default 'teal',
  blurb          text not null default '',
  instructions   text not null default '',
  -- null means "whatever model the runner resolved" — the same BYOK fallback
  -- the chat panel uses.
  model          text,
  tools          jsonb not null default '[]'::jsonb,
  -- 'ask': guarded tools stop the run and wait for a person.
  -- 'auto': they run unattended, still recorded step by step.
  autonomy       text not null default 'ask' check (autonomy in ('ask','auto')),
  max_steps      integer not null default 8 check (max_steps between 1 and 16),
  -- Optional binding: the bot inherits the group's memory and posts into it.
  group_id       uuid references public.gather_groups(id) on delete set null,
  -- The bot's own channel. Every run appends to it, so bot work shows up in
  -- the room's messages, activity feed and branch tree like anyone else's.
  thread_id      uuid references public.gather_threads(id) on delete set null,
  schedule       text,
  schedule_task  text,
  next_run_at    timestamptz,
  last_run_at    timestamptz,
  -- Bearer token for this bot's webhook trigger. Rotatable from the UI.
  webhook_token  text not null,
  enabled        boolean not null default true,
  created_by     text not null default 'anon',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- One row per run. `messages` is the model transcript, kept so a run paused
-- for approval can be resumed in a later request — there is no long-lived
-- process to hold it.
create table if not exists public.gather_bot_runs (
  id            uuid primary key default gen_random_uuid(),
  room_id       uuid not null references public.gather_rooms(id) on delete cascade,
  bot_id        uuid not null references public.gather_bots(id) on delete cascade,
  thread_id     uuid references public.gather_threads(id) on delete set null,
  trigger       text not null default 'manual' check (trigger in ('manual','schedule','webhook')),
  task          text not null,
  status        text not null default 'running'
                check (status in ('running','awaiting_approval','ok','error','denied','cancelled')),
  actor         text not null default 'anon',
  model         text,
  provider_host text,
  messages      jsonb not null default '[]'::jsonb,
  output        text,
  error         text,
  step_count    integer not null default 0,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz
);

-- Every plan, tool call, result and approval, in order. Written as they
-- happen so anyone in the room watches the run live over Realtime.
create table if not exists public.gather_bot_steps (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.gather_rooms(id) on delete cascade,
  run_id     uuid not null references public.gather_bot_runs(id) on delete cascade,
  idx        integer not null,
  kind       text not null check (kind in ('plan','tool_call','tool_result','approval_request','approval_decision','answer','error')),
  tool       text,
  input      jsonb,
  output     jsonb,
  body       text,
  -- Only meaningful on 'approval_request'.
  status     text not null default 'none' check (status in ('none','pending','approved','denied')),
  decided_by text,
  duration_ms integer,
  created_at timestamptz not null default now()
);

create index if not exists gather_bots_room_idx      on public.gather_bots(room_id, created_at);
create index if not exists gather_bots_due_idx       on public.gather_bots(next_run_at) where enabled and schedule is not null;
create index if not exists gather_bot_runs_room_idx  on public.gather_bot_runs(room_id, started_at desc);
create index if not exists gather_bot_runs_bot_idx   on public.gather_bot_runs(bot_id, started_at desc);
create index if not exists gather_bot_steps_run_idx  on public.gather_bot_steps(run_id, idx);

-- A bot run is an agent turn like any other, so it gets a trace row and shows
-- up in the inspector next to chat turns and dry runs.
alter table public.gather_traces drop constraint if exists gather_traces_kind_check;
alter table public.gather_traces add constraint gather_traces_kind_check
  check (kind in ('turn','dry_run','probe','bot_run'));

-- Same posture as 0001 and 0002: RLS on, policies deliberately open, the room
-- slug is the only credential. See the README's security section — a bot with
-- guarded tools enabled is exactly as reachable as the room's URL.
alter table public.gather_bots      enable row level security;
alter table public.gather_bot_runs  enable row level security;
alter table public.gather_bot_steps enable row level security;

do $$
declare t text;
begin
  foreach t in array array['gather_bots','gather_bot_runs','gather_bot_steps']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_demo_open', t);
    execute format(
      'create policy %I on public.%I for all to anon, authenticated using (true) with check (true)',
      t || '_demo_open', t);
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
