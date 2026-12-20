import { useEffect, useMemo, useState } from 'react';
import { loadMistakes, recordMistakeAttempt } from '../../../shared/mistakes.js';
import { supabase } from '../lib/supabase.js';
import { t } from '../lib/legacy.js';
import { useToast } from '../components/ui.jsx';

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const CATEGORIES = ['grammar', 'vocabulary', 'reading', 'listening', 'comprehension', 'other'];
const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase()
  .replace(/[^\p{L}\p{N}\s']/gu, '').replace(/\s+/g, ' ').trim();

export default function MistakeReview({ user, onStartLesson }) {
  const [toast, toastNode] = useToast();
  const [language, setLanguage] = useState('');
  const [level, setLevel] = useState('');
  const [category, setCategory] = useState('');
  const [includeResolved, setIncludeResolved] = useState(false);
  const [mistakes, setMistakes] = useState([]);
  const [answers, setAnswers] = useState({});
  const [results, setResults] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [generating, setGenerating] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    loadMistakes(supabase, { userId: user.id, language, level, category, includeResolved: true })
      .then(rows => {
        if (!active) return;
        setMistakes(rows);
        setAnswers({});
        setResults({});
        setLoading(false);
      })
      .catch(err => {
        if (!active) return;
        setError(err?.message || t('common.failed'));
        setLoading(false);
      });
    return () => { active = false; };
  }, [user.id, language, level, category, reload]);

  useEffect(() => {
    const refresh = () => setReload(value => value + 1);
    window.addEventListener('ld:mistakes-updated', refresh);
    return () => window.removeEventListener('ld:mistakes-updated', refresh);
  }, []);

  const visible = useMemo(() => mistakes.filter(row => includeResolved || !row.resolved), [mistakes, includeResolved]);
  const unresolvedCount = mistakes.filter(row => !row.resolved).length;
  const resolvedCount = mistakes.length - unresolvedCount;

  const submit = async row => {
    const answer = String(answers[row.id] || '').trim();
    if (!answer) {
      toast(t('mistakes.answerRequired'), 'error');
      return;
    }
    const correct = normalize(answer) === normalize(row.correct_answer);
    try {
      const state = await recordMistakeAttempt(supabase, {
        lessonId: row.lesson_id,
        category: row.category,
        question: row.question,
        options: row.options || [],
        userAnswer: answer,
        correctAnswer: row.correct_answer,
        explanation: row.explanation || '',
        isCorrect: correct,
      });
      setResults(current => ({
        ...current,
        [row.id]: { correct, resolved: Boolean(state?.resolved), streak: state?.correct_streak || 0 },
      }));
      setAnswers(current => ({ ...current, [row.id]: '' }));
      setMistakes(current => current.map(item => item.id === row.id ? {
        ...item,
        user_answer: answer,
        wrong_count: correct ? item.wrong_count : item.wrong_count + 1,
        correct_streak: state?.correct_streak || 0,
        resolved: Boolean(state?.resolved),
      } : item));
      window.dispatchEvent(new Event('ld:mistakes-updated'));
    } catch (err) {
      toast(err?.message || t('mistakes.saveFailed'), 'error');
    }
  };

  const generateSimilar = async row => {
    if (generating) return;
    setGenerating(row.id);
    try {
      const { data: lesson, error: lessonError } = await supabase.from('lessons')
        .select('domain_slug, topic, language_code, level')
        .eq('id', row.lesson_id).single();
      if (lessonError) throw lessonError;
      if (!lesson?.domain_slug || !lesson?.topic) throw new Error(t('mistakes.lessonUnavailable'));
      onStartLesson({
        lang: lesson.language_code || row.language_code,
        domain: lesson.domain_slug,
        topic: lesson.topic,
        level: lesson.level || row.level,
        focusMistake: {
          category: row.category,
          question: row.question,
          correctAnswer: row.correct_answer,
          explanation: row.explanation || '',
        },
      });
    } catch (err) {
      toast(err?.message || t('mistakes.similarFailed'), 'error');
    } finally {
      setGenerating('');
    }
  };

  return (
    <section className="grid gap-4" aria-labelledby="mistakes-title">
      {toastNode}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 id="mistakes-title" className="text-xl font-semibold">{t('mistakes.title')}</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {t('mistakes.stats', { open: unresolvedCount, resolved: resolvedCount })}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
          <input type="checkbox" checked={includeResolved} onChange={event => setIncludeResolved(event.target.checked)} />
          {t('mistakes.includeResolved')}
        </label>
      </header>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="grid gap-1 text-xs text-[var(--text-secondary)]">
          {t('mistakes.filter.language')}
          <select value={language} onChange={event => setLanguage(event.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm text-[var(--text)]">
            <option value="">{t('mistakes.filter.all')}</option>
            {[...new Set(mistakes.map(row => row.language_code))].sort().map(code => <option key={code} value={code}>{code.toUpperCase()}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-[var(--text-secondary)]">
          {t('mistakes.filter.level')}
          <select value={level} onChange={event => setLevel(event.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm text-[var(--text)]">
            <option value="">{t('mistakes.filter.all')}</option>
            {LEVELS.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-[var(--text-secondary)]">
          {t('mistakes.filter.category')}
          <select value={category} onChange={event => setCategory(event.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm text-[var(--text)]">
            <option value="">{t('mistakes.filter.all')}</option>
            {CATEGORIES.map(value => <option key={value} value={value}>{t(`mistakes.category.${value}`)}</option>)}
          </select>
        </label>
      </div>
      {loading && <p role="status" className="text-sm text-[var(--text-secondary)]">{t('common.loading')}</p>}
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger-text)]">
        <span>{error}</span><button type="button" onClick={() => setReload(value => value + 1)} className="font-semibold underline">{t('progress.retry')}</button>
      </div>}
      {!loading && !error && !visible.length && <p className="rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-4 text-sm text-[var(--text-secondary)]">{t('mistakes.empty')}</p>}
      <div className="grid gap-3">
        {visible.map(row => {
          const result = results[row.id];
          const choices = Array.isArray(row.options) ? row.options : [];
          return (
            <article key={row.id} className="grid gap-3 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-tertiary)]">
                <span>{row.language_code.toUpperCase()} · {row.level}</span>
                <span aria-hidden="true">·</span>
                <span>{t(`mistakes.category.${row.category}`)}</span>
                <span aria-hidden="true">·</span>
                <span>{t('mistakes.wrongCount', { count: row.wrong_count })}</span>
                {row.resolved && <span className="rounded-md bg-[var(--ok-bg)] px-2 py-1 text-[var(--ok-text)]">{t('mistakes.resolved')}</span>}
              </div>
              <p className="font-medium" lang={row.language_code} dir="auto">{row.question}</p>
              <div className="text-sm text-[var(--text-secondary)]">
                {t('mistakes.lastAnswer')}: <span lang={row.language_code} dir="auto">{row.user_answer}</span>
              </div>
              {choices.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {choices.map((choice, index) => (
                    <button key={`${row.id}:${index}`} type="button" disabled={Boolean(result)}
                      aria-pressed={answers[row.id] === choice}
                      onClick={() => setAnswers(current => ({ ...current, [row.id]: choice }))}
                      className={`rounded-lg border px-3 py-2 text-left text-sm ${answers[row.id] === choice ? 'border-[var(--primary)] bg-[var(--fill)]' : 'border-[var(--border)] hover:border-[var(--primary)]'}`}>
                      {choice}
                    </button>
                  ))}
                </div>
              ) : (
                <input type="text" value={answers[row.id] || ''} disabled={Boolean(result)}
                  onChange={event => setAnswers(current => ({ ...current, [row.id]: event.target.value }))}
                  onKeyDown={event => { if (event.key === 'Enter' && !result) void submit(row); }}
                  aria-label={t('mistakes.answer')} placeholder={t('mistakes.answer')}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-3 py-2 text-sm" />
              )}
              {result && <div role="status" className={`grid gap-1 text-sm ${result.correct ? 'text-[var(--ok-text)]' : 'text-[var(--danger-text)]'}`}>
                <p>{t(result.correct ? 'mistakes.correct' : 'mistakes.incorrect')}</p>
                {!result.correct && <p>{t('mistakes.correctAnswer')}: <strong lang={row.language_code} dir="auto">{row.correct_answer}</strong></p>}
                {row.explanation && <p className="text-[var(--text-secondary)]">{row.explanation}</p>}
                {result.correct && !result.resolved && !row.resolved && <p className="text-[var(--text-secondary)]">{t('mistakes.correctStreak', { count: result.streak })}</p>}
                {!result.resolved && <button type="button" onClick={() => setResults(current => {
                  const next = { ...current };
                  delete next[row.id];
                  return next;
                })} className="mt-1 w-fit font-semibold underline">{t('mistakes.tryAgain')}</button>}
              </div>}
              <button type="button" disabled={Boolean(generating) || !onStartLesson}
                onClick={() => void generateSimilar(row)}
                className="w-fit rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-semibold disabled:opacity-50">
                {generating === row.id ? t('mistakes.generatingSimilar') : t('mistakes.generateSimilar')}
              </button>
              {!result && <button type="button" onClick={() => void submit(row)}
                className="w-fit rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--on-primary)]">{t('mistakes.check')}</button>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
