import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASSESSMENT_LEVELS,
  normalizeAssessmentQuestion,
  nextAssessmentLevel,
} from './level-assessments.js';

test('assessment levels advance through C2 without a level beyond it', () => {
  assert.deepEqual(ASSESSMENT_LEVELS.map(nextAssessmentLevel), ['A2', 'B1', 'B2', 'C1', 'C2', null]);
  assert.equal(nextAssessmentLevel('unknown'), null);
});

test('public question normalization rejects malformed data and strips unrecognized fields', () => {
  const question = normalizeAssessmentQuestion({
    id: 'q1',
    prompt: 'Choose one',
    options: ['A', 'B', 'C', 'D'],
    number: 1,
    total: 24,
    answer_index: 2,
  });
  assert.deepEqual(question, {
    id: 'q1', prompt: 'Choose one', options: ['A', 'B', 'C', 'D'], number: 1, total: 24,
  });
  assert.throws(() => normalizeAssessmentQuestion({ ...question, options: ['one'] }), /invalid/);
  assert.throws(() => normalizeAssessmentQuestion(null), /missing/);
});
