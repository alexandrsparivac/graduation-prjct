import { planWeekDates } from './study-plan.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function validDate(date) {
  if (!DATE_PATTERN.test(date || '')) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function studyActivityNotifications(userId, plan, date) {
  if (!userId || !validDate(date)) return [];
  if (!plan || !planWeekDates(plan.weekStart).includes(date) || !Array.isArray(plan.days)) return [];
  const day = plan.days.find(item => item.date === date);
  if (!day || !Array.isArray(day.activities)) return [];
  return day.activities
    .filter(activity => activity && typeof activity.id === 'string' && !activity.completed)
    .map(activity => ({
      user_id: userId,
      kind: 'study_activity_due',
      dedupe_key: `plan:${plan.weekStart}:${date}:${activity.id}`,
      data: {
        activityId: activity.id,
        activityTitle: activity.title,
        activityType: activity.type,
        date,
      },
    }));
}
