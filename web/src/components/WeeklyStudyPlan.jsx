import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { t, getLang, domainName, topicName } from '../lib/legacy.js';
import { currentWeekStart } from '../../../shared/study-plan.js';

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const initialPreferences = {
  objective: '',
  dailyMinutes: 30,
  studyDays: [0, 1, 2, 3, 4],
  languageCode: '',
  level: '',
  domainSlug: '',
  topic: '',
};
const localToday = () => {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
};

const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function formatPlanDate(date, options) {
  return new Intl.DateTimeFormat(getLang(), options).format(new Date(`${date}T12:00:00`));
}

function preferredPlanDate(plan) {
  return plan?.days?.find(day => day.date === localToday())?.date
    || plan?.days?.find(day => day.activities?.length)?.date
    || plan?.days?.[0]?.date
    || '';
}

async function requestPlan(path, options = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('unauthorized');
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${session.access_token}`,
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'study_plan_unavailable');
  return data;
}

function planErrorMessage(error, fallback) {
  if (error?.message === 'study_plan_migration_required') return t('plan.migrationRequired');
  if (error?.message === 'study_plan_supabase_url_missing') return t('plan.supabaseUrlMissing');
  if (error?.message === 'study_plan_service_key_missing') return t('plan.serviceKeyMissing');
  if (error?.message === 'study_plan_storage_unavailable') return t('plan.storageUnavailable');
  if (error?.message === 'study_plan_ai_unavailable') return t('plan.aiUnavailable');
  return t(fallback);
}

function isPlanSetupError(error) {
  return [
    'study_plan_migration_required',
    'study_plan_supabase_url_missing',
    'study_plan_service_key_missing',
    'study_plan_storage_unavailable',
  ].includes(error?.message);
}

function PlanForm({ preferences, setPreferences, languages, domains, busy, setupUnavailable, onGenerate }) {
  const selectedDomain = domains.find(domain => domain.domain_slug === preferences.domainSlug);
  const days = WEEKDAYS.map((day, index) => {
    const date = new Date(Date.UTC(2026, 0, 5 + index));
    const label = new Intl.DateTimeFormat(getLang(), { weekday: 'short', timeZone: 'UTC' }).format(date);
    return { day, label };
  });
  const setField = (field, value) => setPreferences(current => ({ ...current, [field]: value }));
  return (
    <form className="grid gap-3 border-t border-[var(--border-secondary)] pt-3" onSubmit={onGenerate}>
      <label className="grid gap-1 text-xs text-[var(--text-secondary)]">
        {t('plan.objective')}
        <input required maxLength={240} value={preferences.objective}
          onChange={event => setField('objective', event.target.value)}
          placeholder={t('plan.objectivePlaceholder')}
          className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm text-[var(--text)]" />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-xs text-[var(--text-secondary)]">
          {t('plan.language')}
          <select required value={preferences.languageCode}
            onChange={event => {
              const language = languages.find(item => item.language_code === event.target.value);
              const firstDomain = domains.find(item => item.language_code === event.target.value);
              setPreferences(current => ({
                ...current,
                languageCode: event.target.value,
                level: language?.level || '',
                domainSlug: firstDomain?.domain_slug || '',
                topic: firstDomain?.topics?.[0] || '',
              }));
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm text-[var(--text)]">
            {languages.map(item => <option key={item.language_code} value={item.language_code}>
              {item.language_code.toUpperCase()} · {item.level}
            </option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-[var(--text-secondary)]">
          {t('plan.professionalTopic')}
          <select required value={preferences.domainSlug}
            onChange={event => {
              const nextDomain = domains.find(item => item.domain_slug === event.target.value);
              setPreferences(current => ({
                ...current,
                domainSlug: event.target.value,
                topic: nextDomain?.topics?.[0] || '',
              }));
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm text-[var(--text)]">
            {domains.map(item => <option key={item.domain_slug} value={item.domain_slug}>{domainName(item.domain_slug)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-[var(--text-secondary)]">
          {t('plan.topic')}
          <select required value={preferences.topic} onChange={event => setField('topic', event.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm text-[var(--text)]">
            {(selectedDomain?.topics || []).map(item => <option key={item} value={item}>{topicName(preferences.domainSlug, item)}</option>)}
          </select>
        </label>
      </div>
      <label className="grid max-w-xs gap-1 text-xs text-[var(--text-secondary)]">
        {t('plan.dailyMinutes')}
        <input type="number" min="5" max="180" step="5" required value={preferences.dailyMinutes}
          onChange={event => setField('dailyMinutes', Number(event.target.value))}
          className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm text-[var(--text)]" />
      </label>
      <fieldset className="grid gap-2">
        <legend className="text-xs font-medium text-[var(--text-secondary)]">{t('plan.studyDays')}</legend>
        <div className="flex flex-wrap gap-2">
          {days.map(({ day, label }, index) => {
            const checked = preferences.studyDays.includes(index);
            return <label key={day} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs">
              <input type="checkbox" checked={checked} onChange={() => setPreferences(current => ({
                ...current,
                studyDays: checked
                  ? current.studyDays.filter(value => value !== index)
                  : [...current.studyDays, index].sort((a, b) => a - b),
              }))} />
              {label}
            </label>;
          })}
        </div>
      </fieldset>
      <button type="submit" disabled={busy || setupUnavailable || !languages.length || !domains.length || !preferences.studyDays.length}
        className="w-fit rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--on-primary)] disabled:opacity-50">
        {busy ? t('plan.generating') : t('plan.generate')}
      </button>
    </form>
  );
}

export default function WeeklyStudyPlan({ userId, onStartLesson, onOpenReview }) {
  const [preferences, setPreferences] = useState(initialPreferences);
  const [languages, setLanguages] = useState([]);
  const [allDomains, setAllDomains] = useState([]);
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [setupUnavailable, setSetupUnavailable] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [moveTargets, setMoveTargets] = useState({});
  const [showForm, setShowForm] = useState(true);
  const [refresh, setRefresh] = useState(0);

  const domains = useMemo(
    () => allDomains.filter(item => item.language_code === preferences.languageCode),
    [allDomains, preferences.languageCode],
  );
  const planIsCurrent = plan?.weekStart === currentWeekStart();
  const allTasks = plan?.days?.flatMap(day => day.activities) || [];
  const selectedDay = plan?.days?.find(day => day.date === selectedDate) || plan?.days?.[0] || null;
  const completed = allTasks.filter(activity => activity.completed).length;
  const percent = allTasks.length ? Math.round((completed / allTasks.length) * 100) : 0;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setSetupUnavailable(false);
    try {
      const { data: languageRows, error: languageError } = await supabase.from('user_languages')
        .select('language_code,level').eq('user_id', userId).order('created_at');
      if (languageError) throw languageError;
      const nextLanguages = languageRows || [];
      setLanguages(nextLanguages);
      if (!nextLanguages.length) {
        setAllDomains([]);
        setPlan(null);
        setSelectedDate('');
        setShowForm(true);
        setPreferences(initialPreferences);
        return;
      }

      const { data: domainRows, error: domainError } = await supabase.from('user_domains')
        .select('language_code,domain_slug,topics').eq('user_id', userId).order('domain_slug');
      if (domainError) throw domainError;
      const nextDomains = domainRows || [];
      setAllDomains(nextDomains);

      const planResponse = await requestPlan('/api/study-plan');
      const saved = planResponse.plan;
      setPlan(saved);
      setSelectedDate(preferredPlanDate(saved));
      setShowForm(!saved);
      if (saved) {
        setPreferences({
          objective: saved.objective,
          dailyMinutes: saved.dailyMinutes,
          studyDays: saved.studyDays,
          languageCode: saved.languageCode,
          level: saved.level,
          domainSlug: saved.domainSlug,
          topic: saved.topic,
        });
      } else if (nextLanguages.length) {
        const firstLanguage = nextLanguages[0];
        const firstDomain = nextDomains.find(item => item.language_code === firstLanguage.language_code);
        setPreferences(current => ({
          ...current,
          languageCode: firstLanguage.language_code,
          level: firstLanguage.level,
          domainSlug: firstDomain?.domain_slug || '',
          topic: firstDomain?.topics?.[0] || '',
        }));
      }
    } catch (loadError) {
      setSetupUnavailable(isPlanSetupError(loadError));
      setError(planErrorMessage(loadError, 'plan.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [userId, refresh]);

  useEffect(() => { void load(); }, [load]);

  const generate = async (event, action = 'generate') => {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await requestPlan('/api/study-plan', {
        method: 'POST',
        body: JSON.stringify({ action, preferences }),
      });
      setPlan(data.plan);
      setSelectedDate(preferredPlanDate(data.plan));
      setShowForm(false);
      window.dispatchEvent(new Event('ld:study-plan-updated'));
    } catch (generateError) {
      setSetupUnavailable(isPlanSetupError(generateError));
      setError(planErrorMessage(generateError, 'plan.generateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const markComplete = async taskId => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await requestPlan(`/api/study-plan/tasks/${encodeURIComponent(taskId)}/complete`, { method: 'PATCH' });
      setPlan(data.plan);
      window.dispatchEvent(new Event('ld:study-plan-updated'));
    } catch (completeError) {
      setSetupUnavailable(isPlanSetupError(completeError));
      setError(planErrorMessage(completeError, 'plan.completeFailed'));
    } finally {
      setBusy(false);
    }
  };

  const moveActivity = async (taskId, targetDate) => {
    if (busy || !targetDate || targetDate === selectedDate) return;
    setBusy(true);
    setError('');
    try {
      const data = await requestPlan(`/api/study-plan/activities/${encodeURIComponent(taskId)}/reschedule`, {
        method: 'PATCH',
        body: JSON.stringify({ targetDate }),
      });
      setPlan(data.plan);
      setSelectedDate(targetDate);
      setMoveTargets(current => {
        const next = { ...current };
        delete next[taskId];
        return next;
      });
      window.dispatchEvent(new Event('ld:study-plan-updated'));
    } catch (moveError) {
      setSetupUnavailable(isPlanSetupError(moveError));
      setError(moveError?.message === 'daily_minutes_exceeded'
        ? t('plan.moveDailyLimit')
        : planErrorMessage(moveError, 'plan.rescheduleFailed'));
    } finally {
      setBusy(false);
    }
  };

  const start = activity => {
    if (activity.type === 'lesson') {
      onStartLesson({
        lang: plan.languageCode,
        level: plan.level,
        domain: activity.domainSlug || plan.domainSlug,
        topic: activity.topic || plan.topic,
      });
    } else {
      onOpenReview(activity.type === 'mistakes' ? 'mistakes' : 'srs');
    }
  };

  if (loading) return null;
  const weekEnd = plan?.weekStart
    ? new Date(`${plan.weekStart}T12:00:00`)
    : null;
  if (weekEnd) weekEnd.setDate(weekEnd.getDate() + 6);
  return (
    <div className="grid gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('plan.title')}</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{t('plan.subtitle')}</p>
        </div>
        {plan && <button type="button" aria-expanded={showForm} onClick={() => setShowForm(value => !value)}
          className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium hover:bg-[var(--fill)]">
          {showForm ? t('plan.hideScheduleForm') : t('plan.editSchedule')}
        </button>}
      </header>
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--danger-text)]">
        <span>{error}</span><button type="button" onClick={() => setRefresh(value => value + 1)} className="font-semibold underline">{t('progress.retry')}</button>
      </div>}
      {!error && !languages.length && <p className="rounded-xl border border-[var(--border-secondary)] p-4 text-sm text-[var(--text-secondary)]">{t('plan.noLanguage')}</p>}
      {!error && !!languages.length && !domains.length && <p className="rounded-xl border border-[var(--border-secondary)] p-4 text-sm text-[var(--text-secondary)]">{t('plan.noTopic')}</p>}
      {plan && !planIsCurrent && <p className="rounded-lg border border-[var(--border-secondary)] px-3 py-2 text-sm text-[var(--text-secondary)]">{t('plan.expired')}</p>}
      {plan && (
        <section aria-labelledby="weekly-study-calendar-title" className="grid gap-4 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-4">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="weekly-study-calendar-title" className="text-base font-semibold">{t('plan.calendarTitle')}</h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {t('plan.weekOf', {
                  range: `${formatPlanDate(plan.weekStart, { day: 'numeric', month: 'short' })} – ${formatPlanDate(dateKey(weekEnd), { day: 'numeric', month: 'short', year: 'numeric' })}`,
                })}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{plan.objective}</p>
            </div>
            <div className="min-w-40 sm:text-right">
              <p className="text-xs font-medium text-[var(--text-secondary)]">{t('plan.weekProgress', { completed, total: allTasks.length })}</p>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--fill-strong)]" role="progressbar"
                aria-label={t('plan.weekProgressLabel')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}>
                <div className="h-full rounded-full bg-[var(--primary)] transition-[width]" style={{ width: `${percent}%` }} />
              </div>
            </div>
          </header>
          <div role="group" aria-label={t('plan.calendarTitle')} className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
            {plan.days.map(day => {
              const isSelected = selectedDay?.date === day.date;
              const isToday = day.date === localToday();
              const dayCompleted = day.activities.filter(activity => activity.completed).length;
              const weekday = formatPlanDate(day.date, { weekday: 'short' });
              const dateLabel = formatPlanDate(day.date, { day: 'numeric', month: 'short' });
              return (
                <button key={day.date} type="button" aria-pressed={isSelected}
                  aria-label={`${weekday}, ${dateLabel}; ${t('plan.activityCount', { count: day.activities.length })}`}
                  onClick={() => setSelectedDate(day.date)}
                  className={`grid min-h-28 content-start gap-2 rounded-lg border p-3 text-left transition-colors ${
                    isSelected ? 'border-[var(--primary)] bg-[var(--fill)]' : 'border-[var(--border-secondary)] hover:bg-[var(--fill)]'
                  }`}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold capitalize">{weekday}</span>
                    {isToday && <span className="rounded-full bg-[var(--primary)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--on-primary)]">{t('plan.todayLabel')}</span>}
                  </span>
                  <span className="text-lg font-semibold">{dateLabel}</span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    {day.activities.length
                      ? t('plan.activityCount', { count: day.activities.length })
                      : t('plan.noActivities')}
                  </span>
                  {day.activities.length > 0 && (
                    <span className="h-1 overflow-hidden rounded-full bg-[var(--fill-strong)]" aria-hidden="true">
                      <span className="block h-full rounded-full bg-[var(--primary)]"
                        style={{ width: `${Math.round((dayCompleted / day.activities.length) * 100)}%` }} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="grid gap-3 border-t border-[var(--border-secondary)] pt-4">
            <h3 className="text-sm font-semibold">
              {selectedDay
                ? formatPlanDate(selectedDay.date, { weekday: 'long', day: 'numeric', month: 'long' })
                : t('plan.selectedDay')}
            </h3>
            {!selectedDay?.activities?.length && <p className="text-sm text-[var(--text-secondary)]">{t('plan.restDay')}</p>}
            {selectedDay?.activities?.map(activity => (
              <article key={activity.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-secondary)] p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{activity.title}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{activity.details}</p>
                  <p className="mt-1 text-xs text-[var(--text-tertiary)]">{t(`plan.activity.${activity.type}`)} · {t('plan.minutes', { count: activity.minutes })}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => start(activity)}
                    className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold">{t('plan.start')}</button>
                  {!activity.completed && planIsCurrent && (
                    <>
                      <label className="sr-only" htmlFor={`move-${activity.id}`}>{t('plan.moveActivity')}</label>
                      <select id={`move-${activity.id}`} value={moveTargets[activity.id] || selectedDay.date}
                        onChange={event => setMoveTargets(current => ({ ...current, [activity.id]: event.target.value }))}
                        disabled={busy}
                        className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-2 py-1.5 text-xs text-[var(--text)]">
                        {plan.days.map(day => <option key={day.date} value={day.date}>
                          {formatPlanDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                        </option>)}
                      </select>
                      <button type="button" disabled={busy || (moveTargets[activity.id] || selectedDay.date) === selectedDay.date}
                        onClick={() => void moveActivity(activity.id, moveTargets[activity.id] || selectedDay.date)}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold disabled:opacity-50">
                        {t('plan.move')}
                      </button>
                    </>
                  )}
                  {activity.completed
                    ? <span className="self-center text-xs font-semibold text-[var(--ok-text)]">{t('plan.completed')}</span>
                    : planIsCurrent && <button type="button" disabled={busy} onClick={() => void markComplete(activity.id)}
                      className="rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--on-primary)] disabled:opacity-50">{t('plan.markComplete')}</button>}
                </div>
              </article>
            ))}
            {planIsCurrent && allTasks.some(activity => !activity.completed) && (
              <button type="button" disabled={busy} onClick={() => void generate(null, 'replan')}
                className="w-fit rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-semibold disabled:opacity-50">
                {busy ? t('plan.generating') : t('plan.replan')}
              </button>
            )}
          </div>
        </section>
      )}
      {(!plan || showForm) && !!languages.length && !!domains.length && (
        <section aria-labelledby="study-plan-preferences-title" className="grid gap-3 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-4">
          <h2 id="study-plan-preferences-title" className="text-base font-semibold">{t('plan.scheduleSettings')}</h2>
          <PlanForm preferences={preferences} setPreferences={setPreferences} languages={languages}
            domains={domains} busy={busy} setupUnavailable={setupUnavailable}
            onGenerate={event => void generate(event)} />
        </section>
      )}
    </div>
  );
}
