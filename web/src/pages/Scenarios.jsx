import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { languageName, langMeta, UI_LANGS, LEVELS, t } from '../lib/legacy.js';
import { useI18n } from '../lib/i18n.jsx';
import { resolveActiveLanguage } from '../lib/lang.js';
import { SCENARIOS, SCENARIO_TURN_LIMIT } from '../../../shared/scenarios.js';
import { Msg } from '../components/ui.jsx';
import LoadingIndicator from '../components/LoadingIndicator.jsx';

const scenarioIcons = {
  restaurant: <><path d="M4 3v6a2 2 0 0 0 4 0V3M6 3v18M13 3v8h5M18 3v18" /></>,
  interview: <><rect x="3" y="7" width="18" height="14" rx="2" /><path d="M8 7V3h8v4M3 12a22 22 0 0 0 18 0M12 11v4" /></>,
  hotel: <><path d="M4 21V3h12v18M16 11h4v10M8 7h4M8 11h4M9 21v-5h3v5M2 21h20" /></>,
  shopping: <><path d="m5 7-2 14h18L19 7ZM8 7V5a4 4 0 0 1 8 0v2" /></>,
  travel: <><rect x="5" y="3" width="14" height="15" rx="3" /><path d="M5 11h14M9 3v8M15 3v8M8 21l2-3m6 3-2-3M8 15h1m6 0h1" /></>,
  meeting: <><path d="M21 11a8 8 0 0 1-8 8H6l-4 3V11a8 8 0 0 1 8-8h3a8 8 0 0 1 8 8Z" /><path d="M7 11h1m3 0h1m3 0h1" /></>,
};
function ScenarioIcon({ name }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{scenarioIcons[name]}</svg>;
}

function restoreSession(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    const maxMessages = SCENARIO_TURN_LIMIT * 2 + 1;
    if (!saved || !SCENARIOS.some(s => s.id === saved.scenario) || !LEVELS.includes(saved.level)
      || typeof saved.language !== 'string' || saved.language.length > 80
      || typeof saved.nativeLanguage !== 'string' || saved.nativeLanguage.length > 80
      || !Array.isArray(saved.messages) || saved.messages.length > maxMessages || saved.messages.length % 2 !== 1
      || !saved.messages.every((message, i) => message?.role === (i % 2 ? 'user' : 'assistant') && typeof message.content === 'string')) {
      return null;
    }
    return { ...saved, finished: saved.messages.length === maxMessages };
  } catch {
    return null;
  }
}

export default function Scenarios({ user }) {
  const {lang:uiLang} = useI18n();
  const key = `ld:scenario:${user.id}`;
  const [studyLanguage, setStudyLanguage] = useState(undefined);
  const [startingScenario,setStartingScenario]=useState(null);
  const [session,setSession]=useState(() => restoreSession(key)), [draft,setDraft]=useState(''), [busy,setBusy]=useState(false), [error,setError]=useState('');
  const bottom=useRef(null), controller=useRef(null);
  useEffect(() => {
    let alive = true;
    supabase.from('user_languages').select('language_code,level').eq('user_id', user.id).order('created_at')
      .then(({ data, error: loadError }) => {
        if (!alive) return;
        if (loadError) throw loadError;
        setStudyLanguage(resolveActiveLanguage(data));
      }).catch(() => {
        if (!alive) return;
        setStudyLanguage(null);
        setError(t('scenario.failed'));
      });
    return () => {
      alive = false;
      controller.current?.abort();
    };
  }, [user.id]);
  useEffect(()=>{try{if(session)localStorage.setItem(key,JSON.stringify(session));else localStorage.removeItem(key);}catch{/* optional persistence */}},[session,key]);
  useEffect(()=>{if(session?.messages.length>1)bottom.current?.scrollIntoView({block:'nearest',behavior:'instant'});},[session?.messages.length]);
  const send=async(selected=null)=>{
    if (busy || (selected ? !studyLanguage : !draft.trim())) return;
    const nativeLanguage = langMeta(uiLang)?.label || uiLang;
    const current = selected ? {
      scenario: selected,
      languageCode: studyLanguage.language_code,
      language: languageName(studyLanguage.language_code, 'en'),
      level: studyLanguage.level,
      nativeLanguage,
      messages: [],
      finished: false,
    } : session;
    if(!current || current.finished)return;
    setBusy(true);setStartingScenario(selected);setError('');const abort=new AbortController();controller.current=abort;
    const timer=setTimeout(()=>abort.abort(),60000);
    try{
      const {data:{session:auth}}=await supabase.auth.getSession();
      if(!auth)throw new Error('Unauthorized');
      const answer=selected?'':draft.trim();
      const response=await fetch('/api/scenarios/turn',{method:'POST',signal:abort.signal,headers:{'Content-Type':'application/json',Authorization:`Bearer ${auth.access_token}`},body:JSON.stringify({...current,nativeLanguage,history:current.messages.map(({role,content})=>({role,content})),answer})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error);
      setSession({...current,finished:result.finished,messages:[...current.messages,...(answer?[{role:'user',content:answer,feedback:result.feedback,corrected:result.corrected}]:[]),{role:'assistant',content:result.reply,translation:result.translation}]});setDraft('');
    }catch(e){setError(t(e.message==='practice_quota'?'scenario.quota':e.message==='lesson_rate_limited'?'scenario.rate':e.message==='practice_not_configured'?'scenario.unconfigured':'scenario.failed'));}
    finally{clearTimeout(timer);setBusy(false);setStartingScenario(null);controller.current=null;}
  };
  const sessionLanguageCode = session && (session.languageCode || UI_LANGS.find(l => languageName(l.code, 'en') === session.language)?.code);
  return (
    <div className="scenario-page grid w-full min-w-0 gap-5">
      <h1 className="route-title">{t('nav.scenarios')}</h1>
      <Msg text={error} />

      {!session ? <>
        {studyLanguage === undefined && <LoadingIndicator />}
        {studyLanguage === null && !error && <p className="text-sm text-[var(--text-secondary)]">{t('scenario.noLanguages')}</p>}
        <div className="scenario-catalog-grid">
          {SCENARIOS.map(s => (
            <button key={s.id} type="button" className="catalog-practice-row scenario-catalog-row"
              disabled={busy || !studyLanguage} onClick={() => send(s.id)}
              aria-label={`${t('scenario.start')}: ${t(`scenario.${s.id}`)}`}>
              <span className="catalog-topic-icon"><ScenarioIcon name={s.id} /></span>
              <span className="grid min-w-0 flex-1 gap-1">
                <span className="text-sm font-semibold tracking-tight">{t(`scenario.${s.id}`)}</span>
                <span className="text-xs leading-relaxed text-[var(--text-secondary)]">{t(`scenario.${s.id}.desc`)}</span>
              </span>
              <span className="catalog-card-arrow" aria-hidden="true">
                {startingScenario === s.id ? <LoadingIndicator className="h-4 w-4" /> : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>}
              </span>
            </button>
          ))}
        </div>
      </> : <>
        <div className="simple-chat">
          <header className="simple-chat-header">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold">{t(`scenario.${session.scenario}`)}</h2>
              <p className="text-xs text-[var(--text-secondary)]">{sessionLanguageCode ? languageName(sessionLanguageCode) : session.language}</p>
            </div>
            <button type="button" disabled={busy} className="simple-chat-button" onClick={() => {
              setSession(null); setDraft(''); setError('');
            }}>{t('scenario.new')}</button>
          </header>
          <section aria-label={t('scenario.conversation')} aria-live="polite" className="simple-chat-messages">
            {session.messages.map((m, i) => (
              <article key={i} className={`simple-chat-message ${m.role === 'user' ? 'simple-chat-message-user' : ''}`}>
                <div className="simple-chat-bubble">
                  <strong>{t(m.role === 'user' ? 'scenario.you' : 'scenario.partner')}</strong>
                  <p dir="auto">{m.content}</p>
                  {m.translation && <details className="simple-chat-translation">
                    <summary>{t('scenario.translation')}</summary>
                    <p dir="auto">{m.translation}</p>
                  </details>}
                </div>
                {m.feedback && <div className="practice-correction-card">
                  <span className="text-[11px] font-semibold">{t('scenario.correction')}</span>
                  <p dir="auto">{m.feedback}</p>
                  <p dir="auto">{m.corrected}</p>
                </div>}
              </article>
            ))}
            {busy && <p role="status" className="simple-chat-thinking">{t('scenario.thinking')}</p>}
            {session.finished && <div className="simple-chat-finished">
              <h2 className="text-sm font-semibold">{t('scenario.finished')}</h2>
              <p className="text-sm text-[var(--text-secondary)]">{t('scenario.finishedHint')}</p>
            </div>}
            <div ref={bottom} />
          </section>
          {!session.finished && <form className="simple-chat-composer" onSubmit={e => {e.preventDefault(); send();}}>
            <textarea className="practice-answer-input" aria-label={t('scenario.answer')} placeholder={t('scenario.answer')}
              rows={1} required maxLength={2000} disabled={busy} value={draft} onChange={e => setDraft(e.target.value)} />
            <button type="submit" aria-label={t('scenario.send')} className="practice-check-answer-button simple-chat-send-button"
              disabled={busy || !draft.trim()}>
              {busy && <LoadingIndicator className="h-5 w-5" />}
              {!busy && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 19V5" />
                <path d="m5 12 7-7 7 7" />
              </svg>}
            </button>
          </form>}
        </div>
      </>}
      <div ref={bottom} />
    </div>
  );
}
