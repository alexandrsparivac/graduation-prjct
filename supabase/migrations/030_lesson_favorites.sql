begin;

create table if not exists public.user_lesson_favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  native_language text not null references public.languages(code),
  created_at timestamptz not null default now(),
  primary key (user_id, lesson_id, native_language)
);

create index if not exists user_lesson_favorites_recent
  on public.user_lesson_favorites (user_id, created_at desc);

alter table public.user_lesson_favorites enable row level security;

drop policy if exists "lesson favorites: read own" on public.user_lesson_favorites;
create policy "lesson favorites: read own" on public.user_lesson_favorites
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "lesson favorites: insert own" on public.user_lesson_favorites;
create policy "lesson favorites: insert own" on public.user_lesson_favorites
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "lesson favorites: delete own" on public.user_lesson_favorites;
create policy "lesson favorites: delete own" on public.user_lesson_favorites
  for delete to authenticated using (auth.uid() = user_id);

revoke all on public.user_lesson_favorites from anon, authenticated;
grant select, insert, delete on public.user_lesson_favorites to authenticated;

commit;
