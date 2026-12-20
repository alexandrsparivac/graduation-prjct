begin;

create table if not exists public.weekly_study_plans (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  plan jsonb not null check (jsonb_typeof(plan) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.weekly_study_plans enable row level security;
drop policy if exists "weekly study plans: own read" on public.weekly_study_plans;
create policy "weekly study plans: own read" on public.weekly_study_plans
  for select to authenticated using (auth.uid() = user_id);

revoke all on public.weekly_study_plans from anon, authenticated;
grant select on public.weekly_study_plans to authenticated;

commit;
