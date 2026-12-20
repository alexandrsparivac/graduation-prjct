import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import Lessons from './Lessons.jsx';
import { supabase } from '../lib/supabase.js';
import { languageName, domainName, topicName, langMeta, t } from '../lib/legacy.js';
import { useI18n } from '../lib/i18n.jsx';
import { speak, stopSpeaking, toLocale } from '../lib/speech.js';
import { LoadingOverlay } from '../components/LoadingIndicator.jsx';
import { isAiQuotaReached, markAiQuotaReached } from '../lib/ai-quota.js';

const SpeakerIcon = (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13"/></svg>
);
const ArrowIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
);

function ScoreRing({ score }) {
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  return (
    <span className="relative grid h-14 w-14 flex-none place-items-center" role="img" aria-label={`${score}%`}>
      <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90">
        <circle cx="28" cy="28" r={radius} fill="none" stroke="var(--fill-strong)" strokeWidth="6" />
        <motion.circle
          cx="28" cy="28" r={radius} fill="none" stroke="var(--primary)" strokeWidth="6" strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - Math.min(100, Math.max(0, score)) / 100) }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span className="absolute text-xs font-bold tabular-nums">{score}</span>
    </span>
  );
}

function PracticeAnswer({ item, locale, selected, interfaceLang, history, turn, onEvaluated }) {
  const [answer, setAnswer] = useState('');
  const [evaluation, setEvaluation] = useState(null);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => stopSpeaking, []);
  const evaluate = async () => {
    if (!answer.trim() || evaluating) return;
    if (isAiQuotaReached(t('les.quota'))) return;
    setEvaluating(true);
    setError('');
    setEvaluation(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('unauthorized');
      const response = await fetch('/api/practice/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          language: languageName(selected.lang, 'en'), domain: domainName(selected.domain),
          topic: topicName(selected.domain, selected.topic), level: selected.level,
          languageCode: selected.lang, domainSlug: selected.domain, topicKey: selected.topic,
          nativeLanguage: langMeta(interfaceLang)?.label || interfaceLang, nativeLanguageCode: interfaceLang,
          question: item.question, criteria: item.criteria, answer: answer.trim(), history, turn,
        }),
        signal: AbortSignal.timeout(60_000),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.evaluation) {
        if (payload.quota || payload.error === 'practice_quota') {
          markAiQuotaReached(t('les.quota'));
          throw new Error('quota');
        }
        if (payload.error === 'practice_not_configured') throw new Error('not_configured');
        throw new Error('evaluation');
      }
      setEvaluation(payload.evaluation);
      onEvaluated?.(payload.evaluation, answer.trim());
    } catch (err) {
      if (err.message !== 'quota') setError(err.message === 'not_configured' ? t('pron.aiNotConfigured') : t('pron.analysisFailed'));
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="grid gap-4">
      {evaluation ? (
        <motion.div
          initial={{ opacity: 0.7 }} animate={{ opacity: 1 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="grid gap-4" role="status" aria-label={`${evaluation.score}%`}
        >
          <div className="flex items-center gap-4 rounded-2xl bg-[var(--fill)] p-4">
            <ScoreRing score={evaluation.score} />
            <p className="min-w-0 rounded-xl bg-[var(--bg-container)] px-3 py-2 text-sm italic text-[var(--text-secondary)]">“{answer}”</p>
          </div>
          <div className="grid gap-2 rounded-2xl border border-[var(--border)] p-4">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-md bg-[var(--primary)] text-[11px] font-bold text-[var(--on-primary)]">✓</span>
              <p className="min-w-0 text-sm font-medium leading-relaxed">{evaluation.improvedAnswer}</p>
            </div>
            <p className="pl-9 text-sm leading-relaxed text-[var(--text-secondary)]">{evaluation.improvedTranslation}</p>
            <p className="pl-9 text-sm leading-relaxed text-[var(--text-secondary)]">{evaluation.feedback}</p>
          </div>
        </motion.div>
      ) : (
        <div className="grid gap-3">
          <textarea
            value={answer} onChange={event => setAnswer(event.target.value)} rows={3} disabled={evaluating}
            aria-label={t('pron.answerPlaceholder')} placeholder={t('pron.answerPlaceholder')}
            className="practice-answer-input !resize-none"
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="min-w-2 flex-1" />
            <button
              type="button" onClick={evaluate} disabled={!answer.trim() || evaluating}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-[var(--on-primary)] transition-all duration-200 hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {evaluating && <span className="loading-dot h-2 w-2 rounded-lg bg-current" />}
              {evaluating ? t('pron.analyzingAnswer') : t('pron.checkAnswer')}
              {!evaluating && ArrowIcon}
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-text)]">{error}</p>}
    </div>
  );
}

function PracticeQuestion({ question, locale }) {
  return (
    <header className="grid gap-3">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-lg font-semibold leading-snug tracking-tight sm:text-xl">{question.question}</p>
        <button
          type="button" onClick={() => speak(question.question, locale)} title={t('les.listen')} aria-label={t('les.listen')}
          className="grid h-10 w-10 flex-none place-items-center rounded-xl border border-[var(--border)] text-[var(--text-secondary)] transition-all duration-200 hover:bg-[var(--fill)] hover:text-[var(--text)] active:scale-90"
        >
          {SpeakerIcon}
        </button>
      </div>
      <p className="border-l-2 border-[var(--fill-strong)] pl-3 text-sm leading-relaxed text-[var(--text-secondary)]">{question.translation}</p>
    </header>
  );
}

export default function Pronunciation() {
  const { lang: interfaceLang } = useI18n();
  const [phase, setPhase] = useState('topics');
  const [practice, setPractice] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [conversationHistory, setConversationHistory] = useState([]);
  const [turn, setTurn] = useState(1);
  const [lastEvaluation, setLastEvaluation] = useState(null);
  const [lastAnswer, setLastAnswer] = useState('');
  const [selected, setSelected] = useState(null);
  const [evaluated, setEvaluated] = useState(false);
  const [error, setError] = useState('');
  const conversationRef = useRef(null);

  useEffect(() => {
    const conversation = conversationRef.current;
    if (conversation) conversation.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [phase, currentQuestion, evaluated]);

  const generatePractice = async (params) => {
    if (isAiQuotaReached(t('les.quota'))) {
      setError('');
      setPhase('topics');
      return;
    }
    setSelected(params);
    setError('');
    setPractice(null);
    setPhase('loading');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('unauthorized');
      const nativeLanguage = langMeta(interfaceLang)?.label || interfaceLang;
      const response = await fetch('/api/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          language: languageName(params.lang, 'en'),
          domain: domainName(params.domain),
          topic: topicName(params.domain, params.topic),
          level: params.level,
          languageCode: params.lang,
          domainSlug: params.domain,
          topicKey: params.topic,
          nativeLanguage,
          nativeLanguageCode: interfaceLang,
        }),
        signal: AbortSignal.timeout(90_000),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.practice?.firstQuestion) {
        if (payload.quota || payload.error === 'practice_quota') {
          markAiQuotaReached(t('les.quota'));
          throw new Error('quota');
        }
        if (payload.error === 'practice_not_configured') throw new Error('not_configured');
        throw new Error('generation');
      }
      setPractice(payload.practice);
      setCurrentQuestion(payload.practice.firstQuestion);
      setConversationHistory([]);
      setTurn(1);
      setLastEvaluation(null);
      setLastAnswer('');
      setEvaluated(false);
      setPhase('session');
    } catch (err) {
      if (err.message !== 'quota') setError(err.message === 'not_configured' ? t('pron.aiNotConfigured') : t('pron.generateError'));
      setPhase('topics');
    }
  };

  const backToTopics = () => {
    stopSpeaking();
    setPractice(null);
    setCurrentQuestion(null);
    setConversationHistory([]);
    setSelected(null);
    setError('');
    setPhase('topics');
  };

  const locale = toLocale(selected?.lang || 'en');
  const isComplete = phase === 'complete';

  if (phase === 'loading') return <LoadingOverlay message={t('pron.generatingHint')} label={t('pron.generating')} />;
  if (phase === 'topics') return (
    <div className="grid gap-4">
      <h1 className="route-title">{t('pron.pageTitle')}</h1>
      {error && error !== t('les.quota') && (
        <p role="alert" className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger-text)]">{error}</p>
      )}
      <Lessons variant="practice" onStartLesson={generatePractice} />
    </div>
  );

  return (
    <motion.section
      initial={{ opacity: 0.7 }} animate={{ opacity: 1 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto grid w-full max-w-3xl gap-5 px-1 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={backToTopics} className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)] transition-colors hover:text-[var(--text)]">← {t('rev.back')}</button>
        <span className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <span className="rounded-lg border border-[var(--border)] px-2.5 py-1">{topicName(selected.domain, selected.topic)}</span>
          <span className="rounded-lg bg-[var(--primary)] px-2.5 py-1 font-semibold text-[var(--on-primary)]">{selected.level}</span>
        </span>
      </div>

      {isComplete ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="grid justify-items-center gap-4 rounded-3xl border border-[var(--border)] bg-[var(--bg-container)] px-6 py-14 text-center"
        >
          <motion.span
            initial={{ scale: 0 }} animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 18, delay: 0.1 }}
            className="grid h-14 w-14 place-items-center rounded-lg bg-[var(--primary)] text-2xl text-[var(--on-primary)]"
            aria-hidden="true"
          >✓</motion.span>
          <h2 className="text-2xl font-bold tracking-tight">{t('pron.completeTitle')}</h2>
          <button
            type="button" onClick={backToTopics}
            className="mt-2 rounded-xl bg-[var(--primary)] px-5 py-3 text-sm font-semibold text-[var(--on-primary)] transition-all duration-200 hover:opacity-90 active:scale-[0.98]"
          >
            {t('pron.generateAnother')}
          </button>
        </motion.div>
      ) : (
        <>
          <header className="grid gap-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">{practice.title}</h1>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{practice.intro}</p>
          </header>

          <div className="grid gap-2">
            <div className="flex items-center justify-between text-xs text-[var(--text-tertiary)]">
              <span>{t('pron.conversation')}</span>
              <span className="font-semibold tabular-nums">{turn} / {practice.turnLimit}</span>
            </div>
            <div className="flex gap-1.5" role="presentation">
              {Array.from({ length: practice.turnLimit }, (_, index) => (
                <motion.span
                  key={index}
                  className="h-1.5 flex-1 rounded-lg"
                  style={{ backgroundColor: index < turn ? 'var(--primary)' : 'var(--fill-strong)' }}
                  animate={{ scale: index === turn - 1 ? 1.06 : 1 }}
                  transition={{ duration: 0.3 }}
                />
              ))}
            </div>
          </div>

          <div
            ref={conversationRef}
            className="grid gap-6"
          >
            <PracticeQuestion question={currentQuestion} locale={locale} />
            <PracticeAnswer
              key={`${selected.topic}-${turn}`} item={currentQuestion} locale={locale} selected={selected}
              interfaceLang={interfaceLang} history={conversationHistory} turn={turn}
              onEvaluated={(result, answer) => {
                setEvaluated(true);
                setLastEvaluation(result);
                setLastAnswer(answer);
              }}
            />
          </div>

          {evaluated && (
            <motion.div
              initial={{ opacity: 0.7 }} animate={{ opacity: 1 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="flex items-center justify-between gap-4"
            >
              <button
                type="button"
                onClick={() => {
                  if (turn >= practice.turnLimit || !lastEvaluation?.followUp) {
                    setPhase('complete');
                  } else {
                    setConversationHistory(previous => [...previous, { question: currentQuestion.question, answer: lastAnswer }]);
                    setCurrentQuestion(lastEvaluation.followUp);
                    setTurn(value => value + 1);
                    setLastEvaluation(null);
                    setLastAnswer('');
                    setEvaluated(false);
                  }
                }}
                className="inline-flex flex-none items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-3 text-sm font-semibold text-[var(--on-primary)] transition-all duration-200 hover:opacity-90 active:scale-[0.98]"
              >
                {turn >= practice.turnLimit ? t('pron.finish') : t('pron.next')}
                {ArrowIcon}
              </button>
            </motion.div>
          )}
        </>
      )}
    </motion.section>
  );
}
