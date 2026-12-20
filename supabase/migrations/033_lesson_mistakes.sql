begin;

create table if not exists public.user_mistakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  language_code text not null references public.languages(code) on delete cascade,
  level text not null check (level in ('A1','A2','B1','B2','C1','C2')),
  category text not null check (category in ('grammar','vocabulary','reading','listening','comprehension','other')),
  question text not null check (char_length(question) between 1 and 1000),
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  user_answer text not null check (char_length(user_answer) between 1 and 1000),
  correct_answer text not null check (char_length(correct_answer) between 1 and 1000),
  explanation text not null default '',
  wrong_count integer not null default 1 check (wrong_count >= 1),
  correct_streak integer not null default 0 check (correct_streak between 0 and 2),
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (user_id, lesson_id, category, question)
);

create index if not exists user_mistakes_open_by_language
  on public.user_mistakes (user_id, language_code, level, category, updated_at desc)
  where resolved = false;
create index if not exists user_mistakes_history
  on public.user_mistakes (user_id, language_code, updated_at desc);

alter table public.user_mistakes enable row level security;
drop policy if exists "user mistakes: read own" on public.user_mistakes;
create policy "user mistakes: read own" on public.user_mistakes
  for select to authenticated using (auth.uid() = user_id);
revoke all on public.user_mistakes from anon, authenticated;
grant select on public.user_mistakes to authenticated;

create or replace function public.record_lesson_mistake(
  p_lesson_id uuid,
  p_category text,
  p_question text,
  p_options jsonb,
  p_user_answer text,
  p_correct_answer text,
  p_explanation text,
  p_is_correct boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_language text;
  v_level text;
  v_resolved boolean := false;
  v_streak integer := 0;
begin
  if v_uid is null then
    raise exception 'record_lesson_mistake: authentication required' using errcode = '28000';
  end if;
  if p_lesson_id is null
    or p_category not in ('grammar','vocabulary','reading','listening','comprehension','other')
    or p_question is null or char_length(btrim(p_question)) not between 1 and 1000
    or jsonb_typeof(p_options) is distinct from 'array' or jsonb_array_length(p_options) > 4
    or p_user_answer is null or char_length(btrim(p_user_answer)) not between 1 and 1000
    or p_correct_answer is null or char_length(btrim(p_correct_answer)) not between 1 and 1000
    or char_length(coalesce(p_explanation, '')) > 1000
    or p_is_correct is null then
    raise exception 'record_lesson_mistake: invalid attempt' using errcode = '22023';
  end if;

  select l.language_code, l.level into v_language, v_level
  from public.lessons l
  join public.user_languages ul on ul.language_code = l.language_code and ul.user_id = v_uid
  where l.id = p_lesson_id;
  if not found then
    raise exception 'record_lesson_mistake: lesson not available to learner' using errcode = 'P0002';
  end if;

  if p_is_correct then
    update public.user_mistakes
    set correct_streak = least(correct_streak + 1, 2),
        resolved = (correct_streak + 1 >= 2),
        resolved_at = case when correct_streak + 1 >= 2 then clock_timestamp() else null end,
        updated_at = clock_timestamp()
    where user_id = v_uid and lesson_id = p_lesson_id
      and category = p_category and question = btrim(p_question)
    returning resolved, correct_streak into v_resolved, v_streak;
  else
    insert into public.user_mistakes (
      user_id, lesson_id, language_code, level, category, question, options,
      user_answer, correct_answer, explanation, wrong_count, correct_streak,
      resolved, updated_at, resolved_at
    ) values (
      v_uid, p_lesson_id, v_language, v_level, p_category, btrim(p_question), p_options,
      btrim(p_user_answer), btrim(p_correct_answer), coalesce(p_explanation, ''), 1, 0,
      false, clock_timestamp(), null
    )
    on conflict (user_id, lesson_id, category, question) do update set
      options = excluded.options,
      user_answer = excluded.user_answer,
      correct_answer = excluded.correct_answer,
      explanation = excluded.explanation,
      wrong_count = public.user_mistakes.wrong_count + 1,
      correct_streak = 0,
      resolved = false,
      updated_at = clock_timestamp(),
      resolved_at = null
    returning resolved, correct_streak into v_resolved, v_streak;
  end if;

  return jsonb_build_object('resolved', coalesce(v_resolved, false), 'correct_streak', coalesce(v_streak, 0));
end;
$$;

revoke all on function public.record_lesson_mistake(uuid,text,text,jsonb,text,text,text,boolean) from public, anon;
grant execute on function public.record_lesson_mistake(uuid,text,text,jsonb,text,text,text,boolean) to authenticated;

commit;
