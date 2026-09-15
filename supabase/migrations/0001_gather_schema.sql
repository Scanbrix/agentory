-- Agentory schema.
--
-- Tables are prefixed `gather_` so they can live alongside other apps in a
-- shared Supabase project without collisions.
--
-- Apply with:  supabase db push
-- or paste into the SQL editor in the Supabase dashboard.

create table if not exists public.gather_rooms (
  id         uuid primary key default gen_random_uuid(),
  slug       text unique not null,
  name       text not null,
  created_at timestamptz not null default now()
);

-- Company memory: shared notes injected into every agent prompt in the room.
create table if not exists public.gather_memory_notes (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references public.gather_rooms(id) on delete cascade,
  body        text not null,
  author_name text not null default 'anon',
  created_at  timestamptz not null default now()
);

-- Agent groups: first-class citizens standing somewhere in the room.
create table if not exists public.gather_groups (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.gather_rooms(id) on delete cascade,
  name       text not null,
  blurb      text not null default '',
  accent     text not null default 'violet',
  acl        text not null default 'team' check (acl in ('team','private')),
  owner_key  text not null default '',
  memory     text not null default '',
  x          integer not null default 400,
  y          integer not null default 300,
  agents     jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Threads, with a self-reference for branch trees.
create table if not exists public.gather_threads (
  id              uuid primary key default gen_random_uuid(),
  room_id         uuid not null references public.gather_rooms(id) on delete cascade,
  group_id        uuid references public.gather_groups(id) on delete cascade,
  parent_id       uuid references public.gather_threads(id) on delete cascade,
  fork_message_id uuid,
  title           text not null default 'New thread',
  created_by      text not null default 'anon',
  created_at      timestamptz not null default now()
);

create table if not exists public.gather_messages (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references public.gather_threads(id) on delete cascade,
  -- Denormalised so Realtime can filter per room instead of fanning every
  -- room's traffic out to every connected client.
  room_id     uuid references public.gather_rooms(id) on delete cascade,
  role        text not null check (role in ('user','assistant','system')),
  content     text not null default '',
  author_name text not null default 'anon',
  agent_name  text,
  model       text,
  created_at  timestamptz not null default now()
);

create index if not exists gather_memory_notes_room_idx on public.gather_memory_notes(room_id, created_at desc);
create index if not exists gather_groups_room_idx      on public.gather_groups(room_id);
create index if not exists gather_threads_room_idx     on public.gather_threads(room_id, created_at);
create index if not exists gather_threads_parent_idx   on public.gather_threads(parent_id);
create index if not exists gather_messages_thread_idx  on public.gather_messages(thread_id, created_at);
create index if not exists gather_messages_room_idx    on public.gather_messages(room_id, created_at);

-- RLS is ON, but the policies are deliberately open: this MVP has no auth and
-- rooms are shared by URL alone. Knowing a room slug is the only credential.
-- See the "Security posture" section of the README before using this for
-- anything real.
alter table public.gather_rooms        enable row level security;
alter table public.gather_memory_notes enable row level security;
alter table public.gather_groups       enable row level security;
alter table public.gather_threads      enable row level security;
alter table public.gather_messages     enable row level security;

do $$
declare t text;
begin
  foreach t in array array['gather_rooms','gather_memory_notes','gather_groups','gather_threads','gather_messages']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_demo_open', t);
    execute format(
      'create policy %I on public.%I for all to anon, authenticated using (true) with check (true)',
      t || '_demo_open', t);
  end loop;
end $$;

-- Live sync, so a second browser sees shared context instantly.
do $$
declare t text;
begin
  foreach t in array array['gather_memory_notes','gather_groups','gather_threads','gather_messages']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
