begin;

create table if not exists public.user_mistake_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mistake_id uuid not null references public.user_mistakes(id) on delete cascade,
  language_code text not null references public.languages(code) on delete cascade,
  level text not null check (level in ('A1','A2','B1','B2','C1','C2')),
  category text not null check (category in ('grammar','vocabulary','reading','listening','comprehension','other')),
  event_type text not null check (event_type in ('correct','incorrect')),
  occurred_at timestamptz not null default clock_timestamp()
);

create index if not exists user_mistake_events_owner_date
  on public.user_mistake_events (user_id, language_code, occurred_at desc);
create index if not exists user_mistake_events_category_date
  on public.user_mistake_events (user_id, language_code, category, occurred_at desc);

alter table public.user_mistake_events enable row level security;
drop policy if exists "user mistake events: read own" on public.user_mistake_events;
create policy "user mistake events: read own" on public.user_mistake_events
  for select to authenticated using (auth.uid() = user_id);
revoke all on public.user_mistake_events from public, anon, authenticated;
grant select on public.user_mistake_events to authenticated;

create or replace function public.capture_user_mistake_event()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.user_mistake_events (
      user_id, mistake_id, language_code, level, category, event_type
    ) values (
      new.user_id, new.id, new.language_code, new.level, new.category, 'incorrect'
    );
  elsif new.wrong_count > old.wrong_count then
    insert into public.user_mistake_events (
      user_id, mistake_id, language_code, level, category, event_type
    ) values (
      new.user_id, new.id, new.language_code, new.level, new.category, 'incorrect'
    );
  elsif new.correct_streak > old.correct_streak then
    insert into public.user_mistake_events (
      user_id, mistake_id, language_code, level, category, event_type
    ) values (
      new.user_id, new.id, new.language_code, new.level, new.category, 'correct'
    );
  end if;
  return new;
end;
$$;
revoke all on function public.capture_user_mistake_event() from public, anon, authenticated;
drop trigger if exists user_mistake_event_capture on public.user_mistakes;
create trigger user_mistake_event_capture
  after insert or update on public.user_mistakes
  for each row execute function public.capture_user_mistake_event();

commit;
