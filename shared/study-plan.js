const LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
const ACTIVITY_TYPES = new Set(['lesson', 'vocabulary', 'mistakes']);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,60}$/;

export function currentWeekStart(date = new Date()) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

export function planWeekDates(weekStart) {
  if (!DATE_PATTERN.test(weekStart || '')) return [];
  const start = new Date(`${weekStart}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== weekStart
    || start.getUTCDay() !== 1) return [];
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
}

export function validateStudyPlanPreferences(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { valid: false, reason: 'invalid_preferences' };
  const objective = typeof input.objective === 'string' ? input.objective.trim() : '';
  const dailyMinutes = input.dailyMinutes;
  const studyDays = input.studyDays;
  if (!objective || objective.length > 240) return { valid: false, reason: 'invalid_objective' };
  if (!Number.isInteger(dailyMinutes) || dailyMinutes < 5 || dailyMinutes > 180) {
    return { valid: false, reason: 'invalid_daily_minutes' };
  }
  if (!Array.isArray(studyDays) || !studyDays.length || studyDays.length > 7
    || studyDays.some(day => !Number.isInteger(day) || day < 0 || day > 6)
    || new Set(studyDays).size !== studyDays.length) {
    return { valid: false, reason: 'invalid_study_days' };
  }
  const { languageCode, level, domainSlug, topic } = input;
  if (typeof languageCode !== 'string' || !/^[a-z]{2,3}$/i.test(languageCode)
    || !LEVELS.has(level)
    || typeof domainSlug !== 'string' || !/^[a-z][a-z0-9_-]{1,49}$/i.test(domainSlug)
    || typeof topic !== 'string' || !topic.trim() || topic.length > 120) {
    return { valid: false, reason: 'invalid_study_context' };
  }
  const weekStart = input.weekStart || currentWeekStart();
  if (!planWeekDates(weekStart).length) return { valid: false, reason: 'invalid_week_start' };
  return {
    valid: true,
    value: {
      objective,
      dailyMinutes,
      studyDays: [...studyDays].sort((a, b) => a - b),
      languageCode,
      level,
      domainSlug,
      topic: topic.trim(),
      weekStart,
    },
  };
}

export function validateStudyPlan(plan, preferences, {
  availableActivityTypes = ACTIVITY_TYPES,
  allowEmptyDaysBefore = null,
} = {}) {
  const prefResult = validateStudyPlanPreferences(preferences);
  if (!prefResult.valid) return prefResult;
  const expected = prefResult.value;
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return { valid: false, reason: 'invalid_plan' };
  for (const key of ['objective', 'dailyMinutes', 'languageCode', 'level', 'domainSlug', 'topic', 'weekStart']) {
    if (plan[key] !== expected[key]) return { valid: false, reason: `plan_${key}_mismatch` };
  }
  if (!Array.isArray(plan.studyDays)
    || plan.studyDays.length !== expected.studyDays.length
    || plan.studyDays.some((day, index) => day !== expected.studyDays[index])) {
    return { valid: false, reason: 'plan_study_days_mismatch' };
  }
  const dates = planWeekDates(expected.weekStart);
  if (!Array.isArray(plan.days) || plan.days.length !== 7) return { valid: false, reason: 'plan_must_have_seven_days' };
  const ids = new Set();
  let totalActivities = 0;
  for (let index = 0; index < 7; index += 1) {
    const day = plan.days[index];
    if (!day || day.date !== dates[index] || day.dayIndex !== index || !Array.isArray(day.activities)) {
      return { valid: false, reason: 'invalid_day_structure' };
    }
    const scheduled = expected.studyDays.includes(index);
    const pastDayMayBeEmpty = allowEmptyDaysBefore && day.date < allowEmptyDaysBefore;
    if ((!scheduled && day.activities.length > 0)
      || (scheduled && !day.activities.length && !pastDayMayBeEmpty)) {
      return { valid: false, reason: 'activity_day_mismatch' };
    }
    let minutes = 0;
    for (const activity of day.activities) {
      totalActivities += 1;
      if (!activity || typeof activity !== 'object'
        || typeof activity.id !== 'string' || !ID_PATTERN.test(activity.id) || ids.has(activity.id)
        || !ACTIVITY_TYPES.has(activity.type) || !availableActivityTypes.has(activity.type)
        || typeof activity.title !== 'string' || !activity.title.trim() || activity.title.length > 120
        || typeof activity.details !== 'string' || activity.details.length > 240
        || !Number.isInteger(activity.minutes) || activity.minutes < 5 || activity.minutes > expected.dailyMinutes
        || (activity.completed !== undefined && typeof activity.completed !== 'boolean')) {
        return { valid: false, reason: 'invalid_activity' };
      }
      if (activity.type === 'lesson'
        && (activity.domainSlug !== expected.domainSlug || activity.topic !== expected.topic)) {
        return { valid: false, reason: 'unavailable_lesson_target' };
      }
      ids.add(activity.id);
      minutes += activity.minutes;
    }
    if (minutes > expected.dailyMinutes) return { valid: false, reason: 'daily_minutes_exceeded' };
  }
  if (!totalActivities) return { valid: false, reason: 'plan_has_no_activities' };
  return { valid: true, plan };
}

export async function verifyStudyPlanRequest(req, verifyUser) {
  const auth = req?.headers?.authorization || '';
  if (!/^Bearer\s+\S+$/i.test(auth)) return null;
  try {
    const user = await verifyUser(req);
    return user && typeof user.id === 'string' ? user : null;
  } catch {
    return null;
  }
}

export function ownsStudyPlan(row, userId) {
  return Boolean(row && userId && row.user_id === userId);
}

export function completeStudyPlanTask(row, userId, taskId) {
  if (!ownsStudyPlan(row, userId)) return { ok: false, reason: 'not_found' };
  if (typeof taskId !== 'string' || !ID_PATTERN.test(taskId)) return { ok: false, reason: 'invalid_task_id' };
  const plan = row.plan;
  let found = false;
  const days = plan?.days?.map(day => ({
    ...day,
    activities: day.activities.map(activity => {
      if (activity.id !== taskId) return activity;
      found = true;
      return { ...activity, completed: true };
    }),
  }));
  if (!found) return { ok: false, reason: 'task_not_found' };
  return { ok: true, plan: { ...plan, days } };
}

export function rescheduleStudyPlanTask(row, userId, taskId, targetDate) {
  if (!ownsStudyPlan(row, userId)) return { ok: false, reason: 'not_found' };
  if (typeof taskId !== 'string' || !ID_PATTERN.test(taskId)) return { ok: false, reason: 'invalid_task_id' };
  const plan = row.plan;
  const source = plan?.days?.find(day => day.activities.some(activity => activity.id === taskId));
  const target = plan?.days?.find(day => day.date === targetDate);
  if (!source) return { ok: false, reason: 'task_not_found' };
  if (!target) return { ok: false, reason: 'invalid_target_date' };
  if (source.date === target.date) return { ok: false, reason: 'same_day' };
  const activity = source.activities.find(item => item.id === taskId);
  if (activity.completed) return { ok: false, reason: 'already_completed' };
  const targetMinutes = target.activities.reduce((total, item) => total + item.minutes, 0);
  if (targetMinutes + activity.minutes > plan.dailyMinutes) {
    return { ok: false, reason: 'daily_minutes_exceeded' };
  }

  const days = plan.days.map(day => {
    if (day.date === source.date) {
      return { ...day, activities: day.activities.filter(item => item.id !== taskId) };
    }
    if (day.date === target.date) {
      return { ...day, activities: [...day.activities, activity] };
    }
    return day;
  });
  const studyDays = new Set(plan.studyDays);
  if (!days.find(day => day.date === source.date).activities.length) studyDays.delete(source.dayIndex);
  studyDays.add(target.dayIndex);
  const updated = {
    ...plan,
    studyDays: [...studyDays].sort((a, b) => a - b),
    days,
  };
  const availableActivityTypes = new Set(days.flatMap(day => day.activities.map(item => item.type)));
  const checked = validateStudyPlan(updated, updated, { availableActivityTypes });
  if (!checked.valid) return { ok: false, reason: checked.reason };
  return { ok: true, plan: checked.plan };
}

export function mergeReplannedStudyPlan(row, userId, generatedPlan) {
  if (!ownsStudyPlan(row, userId)) return { ok: false, reason: 'not_found' };
  const previous = row.plan;
  if (!previous || previous.weekStart !== generatedPlan?.weekStart) {
    return { ok: true, plan: generatedPlan };
  }
  const completed = new Map();
  for (const day of previous.days || []) {
    for (const activity of day.activities || []) {
      if (activity.completed) {
        if (!completed.has(day.date)) completed.set(day.date, []);
        completed.get(day.date).push(activity);
      }
    }
  }
  const plan = {
    ...generatedPlan,
    days: generatedPlan.days.map(day => ({
      ...day,
      activities: (() => {
        const done = completed.get(day.date) || [];
        let remaining = Math.max(0, generatedPlan.dailyMinutes
          - done.reduce((total, activity) => total + activity.minutes, 0));
        const next = [];
        for (const activity of day.activities.filter(item => !item.completed)) {
          if (remaining < 5) break;
          const minutes = Math.min(activity.minutes, remaining);
          next.push({ ...activity, minutes });
          remaining -= minutes;
        }
        return [...done, ...next];
      })(),
    })),
  };
  return { ok: true, plan };
}
