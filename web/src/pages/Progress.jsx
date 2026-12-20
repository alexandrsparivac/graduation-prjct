import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import {
  t, tp, getLang, topicName, domainName, loadCatalogTranslations,
  PASS, LEVELS, currentStreak, materialMet,
  recentlyCompleted, scoresOverTime, activityGrid, lessonsPerWeek, favouriteSlot,
  domainRollup, currentWeekCount, loadCards, vocabStats,
  fetchAllRows,
} from '../lib/legacy.js';
import { latestLessonDrafts } from '../../../shared/lesson-resume.js';
import { deviceScores } from '../../../shared/device-lessons.js';
import { dashboardActivity } from '../../../shared/dashboard-progress.js';
import { Bars, MonthCalendar, TrendChart } from '../components/DashboardVisuals.jsx';
import { useToast } from '../components/ui.jsx';
import { LoadingOverlay } from '../components/LoadingIndicator.jsx';
import { resolveActiveLanguage, rememberActiveLanguage } from '../lib/lang.js';
import AssessmentRunner from '../components/AssessmentRunner.jsx';
import LearningInsights from '../components/LearningInsights.jsx';
import { nextAssessmentLevel } from '../../../shared/level-assessments.js';
import './progress.css';

const PASS_PCT = Math.round(PASS * 100);
const progressIcons = {
  'progress-activity': <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M8 14h2m4 0h2m-8 3h2" /></>,
  'progress-path': <><path d="M4 19V5m0 14h16" /><path d="m7 15 4-4 3 2 5-6" /><circle cx="7" cy="15" r="1" /><circle cx="11" cy="11" r="1" /><circle cx="14" cy="13" r="1" /><circle cx="19" cy="7" r="1" /></>,
  'progress-vocabulary': <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" /><path d="M4 5.5v16M8 7h8m-8 4h8" /></>,
  'progress-history': <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5m4-1v5l3 2" /></>,
};

const formatNumber = (n) => new Intl.NumberFormat(getLang(), { maximumFractionDigits: 1 }).format(n);
const formatScore = (n) => n == null ? '–' : new Intl.NumberFormat(getLang(), {
  style: 'percent', maximumFractionDigits: 2,
}).format(n);
const shortDate = (date) => new Intl.DateTimeFormat(getLang(), { day: 'numeric', month: 'short' }).format(date);

const goalKey = (uid) => `weeklyGoal:${uid}`;
// Keep weekly goals stored by earlier versions on this device.
const getGoalTarget = (u) => {
  let v = null;
  try { v = parseInt(localStorage.getItem(goalKey(u.id)), 10); } catch { /* fallback below */ }
  if (Number.isSafeInteger(v) && v >= 1) return v;
  const meta = u?.user_metadata?.weekly_goal;
  if (Number.isSafeInteger(meta) && meta >= 1) return meta;
  return 5;
};

export default function Progress({
  user, onReview, onOpenVocabulary, onStartLesson, home, onChooseDomains, onAddLanguage,
}) {
  const [toast, toastNode] = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [target, setTarget] = useState(() => getGoalTarget(user));
  const [savingGoal, setSavingGoal] = useState(false);
  const [promotionOpen, setPromotionOpen] = useState(false);
  const loadedAt = useRef(0);
  const reload = () => setReloadKey(key => key + 1);

  // Refresh stale data when the tab regains focus.
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden && Date.now() - loadedAt.current > 30_000) {
        setReloadKey((k) => k + 1);
      }
    };
    const onProgress = () => setReloadKey(k => k + 1);
    window.addEventListener('ld:lesson-completed', onProgress);
    window.addEventListener('ld:vocabulary-updated', onProgress);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('ld:lesson-completed', onProgress);
      window.removeEventListener('ld:vocabulary-updated', onProgress);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      const langsRes = await supabase.from('user_languages').select('*').eq('user_id', user.id).order('created_at');
      if (langsRes.error) throw langsRes.error;
      const langs = langsRes.data || [];
      if (!langs.length) {
        if (alive) {
          setError('');
          setData({ emptyLangs: true });
          loadedAt.current = Date.now();
          setLoading(false);
        }
        return;
      }
      const row = resolveActiveLanguage(langs);
      const active = row.language_code;
      rememberActiveLanguage(active);
      const level = row.level;
      const earnedLevel = row.earned_level || 'A1';
      if (!alive) return;
      const [ud, lessons, progress, attemptsRes, deckRes] = await Promise.all([
        fetchAllRows(supabase.from('user_domains').select('domain_slug, topics', { count: 'exact' }).eq('user_id', user.id).eq('language_code', active).order('domain_slug', { ascending: true })),
        fetchAllRows(supabase.from('lessons').select('id, domain_slug, topic, level', { count: 'exact' }).eq('language_code', active).eq('level', level).order('domain_slug', { ascending: true }).order('topic', { ascending: true })),
        fetchAllRows(supabase.from('user_progress').select('lesson_id, completed, score, total, completed_at, completion_attempt_id, resume_state, resume_updated_at, lessons(language_code, domain_slug, topic, level)', { count: 'exact' }).eq('user_id', user.id).order('lesson_id', { ascending: true })),
        fetchAllRows(supabase.from('lesson_attempts').select('sequence, attempt_id, lesson_id, language_code, level, score, total, completed_at, lessons(language_code,domain_slug,topic,level)', { count: 'exact' }).eq('user_id', user.id).eq('language_code', active).order('sequence', { ascending: false }))
          .then(data => ({ data, error: null })).catch(error => ({ data: [], error })),
        loadCards(supabase, { userId: user.id, language: active }).catch(error => ({ cards: [], ready: false, error })),
        loadCatalogTranslations(supabase).catch(() => {}),
      ]);
      const deck = deckRes.ready ? vocabStats(deckRes.cards) : null;
      if (!alive) return;
      setError(deckRes.error ? (deckRes.error.message || t('common.failed')) : '');
      setData({
        ud, lessons, progress,
        local: deviceScores(user.id, active),
        draft: latestLessonDrafts(user.id, progress).find(d =>
          d.params?.lang === active && d.params.level === level && d.nativeLanguage === getLang()),
        attempts: attemptsRes.data || [],
        deck, active, level, earnedLevel,
      });
      loadedAt.current = Date.now();
      setLoading(false);
    })().catch(err => { if (alive) { setError(err?.message || t('common.failed')); setLoading(false); } });
    return () => { alive = false; };
  }, [user.id, reloadKey]);

  const saveGoal = async (event) => {
    event.preventDefault();
    const value = Number(new FormData(event.currentTarget).get('goal'));
    if (!Number.isSafeInteger(value) || value < 1 || value === target || savingGoal) return;

    setSavingGoal(true);
    try {
      const { error: saveError } = await supabase.auth.updateUser({ data: { weekly_goal: value } });
      if (saveError) throw saveError;
      try { localStorage.setItem(goalKey(user.id), String(value)); } catch { /* Account value was saved. */ }
      setTarget(value);
      toast(t('common.saved'));
    } catch {
      toast(t('common.failed'), 'error');
    } finally {
      setSavingGoal(false);
    }
  };

  if (loading && !data) return <LoadingOverlay />;

  return (
    <article className="progress-page">
      {toastNode}
      <header className="progress-page-heading">
        {!home && <p>{t('progress.path')}</p>}
        <h1>{t(home ? 'nav.home' : 'nav.dashboard')}</h1>
      </header>
      {error && <p className="progress-error" role="alert">{error} <button className="progress-link" onClick={reload}>{t('progress.retry')}</button></p>}
      {data?.emptyLangs && (
        <div className="progress-report">
          <div className="progress-empty">
            <p>{t('set.studyLanguages.empty')}</p>
            <button className="progress-button" onClick={onAddLanguage}>{t('dash.addLanguage')}</button>
          </div>
        </div>
      )}
      {data?.active && (
        <ProgressContent home={home}
          data={data} userId={user.id} refreshToken={reloadKey} target={target} savingGoal={savingGoal} promotionOpen={promotionOpen}
          onSaveGoal={saveGoal} onPromote={() => { setPromotionOpen(false); reload(); }}
          onOpenPromotion={() => setPromotionOpen(true)} onClosePromotion={() => setPromotionOpen(false)}
          onStartLesson={onStartLesson}
          onOpenVocabulary={onOpenVocabulary} onReview={onReview}
          onChooseDomains={onChooseDomains}
        >
        </ProgressContent>
      )}
    </article>
  );
}

function ProgressSection({ id, title, children }) {
  return (
    <section className="progress-section" aria-labelledby={id}>
      <header className="progress-widget-header">
        <span className="progress-widget-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            {progressIcons[id]}
          </svg>
        </span>
        <h2 id={id}>{title}</h2>
      </header>
      <div className="progress-section-body">{children}</div>
    </section>
  );
}

function LessonRows({ items, onStart }) {
  return (
    <ul className="progress-rows">
      {items.map(item => (
        <li key={item.id}>
          <button type="button" className="progress-row-action" onClick={() => onStart(item)}>
            <span><strong>{topicName(item.domain, item.topic)}</strong><small>{domainName(item.domain)} · {item.level}</small></span>
            <span className="progress-row-meta">
              {item.accuracy != null && <strong>{formatScore(item.accuracy)}</strong>}
              {item.date && <time dateTime={item.date}>{shortDate(new Date(item.date))}</time>}
              <span className="progress-arrow" aria-hidden="true">↗</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function ProgressContent({
  data, userId, refreshToken, target, savingGoal, promotionOpen, onSaveGoal, onPromote, onOpenPromotion,
  onClosePromotion, onStartLesson,
  onOpenVocabulary, onReview, onChooseDomains, home,
}) {
  const { ud, lessons, progress, attempts, deck, active, level, earnedLevel } = data;
  const topicKey = (domain, topic) => JSON.stringify([domain, topic]);
  const lessonMap = new Map(lessons.map(lesson => [topicKey(lesson.domain_slug, lesson.topic), lesson.id]));
  const progressMap = new Map(progress.map(row => [row.lesson_id, row]));
  const localProgress = new Map();
  for (const row of data.local) {
    const key = topicKey(row.lessons.domain_slug, row.lessons.topic);
    if (row.level === level && !localProgress.has(key)) localProgress.set(key, row);
  }
  const progressOf = (domain, topic) => {
    const key = topicKey(domain, topic);
    const synced = progressMap.get(lessonMap.get(key));
    const local = localProgress.get(key);
    return local && (!synced?.completed_at || local.completed_at > synced.completed_at) ? local : synced;
  };
  const topics = ud.flatMap(domain => (domain.topics || []).map(topic => ({ domain: domain.domain_slug, topic, level })));
  const completedTopics = topics.filter(item => progressOf(item.domain, item.topic)?.completed);
  const weak = completedTopics.flatMap(item => {
    const row = progressOf(item.domain, item.topic);
    const accuracy = row.total > 0 && Number.isInteger(row.score) ? row.score / row.total : null;
    return accuracy !== null && accuracy < PASS ? [{ ...item, accuracy, id: topicKey(item.domain, item.topic) }] : [];
  }).sort((a, b) => a.accuracy - b.accuracy);

  const start = (item) => onStartLesson({
    lang: active, domain: item.domain, topic: item.topic, level: item.level ?? level,
    custom: null, resume: false,
  });

  const activity = dashboardActivity(progress, [...attempts, ...data.local], active);
  const completed = activity.filter(row => row.completed);
  const scored = completed.filter(row => Number.isInteger(row.score) && row.total > 0);
  const average = scored.length ? scored.reduce((sum, row) => sum + row.score / row.total, 0) / scored.length : null;
  const { words, phrases } = materialMet(completed.length);
  const streak = currentStreak(activity);
  const now = new Date();
  const weekCount = currentWeekCount(activity, now);
  const bars = lessonsPerWeek(activity, now);
  const month = completed.reduce((counts, row) => {
    const date = new Date(row.completed_at);
    if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date <= now) {
      counts[date.getDate()] = (counts[date.getDate()] || 0) + 1;
    }
    return counts;
  }, {});
  const monthCount = Object.values(month).reduce((sum, count) => sum + count, 0);
  const monthTarget = Math.round(target * new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() / 7);
  const days = activityGrid(activity, now).flat();
  const activeDays = days.filter(day => !day.future && day.count > 0).length;
  const rhythm = favouriteSlot(activity);
  const domains = domainRollup(ud, progressOf, domainName);
  const domainProgress = domains.reduce((totals, domain) => ({
    done: totals.done + domain.done,
    total: totals.total + domain.total,
  }), { done: 0, total: 0 });
  const strongest = domains.reduce((best, domain) =>
    domain.accuracy !== null && (!best || domain.accuracy > best.accuracy) ? domain : best, null);
  const nextLevel = nextAssessmentLevel(earnedLevel);
  const points = scoresOverTime(scored, 20);
  const history = recentlyCompleted(completed.filter(row => row.lessons?.domain_slug && row.lessons?.topic), 5)
    .map(row => ({
      id: row.attempt_id || row.sequence || String(row.lesson_id) + ':' + row.completed_at,
      domain: row.lessons.domain_slug, topic: row.lessons.topic, level: row.lessons.level,
      accuracy: row.total > 0 && Number.isInteger(row.score) ? row.score / row.total : null, date: row.completed_at,
    }));
  return (
    <div className="progress-report">
      {home && data.draft && (
        <button className="progress-button" onClick={() => onStartLesson(data.draft.params)}>
          {t('dash.resume')} · {topicName(data.draft.params.domain, data.draft.params.topic)}
        </button>
      )}
      <dl className="progress-summary">
        <div><dt>{t('dash.stat.completedTotal')}</dt><dd>{formatNumber(completed.length)}</dd></div>
        <div><dt>{t('dash.stat.avg')}</dt><dd>{formatScore(average)}</dd></div>
        <div><dt>{t('dash.streak')}</dt><dd>{formatNumber(streak)}</dd></div>
        <div><dt>{t('dash.kpi.words')}</dt><dd>{formatNumber(deck?.total ?? words)}</dd></div>
      </dl>

      {!home && <ProgressSection id="progress-activity" title={t('dash.act.title')}>
        <div className="progress-inline">
          <div>
            <h3>{t('dash.goal.title')}</h3>
            <p>{t('dash.goal.progress', { done: formatNumber(weekCount), target: formatNumber(target) })}</p>
          </div>
          <form onSubmit={onSaveGoal} className="progress-goal">
            <input type="number" name="goal" min="1" step="1" required defaultValue={target} aria-label={t('dash.goal.title')} disabled={savingGoal} />
            <button className="progress-button progress-button-secondary" disabled={savingGoal}>{t('voc.save')}</button>
          </form>
        </div>
        <progress className="progress-progress" aria-label={t('dash.goal.title')} value={Math.min(weekCount, target)} max={target} />
        <figure className="progress-chart">
          <figcaption>{t('dash.weekly.title')} · {t('dash.weekly.span')}</figcaption>
          <Bars bars={bars} target={target} />
        </figure>
        <div className="progress-month">
          <div className="progress-inline">
            <h3>{t('dash.month.title')}</h3>
            <span className="progress-row-meta">{t('dash.goal.progress', { done: formatNumber(monthCount), target: formatNumber(monthTarget) })}</span>
          </div>
          <MonthCalendar now={now} counts={month} />
          <p>{t('dash.insight.activeDays')} · {formatNumber(activeDays)} · {tp('dash.act.summary', days.reduce((total, day) => total + day.count, 0))}</p>
          {rhythm && <p>{t('dash.habit.' + rhythm.slot)}</p>}
        </div>
      </ProgressSection>}

      {home && <ProgressSection id="progress-path" title={t('progress.path')}>
        <ol className="progress-levels" aria-label={t('progress.path')}>
          {LEVELS.map(item => <li key={item} aria-current={item === earnedLevel ? 'step' : undefined}>{item}</li>)}
        </ol>
        {nextLevel ? (
          <div className="progress-stack">
            <h3>{t('dash.lvl.toward', { level: nextLevel })}</h3>
            <p>Take the dedicated 30-question promotion assessment. The default passing threshold is 80%; your current level only advances when the server verifies a passing result.</p>
            <button type="button" className="progress-button" onClick={onOpenPromotion}>
              Take promotion assessment
            </button>
          </div>
        ) : <p>{t('dash.lvl.maxDesc')}</p>}
        {promotionOpen && (
          <AssessmentRunner
            key={`promotion-${active}-${earnedLevel}`}
            kind="promotion"
            language={active}
            onComplete={onPromote}
            onCancel={onClosePromotion}
          />
        )}
        <div className="progress-inline">
          <div className="grid gap-1">
            <h3>{t('dash.dom.title')}</h3>
            <p>{t('dash.unitDone', { done: domainProgress.done, total: domainProgress.total })}</p>
          </div>
          <button className="progress-link" onClick={onChooseDomains}>{t('dash.editDomains')}</button>
        </div>
        {strongest && <p>{t('dash.strength.title')} · {strongest.name} · {formatScore(strongest.accuracy)}</p>}
        {!!domains.length && (
          <ul className="progress-domain-list" aria-label={t('dash.dom.title')}>
            {domains.map(domain => {
              const total = Math.max(1, domain.total);
              const completedLabel = t('dash.unitDone', { done: domain.done, total: domain.total });
              return <li key={domain.slug}>
                <div className="progress-domain-heading">
                  <strong>{domain.name}</strong>
                  <span className="progress-domain-meta">
                    <span>{completedLabel}</span>
                    <strong className={domain.accuracy !== null && domain.accuracy < PASS ? 'progress-under' : undefined}>
                      {domain.accuracy === null ? t('dash.dom.noScore') : formatScore(domain.accuracy)}
                    </strong>
                  </span>
                </div>
                <progress className="progress-progress" value={domain.done} max={total}
                  aria-label={`${domain.name}: ${completedLabel}`} />
              </li>;
            })}
          </ul>
        )}
        {!!weak.length && (
          <details className="progress-details">
            <summary>{t('dash.rev.title')}</summary>
            <p>{t('dash.rev.note', { pass: PASS_PCT })}</p>
            <LessonRows items={weak} onStart={start} />
          </details>
        )}
      </ProgressSection>}

      <ProgressSection id="progress-vocabulary" title={t('voc.title')}>
        <p>{deck?.total
          ? tp('dash.kpi.learned', deck.learned, { n: formatNumber(deck.learned) }) + ' · ' + t('dash.mastery.summary', { pct: Math.round(deck.learned / deck.total * 100) })
          : deck ? t('dash.empty.words') : tp('dash.kpi.phrases', phrases, { n: formatNumber(phrases) })}</p>
        {!!deck?.total && <>
          <progress className="progress-progress" value={deck.learned} max={deck.total} aria-label={t('dash.mastery.title')} />
          <p>{deck.due ? tp('dash.review.due', deck.due, { n: formatNumber(deck.due) }) : t('dash.review.clear')}</p>
        </>}
        <div className="progress-actions">
          <button className="progress-button" onClick={onReview}>{t('dash.review.start')}</button>
          <button className="progress-link" onClick={onOpenVocabulary}>{t('progress.openVocabulary')} <span className="progress-arrow" aria-hidden="true">↗</span></button>
        </div>
      </ProgressSection>

      {!home && <ProgressSection id="progress-history" title={t('dash.rec.title')}>
        {history.length ? <LessonRows items={history} onStart={start} /> : <p>{t('dash.empty.lessons')}</p>}
        {points.length > 0 && (
          <figure className="progress-chart">
            <figcaption>{t('dash.trend.title')} · {t('dash.trend.last', { n: points.length })}</figcaption>
            <TrendChart points={points} />
          </figure>
        )}
      </ProgressSection>}
      {!home && <LearningInsights userId={userId} language={active} refreshToken={refreshToken} onReview={onReview} />}
    </div>
  );
}
