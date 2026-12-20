/**
 * The vocabulary store: everything that talks to public.user_vocabulary.
 *
 * The scheduling rules live in srs.js and know nothing about the database; this
 * module is the other half -- it knows about rows and nothing about SM-2 beyond
 * handing its output straight through.
 *
 * Every call here degrades rather than throws. The table arrives in migration
 * 005, and an app whose dashboard breaks because one migration has not been run
 * yet is worse than one that quietly shows no vocabulary.
 */

import { newCard, schedule } from './srs.js';
import { fetchAllRows } from './paginated-query.js';

/** Postgres error for "relation does not exist" -- migration 005 not run yet. */
const MISSING_TABLE = '42P01';

export const isMissingTable = error => error?.code === MISSING_TABLE;

/**
 * Store the words and phrases a finished lesson taught.
 *
 * Words already in the deck keep their schedule: redoing a lesson must not
 * reset a word you have been carrying for a month back to day one, so the
 * insert ignores conflicts instead of overwriting.
 *
 * @returns {Promise<{added: number, skipped: boolean}>}
 */
export async function saveLessonVocabulary(sb, { userId, language, domain, topic, content }, today = new Date()) {
  const words = (content?.vocabulary || []).map(v => newCard({
    term: v.term, translation: v.translation, kind: 'word',
    example: v.example || null, domain, topic,
  }, today));
  const phrases = (content?.phrases || []).map(p => newCard({
    term: p.phrase, translation: p.translation, kind: 'phrase',
    example: p.usage || null, domain, topic,
  }, today));

  const rows = [...words, ...phrases]
    .filter(c => c.term && c.translation)
    .map(c => ({ ...c, user_id: userId, language_code: language }));
  if (!rows.length) return { added: 0, skipped: false };

  const { error } = await sb.from('user_vocabulary')
    .upsert(rows, { onConflict: 'user_id,language_code,term', ignoreDuplicates: true });

  if (error) {
    if (isMissingTable(error)) return { added: 0, skipped: true };
    throw error;
  }
  return { added: rows.length, skipped: false };
}

/** Every card the learner holds in one language. */
export async function loadCards(sb, { userId, language }) {
  const base = columns => sb.from('user_vocabulary')
    .select(columns, { count: 'exact' })
    .eq('user_id', userId)
    .eq('language_code', language)
    .order('term', { ascending: true });
  try {
    const query = base('term, translation, kind, example, domain_slug, topic, ease, interval_days, reps, lapses, due_on, last_review_on, created_at, is_saved, is_personal, definition, synonyms, antonyms, part_of_speech, professional_example, forms');
    return { cards: await fetchAllRows(query), ready: true };
  } catch (error) {
    if (isMissingTable(error)) return { cards: [], ready: false };
    if (isMissingSmartColumn(error)) {
      try {
        const query = base('term, translation, kind, example, domain_slug, topic, ease, interval_days, reps, lapses, due_on, last_review_on, created_at, is_saved');
        return { cards: (await fetchAllRows(query)).map(card => ({ ...card, is_personal: false })), ready: true };
      } catch (legacyError) {
        if (isMissingSavedColumn(legacyError)) {
          const query = base('term, translation, kind, example, domain_slug, topic, ease, interval_days, reps, lapses, due_on, last_review_on, created_at');
          return { cards: (await fetchAllRows(query)).map(card => ({ ...card, is_saved: false, is_personal: false })), ready: true };
        }
        throw legacyError;
      }
    }
    // Keep older deployments usable until migration 020 is applied.
    if (isMissingSavedColumn(error)) {
      const query = base('term, translation, kind, example, domain_slug, topic, ease, interval_days, reps, lapses, due_on, last_review_on, created_at');
      return { cards: (await fetchAllRows(query)).map(card => ({ ...card, is_saved: false, is_personal: false })), ready: true };
    }
    throw error;
  }
}

const isMissingSavedColumn = error => error?.code === '42703'
  || error?.code === 'PGRST204'
  || /is_saved/i.test(error?.message || '');
const isMissingSmartColumn = error => error?.code === '42703'
  || error?.code === 'PGRST204'
  || /is_personal|definition|synonyms|antonyms|part_of_speech|professional_example|forms/i.test(error?.message || '');

const PERSONAL_TEXT_LIMITS = Object.freeze({
  term: 120, translation: 240, definition: 1000, part_of_speech: 40, professional_example: 400,
});
const PERSONAL_ARRAY_LIMIT = 12;

export function normalizeVocabularyTerm(value) {
  return String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function boundedText(value, maxLength) {
  if (value == null || value === '') return null;
  const text = String(value).trim();
  if (text.length > maxLength) throw new Error(`Entry field exceeds ${maxLength} characters`);
  return text || null;
}

function boundedList(value) {
  if (value == null || value === '') return [];
  const items = Array.isArray(value) ? value : String(value).split(',');
  if (items.length > PERSONAL_ARRAY_LIMIT) throw new Error(`Use no more than ${PERSONAL_ARRAY_LIMIT} items`);
  return [...new Set(items.map(item => String(item).trim()).filter(Boolean))]
    .map(item => boundedText(item, 80));
}

/** Validate and canonicalize fields shared by manual entry and editor forms. */
export function personalEntryFields(input = {}) {
  const term = boundedText(input.term, PERSONAL_TEXT_LIMITS.term)?.replace(/\s+/g, ' ');
  const translation = boundedText(input.translation, PERSONAL_TEXT_LIMITS.translation);
  if (!term || !translation) throw new Error('Term and translation are required');
  if (!['word', 'phrase'].includes(input.kind || 'word')) throw new Error('Invalid entry kind');
  let forms = input.forms ?? {};
  if (typeof forms === 'string') {
    forms = Object.fromEntries(forms.split(',').map(part => part.trim()).filter(Boolean)
      .map(part => {
        const [key, ...rest] = part.split(':');
        return [key.trim(), rest.join(':').trim()];
      }).filter(([key, value]) => key && value));
  }
  if (!forms || typeof forms !== 'object' || Array.isArray(forms)
    || Object.keys(forms).length > PERSONAL_ARRAY_LIMIT) throw new Error('Invalid word forms');
  const normalizedForms = {};
  for (const [key, value] of Object.entries(forms)) {
    const formKey = boundedText(key, 30);
    const formValue = boundedText(value, 80);
    if (formKey && formValue) normalizedForms[formKey] = formValue;
  }
  return {
    term, translation, kind: input.kind || 'word',
    definition: boundedText(input.definition, PERSONAL_TEXT_LIMITS.definition),
    synonyms: boundedList(input.synonyms),
    antonyms: boundedList(input.antonyms),
    part_of_speech: boundedText(input.part_of_speech, PERSONAL_TEXT_LIMITS.part_of_speech),
    professional_example: boundedText(input.professional_example, PERSONAL_TEXT_LIMITS.professional_example),
    forms: normalizedForms,
  };
}

/**
 * Create or update the user's own entry. Normalized lookup prevents case and
 * whitespace variants from producing duplicate personal dictionary cards;
 * updates leave the existing SM-2 schedule untouched.
 */
export async function savePersonalEntry(sb, { userId, language, entry }) {
  if (!userId || !language) throw new Error('A signed-in user and language are required');
  const fields = personalEntryFields(entry);
  const { data: existingRows, error: lookupError } = await sb.from('user_vocabulary')
    .select('term, translation, kind, example, domain_slug, topic, ease, interval_days, reps, lapses, due_on, last_review_on, is_saved, is_personal')
    .eq('user_id', userId).eq('language_code', language);
  if (lookupError) throw lookupError;
  const existing = (existingRows || []).find(row => normalizeVocabularyTerm(row.term) === normalizeVocabularyTerm(fields.term));
  if (existing) {
    const { data, error } = await sb.from('user_vocabulary').update({ ...fields, is_personal: true })
      .eq('user_id', userId).eq('language_code', language).eq('term', existing.term)
      .select('*').single();
    if (error) throw error;
    return { entry: data, created: false, duplicate: true };
  }

  const card = newCard({ term: fields.term, translation: fields.translation, kind: fields.kind }, new Date());
  const { data, error } = await sb.from('user_vocabulary')
    .insert({ ...card, ...fields, user_id: userId, language_code: language, is_personal: true })
    .select('*').single();
  if (error) {
    if (error.code === '23505') {
      const { data: duplicate, error: duplicateError } = await sb.from('user_vocabulary')
        .select('*').eq('user_id', userId).eq('language_code', language).eq('term', fields.term).maybeSingle();
      if (!duplicateError && duplicate) return { entry: duplicate, created: false, duplicate: true };
    }
    throw error;
  }
  return { entry: data, created: true, duplicate: false };
}

export async function deletePersonalEntry(sb, { userId, language, term }) {
  const { error } = await sb.from('user_vocabulary').delete()
    .eq('user_id', userId).eq('language_code', language).eq('term', term).eq('is_personal', true);
  if (error) throw error;
}

export function searchVocabularyCards(cards, query = '') {
  const normalizedQuery = String(query).trim().toLocaleLowerCase();
  if (!normalizedQuery) return [...cards];
  return cards.filter(card => [
    card.term, card.translation, card.definition, card.part_of_speech,
    card.professional_example, card.example, card.topic, card.domain_slug,
    ...(card.synonyms || []), ...(card.antonyms || []), ...Object.values(card.forms || {}),
  ].some(value => String(value || '').toLocaleLowerCase().includes(normalizedQuery)));
}

export function sortVocabularyCards(cards, sort = 'term') {
  return [...cards].sort((a, b) => {
    if (sort === 'due') return (a.due_on || '9999-12-31').localeCompare(b.due_on || '9999-12-31') || a.term.localeCompare(b.term);
    if (sort === 'recent') return String(b.created_at || '').localeCompare(String(a.created_at || '')) || a.term.localeCompare(b.term);
    if (sort === 'memory') return (b.reps || 0) - (a.reps || 0) || a.term.localeCompare(b.term);
    return a.term.localeCompare(b.term);
  });
}

export function prepareVocabularyPdfItems(cards, memoryLabels = {}) {
  return cards.filter(card => String(card.term || '').trim()).map(card => {
    const reps = Number(card.reps) || 0;
    const memoryLevel = reps >= 5
      ? memoryLabels.strong
      : reps > 0 ? memoryLabels.building : memoryLabels.new;
    return {
      term: card.term,
      translation: card.translation || '',
      definition: card.definition || '',
      partOfSpeech: card.part_of_speech || '',
      example: card.example || '',
      professionalExample: card.professional_example || '',
      synonyms: Array.isArray(card.synonyms) ? card.synonyms : [],
      antonyms: Array.isArray(card.antonyms) ? card.antonyms : [],
      forms: card.forms && typeof card.forms === 'object' && !Array.isArray(card.forms) ? card.forms : {},
      memoryLevel: memoryLevel || '',
    };
  });
}

export function mergeVocabularySelection(selectedTerms, filteredCards) {
  return new Set([...selectedTerms, ...filteredCards.map(card => card.term)]);
}

export function vocabularyPdfSelection(cards, selectedTerms, mode = 'all') {
  if (mode === 'all') return [...cards];
  if (mode !== 'selected') throw new Error('Invalid vocabulary PDF selection');
  return cards.filter(card => selectedTerms.has(card.term));
}

/** Save a lesson word immediately without changing an existing SRS schedule. */
export async function saveMarkedWord(sb, { userId, language, domain, topic, word }) {
  const { data: existing, error: lookupError } = await sb.from('user_vocabulary')
    .select('term').eq('user_id', userId).eq('language_code', language).eq('term', word.term).maybeSingle();
  if (lookupError) throw lookupError;
  if (existing) {
    const { error } = await sb.from('user_vocabulary').update({ is_saved: true })
      .eq('user_id', userId).eq('language_code', language).eq('term', word.term);
    if (error) throw error;
    return;
  }
  const row = newCard({ term: word.term, translation: word.translation, kind: 'word', example: word.example || null, domain, topic });
  const { error } = await sb.from('user_vocabulary').insert({ ...row, user_id: userId, language_code: language, is_saved: true });
  if (error) throw error;
}

/** Toggle the independent saved flag; unsaving never removes a review card. */
export async function setCardSaved(sb, { userId, language, term, saved }) {
  const { error } = await sb.from('user_vocabulary').update({ is_saved: !!saved })
    .eq('user_id', userId).eq('language_code', language).eq('term', term);
  if (error) throw error;
}

/** Apply one grade and write the new schedule back. Returns what was stored. */
export async function gradeCard(sb, { userId, language, card, quality }, today = new Date()) {
  const next = schedule(card, quality, today);
  const { error } = await sb.from('user_vocabulary')
    .update(next)
    .eq('user_id', userId)
    .eq('language_code', language)
    .eq('term', card.term);
  if (error) throw error;
  return next;
}
