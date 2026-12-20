import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { t } from '../lib/legacy.js';

export default function HomeLearningRecommendations({ userId, onOpenReview }) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: queryError } = await supabase.from('user_mistakes')
      .select('id,language_code,level,category,question,wrong_count')
      .eq('user_id', userId).eq('resolved', false)
      .order('updated_at', { ascending: false }).limit(3);
    if (queryError) {
      setError(queryError.message);
      setLoading(false);
      return;
    }
    setRows(data || []);
    setLoading(false);
  }, [userId]);

  useEffect(() => { void load(); }, [load, retry]);
  useEffect(() => {
    const refresh = () => setRetry(value => value + 1);
    window.addEventListener('ld:mistakes-updated', refresh);
    return () => window.removeEventListener('ld:mistakes-updated', refresh);
  }, []);

  if (!loading && !error && !rows.length) return null;
  return (
    <section aria-labelledby="home-recommendations-title" className="mb-4 grid gap-3 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="home-recommendations-title" className="text-sm font-semibold">{t('home.recommendations')}</h2>
          <p className="text-xs text-[var(--text-secondary)]">{t('home.recommendationsSubtitle')}</p>
        </div>
        {!loading && !error && rows.length > 0 && <button type="button" onClick={onOpenReview}
          className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold">{t('home.reviewMistakes')}</button>}
      </header>
      {loading && <p role="status" className="text-sm text-[var(--text-secondary)]">{t('common.loading')}</p>}
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--danger-text)]">
        <span>{t('home.recommendationsUnavailable')}</span>
        <button type="button" onClick={() => setRetry(value => value + 1)} className="font-semibold underline">{t('progress.retry')}</button>
      </div>}
      {!loading && !error && <ul className="grid gap-2">
        {rows.map(row => <li key={row.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-md bg-[var(--fill)] px-2 py-1 text-xs">{row.language_code.toUpperCase()} · {row.level}</span>
          <span>{t(`mistakes.category.${row.category}`)}</span>
          <span className="min-w-0 flex-1 truncate text-[var(--text-secondary)]" lang={row.language_code} dir="auto">{row.question}</span>
        </li>)}
      </ul>}
    </section>
  );
}
