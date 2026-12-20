import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeLearningInsights } from './learning-insights.js';
import { currentWeekStart } from './study-plan.js';

test('learning insights summarize accuracy by category, week, and level', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  const weekStart = currentWeekStart(now);
  const events = [
    { event_type: 'incorrect', category: 'grammar', level: 'B1', occurred_at: `${weekStart}T09:00:00Z` },
    { event_type: 'correct', category: 'grammar', level: 'B1', occurred_at: `${weekStart}T10:00:00Z` },
    { event_type: 'incorrect', category: 'vocabulary', level: 'A2', occurred_at: `${weekStart}T11:00:00Z` },
    { event_type: 'ignored', category: 'other', level: 'C2', occurred_at: `${weekStart}T12:00:00Z` },
  ];
  const result = summarizeLearningInsights(events, [], now, 2);
  assert.deepEqual(result.categories.map(({ category, accuracy }) => [category, accuracy]), [
    ['vocabulary', 0],
    ['grammar', 0.5],
  ]);
  assert.equal(result.trend.at(-1).total, 3);
  assert.equal(result.trend.at(-1).accuracy, 1 / 3);
  assert.equal(result.levels.find(row => row.level === 'B1').mistakes, 1);
  assert.equal(result.recommendedCategory, 'vocabulary');
});

test('learning insights return recent completed assessments and ignore invalid rows', () => {
  const now = new Date('2026-12-16T12:00:00Z');
  const result = summarizeLearningInsights([], [
    { status: 'completed', score: 24, total: 30, completed_at: '2026-12-15T10:00:00Z' },
    { status: 'in_progress', score: null, total: 30, completed_at: null },
    { status: 'completed', score: 2, total: 0, completed_at: '2026-12-14T10:00:00Z' },
  ], now);
  assert.equal(result.assessmentHistory.length, 1);
  assert.equal(result.assessmentHistory[0].score, 24);
  assert.equal(result.recommendedCategory, null);
});
