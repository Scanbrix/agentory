-- Room creation and demo reset as single transactions.
--
-- Seeding used to be ~20 separate inserts from the browser, and a second
-- visitor (or React's dev double-effect) could load a room mid-seed and miss
-- rows. Inside one transaction, concurrent readers see all of it or none of
-- it, and a concurrent creator blocks on the slug's unique index until commit.

create or replace function public.gather_seed_content(p_room uuid, p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into gather_groups (room_id, name, blurb, accent, x, y, memory, agents)
  select p_room, g->>'name', coalesce(g->>'blurb', ''), coalesce(g->>'accent', 'violet'),
         (g->>'x')::int, (g->>'y')::int, coalesce(g->>'memory', ''), coalesce(g->'agents', '[]'::jsonb)
  from jsonb_array_elements(coalesce(p->'groups', '[]'::jsonb)) g;

  -- Staggered timestamps keep the intended order in a newest-first list.
  insert into gather_memory_notes (room_id, body, author_name, created_at)
  select p_room, n.value->>'body', coalesce(n.value->>'author', 'Demo seed'), now() + (n.ord * interval '1 millisecond')
  from jsonb_array_elements(coalesce(p->'notes', '[]'::jsonb)) with ordinality as n(value, ord);

  with inserted as (
    insert into gather_decisions (
      room_id, ref, seq, title, status, department, decided_at, decision_maker, stakeholders,
      problem, reasoning, options_considered, evidence, confidence, inferred_fields, priority,
      extraction_note, source, created_by, confirmed_by, confirmed_at
    )
    select p_room, x.ref, x.seq, x.title, x.status, x.department, x.decided_at, x.decision_maker,
           coalesce(x.stakeholders, '[]'::jsonb), x.problem, x.reasoning,
           coalesce(x.options_considered, '[]'::jsonb), coalesce(x.evidence, '[]'::jsonb),
           x.confidence, coalesce(x.inferred_fields, '[]'::jsonb), x.priority, x.extraction_note,
           x.source, x.created_by, x.confirmed_by,
           case when x.status = 'candidate' then null else now() end
    from jsonb_to_recordset(coalesce(p->'decisions', '[]'::jsonb)) as x(
      ref text, seq int, title text, status text, department text, decided_at date,
      decision_maker text, stakeholders jsonb, problem text, reasoning text,
      options_considered jsonb, evidence jsonb, confidence int, inferred_fields jsonb,
      priority text, extraction_note text, source text, created_by text, confirmed_by text
    )
    returning id, seq
  )
  insert into gather_decision_edges (room_id, from_id, to_id, type, rationale, proposed_by, confirmed)
  select p_room, f.id, t.id, e->>'type', coalesce(e->>'rationale', ''),
         coalesce(e->>'proposed_by', 'human'), coalesce((e->>'confirmed')::boolean, false)
  from jsonb_array_elements(coalesce(p->'edges', '[]'::jsonb)) e
  join inserted f on f.seq = (e->>'from_seq')::int
  join inserted t on t.seq = (e->>'to_seq')::int;
end;
$$;

create or replace function public.gather_create_room(p_slug text, p_name text, p jsonb)
returns public.gather_rooms
language plpgsql
security invoker
set search_path = public
as $$
declare
  r gather_rooms;
begin
  insert into gather_rooms (slug, name) values (p_slug, p_name)
  on conflict (slug) do nothing
  returning * into r;

  if r.id is null then
    -- Someone else created it; their seed committed with the room.
    select * into r from gather_rooms where slug = p_slug;
    return r;
  end if;

  perform gather_seed_content(r.id, p);
  return r;
end;
$$;

-- Only the demo room can be reset, so this cannot be pointed at a real room.
create or replace function public.gather_reset_demo(p_room uuid, p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if (select slug from gather_rooms where id = p_room) is distinct from 'farlane' then
    raise exception 'Only the demo room can be reset';
  end if;
  delete from gather_traces        where room_id = p_room;
  delete from gather_threads       where room_id = p_room;
  delete from gather_decisions     where room_id = p_room;
  delete from gather_memory_notes  where room_id = p_room;
  delete from gather_groups        where room_id = p_room;
  perform gather_seed_content(p_room, p);
end;
$$;

revoke all on function public.gather_seed_content(uuid, jsonb) from public;
grant execute on function public.gather_create_room(text, text, jsonb) to anon, authenticated;
grant execute on function public.gather_reset_demo(uuid, jsonb) to anon, authenticated;
grant execute on function public.gather_seed_content(uuid, jsonb) to anon, authenticated;
