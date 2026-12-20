import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { t } from '../lib/legacy.js';
import { normalizeAssessmentQuestion } from '../../../shared/level-assessments.js';

const RPC = {
  placement: {
    start: 'start_level_placement',
    answer: 'answer_level_placement',
  },
  promotion: {
    start: 'start_level_promotion',
    answer: 'answer_level_promotion',
  },
};

function localizePrompt(prompt) {
  const directions = [
    [/^Complete:/, 'assessment.prompt.complete'],
    [/^Choose the correct (?:preposition|word|reported speech|passive form):/, 'assessment.prompt.chooseCorrect'],
    [/^Choose (?:the best connector|the precise word|the best phrase|the idiomatic completion|the best word):/, 'assessment.prompt.chooseBest'],
  ];
  for (const [pattern, key] of directions) {
    if (pattern.test(prompt)) return prompt.replace(pattern, `${t(key)}:`);
  }
  return prompt;
}

function requestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const value = Math.floor(Math.random() * 16);
    return (char === 'x' ? value : (value & 0x3) | 0x8).toString(16);
  });
}

export default function AssessmentRunner({ kind, language, onComplete, onCancel }) {
  const attemptId = useRef(requestId());
  const [state, setState] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [question, setQuestion] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setBusy(true);
      const { data, error: rpcError } = await supabase.rpc(RPC[kind].start, {
        p_language: language,
        p_attempt_id: attemptId.current,
      });
      if (!active) return;
      if (rpcError) {
        setError(`${t('assessment.startFailed')} ${rpcError.message}`);
      } else {
        setState(data);
        if (data?.question) {
          try { setQuestion(normalizeAssessmentQuestion(data.question)); }
          catch (err) { setError(err.message); }
        }
      }
      setBusy(false);
    })().catch(err => {
      if (active) {
        setError(`${t('assessment.startFailed')} ${err?.message || ''}`.trim());
        setBusy(false);
      }
    });
    return () => { active = false; };
  }, [kind, language]);

  const answer = async () => {
    if (busy || selected === null || !question) return;
    setBusy(true);
    setError('');
    try {
      const { data, error: rpcError } = await supabase.rpc(RPC[kind].answer, {
        p_attempt_id: attemptId.current,
        p_question_id: question.id,
        p_answer_index: selected,
      });
      if (rpcError) throw rpcError;
      setState(data);
      setSelected(null);
      if (data?.question) {
        setQuestion(normalizeAssessmentQuestion(data.question));
      } else {
        setQuestion(null);
      }
    } catch (err) {
      setError(`${t('assessment.answerFailed')} ${err?.message || ''}`.trim());
    } finally {
      setBusy(false);
    }
  };

  if (state?.status === 'max_level') {
    return (
      <section className="grid gap-4 rounded-2xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-5" aria-live="polite">
        <h3 className="text-lg font-semibold">{t('assessment.maxLevel')}</h3>
        <p className="text-sm text-[var(--text-secondary)]">{t('assessment.maxLevelDesc')}</p>
        <button type="button" className="w-fit rounded-lg bg-[var(--fill)] px-4 py-2 text-sm" onClick={onCancel}>{t('assessment.close')}</button>
      </section>
    );
  }

  if (state?.status === 'completed') {
    const placement = kind === 'placement';
    const level = state.recommended_level;
    return (
      <section className="grid gap-4 rounded-2xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-5" aria-live="polite">
        <h3 className="text-lg font-semibold">{placement ? t('assessment.suggested') : t('assessment.promotionTitle')}</h3>
        <p>
          {placement
            ? <><strong>{level}</strong> {t('assessment.placementResult', { score: state.score, total: state.total })}</>
            : <>{t('assessment.score', { score: state.score, total: state.total })} {state.passed
              ? <>{t('assessment.passed')} {state.promoted_level ? t('assessment.advanced', { level: state.promoted_level }) : ''}</>
              : t('assessment.failed')}</>}
        </p>
        {placement ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--on-primary)]" onClick={() => onComplete({ level, attemptId: attemptId.current })}>
              {t('assessment.confirm', { level })}
            </button>
            <button type="button" className="rounded-lg bg-[var(--fill)] px-4 py-2 text-sm" onClick={onCancel}>{t('assessment.chooseManually')}</button>
          </div>
        ) : (
          <button type="button" className="w-fit rounded-lg bg-[var(--fill)] px-4 py-2 text-sm" onClick={onComplete}>{t('assessment.close')}</button>
        )}
      </section>
    );
  }

  return (
    <section className="grid gap-4 rounded-2xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold">{t(kind === 'placement' ? 'assessment.placementTitle' : 'assessment.promotionTitle')}</h3>
          {state?.status === 'in_progress' && (
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{t('assessment.questionProgress', {
              question: question?.number || state.answered + 1,
              total: state.total,
            })}</p>
          )}
        </div>
        <button type="button" className="shrink-0 rounded-lg bg-[var(--fill)] px-3 py-1.5 text-sm" onClick={onCancel} disabled={busy}>{t('assessment.close')}</button>
      </div>
      {error && <p role="alert" className="text-sm text-[var(--danger-text)]">{error}</p>}
      {question && (
        <fieldset className="grid gap-3" disabled={busy}>
          <legend className="font-medium">{localizePrompt(question.prompt)}</legend>
          {question.options.map((option, index) => (
            <button
              key={`${question.id}-${index}`}
              type="button"
              aria-pressed={selected === index}
              onClick={() => setSelected(index)}
              className={`rounded-xl border px-4 py-3 text-start text-sm transition-colors ${
                selected === index
                  ? 'border-[var(--primary)] bg-[var(--fill)]'
                  : 'border-[var(--border-secondary)] hover:bg-[var(--fill)]'
              }`}
            >
              {option}
            </button>
          ))}
          <button
            type="button"
            className="w-fit rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--on-primary)] disabled:opacity-40"
            onClick={answer}
            disabled={busy || selected === null}
          >
            {busy ? t('assessment.saving') : t('assessment.submit')}
          </button>
        </fieldset>
      )}
      {busy && !question && <p role="status" className="text-sm text-[var(--text-secondary)]">{t('assessment.preparing')}</p>}
    </section>
  );
}
