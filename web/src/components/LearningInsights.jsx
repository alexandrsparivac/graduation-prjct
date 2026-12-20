import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { getLang, t } from '../lib/legacy.js';
import { summarizeLearningInsights } from '../../../shared/learning-insights.js';
import { currentWeekStart } from '../../../shared/study-plan.js';

const formatPercent = value => new Intl.NumberFormat(getLang(), {
  style: 'percent',
  maximumFractionDigits: 0,
}).format(value);

const formatWeek = value => new Intl.DateTimeFormat(getLang(), {
  month: 'short',
  day: 'numeric',
}).format(new Date(`${value}T12:00:00`));

export default function LearningInsights({ userId, language, refreshToken, onReview }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const refresh = () => setRefreshKey(key => key + 1);
    window.addEventListener('ld:mistakes-updated', refresh);
    return () => window.removeEventListener('ld:mistakes-updated', refresh);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const earliest = new Date(`${currentWeekStart()}T00:00:00.000Z`);
    earliest.setUTCDate(earliest.getUTCDate() - 49);
    Promise.all([
      supabase.from('user_mistake_events')
        .select('event_type, category, level, occurred_at')
        .eq('user_id', userId)
        .eq('language_code', language)
        .gte('occurred_at', earliest.toISOString())
        .order('occurred_at', { ascending: false }),
      supabase.from('level_assessment_attempts')
        .select('assessment_type, current_level, recommended_level, promoted_level, score, total, status, passed, completed_at')
        .eq('user_id', userId)
        .eq('language_code', language)
        .eq('status', 'completed')
        .order('completed_at', { ascending: false })
        .limit(8),
    ]).then(([eventsResult, assessmentsResult]) => {
      if (eventsResult.error) throw eventsResult.error;
      if (assessmentsResult.error) throw assessmentsResult.error;
      if (!active) return;
      setSummary(summarizeLearningInsights(eventsResult.data, assessmentsResult.data));
      setError('');
    }).catch(loadError => {
      if (!active) return;
      setError(loadError?.code === '42P01' ? t('notifications.migrationRequired') : t('common.failed'));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [userId, language, refreshToken, refreshKey]);

  return (
    <section className="progress-section" aria-labelledby="progress-insights">
      <header className="progress-widget-header">
        <span className="progress-widget-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 19V5m0 14h16" /><path d="m7 15 3-4 3 2 5-7" />
          </svg>
        </span>
        <h2 id="progress-insights">{t('analytics.title')}</h2>
      </header>
      <div className="progress-section-body">
        {loading && <p role="status">{t('analytics.loading')}</p>}
        {error && <p role="alert" className="progress-error">
          {error}
          <button type="button" className="progress-link" onClick={() => setRefreshKey(key => key + 1)}>
            {t('progress.retry')}
          </button>
        </p>}
        {!loading && !error && summary && (
          <>
            <h3>{t('mistakes.title')}</h3>
            {summary.categories.length ? (
              <ul className="progress-domain-list">
                {summary.categories.map(category => (
                  <li key={category.category}>
                    <div className="progress-domain-heading">
                      <strong>{t(`mistakes.category.${category.category}`)}</strong>
                      <span className="progress-domain-meta">
                        <span>{t('analytics.reviewAttempts', {
                          incorrect: category.incorrect,
                          total: category.total,
                        })}</span>
                        <strong>{formatPercent(category.accuracy)}</strong>
                      </span>
                    </div>
                    <progress className="progress-progress" value={category.correct} max={category.total}
                      aria-label={t('analytics.categoryAccuracy', { category: t(`mistakes.category.${category.category}`) })} />
                  </li>
                ))}
              </ul>
            ) : <p>{t('mistakes.empty')}</p>}
            {summary.recommendedCategory && (
              <div className="progress-actions">
                <p>{t('analytics.reviewSuggestion', {
                  category: t(`mistakes.category.${summary.recommendedCategory}`),
                })}</p>
                <button type="button" className="progress-button" onClick={onReview}>{t('dash.review.start')}</button>
              </div>
            )}
            <figure className="progress-chart">
              <figcaption>{t('dash.trend.title')}</figcaption>
              <ul className="grid gap-2">
                {summary.trend.map(week => (
                  <li key={week.weekStart} className="progress-inline">
                    <span>{formatWeek(week.weekStart)}</span>
                    <span className="progress-row-meta">
                      {week.total
                        ? t('analytics.weekSummary', { incorrect: week.incorrect, accuracy: formatPercent(week.accuracy) })
                        : t('analytics.noAttempts')}
                    </span>
                  </li>
                ))}
              </ul>
            </figure>
            <div className="progress-stack">
              <h3>{t('analytics.levels')}</h3>
              <p>{summary.levels.map(row => `${row.level}: ${row.mistakes}`).join(' · ')}</p>
            </div>
            <div className="progress-stack">
              <h3>{t('analytics.assessments')}</h3>
              {summary.assessmentHistory.length ? (
                <ul className="progress-rows">
                  {summary.assessmentHistory.map(attempt => (
                    <li key={`${attempt.assessment_type}-${attempt.completed_at}`}>
                      <span className="progress-row-action">
                        <span>
                          <strong>{t(`analytics.assessment.${attempt.assessment_type}`)}</strong>
                          <small>{attempt.current_level || attempt.recommended_level || attempt.promoted_level || '—'}</small>
                        </span>
                        <span className="progress-row-meta">
                          <strong>{formatPercent(attempt.score / attempt.total)}</strong>
                          <time dateTime={attempt.completed_at}>{formatWeek(attempt.completed_at.slice(0, 10))}</time>
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p>{t('analytics.noAssessments')}</p>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
