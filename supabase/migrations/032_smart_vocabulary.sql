-- Extend existing vocabulary cards in place. Defaults keep lesson-created
-- rows intact while making them compatible with the richer dictionary UI.
alter table public.user_vocabulary
  add column if not exists is_personal boolean not null default false,
  add column if not exists definition text,
  add column if not exists synonyms text[] not null default '{}',
  add column if not exists antonyms text[] not null default '{}',
  add column if not exists part_of_speech text,
  add column if not exists professional_example text,
  add column if not exists forms jsonb not null default '{}'::jsonb;

create index if not exists user_vocabulary_personal
  on public.user_vocabulary (user_id, language_code, is_personal, term);

create index if not exists user_vocabulary_term_search
  on public.user_vocabulary (user_id, language_code, lower(term));

create index if not exists user_vocabulary_synonyms
  on public.user_vocabulary using gin (synonyms);

create index if not exists user_vocabulary_antonyms
  on public.user_vocabulary using gin (antonyms);

-- RLS already scopes writes to auth.uid() = user_id; grant only these added
-- columns to authenticated clients, alongside the table's existing grants.
grant select, insert, update, delete on public.user_vocabulary to authenticated;
