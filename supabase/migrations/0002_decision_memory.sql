-- Decision memory (model copied from Wecord, scoped to an Agentory room)
-- plus per-turn traces for the inspector.

create table if not exists public.gather_decisions (
  id                 uuid primary key default gen_random_uuid(),
  room_id            uuid not null references public.gather_rooms(id) on delete cascade,
  ref                text not null,                     -- human id, e.g. DEC-0006; never reused
  seq                integer not null,
  title              text not null,
  status             text not null default 'candidate'
                     check (status in ('candidate','confirmed','active','superseded','archived','rejected')),
  department         text not null default 'other',
  decided_at         date,
  decision_maker     text,
  stakeholders       jsonb not null default '[]'::jsonb,
  problem            text,
  reasoning          text,                              -- null means "not recorded"; never invented
  options_considered jsonb not null default '[]'::jsonb,
  evidence           jsonb not null default '[]'::jsonb,
  review_after       date,
  confidence         integer not null default 0 check (confidence between 0 and 100),
  inferred_fields    jsonb not null default '[]'::jsonb,
  priority           text not null default 'normal' check (priority in ('critical','priority','normal','low')),
  extraction_note    text,
  source             text not null default 'manual' check (source in ('seed','extracted','manual')),
  created_by         text not null default 'anon',
  confirmed_by       text,
  confirmed_at       timestamptz,
  version            integer not null default 1,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (room_id, ref)
);

create table if not exists public.gather_decision_edges (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references public.gather_rooms(id) on delete cascade,
  from_id     uuid not null references public.gather_decisions(id) on delete cascade,
  to_id       uuid not null references public.gather_decisions(id) on delete cascade,
  type        text not null check (type in ('supersedes','depends_on','influences','conflicts_with','implements','references')),
  rationale   text not null default '',
  proposed_by text not null default 'human' check (proposed_by in ('ai','human')),
  confirmed   boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (from_id, to_id, type),
  check (from_id <> to_id)
);

-- Immutable snapshots, written on confirm and on every edit.
create table if not exists public.gather_decision_versions (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.gather_rooms(id) on delete cascade,
  decision_id  uuid not null references public.gather_decisions(id) on delete cascade,
  version      integer not null,
  snapshot     jsonb not null,
  diff_summary text,
  created_by   text not null default 'anon',
  created_at   timestamptz not null default now(),
  unique (decision_id, version)
);

-- One row per agent turn, dry run, or health-check probe.
create table if not exists public.gather_traces (
  id              uuid primary key default gen_random_uuid(),
  room_id         uuid not null references public.gather_rooms(id) on delete cascade,
  thread_id       uuid references public.gather_threads(id) on delete set null,
  group_id        uuid references public.gather_groups(id) on delete set null,
  message_id      uuid,
  kind            text not null default 'turn' check (kind in ('turn','dry_run','probe')),
  status          text not null default 'running' check (status in ('running','ok','error','aborted')),
  actor           text not null default 'anon',
  agent_name      text,
  model           text,
  provider_host   text,
  query           text,
  retrieval       jsonb not null default '{}'::jsonb,
  sections        jsonb not null default '[]'::jsonb,
  system_chars    integer,
  approx_tokens   integer,
  inherited_count integer not null default 0,
  ttft_ms         integer,
  duration_ms     integer,
  output_chars    integer,
  error           text,
  created_at      timestamptz not null default now(),
  finished_at     timestamptz
);

create index if not exists gather_decisions_room_idx      on public.gather_decisions(room_id, seq);
create index if not exists gather_decision_edges_room_idx on public.gather_decision_edges(room_id);
create index if not exists gather_decision_versions_idx   on public.gather_decision_versions(decision_id, version);
create index if not exists gather_traces_room_idx         on public.gather_traces(room_id, created_at desc);

-- Same posture as 0001: RLS on, deliberately open policies, room slug as the
-- only credential. See the README's security section.
alter table public.gather_decisions         enable row level security;
alter table public.gather_decision_edges    enable row level security;
alter table public.gather_decision_versions enable row level security;
alter table public.gather_traces            enable row level security;

do $$
declare t text;
begin
  foreach t in array array['gather_decisions','gather_decision_edges','gather_decision_versions','gather_traces']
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
