import { currentWeekStart } from './study-plan.js';

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const CATEGORIES = ['grammar', 'vocabulary', 'reading', 'listening', 'comprehension', 'other'];

function previousWeek(weekStart) {
  const date = new Date(`${weekStart}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 7);
  return date.toISOString().slice(0, 10);
}

export function summarizeLearningInsights(events, assessments, now = new Date(), weekCount = 8) {
  const endWeek = currentWeekStart(now);
  const trend = Array.from({ length: weekCount }, (_, index) => {
    let weekStart = endWeek;
    for (let count = 0; count < weekCount - index - 1; count += 1) weekStart = previousWeek(weekStart);
    return { weekStart, correct: 0, incorrect: 0, total: 0, accuracy: null };
  });
  const trendByWeek = new Map(trend.map(week => [week.weekStart, week]));
  const categories = new Map(CATEGORIES.map(category => [category, { category, correct: 0, incorrect: 0, total: 0 }]));
  const levels = new Map(LEVELS.map(level => [level, 0]));

  for (const event of Array.isArray(events) ? events : []) {
    if (!['correct', 'incorrect'].includes(event.event_type) || !event.occurred_at) continue;
    const category = categories.get(event.category);
    if (!category) continue;
    const levelCount = levels.get(event.level);
    if (levelCount === undefined) continue;
    const eventDate = new Date(event.occurred_at);
    if (!Number.isFinite(eventDate.getTime())) continue;
    const week = trendByWeek.get(currentWeekStart(eventDate));
    if (!week) continue;
    const kind = event.event_type;
    category[kind] += 1;
    category.total += 1;
    levels.set(event.level, levelCount + (kind === 'incorrect' ? 1 : 0));
    week[kind] += 1;
    week.total += 1;
  }

  for (const week of trend) {
    week.accuracy = week.total ? week.correct / week.total : null;
  }
  const categoryRows = [...categories.values()]
    .map(category => ({ ...category, accuracy: category.total ? category.correct / category.total : null }))
    .filter(category => category.total)
    .sort((left, right) => left.accuracy - right.accuracy || right.incorrect - left.incorrect);
  const assessmentHistory = (Array.isArray(assessments) ? assessments : [])
    .filter(attempt => attempt.status === 'completed' && Number.isInteger(attempt.score) && attempt.total > 0)
    .sort((left, right) => new Date(right.completed_at) - new Date(left.completed_at))
    .slice(0, 8);

  return {
    categories: categoryRows,
    trend,
    levels: LEVELS.map(level => ({ level, mistakes: levels.get(level) })),
    assessmentHistory,
    recommendedCategory: categoryRows.find(category => category.incorrect > 0)?.category || null,
  };
}
