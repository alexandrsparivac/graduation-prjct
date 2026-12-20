import LessonLibrary from '../components/LessonLibrary.jsx';
import { useEffect, useId, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { supabase } from '../lib/supabase.js';
import { t, domainName, topicName, loadCatalogTranslations } from '../lib/legacy.js';
import { useI18n } from '../lib/i18n.jsx';
import { useTheme } from '../lib/useTheme.jsx';
import { resolveActiveLanguage, rememberActiveLanguage } from '../lib/lang.js';
import { topicIcon } from '../../../shared/topic-icons.js';
import { LoadingOverlay } from '../components/LoadingIndicator.jsx';
import MaterialLessonBuilder from '../components/MaterialLessonBuilder.jsx';

const iconSrc = (domain, topic) => {
  const m = topicIcon(domain, topic).match(/src="([^"]+)"/);
  return m ? m[1] : null;
};

function CatalogIcon({ name, ...props }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    {name === 'mixed' ? <><path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z"/><rect x="10" y="6" width="4" height="7" rx="2"/><path d="M8.5 11a3.5 3.5 0 0 0 7 0m-3.5 4v3m-2 0h4"/></>
      : name === 'chat' ? <path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z" />
        : name === 'practice' ? <><path d="M20 11a8 8 0 0 0-13.7-5.7L4 7.6" /><path d="M4 4v3.6h3.6" /><path d="M4 13a8 8 0 0 0 13.7 5.7L20 16.4" /><path d="M20 20v-3.6h-3.6" /></>
        : name === 'arrow' ? <path d="M5 12h14m-6-6 6 6-6 6" />
          : name === 'chevron' ? <path d="m6 9 6 6 6-6" />
            : name === 'up' ? <path d="m6 14 6-6 6 6" />
              : name === 'down' ? <path d="m6 10 6 6 6-6" />
            : <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h4" /></>}
  </svg>;
}

function TopicArtwork({ domain, topic, theme }) {
  const src = iconSrc(domain, topic);
  const [failed, setFailed] = useState(false);
  return <span className="catalog-topic-icon">
    {src && !failed ? <img src={src} alt="" loading="lazy" className={theme === 'dark' ? 'invert' : ''}
      onError={() => setFailed(true)} /> : <CatalogIcon />}
  </span>;
}

export default function Lessons({ userId, onStartLesson, variant = 'lesson', libraryOpen, onLibraryChange }) {
  if (variant === 'practice') return <Catalog variant={variant} onStartLesson={onStartLesson} />;
  return (
    <div className="grid gap-5">
      <h1 className="route-title">{t('les.page.title')}</h1>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('nav.lessons')}>
        {[false, true].map(saved => (
          <button key={String(saved)} type="button" aria-pressed={libraryOpen === saved}
            className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-semibold aria-pressed:bg-[var(--primary)] aria-pressed:text-[var(--on-primary)]"
            onClick={() => onLibraryChange(saved)}>
            {t(saved ? 'library.title' : 'library.catalog')}
          </button>
        ))}
      </div>
      {libraryOpen
        ? <LessonLibrary userId={userId} onStartLesson={onStartLesson} />
        : <Catalog variant={variant} onStartLesson={onStartLesson} />}
    </div>
  );
}

function Catalog({ onStartLesson, variant }) {
  const isPractice = variant === 'practice';
  const theme = useTheme();
  const { lang } = useI18n();
  const reducedMotion = useReducedMotion();
  const catalogId = useId();
  const [domainFilter, setDomainFilter] = useState(null);
  const [state, setState] = useState({ loading: true, error: '', items: [], active: null, level: '', userId: null });
  const [closed, setClosed] = useState(() => new Set());
  const [topicOrder, setTopicOrder] = useState({});
  const [domainOrder, setDomainOrder] = useState([]);
  const [draggedTopic, setDraggedTopic] = useState(null);
  const pageKey = isPractice ? 'practice' : 'lessons';
  const closedStoreKey = (lang) => `closedGroups:${pageKey}:${lang || ''}`;
  const orderStoreKey = (userId, language) => `lessonTopicOrder:${pageKey}:${userId}:${language || ''}`;
  const domainOrderStoreKey = (userId, language) => `lessonDomainOrder:${pageKey}:${userId}:${language || ''}`;
  const toggleGroup = (domain) => {
    setClosed((prev) => {
      const next = new Set(prev);
      if (next.has(domain)) next.delete(domain);
      else next.add(domain);
      try { localStorage.setItem(closedStoreKey(state.active), JSON.stringify([...next])); } catch { /* list still works */ }
      return next;
    });
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) return;
      void loadCatalogTranslations(supabase).catch(() => {});
      if (!alive) return;
      const langsRes = await supabase.from('user_languages').select('language_code, level').eq('user_id', user.id).order('created_at');
      const langs = langsRes.data || [];
      if (!langs.length) {
        if (alive) setState({ loading: false, error: '', items: [], active: null, level: '', userId: user.id });
        return;
      }
      const resolved = resolveActiveLanguage(langs);
      const active = resolved.language_code;
      rememberActiveLanguage(active);
      const { data, error } = await supabase
        .from('user_domains')
        .select('domain_slug, topics')
        .eq('user_id', user.id)
        .eq('language_code', active)
        .order('domain_slug');
      if (!alive) return;
      if (error) {
        setState({ loading: false, error: error.message, items: [], active: null, level: '' });
        return;
      }
      const items = (data || [])
        .flatMap((d) => (d.topics || []).map((topic) => ({ domain: d.domain_slug, topic })));
      let restored = [];
      try { restored = JSON.parse(localStorage.getItem(closedStoreKey(active)) || '[]'); } catch { /* start open */ }
      let restoredOrder = {};
      try { restoredOrder = JSON.parse(localStorage.getItem(orderStoreKey(user.id, active)) || '{}'); } catch { /* use catalog order */ }
      let restoredDomainOrder = [];
      try { restoredDomainOrder = JSON.parse(localStorage.getItem(domainOrderStoreKey(user.id, active)) || '[]'); } catch { /* use catalog order */ }
      if (alive) setClosed(new Set(Array.isArray(restored) ? restored : []));
      setTopicOrder(restoredOrder && typeof restoredOrder === 'object' ? restoredOrder : {});
      setDomainOrder(Array.isArray(restoredDomainOrder) ? restoredDomainOrder : []);
      setState({ loading: false, error: '', items, active, level: resolved.level, userId: user.id });
    })();
    return () => { alive = false; };
  }, []);

  if (state.loading) return <LoadingOverlay />;
  if (state.error) return <p className="text-sm text-[var(--danger-text)]">{state.error}</p>;
  if (!state.items.length) return <p className="text-sm text-[var(--text-secondary)]">{t('les.page.empty')}</p>;

  const byDomain = [];
  for (const item of state.items) {
    let group = byDomain.find((g) => g.domain === item.domain);
    if (!group) {
      group = { domain: item.domain, topics: [] };
      byDomain.push(group);
    }
    group.topics.push(item.topic);
  }
  const collator = new Intl.Collator(lang, { numeric: true, sensitivity: 'base' });
  byDomain.sort((a, b) => collator.compare(domainName(a.domain), domainName(b.domain)));
  const savedDomainSet = new Set(domainOrder);
  const orderedDomains = [
    ...domainOrder.filter((domain) => byDomain.some((group) => group.domain === domain)),
    ...byDomain
      .filter((group) => !savedDomainSet.has(group.domain))
      .sort((a, b) => collator.compare(domainName(a.domain), domainName(b.domain)))
      .map((group) => group.domain),
  ];
  byDomain.sort((a, b) => orderedDomains.indexOf(a.domain) - orderedDomains.indexOf(b.domain));
  byDomain.forEach((group) => {
    const saved = Array.isArray(topicOrder[group.domain]) ? topicOrder[group.domain] : [];
    const savedSet = new Set(saved);
    group.topics = [
      ...saved.filter((topic) => group.topics.includes(topic)),
      ...group.topics
        .filter((topic) => !savedSet.has(topic))
        .sort((a, b) => collator.compare(topicName(group.domain, a), topicName(group.domain, b))),
    ];
  });

  const moveTopic = (domain, sourceTopic, targetTopic) => {
    if (sourceTopic === targetTopic) return;
    const current = byDomain.find((group) => group.domain === domain)?.topics || [];
    const sourceIndex = current.indexOf(sourceTopic);
    const targetIndex = current.indexOf(targetTopic);
    if (sourceIndex === -1 || targetIndex === -1) return;

    const nextTopics = [...current];
    nextTopics.splice(sourceIndex, 1);
    nextTopics.splice(sourceIndex < targetIndex ? targetIndex - 1 : targetIndex, 0, sourceTopic);
    const nextOrder = { ...topicOrder, [domain]: nextTopics };
    setTopicOrder(nextOrder);
    try {
      localStorage.setItem(orderStoreKey(state.userId, state.active), JSON.stringify(nextOrder));
    } catch { /* retain the order for the current view */ }
  };

  const shiftDomain = (domain, direction) => {
    const current = byDomain.map((group) => group.domain);
    const index = current.indexOf(domain);
    const targetIndex = index + direction;
    if (index === -1 || targetIndex < 0 || targetIndex >= current.length) return;
    [current[index], current[targetIndex]] = [current[targetIndex], current[index]];
    setDomainOrder(current);
    try {
      localStorage.setItem(domainOrderStoreKey(state.userId, state.active), JSON.stringify(current));
    } catch { /* retain the order for the current view */ }
  };

  const dragProps = (domain, topic) => ({
    draggable: true,
    onDragStart: () => setDraggedTopic({ domain, topic }),
    onDragEnd: () => setDraggedTopic(null),
    onDragOver: (event) => event.preventDefault(),
    onDrop: (event) => {
      event.preventDefault();
      if (draggedTopic?.domain === domain) moveTopic(domain, draggedTopic.topic, topic);
      setDraggedTopic(null);
    },
  });

  return (
    <div className={`topic-catalog ${isPractice ? 'topic-catalog--practice' : 'topic-catalog--lessons'}`}>
      <div className="catalog-toolbar">
        <div className="catalog-filters" role="group" aria-label={t('ob.s3.h1')}>
          {[{ domain: null, topics: state.items }, ...byDomain].map((group) => (
            <button key={group.domain || 'all'} type="button" aria-pressed={domainFilter === group.domain}
              onClick={() => setDomainFilter(group.domain)} className="catalog-filter">
              {group.domain ? domainName(group.domain) : t('les.page.filter.all')}
              <span className="catalog-filter-count">{group.topics.length}</span>
            </button>
          ))}
        </div>
      </div>

      {!isPractice && !state.loading && <MaterialLessonBuilder
        items={state.items} language={state.active} level={state.level} onStartLesson={onStartLesson} />}
      <div className="catalog-groups">
        {byDomain.map((group) => {
          if (domainFilter && domainFilter !== group.domain) return null;
          const isOpen = !closed.has(group.domain);
          const groupId = `${catalogId}-${group.domain}`;
          return (
            <motion.section key={group.domain} className="catalog-group" aria-labelledby={`${groupId}-title`}
              initial={reducedMotion ? false : { opacity: 0.7 }} animate={{ opacity: 1 }}
              transition={{ duration: reducedMotion ? 0 : 0.16 }}>
              <header className="catalog-group-heading">
                <h2 id={`${groupId}-title`}>
                  <button type="button" onClick={() => toggleGroup(group.domain)} aria-expanded={isOpen}
                    aria-controls={groupId} className="catalog-group-toggle">
                    <span>{domainName(group.domain)}</span>
                    <CatalogIcon name="chevron" className={isOpen ? 'catalog-chevron-open' : ''} />
                  </button>
                </h2>
                <div className="catalog-group-reorder" aria-label={`${t('common.order')}: ${domainName(group.domain)}`}>
                  <button type="button" className="catalog-group-arrow" disabled={byDomain.indexOf(group) === 0}
                    onClick={() => shiftDomain(group.domain, -1)} aria-label={`${t('domain.move.up')}: ${domainName(group.domain)}`}>
                    <CatalogIcon name="up" />
                  </button>
                  <button type="button" className="catalog-group-arrow" disabled={byDomain.indexOf(group) === byDomain.length - 1}
                    onClick={() => shiftDomain(group.domain, 1)} aria-label={`${t('domain.move.down')}: ${domainName(group.domain)}`}>
                    <CatalogIcon name="down" />
                  </button>
                </div>
              </header>

              <div id={groupId} hidden={!isOpen}>
                {isOpen && <div className={isPractice ? 'catalog-practice-list' : 'catalog-lesson-grid'}>
                  {group.topics.map((topic) => {
                    const name = topicName(group.domain, topic);
                    const params = { lang: state.active, domain: group.domain, topic, level: state.level };
                    return (
                      <button key={topic} type="button" {...dragProps(group.domain, topic)}
                        className={`catalog-practice-row ${draggedTopic?.topic === topic && draggedTopic?.domain === group.domain ? 'opacity-50' : ''}`}
                        aria-label={`${isPractice ? t('les.beginPractice') : t('les.begin')}: ${name}`}
                        onClick={() => onStartLesson(params)}>
                        <TopicArtwork domain={group.domain} topic={topic} theme={theme} />
                        <span className="catalog-practice-title">{name}</span>
                        <span className="catalog-card-arrow" aria-hidden="true"><CatalogIcon name="arrow" /></span>
                      </button>
                    );
                  })}
                </div>}
              </div>
            </motion.section>
          );
        })}
      </div>
    </div>
  );
}
