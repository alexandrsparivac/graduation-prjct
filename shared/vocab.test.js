import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deletePersonalEntry, normalizeVocabularyTerm, personalEntryFields,
  mergeVocabularySelection, prepareVocabularyPdfItems, savePersonalEntry, searchVocabularyCards,
  sortVocabularyCards, vocabularyPdfSelection,
} from './vocab.js';

test('normalizes search identity and validates bounded personal fields', () => {
  assert.equal(normalizeVocabularyTerm('  Café   au lait '), 'café au lait');
  assert.deepEqual(personalEntryFields({
    term: '  deploy  ', translation: 'a implementa', synonyms: 'release, ship',
    antonyms: [], forms: 'past: deployed, gerund: deploying',
  }), {
    term: 'deploy', translation: 'a implementa', kind: 'word',
    definition: null, synonyms: ['release', 'ship'], antonyms: [],
    part_of_speech: null, professional_example: null,
    forms: { past: 'deployed', gerund: 'deploying' },
  });
  assert.throws(() => personalEntryFields({ term: 'x'.repeat(121), translation: 'ok' }), /exceeds 120/);
  assert.throws(() => personalEntryFields({ term: 'term', translation: '' }), /required/);
  assert.throws(() => personalEntryFields({ term: 'term', translation: 'ok', synonyms: Array(13).fill('x') }), /no more than 12/);
});

test('search covers enriched dictionary content and sorting returns a copy', () => {
  const cards = [
    { term: 'deploy', translation: 'a lansa', synonyms: ['release'], reps: 2, due_on: '2025-01-03' },
    { term: 'build', translation: 'a construi', definition: 'create software', reps: 6, due_on: '2025-01-01' },
  ];
  assert.deepEqual(searchVocabularyCards(cards, 'release'), [cards[0]]);
  assert.deepEqual(searchVocabularyCards(cards, 'software'), [cards[1]]);
  assert.deepEqual(sortVocabularyCards(cards, 'memory').map(card => card.term), ['build', 'deploy']);
  assert.deepEqual(sortVocabularyCards(cards, 'due').map(card => card.term), ['build', 'deploy']);
  assert.notEqual(sortVocabularyCards(cards), cards);
});

test('prepares full vocabulary PDF item shape with localized memory labels', () => {
  const items = prepareVocabularyPdfItems([
    {
      term: 'deploy', translation: 'a lansa', definition: 'release software',
      part_of_speech: 'verb', example: 'They deploy weekly.',
      professional_example: 'We deployed the service.', synonyms: ['ship'],
      antonyms: ['withdraw'], forms: { past: 'deployed' }, reps: 6,
    },
    { term: 'new', reps: 0 },
    { term: 'learning', reps: 2 },
    { term: '', reps: 1 },
  ], { new: 'New', building: 'Learning', strong: 'Remembered' });

  assert.deepEqual(items[0], {
    term: 'deploy', translation: 'a lansa', definition: 'release software',
    partOfSpeech: 'verb', example: 'They deploy weekly.',
    professionalExample: 'We deployed the service.', synonyms: ['ship'],
    antonyms: ['withdraw'], forms: { past: 'deployed' }, memoryLevel: 'Remembered',
  });
  assert.deepEqual(items.map(item => item.memoryLevel), ['Remembered', 'New', 'Learning']);
  assert.deepEqual(items[1].forms, {});
});

test('PDF export selection supports the full deck and the filtered checked entries', () => {
  const cards = [{ term: 'alpha' }, { term: 'beta' }, { term: 'gamma' }];
  const selected = new Set(['beta']);
  const merged = mergeVocabularySelection(selected, [{ term: 'alpha' }, { term: 'gamma' }]);

  assert.deepEqual(vocabularyPdfSelection(cards, selected, 'all'), cards);
  assert.deepEqual(vocabularyPdfSelection(cards, selected, 'selected'), [cards[1]]);
  assert.deepEqual([...merged], ['beta', 'alpha', 'gamma']);
  assert.throws(() => vocabularyPdfSelection(cards, selected, 'unknown'), /Invalid vocabulary PDF selection/);
});

function fakeSupabase(rows = []) {
  const calls = [];
  const sb = {
    from(table) {
      const state = { table, filters: [], action: 'select', payload: null };
      const query = {
        select(columns) { state.columns = columns; return this; },
        eq(column, value) { state.filters.push([column, value]); return this; },
        update(payload) { state.action = 'update'; state.payload = payload; return this; },
        insert(payload) { state.action = 'insert'; state.payload = payload; return this; },
        delete() { state.action = 'delete'; return this; },
        async single() {
          calls.push(state);
          return { data: { ...(state.payload || {}), term: state.filters.find(([key]) => key === 'term')?.[1] || state.payload?.term }, error: null };
        },
        async maybeSingle() { calls.push(state); return { data: rows[0] || null, error: null }; },
        then(resolve, reject) {
          calls.push(state);
          const matches = rows.filter(row => state.filters.every(([key, value]) => row[key] === value));
          return Promise.resolve({ data: matches, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
  return { sb, calls };
}

test('personal entry save deduplicates normalized terms and updates without resetting memory', async () => {
  const existing = { user_id: 'owner', language_code: 'en', term: 'Deploy', reps: 7, due_on: '2030-01-01', is_personal: false };
  const { sb, calls } = fakeSupabase([existing]);
  const result = await savePersonalEntry(sb, {
    userId: 'owner', language: 'en',
    entry: { term: ' deploy ', translation: 'a implementa', definition: 'to release software' },
  });
  assert.equal(result.created, false);
  assert.equal(result.duplicate, true);
  const update = calls.find(call => call.action === 'update');
  assert.deepEqual(update.filters, [['user_id', 'owner'], ['language_code', 'en'], ['term', 'Deploy']]);
  assert.equal(update.payload.is_personal, true);
  assert.equal(update.payload.definition, 'to release software');
  assert.equal('reps' in update.payload, false);
  assert.equal('due_on' in update.payload, false);
});

test('personal entry creation and deletion stay scoped to the current user, language, and entry', async () => {
  const { sb: createSb, calls: createCalls } = fakeSupabase();
  await savePersonalEntry(createSb, {
    userId: 'owner', language: 'ro', entry: { term: 'bună ziua', translation: 'hello', kind: 'phrase' },
  });
  const insert = createCalls.find(call => call.action === 'insert');
  assert.equal(insert.payload.user_id, 'owner');
  assert.equal(insert.payload.language_code, 'ro');
  assert.equal(insert.payload.is_personal, true);
  assert.equal(insert.payload.kind, 'phrase');

  const { sb: deleteSb, calls: deleteCalls } = fakeSupabase();
  await deletePersonalEntry(deleteSb, { userId: 'owner', language: 'ro', term: 'bună ziua' });
  assert.deepEqual(deleteCalls[0].filters, [
    ['user_id', 'owner'], ['language_code', 'ro'], ['term', 'bună ziua'], ['is_personal', true],
  ]);
});
