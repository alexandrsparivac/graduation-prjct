import test from 'node:test';
import assert from 'node:assert/strict';
import { studyActivityNotifications } from './notifications.js';
import { currentWeekStart, planWeekDates } from './study-plan.js';

test('study notifications are created once per incomplete activity on its scheduled day', () => {
  const weekStart = currentWeekStart(new Date('2026-12-16T12:00:00Z'));
  const [date] = planWeekDates(weekStart);
  const plan = {
    weekStart,
    days: [{
      date,
      activities: [
        { id: 'lesson-1', title: 'Review meetings', type: 'lesson', completed: false },
        { id: 'vocab-1', title: 'Practice vocabulary', type: 'vocabulary', completed: true },
      ],
    }],
  };
  assert.deepEqual(studyActivityNotifications('owner', plan, date), [{
    user_id: 'owner',
    kind: 'study_activity_due',
    dedupe_key: `plan:${weekStart}:${date}:lesson-1`,
    data: {
      activityId: 'lesson-1',
      activityTitle: 'Review meetings',
      activityType: 'lesson',
      date,
    },
  }]);
});

test('study notifications require an enrolled plan date and user', () => {
  const weekStart = currentWeekStart(new Date('2026-12-16T12:00:00Z'));
  const [date] = planWeekDates(weekStart);
  const plan = { weekStart, days: [{ date, activities: [{ id: 'lesson-1', completed: false }] }] };
  assert.deepEqual(studyActivityNotifications('', plan, date), []);
  assert.deepEqual(studyActivityNotifications('owner', plan, '2026-01-01'), []);
});
