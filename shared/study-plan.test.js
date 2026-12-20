import test from 'node:test';
import assert from 'node:assert/strict';
import {
  completeStudyPlanTask,
  currentWeekStart,
  mergeReplannedStudyPlan,
  ownsStudyPlan,
  planWeekDates,
  rescheduleStudyPlanTask,
  validateStudyPlan,
  validateStudyPlanPreferences,
  verifyStudyPlanRequest,
} from './study-plan.js';

const preferences = {
  objective: 'Communicate more confidently at work',
  dailyMinutes: 30,
  studyDays: [0, 2, 4],
  languageCode: 'en',
  level: 'B1',
  domainSlug: 'business',
  topic: 'meetings',
  weekStart: currentWeekStart(new Date('2026-12-16T12:00:00Z')),
};
const makePlan = (prefix = 'task') => ({
  ...preferences,
  studyDays: [...preferences.studyDays],
  days: planWeekDates(preferences.weekStart).map((date, dayIndex) => ({
    date,
    dayIndex,
    activities: preferences.studyDays.includes(dayIndex)
      ? [{
        id: `${prefix}-${dayIndex}`,
        type: dayIndex === 0 ? 'lesson' : 'vocabulary',
        title: `Study task ${dayIndex}`,
        details: 'Practice the target skill.',
        minutes: 20,
        ...(dayIndex === 0 ? { domainSlug: 'business', topic: 'meetings' } : {}),
        completed: false,
      }]
      : [],
  })),
});

test('preferences and a full seven-day plan are validated against the study objective and limits', () => {
  assert.equal(validateStudyPlanPreferences(preferences).valid, true);
  assert.equal(validateStudyPlan(makePlan(), preferences).valid, true);

  const invalidDays = makePlan();
  invalidDays.days[1].activities = [{ ...invalidDays.days[0].activities[0], id: 'wrong-day' }];
  assert.equal(validateStudyPlan(invalidDays, preferences).reason, 'activity_day_mismatch');

  const overBudget = makePlan();
  overBudget.days[0].activities[0].minutes = 31;
  assert.equal(validateStudyPlan(overBudget, preferences).reason, 'invalid_activity');

  const otherTopic = makePlan();
  otherTopic.days[0].activities[0].topic = 'unselected-topic';
  assert.equal(validateStudyPlan(otherTopic, preferences).reason, 'unavailable_lesson_target');
});

test('authentication rejects missing bearer credentials and verifies only authenticated requests', async () => {
  let calls = 0;
  const verify = async () => { calls += 1; return { id: 'user-1' }; };
  assert.equal(await verifyStudyPlanRequest({ headers: {} }, verify), null);
  assert.equal(calls, 0);
  const user = await verifyStudyPlanRequest({
    headers: { authorization: 'Bearer session-token' }, body: { userId: 'attacker' },
  }, verify);
  assert.equal(user.id, 'user-1');
  assert.equal(calls, 1);
  assert.equal(await verifyStudyPlanRequest(
    { headers: { authorization: 'Bearer invalid' } },
    async () => { throw new Error('invalid token'); },
  ), null);
});

test('plan ownership prevents reading or completing another user’s tasks', () => {
  const row = { user_id: 'owner', plan: makePlan() };
  assert.equal(ownsStudyPlan(row, 'owner'), true);
  assert.equal(ownsStudyPlan(row, 'other'), false);
  assert.deepEqual(completeStudyPlanTask(row, 'other', 'task-0'), { ok: false, reason: 'not_found' });
});

test('task completion is idempotent and only changes the selected task', () => {
  const row = { user_id: 'owner', plan: makePlan() };
  const first = completeStudyPlanTask(row, 'owner', 'task-0');
  assert.equal(first.ok, true);
  assert.equal(first.plan.days[0].activities[0].completed, true);
  assert.equal(row.plan.days[0].activities[0].completed, false);
  const repeated = completeStudyPlanTask({ user_id: 'owner', plan: first.plan }, 'owner', 'task-0');
  assert.equal(repeated.plan.days[0].activities[0].completed, true);
  assert.deepEqual(completeStudyPlanTask(row, 'owner', 'missing'), { ok: false, reason: 'task_not_found' });
});

test('rescheduling persists a task on another day and updates the plan study days', () => {
  const plan = makePlan();
  const result = rescheduleStudyPlanTask({ user_id: 'owner', plan }, 'owner', 'task-0', plan.days[1].date);
  assert.equal(result.ok, true);
  assert.deepEqual(result.plan.studyDays, [1, 2, 4]);
  assert.equal(result.plan.days[0].activities.length, 0);
  assert.equal(result.plan.days[1].activities[0].id, 'task-0');
  assert.equal(validateStudyPlan(result.plan, result.plan).valid, true);
});

test('rescheduling rejects completed tasks, over-budget days, invalid dates, and non-owners', () => {
  const plan = makePlan();
  plan.days[0].activities[0].completed = true;
  assert.deepEqual(
    rescheduleStudyPlanTask({ user_id: 'owner', plan }, 'owner', 'task-0', plan.days[1].date),
    { ok: false, reason: 'already_completed' },
  );
  plan.days[0].activities[0].completed = false;
  plan.days[2].activities[0].minutes = 20;
  assert.deepEqual(
    rescheduleStudyPlanTask({ user_id: 'owner', plan }, 'owner', 'task-0', plan.days[2].date),
    { ok: false, reason: 'daily_minutes_exceeded' },
  );
  assert.deepEqual(
    rescheduleStudyPlanTask({ user_id: 'owner', plan }, 'owner', 'task-0', '2026-01-01'),
    { ok: false, reason: 'invalid_target_date' },
  );
  assert.deepEqual(
    rescheduleStudyPlanTask({ user_id: 'owner', plan }, 'other', 'task-0', plan.days[2].date),
    { ok: false, reason: 'not_found' },
  );
});

test('re-planning drops incomplete old tasks and carries completed tasks forward', () => {
  const original = makePlan('old');
  original.days[0].activities[0].completed = true;
  const row = { user_id: 'owner', plan: original };
  const regenerated = makePlan('new');
  const result = mergeReplannedStudyPlan(row, 'owner', regenerated);
  assert.equal(result.ok, true);
  assert.deepEqual(result.plan.days[0].activities.map(task => task.id), ['old-0', 'new-0']);
  assert.equal(result.plan.days[0].activities[0].completed, true);
  assert.equal(result.plan.days[2].activities[0].id, 'new-2');
  assert.equal(result.plan.days.flatMap(day => day.activities).some(task => task.id === 'old-2'), false);
  assert.deepEqual(mergeReplannedStudyPlan(row, 'other', regenerated), { ok: false, reason: 'not_found' });
});

test('re-planned weeks may leave elapsed study days empty but still require future study days', () => {
  const plan = makePlan();
  const today = plan.days[4].date;
  for (const day of plan.days.filter(item => item.date < today)) day.activities = [];
  assert.equal(validateStudyPlan(plan, preferences, { allowEmptyDaysBefore: today }).valid, true);
  assert.equal(validateStudyPlan(plan, preferences).reason, 'activity_day_mismatch');
});
