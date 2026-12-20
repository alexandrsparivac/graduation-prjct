import { useEffect, useState } from 'react';
import { t } from '../../../shared/i18n.js';
import { supabase } from '../lib/supabase.js';

const translations = new Map();
const inFlight = new Map();

function getWordAtPoint(event, root) {
  const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
  const position = range || document.caretPositionFromPoint?.(event.clientX, event.clientY);
  const node = position?.startContainer || position?.offsetNode;
  const offset = position?.startOffset ?? position?.offset ?? 0;
  if (!node || node.nodeType !== Node.TEXT_NODE || !root.contains(node)) return null;
  const text = node.textContent || '';
  const matcher = /[\p{L}\p{M}][\p{L}\p{M}\p{N}'’\-]*/gu;
  for (const match of text.matchAll(matcher)) {
    const start = match.index;
    const end = start + match[0].length;
    if (offset >= start && offset <= end && match[0].length > 1) {
      const wordRange = document.createRange();
      wordRange.setStart(node, start);
      wordRange.setEnd(node, end);
      return { word: match[0], rect: wordRange.getBoundingClientRect(), offset: start };
    }
  }
  return null;
}

function sentenceContext(text, offset) {
  const start = Math.max(text.lastIndexOf('.', offset - 1), text.lastIndexOf('!', offset - 1),
    text.lastIndexOf('?', offset - 1), text.lastIndexOf('。', offset - 1),
    text.lastIndexOf('！', offset - 1), text.lastIndexOf('？', offset - 1)) + 1;
  const endings = [...text.slice(offset).matchAll(/[.!?。！？]/gu)];
  const end = endings.length ? offset + endings[0].index + 1 : text.length;
  return text.slice(start, end).trim().slice(0, 500);
}

async function requestTranslation({ term, context, languageCode, nativeLanguageCode, professionalContext }) {
  const key = JSON.stringify([term.toLocaleLowerCase(), context, languageCode, nativeLanguageCode, professionalContext]);
  if (translations.has(key)) return translations.get(key);
  if (inFlight.has(key)) return inFlight.get(key);
  const request = (async () => {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) throw new Error(error.message);
    if (!session?.access_token) throw new Error(t('translation.signIn'));
    const response = await fetch('/api/vocabulary/enrich', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ term, context, languageCode, nativeLanguageCode, professionalContext }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.enrichment?.translation) {
      throw new Error(result.error || t('translation.failed'));
    }
    translations.set(key, result.enrichment);
    if (translations.size > 200) translations.delete(translations.keys().next().value);
    return result.enrichment;
  })();
  inFlight.set(key, request);
  try { return await request; }
  finally { inFlight.delete(key); }
}

export default function WordTranslationText({
  children, languageCode, nativeLanguageCode, professionalContext, onSaveWord, className = '',
}) {
  const [selected, setSelected] = useState(null);
  const [enrichment, setEnrichment] = useState(null);
  const [status, setStatus] = useState('idle');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!selected) return undefined;
    const close = event => {
      if (event.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [selected]);

  const selectWord = async event => {
    if (window.getSelection()?.toString().trim()) return;
    const hit = getWordAtPoint(event, event.currentTarget);
    if (!hit) return;
    const context = sentenceContext(event.currentTarget.textContent || '', hit.offset);
    const left = Math.max(8, Math.min(window.innerWidth - 288, hit.rect.left));
    const top = hit.rect.bottom + 8 + 170 < window.innerHeight
      ? hit.rect.bottom + 8 : Math.max(8, hit.rect.top - 178);
    setSelected({ word: hit.word, context, left, top });
    setEnrichment(null);
    setSaved(false);
    setStatus('loading');
    try {
      const result = await requestTranslation({
        term: hit.word, context, languageCode, nativeLanguageCode, professionalContext,
      });
      setEnrichment(result);
      setStatus('ready');
    } catch (error) {
      setStatus('error');
    }
  };

  const save = async () => {
    if (!enrichment || saved || !onSaveWord) return;
    setStatus('saving');
    try {
      const success = await onSaveWord({
        term: selected.word,
        translation: enrichment.translation,
        definition: enrichment.definition,
        synonyms: enrichment.synonyms,
        antonyms: enrichment.antonyms,
        partOfSpeech: enrichment.part_of_speech,
        professionalExample: enrichment.professional_example,
        forms: enrichment.forms,
      });
      if (success !== false) {
        setSaved(true);
        setStatus('ready');
      } else setStatus('error');
    } catch {
      setStatus('error');
    }
  };

  return (
    <span className={`relative cursor-text ${className}`} onClick={event => {
      event.stopPropagation();
      void selectWord(event);
    }}>
      {children}
      {selected && <span role="dialog" aria-label={t('translation.title')} onClick={event => event.stopPropagation()}
        className="fixed z-[100] grid w-[min(280px,calc(100vw-16px))] gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-container)] p-3 text-left text-sm shadow-lg"
        style={{ left: selected.left, top: selected.top }}>
        <span className="flex items-start justify-between gap-2">
          <strong>{selected.word}</strong>
          <button type="button" onClick={() => setSelected(null)} aria-label={t('common.close')} className="text-[var(--text-secondary)]">×</button>
        </span>
        {status === 'loading' && <span className="text-[var(--text-secondary)]">{t('translation.loading')}</span>}
        {status === 'error' && <span role="alert" className="text-[var(--text-secondary)]">{t('translation.failed')}</span>}
        {enrichment && <>
          <span>{enrichment.translation}</span>
          <span className="text-xs text-[var(--text-secondary)]">{enrichment.definition}</span>
          {enrichment.part_of_speech && <span className="text-xs text-[var(--text-secondary)]">{enrichment.part_of_speech}</span>}
          {enrichment.professional_example && <span className="border-t border-[var(--border-secondary)] pt-1 text-xs italic text-[var(--text-secondary)]">
            {t('translation.example')}: {enrichment.professional_example}
          </span>}
          {onSaveWord && <button type="button" onClick={() => void save()} disabled={saved || status === 'saving'}
            className="mt-1 w-fit rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs font-semibold disabled:opacity-60">
            {t(saved ? 'translation.saved' : status === 'saving' ? 'translation.saving' : 'translation.save')}
          </button>}
        </>}
      </span>}
    </span>
  );
}
