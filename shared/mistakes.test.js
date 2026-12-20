import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMistakes, recordMistakeAttempt } from './mistakes.js';

const attempt = {
  lessonId: '00000000-0000-4000-8000-000000000001',
  category: 'grammar',
  question: 'Choose the correct form.',
  options: ['is', 'are'],
  userAnswer: 'are',
  correctAnswer: 'is',
  explanation: 'The subject is singular.',
  isCorrect: false,
};

test('records validated mistake attempts through the authenticated RPC', async () => {
  let call;
  const sb = { async rpc(name, args) { call = { name, args }; return { data: { resolved: false }, error: null }; } };

  const result = await recordMistakeAttempt(sb, attempt);

  assert.deepEqual(result, { resolved: false });
  assert.equal(call.name, 'record_lesson_mistake');
  assert.deepEqual(call.args, {
    p_lesson_id: attempt.lessonId,
    p_category: attempt.category,
    p_question: attempt.question,
    p_options: attempt.options,
    p_user_answer: attempt.userAnswer,
    p_correct_answer: attempt.correctAnswer,
    p_explanation: attempt.explanation,
    p_is_correct: false,
  });
});

test('rejects malformed or oversized attempts before calling Supabase', async () => {
  let called = false;
  const sb = { async rpc() { called = true; return { data: null, error: null }; } };

  await assert.rejects(recordMistakeAttempt(sb, { ...attempt, options: Array(5).fill('x') }), /invalid_mistake_attempt/);
  await assert.rejects(recordMistakeAttempt(sb, { ...attempt, lessonId: 'not-a-uuid' }), /invalid_mistake_attempt/);
  assert.equal(called, false);
});

test('loads mistakes with user and requested filters, excluding resolved rows by default', async () => {
  const filters = [];
  const query = {
    select(columns) { filters.push(['select', columns]); return this; },
    eq(key, value) { filters.push(['eq', key, value]); return this; },
    order(key, options) { filters.push(['order', key, options]); return this; },
    then(resolve) { return resolve({ data: [], error: null }); },
  };
  const sb = { from(table) { filters.push(['from', table]); return query; } };

  await loadMistakes(sb, { userId: 'user-1', language: 'fr', level: 'B1', category: 'grammar' });

  assert.deepEqual(filters.slice(0, 1), [['from', 'user_mistakes']]);
  assert.ok(filters.some(([op, key, value]) => op === 'eq' && key === 'user_id' && value === 'user-1'));
  assert.ok(filters.some(([op, key, value]) => op === 'eq' && key === 'language_code' && value === 'fr'));
  assert.ok(filters.some(([op, key, value]) => op === 'eq' && key === 'level' && value === 'B1'));
  assert.ok(filters.some(([op, key, value]) => op === 'eq' && key === 'category' && value === 'grammar'));
  assert.ok(filters.some(([op, key, value]) => op === 'eq' && key === 'resolved' && value === false));
});
