begin;

create table if not exists public.level_assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_type text not null check (assessment_type in ('placement', 'promotion')),
  level text not null check (level in ('A1','A2','B1','B2','C1','C2')),
  prompt text not null,
  options jsonb not null check (
    jsonb_typeof(options) = 'array'
    and jsonb_array_length(options) = 4
    and jsonb_typeof(options -> 0) = 'string'
    and jsonb_typeof(options -> 1) = 'string'
    and jsonb_typeof(options -> 2) = 'string'
    and jsonb_typeof(options -> 3) = 'string'
  ),
  answer_index smallint not null check (answer_index between 0 and 3),
  active boolean not null default true
);

create index if not exists level_assessment_questions_pick
  on public.level_assessment_questions (assessment_type, level) where active;
alter table public.level_assessment_questions enable row level security;
revoke all on public.level_assessment_questions from public, anon, authenticated;

create table if not exists public.level_assessment_settings (
  setting_key text primary key,
  numeric_value numeric not null check (numeric_value >= 0 and numeric_value <= 1)
);
insert into public.level_assessment_settings (setting_key, numeric_value)
values ('promotion_pass_threshold', 0.80)
on conflict (setting_key) do nothing;
alter table public.level_assessment_settings enable row level security;
revoke all on public.level_assessment_settings from public, anon, authenticated;

create table if not exists public.level_assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  assessment_type text not null check (assessment_type in ('placement', 'promotion')),
  language_code text not null references public.languages(code) on delete cascade,
  current_level text check (current_level in ('A1','A2','B1','B2','C1','C2')),
  question_ids uuid[] not null default '{}',
  answers jsonb not null default '{}',
  current_difficulty smallint not null default 2 check (current_difficulty between 0 and 5),
  score integer,
  total integer not null check (total between 20 and 30),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  recommended_level text check (recommended_level in ('A1','A2','B1','B2','C1','C2')),
  passed boolean,
  promoted_level text check (promoted_level in ('A1','A2','B1','B2','C1','C2')),
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  constraint level_assessment_attempt_unique unique (user_id, attempt_id),
  constraint level_assessment_completed_valid check (
    (status = 'in_progress' and completed_at is null)
    or (status = 'completed' and completed_at is not null and score is not null)
  )
);

create index if not exists level_assessment_attempts_owner
  on public.level_assessment_attempts (user_id, created_at desc);
alter table public.level_assessment_attempts enable row level security;
drop policy if exists "level_assessment_attempts: read own" on public.level_assessment_attempts;
create policy "level_assessment_attempts: read own"
  on public.level_assessment_attempts for select to authenticated
  using (auth.uid() = user_id);
revoke all on public.level_assessment_attempts from public, anon, authenticated;
grant select (
  id, attempt_id, user_id, assessment_type, language_code, current_level,
  score, total, status, recommended_level, passed, promoted_level, created_at, completed_at
) on public.level_assessment_attempts to authenticated;

create or replace function public.prevent_completed_assessment_attempt_changes()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.status = 'completed' then
    raise exception 'Completed assessment attempts are immutable' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_completed_assessment_attempt_changes() from public, anon, authenticated;
drop trigger if exists level_assessment_attempt_immutable on public.level_assessment_attempts;
create trigger level_assessment_attempt_immutable
  before update or delete on public.level_assessment_attempts
  for each row when (old.status = 'completed')
  execute function public.prevent_completed_assessment_attempt_changes();

with templates(level, prompt_template, options, answer_index, subjects) as (
  values
    ('A1', 'Complete: {subject} ___ a student.', '["is","are","am","be"]'::jsonb, 0, array['she','he','Maria','my brother','the teacher','it']),
    ('A1', 'Complete: Every morning, {subject} ___ breakfast.', '["eats","eat","ate","eating"]'::jsonb, 0, array['she','he','Maria','my brother','the teacher','it']),
    ('A1', 'Choose the correct preposition: We are ___ home.', '["at","in","on","to"]'::jsonb, 0, array['today','after lunch','on Monday','at six','this evening','tomorrow']),
    ('A1', 'Complete: {subject} ___ from Canada.', '["is","are","am","be"]'::jsonb, 0, array['she','he','Maria','my brother','the teacher','it']),
    ('A1', 'Complete: {subject} ___ English and French.', '["speaks","speak","spoke","speaking"]'::jsonb, 0, array['she','he','Maria','my brother','the teacher','it']),
    ('A2', 'Complete: Yesterday, {subject} ___ to the station.', '["walked","walks","will walk","walking"]'::jsonb, 0, array['she','he','Maria','my brother','the teacher','it']),
    ('A2', 'Complete: This bag is ___ than that one.', '["cheaper","cheapest","more cheap","cheap"]'::jsonb, 0, array['the blue one','the small one','this one','my old bag','the second bag','the other bag']),
    ('A2', 'Complete: There ___ two cafés near the hotel.', '["are","is","was","be"]'::jsonb, 0, array['today','in town','nearby','on this street','by the station','around here']),
    ('A2', 'Complete: I ___ visit my aunt next weekend.', '["am going to","went","goes to","going"]'::jsonb, 0, array['probably','with my family','on Saturday','after work','in the afternoon','if I can']),
    ('A2', 'Choose the correct word: How ___ apples do we need?', '["many","much","few","little"]'::jsonb, 0, array['for the pie','for breakfast','for the recipe','to buy','for dinner','for lunch']),
    ('B1', 'Complete: If it rains tomorrow, we ___ at home.', '["will stay","would stayed","stayed","stay yesterday"]'::jsonb, 0, array['my friends and I','the children','she and I','they','our neighbours','the whole team']),
    ('B1', 'Complete: I have lived here ___ 2020.', '["since","for","during","from"]'::jsonb, 0, array['with my family','near the park','in this town','on this street','in the city','by the river']),
    ('B1', 'Choose the correct reported speech: He said he ___ tired.', '["was","is","will be","has been"]'::jsonb, 0, array['after the trip','at the time','that evening','because of work','when I called','before dinner']),
    ('B1', 'Complete: The book ___ by millions of people.', '["has been read","has read","is reading","read"]'::jsonb, 0, array['around the world','since its release','for many years','in many countries','by young readers','each year']),
    ('B1', 'Complete: You ___ wear a helmet when riding a bike.', '["should","would","might to","are"]'::jsonb, 0, array['for your safety','on busy roads','at night','in the city','on this route','in bad weather']),
    ('B2', 'Complete: If I ___ more time, I would learn another language.', '["had","have","will have","would have"]'::jsonb, 0, array['during the week','after work','this year','in the evenings','on weekends','at university']),
    ('B2', 'Choose the correct passive form: The results ___ tomorrow.', '["will be announced","will announce","are announcing","announced"]'::jsonb, 0, array['by the committee','to all applicants','at the meeting','on the website','after review','to the public']),
    ('B2', 'Complete: Despite ___ tired, she finished the report.', '["being","was","be","to be"]'::jsonb, 0, array['after a long day','from travelling','because of work','all week','this morning','since the meeting']),
    ('B2', 'Complete: The proposal, ___ was revised twice, was approved.', '["which","what","who","where"]'::jsonb, 0, array['after careful review','by the board','last week','without objection','at the meeting','in its final form']),
    ('B2', 'Choose the best connector: The device is compact; ___, it is powerful.', '["nevertheless","because","unless","whereas"]'::jsonb, 0, array['for its size','despite appearances','in daily use','for professionals','by design','in practice']),
    ('C1', 'Complete: No sooner ___ the announcement than the phones began ringing.', '["had they made","they had made","have they made","they make"]'::jsonb, 0, array['at the press conference','in the newsroom','during the briefing','on the broadcast','at the event','before the questions']),
    ('C1', 'Choose the precise word: Her argument was compelling and well ___.', '["substantiated","substantial","substantive","substituted"]'::jsonb, 0, array['with evidence','in the report','throughout the debate','by the data','in the paper','during the hearing']),
    ('C1', 'Complete: Were the policy ___, the process would become simpler.', '["to change","changed to","changing","change"]'::jsonb, 0, array['next year','by the board','in its current form','without delay','at this stage','after consultation']),
    ('C1', 'Choose the best phrase: The findings are consistent ___ earlier research.', '["with","to","for","at"]'::jsonb, 0, array['on this topic','in the field','from the study','across disciplines','in the literature','over time']),
    ('C1', 'Complete: The committee recommended that each applicant ___ a portfolio.', '["submit","submits","submitted","will submit"]'::jsonb, 0, array['before the interview','by Friday','for consideration','in advance','with the form','at the review']),
    ('C2', 'Complete: Much as I ___ the rationale, the evidence remains inconclusive.', '["understand","am understanding","understood","have understood"]'::jsonb, 0, array['in principle','from experience','on reflection','at first glance','in theory','after discussion']),
    ('C2', 'Choose the idiomatic completion: The proposal was rejected, not least ___ its cost.', '["on account of","owing","because","due"]'::jsonb, 0, array['in the final review','by the panel','during negotiations','after deliberation','in the report','at the hearing']),
    ('C2', 'Complete: Little ___ that the decision would prove so consequential.', '["did they realise","they realised","have they realised","they had realise"]'::jsonb, 0, array['at the time','before the vote','during the meeting','when it began','in that moment','until much later']),
    ('C2', 'Choose the best word: The account is plausible, but not entirely ___.', '["unassailable","unassisted","unassuming","unattached"]'::jsonb, 0, array['on closer inspection','in its reasoning','given the evidence','as an explanation','in every respect','after scrutiny']),
    ('C2', 'Complete: Had the data been disclosed earlier, the debate ___ different.', '["might have been","may be","will have been","would be"]'::jsonb, 0, array['in retrospect','for the public','at the time','in several respects','from the outset','to some extent'])
),
generated as (
  select level, prompt_template, options, answer_index, subject,
    replace(prompt_template, '{subject}', subject) as prompt
  from templates cross join lateral unnest(subjects) as variants(subject)
)
insert into public.level_assessment_questions (assessment_type, level, prompt, options, answer_index)
select kinds.assessment_type, generated.level, generated.prompt, generated.options, generated.answer_index
from generated
cross join (values ('placement'), ('promotion')) as kinds(assessment_type);

create or replace function public.level_assessment_question_json(
  p_question_id uuid,
  p_number integer,
  p_total integer
)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', id,
    'prompt', prompt,
    'options', options,
    'number', p_number,
    'total', p_total
  )
  from public.level_assessment_questions
  where id = p_question_id and active
$$;
revoke all on function public.level_assessment_question_json(uuid, integer, integer) from public, anon, authenticated;

create or replace function public.level_assessment_state(p_attempt_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.level_assessment_attempts%rowtype;
  v_current uuid;
begin
  select * into v_attempt from public.level_assessment_attempts
  where attempt_id = p_attempt_id and user_id = p_user_id;
  if not found then
    raise exception 'Assessment attempt not found' using errcode = 'P0002';
  end if;
  if v_attempt.status = 'completed' then
    return jsonb_build_object(
      'status', 'completed',
      'score', v_attempt.score,
      'total', v_attempt.total,
      'passed', v_attempt.passed,
      'recommended_level', v_attempt.recommended_level,
      'promoted_level', v_attempt.promoted_level
    );
  end if;
  v_current := v_attempt.question_ids[array_length(v_attempt.question_ids, 1)];
  return jsonb_build_object(
    'status', 'in_progress',
    'answered', jsonb_object_length(v_attempt.answers),
    'total', v_attempt.total,
    'question', public.level_assessment_question_json(
      v_current, cardinality(v_attempt.question_ids), v_attempt.total
    )
  );
end;
$$;
revoke all on function public.level_assessment_state(uuid, uuid) from public, anon, authenticated;

create or replace function public.start_level_placement(
  p_language text,
  p_attempt_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.level_assessment_attempts%rowtype;
  v_question uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_attempt_id is null or not exists (select 1 from public.languages where code = p_language) then
    raise exception 'Invalid placement request' using errcode = '22023';
  end if;
  perform 1 from public.profiles where id = v_uid for update;
  select * into v_attempt from public.level_assessment_attempts
  where user_id = v_uid and attempt_id = p_attempt_id;
  if found then
    if v_attempt.assessment_type <> 'placement' or v_attempt.language_code <> p_language then
      raise exception 'Attempt id already used' using errcode = '23505';
    end if;
    return public.level_assessment_state(p_attempt_id, v_uid);
  end if;

  insert into public.level_assessment_attempts (
    attempt_id, user_id, assessment_type, language_code, current_difficulty, total
  ) values (p_attempt_id, v_uid, 'placement', p_language, 2, 24);

  select id into v_question
  from public.level_assessment_questions
  where assessment_type = 'placement' and level = 'B1' and active
  order by random() limit 1;
  if v_question is null then
    raise exception 'Placement question bank is unavailable' using errcode = '55000';
  end if;
  update public.level_assessment_attempts
  set question_ids = array_append(question_ids, v_question)
  where attempt_id = p_attempt_id and user_id = v_uid;
  return public.level_assessment_state(p_attempt_id, v_uid);
end;
$$;
revoke all on function public.start_level_placement(text, uuid) from public, anon;
grant execute on function public.start_level_placement(text, uuid) to authenticated;

create or replace function public.answer_level_placement(
  p_attempt_id uuid,
  p_question_id uuid,
  p_answer_index integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.level_assessment_attempts%rowtype;
  v_question public.level_assessment_questions%rowtype;
  v_answers jsonb;
  v_next_level integer;
  v_next_id uuid;
  v_score integer;
  v_recommended text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_answer_index is null or p_answer_index not between 0 and 3 then
    raise exception 'Invalid answer' using errcode = '22023';
  end if;
  select * into v_attempt from public.level_assessment_attempts
  where user_id = v_uid and attempt_id = p_attempt_id
  for update;
  if not found or v_attempt.assessment_type <> 'placement' then
    raise exception 'Placement attempt not found' using errcode = 'P0002';
  end if;
  if v_attempt.status = 'completed' then
    return public.level_assessment_state(p_attempt_id, v_uid);
  end if;
  if v_attempt.answers ? p_question_id::text then
    return public.level_assessment_state(p_attempt_id, v_uid);
  end if;
  if v_attempt.question_ids[array_length(v_attempt.question_ids, 1)] <> p_question_id then
    raise exception 'Question is not the current question' using errcode = '22023';
  end if;
  select * into v_question from public.level_assessment_questions
  where id = p_question_id and assessment_type = 'placement' and active;
  if not found then
    raise exception 'Question not found' using errcode = 'P0002';
  end if;

  v_answers := v_attempt.answers || jsonb_build_object(
    p_question_id::text,
    jsonb_build_object('answer', p_answer_index, 'correct', p_answer_index = v_question.answer_index)
  );
  v_next_level := greatest(0, least(5,
    v_attempt.current_difficulty + case when p_answer_index = v_question.answer_index then 1 else -1 end
  ));
  if cardinality(v_attempt.question_ids) >= v_attempt.total then
    select count(*) filter (where value ->> 'correct' = 'true') into v_score
    from jsonb_each(v_answers);
    select coalesce((
      select level
      from (
        select q.level, count(*) as seen,
          count(*) filter (where a.value ->> 'correct' = 'true') as right_count
        from unnest(v_attempt.question_ids) ids(question_id)
        join public.level_assessment_questions q on q.id = ids.question_id
        join jsonb_each(v_answers) a on a.key = q.id::text
        group by q.level
      ) band
      where seen >= 2 and right_count::numeric / seen >= 0.6
      order by case level when 'A1' then 0 when 'A2' then 1 when 'B1' then 2 when 'B2' then 3 when 'C1' then 4 else 5 end desc
      limit 1
    ), 'A1') into v_recommended;
    update public.level_assessment_attempts set
      answers = v_answers,
      score = v_score,
      status = 'completed',
      recommended_level = v_recommended,
      passed = null,
      completed_at = clock_timestamp()
    where id = v_attempt.id;
    return public.level_assessment_state(p_attempt_id, v_uid);
  end if;

  select id into v_next_id
  from public.level_assessment_questions
  where assessment_type = 'placement'
    and level = (array['A1','A2','B1','B2','C1','C2'])[v_next_level + 1]
    and active and not (id = any(v_attempt.question_ids))
  order by random() limit 1;
  if v_next_id is null then
    select q.id into v_next_id
    from public.level_assessment_questions q
    where q.assessment_type = 'placement' and q.active
      and not (q.id = any(v_attempt.question_ids))
    order by abs(
      case q.level when 'A1' then 0 when 'A2' then 1 when 'B1' then 2 when 'B2' then 3 when 'C1' then 4 else 5 end
      - v_next_level
    ), random()
    limit 1;
  end if;
  if v_next_id is null then
    raise exception 'Placement question bank exhausted' using errcode = '55000';
  end if;
  update public.level_assessment_attempts set
    answers = v_answers,
    current_difficulty = v_next_level,
    question_ids = array_append(question_ids, v_next_id)
  where id = v_attempt.id;
  return public.level_assessment_state(p_attempt_id, v_uid);
end;
$$;
revoke all on function public.answer_level_placement(uuid, uuid, integer) from public, anon;
grant execute on function public.answer_level_placement(uuid, uuid, integer) to authenticated;

create or replace function public.confirm_level_placement(
  p_attempt_id uuid,
  p_level text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.level_assessment_attempts%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  select * into v_attempt from public.level_assessment_attempts
  where user_id = v_uid and attempt_id = p_attempt_id;
  if not found or v_attempt.assessment_type <> 'placement' or v_attempt.status <> 'completed' then
    raise exception 'Completed placement attempt not found' using errcode = 'P0002';
  end if;
  if p_level is distinct from v_attempt.recommended_level then
    raise exception 'Learner must confirm the assessed level' using errcode = '22023';
  end if;
  update public.user_languages set level = p_level, earned_level = p_level
  where user_id = v_uid and language_code = v_attempt.language_code;
  if not found then
    raise exception 'Save the learning language before confirming placement' using errcode = 'P0002';
  end if;
  return p_level;
end;
$$;
revoke all on function public.confirm_level_placement(uuid, text) from public, anon;
grant execute on function public.confirm_level_placement(uuid, text) to authenticated;

create or replace function public.start_level_promotion(
  p_language text,
  p_attempt_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.level_assessment_attempts%rowtype;
  v_level text;
  v_question uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_attempt_id is null then
    raise exception 'Invalid promotion request' using errcode = '22023';
  end if;
  select earned_level into v_level from public.user_languages
  where user_id = v_uid and language_code = p_language for update;
  if v_level is null then
    raise exception 'Learning language not found' using errcode = 'P0002';
  end if;
  select * into v_attempt from public.level_assessment_attempts
  where user_id = v_uid and attempt_id = p_attempt_id;
  if found then
    if v_attempt.assessment_type <> 'promotion' or v_attempt.language_code <> p_language then
      raise exception 'Attempt id already used' using errcode = '23505';
    end if;
    return public.level_assessment_state(p_attempt_id, v_uid);
  end if;
  if v_level = 'C2' then
    return jsonb_build_object('status', 'max_level', 'earned_level', 'C2');
  end if;
  insert into public.level_assessment_attempts (
    attempt_id, user_id, assessment_type, language_code, current_level, total,
    current_difficulty
  ) values (p_attempt_id, v_uid, 'promotion', p_language, v_level, 30,
    case v_level when 'A1' then 0 when 'A2' then 1 when 'B1' then 2 when 'B2' then 3 when 'C1' then 4 else 5 end);
  select id into v_question from public.level_assessment_questions
  where assessment_type = 'promotion' and level = v_level and active
  order by random() limit 1;
  if v_question is null then
    raise exception 'Promotion question bank is unavailable' using errcode = '55000';
  end if;
  update public.level_assessment_attempts
  set question_ids = array_append(question_ids, v_question)
  where attempt_id = p_attempt_id and user_id = v_uid;
  return public.level_assessment_state(p_attempt_id, v_uid);
end;
$$;
revoke all on function public.start_level_promotion(text, uuid) from public, anon;
grant execute on function public.start_level_promotion(text, uuid) to authenticated;

create or replace function public.answer_level_promotion(
  p_attempt_id uuid,
  p_question_id uuid,
  p_answer_index integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.level_assessment_attempts%rowtype;
  v_question public.level_assessment_questions%rowtype;
  v_answers jsonb;
  v_next_id uuid;
  v_score integer;
  v_threshold numeric;
  v_passed boolean;
  v_next_level text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_answer_index is null or p_answer_index not between 0 and 3 then
    raise exception 'Invalid answer' using errcode = '22023';
  end if;
  select * into v_attempt from public.level_assessment_attempts
  where user_id = v_uid and attempt_id = p_attempt_id
  for update;
  if not found or v_attempt.assessment_type <> 'promotion' then
    raise exception 'Promotion attempt not found' using errcode = 'P0002';
  end if;
  if v_attempt.status = 'completed' then
    return public.level_assessment_state(p_attempt_id, v_uid);
  end if;
  if v_attempt.answers ? p_question_id::text then
    return public.level_assessment_state(p_attempt_id, v_uid);
  end if;
  if v_attempt.question_ids[array_length(v_attempt.question_ids, 1)] <> p_question_id then
    raise exception 'Question is not the current question' using errcode = '22023';
  end if;
  select * into v_question from public.level_assessment_questions
  where id = p_question_id and assessment_type = 'promotion'
    and level = v_attempt.current_level and active;
  if not found then
    raise exception 'Question not found' using errcode = 'P0002';
  end if;
  v_answers := v_attempt.answers || jsonb_build_object(
    p_question_id::text,
    jsonb_build_object('answer', p_answer_index, 'correct', p_answer_index = v_question.answer_index)
  );
  if cardinality(v_attempt.question_ids) >= v_attempt.total then
    select count(*) filter (where value ->> 'correct' = 'true') into v_score
    from jsonb_each(v_answers);
    select numeric_value into v_threshold from public.level_assessment_settings
    where setting_key = 'promotion_pass_threshold';
    if v_threshold is null then
      raise exception 'Promotion threshold is not configured' using errcode = '55000';
    end if;
    v_passed := v_score::numeric / v_attempt.total >= v_threshold;
    perform 1 from public.user_languages
    where user_id = v_uid and language_code = v_attempt.language_code
    for update;
    select case v_attempt.current_level
      when 'A1' then 'A2' when 'A2' then 'B1' when 'B1' then 'B2'
      when 'B2' then 'C1' when 'C1' then 'C2' else null end
      into v_next_level;
    if v_passed then
      update public.user_languages set earned_level = v_next_level
      where user_id = v_uid and language_code = v_attempt.language_code
        and earned_level = v_attempt.current_level;
      if not found then
        v_passed := false;
        v_next_level := null;
      end if;
    else
      v_next_level := null;
    end if;
    update public.level_assessment_attempts set
      answers = v_answers,
      score = v_score,
      status = 'completed',
      passed = v_passed,
      promoted_level = v_next_level,
      completed_at = clock_timestamp()
    where id = v_attempt.id;
    return public.level_assessment_state(p_attempt_id, v_uid);
  end if;

  select id into v_next_id from public.level_assessment_questions
  where assessment_type = 'promotion' and level = v_attempt.current_level and active
    and not (id = any(v_attempt.question_ids))
  order by random() limit 1;
  if v_next_id is null then
    raise exception 'Promotion question bank exhausted' using errcode = '55000';
  end if;
  update public.level_assessment_attempts set
    answers = v_answers,
    question_ids = array_append(question_ids, v_next_id)
  where id = v_attempt.id;
  return public.level_assessment_state(p_attempt_id, v_uid);
end;
$$;
revoke all on function public.answer_level_promotion(uuid, uuid, integer) from public, anon;
grant execute on function public.answer_level_promotion(uuid, uuid, integer) to authenticated;

-- Retain the old RPC name for callers but prevent lesson attempts from bypassing
-- the dedicated assessment and its configurable pass threshold.
revoke all on function public.try_promote(text) from public, anon, authenticated;

commit;
