-- A bot's computer.
--
-- Runs get an E2B sandbox on first use: a real Linux box with a shell and a
-- filesystem. The id lives on the run because a run paused for approval is
-- resumed by a *later request* — without this, the approved command would land
-- in a fresh machine that has never seen the work leading up to it.
--
-- Apply after 0004.

alter table public.gather_bot_runs
  add column if not exists sandbox_id text;

comment on column public.gather_bot_runs.sandbox_id is
  'E2B sandbox this run is using. Kept while the run is paused for approval, killed when it finishes.';
