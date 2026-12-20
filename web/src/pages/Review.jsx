import { createReviewQueue } from '../../../shared/review-queue.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import {
  t, tp, topicName, loadCatalogTranslations,
  loadCards, gradeCard, practiceSession, GOOD,
  speechRate,
} from '../lib/legacy.js';
import { speak, stopSpeaking, toLocale, ttsSupported } from '../lib/speech.js';
import { resolveActiveLanguage, rememberActiveLanguage } from '../lib/lang.js';
import { useToast } from '../components/ui.jsx';
import { LoadingOverlay } from '../components/LoadingIndicator.jsx';
import MistakeReview from './MistakeReview.jsx';

export default function Review({ user, onExit, onStartLesson, initialMode = 'srs' }) {
  const [mode, setMode] = useState(initialMode);
  return (
    <div className="grid gap-4">
      <h1 className="route-title">{t('dash.review.start')}</h1>
      <div role="group" aria-label={t('rev.page.queue')} className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={mode === 'srs'} onClick={() => setMode('srs')}
          className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm aria-pressed:border-[var(--primary)] aria-pressed:bg-[var(--fill)] aria-pressed:text-[var(--primary)]">{t('rev.page.queue')}</button>
        <button type="button" aria-pressed={mode === 'mistakes'} onClick={() => setMode('mistakes')}
          className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm aria-pressed:border-[var(--primary)] aria-pressed:bg-[var(--fill)] aria-pressed:text-[var(--primary)]">{t('mistakes.title')}</button>
      </div>
      {mode === 'mistakes' ? <MistakeReview user={user} onStartLesson={onStartLesson} /> : <SrsReview user={user} onExit={onExit} />}
    </div>
  );
}

function SrsReview({ user, onExit }) {
  const [toast, toastNode] = useToast();
  const [phase, setPhase] = useState('loading');
  const [cards, setCards] = useState([]);
  const [queue, setQueue] = useState([]);
  const [done, setDone] = useState(0);
  const [leftOver, setLeftOver] = useState(0);
  const [revealed, setRevealed] = useState([]);
  const [saving, setSaving] = useState(0);
  const [pendingCards, setPendingCards] = useState(0);
  const reviewedTerms = useRef(new Set());
  const [language, setLanguage] = useState('en');
  const reviewQueue = useRef(null);
  const installQueue = (items) => {
    reviewQueue.current?.dispose();
    reviewQueue.current = createReviewQueue(items, {
      save: card => gradeCard(supabase, {userId:user.id, language:languageRef.current, card, quality:GOOD}),
      onChange: snapshot => { setQueue(snapshot.queue); setDone(snapshot.done); setSaving(snapshot.pending); setPendingCards(snapshot.pendingCards); },
      onResult: updates => {
        for (const term of updates.keys()) reviewedTerms.current.add(term);
        setCards(all => all.map(card => updates.has(card.term) ? {...card,...updates.get(card.term)} : card));
      },
      onError: () => toast(t('rev.saveFailed'), 'error'),
      onSettled: () => window.dispatchEvent(new Event('ld:review-updated')),
    });
  };
  const languageRef = useRef('en');
  const current = queue[0] || null;

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: userLangs, error: languageError } = await supabase.from('user_languages')
        .select('language_code, level').eq('user_id', user.id);
      if (!alive) return;
      if (languageError) throw languageError;
      if (!userLangs?.length) {
        onExit('onboarding');
        return;
      }
      let lang = resolveActiveLanguage(userLangs)?.language_code;
      if (!lang) {
        onExit('onboarding');
        return;
      }
      rememberActiveLanguage(lang);
      languageRef.current = lang;
      setLanguage(lang);
      void loadCatalogTranslations(supabase).catch(() => {});
      if (!alive) return;
      try {
        const { cards: all } = await loadCards(supabase, { userId: user.id, language: lang });
        if (!alive) return;
        setCards(all);
        reviewedTerms.current = new Set();
        const s = practiceSession(all);
        installQueue(s.cards);
        setQueue(s.cards.slice());
        setLeftOver(s.remaining);
        setDone(0);
        setRevealed([]);
        setPhase(all.length ? 'ready' : 'empty');
      } catch (err) {
        if (!alive) return;
        setPhase('error');
      }
    })().catch(() => { if (alive) setPhase('error'); });
    return () => { alive = false; reviewQueue.current?.dispose(); stopSpeaking(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const startSitting = useCallback(() => {
    const s = practiceSession(cards.filter(card => !reviewedTerms.current.has(card.term)));
    installQueue(s.cards);
    setQueue(s.cards.slice());
    setLeftOver(s.remaining);
    setDone(0);
    setRevealed([]);
  }, [cards]);

  const nextCard = useCallback(() => {
    stopSpeaking();
    if (reviewQueue.current?.advance()) setRevealed([]);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.matches('input, textarea, select')) return;
      if (!current) return;
      const onButton = e.target.matches('button');
      if (!onButton && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault();
        const firstUnrevealed = [0, 1, 2].find((index) => queue[index] && !revealed.includes(index));
        if (firstUnrevealed !== undefined) setRevealed((items) => [...items, firstUnrevealed]);
        return;
      }
      if (!onButton && e.key === 'ArrowRight') {
        e.preventDefault();
        nextCard();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [current, queue, revealed, nextCard]);

  if (phase === 'loading') return <LoadingOverlay />;
  if (phase === 'error') return <div role="alert" className="mx-auto grid min-h-[35vh] w-full max-w-3xl place-content-center rounded-2xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-8 text-center text-sm text-[var(--danger-text)]">{t('dash.widgets.saveFailed')}</div>;
  if (phase === 'empty' || cards.length === 0) {
    return (
      <ReviewAvailability total={0} onExit={onExit} />
    );
  }

  if (!current && saving > 0) return <p role="status" className="py-4 text-sm text-[var(--text-secondary)]">{t('common.saving')}</p>;

  if (!current) {
    if (!done) {
      return <ReviewAvailability total={cards.length} onExit={onExit} />;
    }
    return <ReviewComplete done={done} leftOver={leftOver} onContinue={startSitting} onExit={onExit} />;
  }

  const total = done + queue.length + pendingCards;
  const visibleCards = queue.slice(0, 3);
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className="grid w-full gap-5 sm:gap-6">
      {toastNode}
      <div className="grid gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">{t('rev.page.queue')}</p>
          <span className="text-xs font-medium tabular-nums text-[var(--text-secondary)]">{t('rev.progress', { done, total })}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-lg bg-[var(--fill-strong)]" role="progressbar" aria-label={t('dash.review.title')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct}>
          <div className="review-progress-fill h-full rounded-lg bg-[var(--primary)]" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      </div>
      <p className="text-sm text-[var(--text-secondary)]">{t('rev.recall')}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibleCards.map((card, index) => {
          const isRevealed = revealed.includes(index);
          return (
            <article key={card.term}
              className={`review-card surface-enter grid min-h-60 content-start gap-3 rounded-2xl border p-5 transition-colors duration-100 sm:p-5 ${isRevealed ? 'border-[var(--primary)] bg-[var(--fill)] shadow-sm' : 'border-[var(--border-secondary)] bg-[var(--bg-container)] hover:border-[var(--primary)] hover:shadow-sm'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-[var(--fill)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)]">{t('rev.kind.' + (card.kind || 'word'))}</span>
                  {card.topic && <span className="truncate text-[11px] text-[var(--text-tertiary)]">{topicName(card.domain_slug, card.topic)}</span>}
                </div>
                {ttsSupported && <button onClick={() => speak(card.term, toLocale(language), { rate: speechRate() })} title={t('rev.listen')} aria-label={t('rev.listen')}
                  className="grid h-8 w-8 flex-none place-items-center rounded-lg border border-[var(--border-secondary)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text)]">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>
                </button>}
              </div>
              <button onClick={() => setRevealed((items) => items.includes(index) ? items : [...items, index])} aria-expanded={isRevealed}
                className="grid min-h-28 content-start gap-2 text-left" lang={language} dir="auto">
                {!isRevealed ? <><span className="text-lg font-bold leading-snug">{card.term}</span><span className="text-xs font-medium text-[var(--text-tertiary)]">{t('rev.reveal')}</span></> : <>
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">{card.term}</span>
                  <span className="text-xl font-bold leading-snug">{card.translation}</span>
                  {card.example && <span className="border-t border-[var(--border-secondary)] pt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{card.example}</span>}
                </>}
              </button>
            </article>
          );
        })}
      </div>
      <div className="flex justify-center pt-1">
        <button onClick={nextCard} aria-busy={saving > 0} className="flex min-h-11 min-w-40 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-6 py-2.5 text-sm font-semibold text-[var(--on-primary)] transition-[opacity,transform] duration-200 hover:opacity-90 active:scale-[0.98]">
          {t('les.continue')} <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  );
}

export function ReviewComplete({ done, leftOver, onContinue, onExit }) {
  const more = leftOver > 0;
  return (
      <section className="review-complete-wrap" aria-labelledby="review-complete-title">
        <div className="review-complete-card app-card surface-enter">
          <span className="review-complete-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 12 4 4 8-8" /></svg>
          </span>
          <div className="grid gap-2">
            <h1 id="review-complete-title">{t('rev.done.title')}</h1>
            <p>{tp('rev.done.body', done, { n: done })}</p>
          </div>
          <div className="review-complete-actions">
            {more && <button onClick={onContinue} className="bg-[var(--primary)] text-[var(--on-primary)] hover:opacity-90">
              {tp('rev.done.more', leftOver, { n: leftOver })}
            </button>}
            <button onClick={() => onExit('dashboard')}
              className={more ? 'border border-[var(--border)] bg-[var(--bg-container)] text-[var(--text)] hover:bg-[var(--fill)]' : 'bg-[var(--primary)] text-[var(--on-primary)] hover:opacity-90'}>
              {t('rev.toDashboard')}
            </button>
          </div>
        </div>
      </section>
  );
}

function ReviewAvailability({ total, onExit }) {
  const body = total ? t('dash.review.clear') : t('rev.empty.none');
  // Compact, one-card empty state: everything on a single laconic row.
  return (
    <section className="page-section mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-2xl border border-[var(--border-secondary)] bg-[var(--bg-container)] px-5 py-4">
      <div className="grid min-w-0 gap-0.5">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-bold tracking-tight">
          {t('rev.empty.title')}
          <span className="font-semibold tabular-nums text-[var(--text-secondary)]">
            0 {tp('dash.review.of', total, { n: new Intl.NumberFormat().format(total) })}
          </span>
        </p>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{body}</p>
      </div>
      <button onClick={() => onExit('dashboard')} className="shrink-0 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--on-primary)] transition-opacity hover:opacity-90">
        {t('rev.toDashboard')}
      </button>
    </section>
  );
}
