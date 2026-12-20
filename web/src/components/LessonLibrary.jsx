import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { domainName, fetchAllRows, getLang, languageName, latestLessonDrafts, t, topicName } from '../lib/legacy.js';
import { listDeviceLessons } from '../../../shared/device-lessons.js';

const fields = 'id,language_code,domain_slug,topic,level,native_language,created_at,title:content->>title';
const FAVORITE_ICON = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-4-6 4z" /></svg>;

async function accountLessons(userId) {
  const query = (table, columns, owner, order) => fetchAllRows(
    supabase.from(table).select(columns, { count: 'exact' }).eq(owner, userId).order(order)
  );
  const results = await Promise.allSettled([
    query('lessons', fields, 'created_by', 'id'),
    query('lesson_localizations', 'lesson_id,native_language,created_at,title:content->>title,lessons(' + fields + ')', 'created_by', 'lesson_id'),
    query('user_progress', 'lesson_id,completed_at,resume_updated_at,resume_state,native:lesson_variant->>native_language,title:lesson_variant->content->>title,lessons(' + fields + ')', 'user_id', 'lesson_id'),
    fetchAllRows(supabase.from('user_lesson_favorites')
      .select('lesson_id,native_language,created_at,lessons(' + fields + ')', { count: 'exact' })
      .eq('user_id', userId).order('created_at', { ascending: false })),
  ]);
  const [created, translated, progress, favorites] = results.map(result => result.value || []);
  const entries = new Map();
  function add(row, native, title, date, isFavorite = false) {
    if (!row?.id) return;
    const savedNative = native || row.native_language || getLang();
    const key = row.id + ':' + savedNative;
    const existing = entries.get(key);
    entries.set(key, {
      title: title || existing?.title || row.title, date: date || existing?.date || row.created_at,
      isFavorite: isFavorite || existing?.isFavorite || false,
      params: { lang: row.language_code, domain: row.domain_slug, topic: row.topic, level: row.level,
        savedNative, savedId: row.id, savedSource: 'account' },
    });
  }
  for (const row of created) add(row);
  for (const row of translated) add(row.lessons, row.native_language, row.title, row.created_at);
  for (const row of progress) add(row.lessons, row.native || row.resume_state?.nativeLanguage,
    row.title, row.resume_updated_at || row.completed_at);
  for (const row of favorites) add(row.lessons, row.native_language, null, row.created_at, true);
  return { entries: [...entries.values()], progress, failed: results.some(result => result.status === 'rejected') };
}

export default function LessonLibrary({ userId, onStartLesson }) {
  const [query, setQuery] = useState('');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [account, setAccount] = useState(null);
  const [local] = useState(() => {
    try { return listDeviceLessons(userId); } catch { return []; }
  });
  useEffect(() => {
    let active = true;
    const load = () => accountLessons(userId).then(result => { if (active) setAccount(result); })
      .catch(() => { if (active) setAccount({ failed: true, entries: [] }); });
    void load();
    window.addEventListener('ld:lesson-favorites-updated', load);
    return () => { active = false; window.removeEventListener('ld:lesson-favorites-updated', load); };
  }, [userId]);
  const drafts = new Map(latestLessonDrafts(userId, account?.progress).map(d => [d.lessonId, d]));
  const search = query.trim().toLocaleLowerCase();
  const items = [...local, ...(account?.entries || [])].map(item => {
    const { lang, level, domain, topic, savedId, savedNative } = item.params;
    const draft = drafts.get(savedId);
    const resume = draft?.nativeLanguage === savedNative;
    const info = [languageName(lang), level, domainName(domain), topicName(domain, topic)].join(' · ');
    return { ...item, info, resume, date: resume ? draft.updatedAt : item.date };
  }).filter(item => (!favoriteOnly || item.isFavorite)
    && [item.title, item.info].join(' ').toLocaleLowerCase().includes(search))
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));

  return (
    <section className="grid gap-3" aria-label={t('library.title')}>
      <input type="search" className="rounded-xl border border-[var(--border)] bg-[var(--bg-container)] px-4 py-3 text-sm"
        value={query} onChange={event => setQuery(event.target.value)}
        aria-label={t('les.page.search')} placeholder={t('les.page.search')} />
      <button type="button" aria-pressed={favoriteOnly} onClick={() => setFavoriteOnly(value => !value)}
        className="w-fit rounded-lg border border-[var(--border)] px-3 py-2 text-sm aria-pressed:border-[var(--primary)] aria-pressed:bg-[var(--fill)] aria-pressed:text-[var(--primary)]">
        {t(favoriteOnly ? 'library.favorite.showAll' : 'library.favorite.show')}
      </button>
      {!account && <p role="status">{t('admin.users.loading')}</p>}
      {account?.failed && <p role="alert">{t('library.offline')}</p>}
      {account && !items.length && <p>{t(favoriteOnly ? 'library.favorite.empty' : search ? 'les.page.empty' : 'library.empty')}</p>}
      {items.map(({ params, title, info, date, resume, isFavorite }) => (
        <button key={params.savedId + ':' + params.savedNative} type="button" onClick={() => onStartLesson(params)}
          className="grid gap-1 rounded-2xl border border-[var(--border)] bg-[var(--bg-container)] p-4 text-start hover:border-[var(--primary)]">
          <span className="text-xs text-[var(--text-secondary)]">
            {t(params.savedSource === 'device' ? 'library.device' : 'library.account')}
            {date && ' · ' + new Date(date).toLocaleString(getLang(), { dateStyle: 'medium', timeStyle: 'short' })}
          </span>
          <strong className="flex items-center justify-between gap-3">
            <span>{title || topicName(params.domain, params.topic)}</span>
            {isFavorite && <span title={t('library.favorite.add')} className="text-[var(--primary)]">{FAVORITE_ICON}</span>}
          </strong>
          <span className="text-sm text-[var(--text-secondary)]">{info}</span>
          {resume && <span className="text-sm font-semibold text-[var(--primary)]">{t('dash.resume')} →</span>}
        </button>
      ))}
    </section>
  );
}
