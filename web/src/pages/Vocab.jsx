import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { t, loadCatalogTranslations, loadCards, domainName } from '../lib/legacy.js';
import { LoadingOverlay } from '../components/LoadingIndicator.jsx';
import { resolveActiveLanguage } from '../lib/lang.js';
import { deletePersonalEntry, mergeVocabularySelection, normalizeVocabularyTerm, prepareVocabularyPdfItems, savePersonalEntry, searchVocabularyCards, setCardSaved, sortVocabularyCards, vocabularyPdfSelection } from '../../../shared/vocab.js';
import { speak, stopSpeaking, toLocale } from '../lib/speech.js';
import { speechRate } from '../lib/legacy.js';
import { useToast } from '../components/ui.jsx';
import { downloadVocabularyPdf } from '../lib/pdf-export.js';

const SPEAKER = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>;
const BOOKMARK = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-4-6 4z"/></svg>;
const todayStr = () => new Date().toISOString().slice(0, 10);
const strings = {
  en: { personal: 'Personal', add: 'Add entry', edit: 'Edit', remove: 'Delete', cancel: 'Cancel', term: 'Term', translation: 'Translation', definition: 'Definition', synonyms: 'Synonyms (comma-separated)', antonyms: 'Antonyms (comma-separated)', pos: 'Part of speech', professional: 'Professional example', forms: 'Forms (e.g. past: went)', save: 'Save entry', enrich: 'AI enrich', enriching: 'Enriching…', saved: 'Entry saved', deleted: 'Entry deleted', failed: 'Could not save entry', deleteFailed: 'Could not delete entry', enrichFailed: 'AI enrichment is unavailable', sort: 'Sort', termSort: 'Term A–Z', dueSort: 'Review due', recentSort: 'Recently added', memorySort: 'Memory strength', memoryNew: 'New', memoryBuilding: 'Learning', memoryStrong: 'Remembered', personalOnly: 'Personal entries', allEntries: 'All entries', noPersonal: 'No personal entries yet.', confirmDelete: 'Delete this personal entry?', exportAllPdf: 'Export all to PDF', exportSelectedPdf: 'Export selected to PDF', selectFiltered: 'Select filtered', clearSelection: 'Clear selection', selectedCount: 'selected', selectEntry: 'Select entry', vocabularyPdfTitle: 'Personal vocabulary', selectedPdfTitle: 'Selected vocabulary', synonymsShort: 'Synonyms', antonymsShort: 'Antonyms', professionalShort: 'Professional example', formsShort: 'Forms' },
  ro: { personal: 'Personal', add: 'Adaugă un cuvânt', edit: 'Editează', remove: 'Șterge', cancel: 'Anulează', term: 'Cuvânt sau expresie', translation: 'Traducere', definition: 'Definiție', synonyms: 'Sinonime (separate prin virgulă)', antonyms: 'Antonime (separate prin virgulă)', pos: 'Parte de vorbire', professional: 'Exemplu profesional', forms: 'Forme (ex. trecut: went)', save: 'Salvează', enrich: 'Îmbogățește cu AI', enriching: 'Se generează…', saved: 'Intrarea a fost salvată', deleted: 'Intrarea a fost ștearsă', failed: 'Intrarea nu a putut fi salvată', deleteFailed: 'Intrarea nu a putut fi ștearsă', enrichFailed: 'Îmbogățirea AI nu este disponibilă', sort: 'Ordonează', termSort: 'Alfabetic', dueSort: 'De repetat', recentSort: 'Adăugate recent', memorySort: 'Nivel de memorare', memoryNew: 'Nou', memoryBuilding: 'În curs de învățare', memoryStrong: 'Memorat', personalOnly: 'Doar intrările personale', allEntries: 'Toate intrările', noPersonal: 'Nu ai adăugat intrări personale.', confirmDelete: 'Ștergi această intrare personală?', exportAllPdf: 'Exportă tot în PDF', exportSelectedPdf: 'Exportă selecția în PDF', selectFiltered: 'Selectează rezultatele filtrate', clearSelection: 'Șterge selecția', selectedCount: 'selectate', selectEntry: 'Selectează intrarea', vocabularyPdfTitle: 'Vocabular personal', selectedPdfTitle: 'Vocabular selectat', synonymsShort: 'Sinonime', antonymsShort: 'Antonime', professionalShort: 'Exemplu profesional', formsShort: 'Forme' },
};
const copy = key => strings[(document.documentElement.lang || 'en').toLowerCase().startsWith('ro') ? 'ro' : 'en'][key];
const emptyEntry = () => ({ term: '', translation: '', kind: 'word', definition: '', synonyms: '', antonyms: '', part_of_speech: '', professional_example: '', forms: '' });
const asCommaText = values => Array.isArray(values) ? values.join(', ') : '';
const asFormText = forms => Object.entries(forms || {}).map(([key, value]) => `${key}: ${value}`).join(', ');

export default function Vocab({ initialQuery = '', user: currentUser = null }) {
  const [toast, toastNode] = useToast();
  const [state, setState] = useState({ loading: true, error: '', cards: [], lang: '', nativeLanguage: 'en', userId: '' });
  const [query, setQuery] = useState(initialQuery);
  const deferredQuery = useDeferredValue(query);
  const [visibleCount, setVisibleCount] = useState(60);
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('term');
  const [domainFilter, setDomainFilter] = useState('all');
  const [playing, setPlaying] = useState('');
  const [saving, setSaving] = useState('');
  const [editor, setEditor] = useState(null);
  const [form, setForm] = useState(emptyEntry);
  const [enriching, setEnriching] = useState(false);
  const [selectedTerms, setSelectedTerms] = useState(() => new Set());
  const [includePdfTranslations, setIncludePdfTranslations] = useState(true);
  const [pdfExporting, setPdfExporting] = useState('');

  useEffect(() => { if (initialQuery) setQuery(initialQuery); }, [initialQuery]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const user = currentUser || (await supabase.auth.getSession()).data.session?.user;
      if (!user) { if (alive) setState(current => ({ ...current, loading: false })); return; }
      void loadCatalogTranslations(supabase).catch(() => {});
      if (!alive) return;
      const [{ data: langs }, { data: profile }] = await Promise.all([
        supabase.from('user_languages').select('language_code').eq('user_id', user.id).order('created_at'),
        supabase.from('profiles').select('native_language').eq('id', user.id).maybeSingle(),
      ]);
      const nativeLanguage = profile?.native_language || 'en';
      const lang = resolveActiveLanguage(langs || [])?.language_code;
      if (!lang) {
        if (alive) setState({ loading: false, error: '', cards: [], lang: '', nativeLanguage, userId: user.id });
        return;
      }
      try {
        const { cards } = await loadCards(supabase, { userId: user.id, language: lang });
        if (alive) setState({ loading: false, error: '', cards: cards || [], lang, nativeLanguage, userId: user.id });
      } catch (err) {
        if (alive) setState({ loading: false, error: err.message, cards: [], lang, nativeLanguage, userId: user.id });
      }
    })().catch(err => { if (alive) setState(current => ({ ...current, loading: false, error: err.message })); });
    return () => { alive = false; stopSpeaking(); };
  }, [currentUser?.id]);

  useEffect(() => setVisibleCount(60), [deferredQuery, filter, sort, domainFilter]);
  useEffect(() => setSelectedTerms(new Set()), [currentUser?.id, state.lang]);

  const shown = useMemo(() => {
    const today = todayStr();
    const filtered = searchVocabularyCards(state.cards, deferredQuery).filter(card => {
      if (filter === 'word' || filter === 'phrase') return card.kind === filter;
      if (filter === 'due') return card.due_on && card.due_on <= today;
      if (filter === 'saved') return card.is_saved;
      if (filter === 'personal') return card.is_personal;
      return true;
    }).filter(card => domainFilter === 'all' || (card.domain_slug || '') === domainFilter);
    return sortVocabularyCards(filtered, sort);
  }, [state.cards, deferredQuery, filter, sort, domainFilter]);

  const domains = useMemo(() => [...new Set(state.cards.map(card => card.domain_slug).filter(Boolean))].sort(), [state.cards]);
  const selectedCards = useMemo(
    () => vocabularyPdfSelection(state.cards, selectedTerms, 'selected'),
    [state.cards, selectedTerms],
  );

  if (state.loading) return <LoadingOverlay />;
  if (state.error) return <p className="text-sm text-[var(--danger-text)]">{state.error}</p>;

  const playWord = term => {
    stopSpeaking();
    setPlaying(term);
    speak(term, toLocale(state.lang), {
      rate: speechRate(),
      onend: () => setPlaying(''),
      oncancel: () => setPlaying(''),
    });
  };

  const toggleSaved = async word => {
    const saved = !word.is_saved;
    setSaving(word.term);
    try {
      await setCardSaved(supabase, { userId: state.userId, language: state.lang, term: word.term, saved });
      setState(current => ({ ...current, cards: current.cards.map(item => item.term === word.term ? { ...item, is_saved: saved } : item) }));
      window.dispatchEvent(new Event('ld:vocabulary-updated'));
    } catch { toast(t('voc.saveFailed'), 'error'); }
    finally { setSaving(''); }
  };

  const openEditor = card => {
    setEditor(card?.term || '');
    setForm(card ? {
      term: card.term, translation: card.translation || '', kind: card.kind || 'word',
      definition: card.definition || '', synonyms: asCommaText(card.synonyms), antonyms: asCommaText(card.antonyms),
      part_of_speech: card.part_of_speech || '', professional_example: card.professional_example || '',
      forms: asFormText(card.forms),
    } : emptyEntry());
  };

  const submitEntry = async event => {
    event.preventDefault();
    setSaving(editor || form.term);
    try {
      const { entry } = await savePersonalEntry(supabase, {
        userId: state.userId, language: state.lang,
        entry: { ...form, synonyms: form.synonyms, antonyms: form.antonyms, forms: form.forms },
      });
      setState(current => {
        const cards = current.cards.filter(card => normalizeVocabularyTerm(card.term) !== normalizeVocabularyTerm(entry.term));
        return { ...current, cards: [...cards, entry] };
      });
      setEditor(null);
      toast(copy('saved'), 'success');
    } catch (error) {
      toast(error.message || copy('failed'), 'error');
    } finally { setSaving(''); }
  };

  const removeEntry = async card => {
    if (!window.confirm(copy('confirmDelete'))) return;
    setSaving(card.term);
    try {
      await deletePersonalEntry(supabase, { userId: state.userId, language: state.lang, term: card.term });
      setState(current => ({ ...current, cards: current.cards.filter(item => item.term !== card.term) }));
      toast(copy('deleted'), 'success');
    } catch { toast(copy('deleteFailed'), 'error'); }
    finally { setSaving(''); }
  };

  const enrichEntry = async () => {
    const term = form.term.trim();
    if (!term) return toast(copy('term'), 'error');
    setEnriching(true);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error('unauthorized');
      const response = await fetch('/api/vocabulary/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ term, translation: form.translation, languageCode: state.lang, nativeLanguageCode: state.nativeLanguage || 'en' }),
      });
      const result = await response.json();
      if (!response.ok || !result.enrichment) throw new Error(result.error || 'enrichment_failed');
      setForm(current => ({
        ...current, ...result.enrichment,
        synonyms: asCommaText(result.enrichment.synonyms), antonyms: asCommaText(result.enrichment.antonyms),
        forms: asFormText(result.enrichment.forms),
      }));
    } catch { toast(copy('enrichFailed'), 'error'); }
    finally { setEnriching(false); }
  };

  const toggleSelected = term => setSelectedTerms(current => {
    const next = new Set(current);
    if (next.has(term)) next.delete(term);
    else next.add(term);
    return next;
  });

  const selectFiltered = () => setSelectedTerms(current => mergeVocabularySelection(current, shown));

  const exportPdf = async mode => {
    const cards = vocabularyPdfSelection(state.cards, selectedTerms, mode);
    if (!cards.length || pdfExporting) return;
    setPdfExporting(mode);
    try {
      let language = state.lang.toUpperCase();
      try { language = new Intl.DisplayNames(document.documentElement.lang || 'en', { type: 'language' }).of(state.lang) || language; }
      catch { /* use the language code when the browser lacks a display name */ }
      await downloadVocabularyPdf({
        items: prepareVocabularyPdfItems(cards, {
          new: copy('memoryNew'), building: copy('memoryBuilding'), strong: copy('memoryStrong'),
        }),
        title: copy(mode === 'all' ? 'vocabularyPdfTitle' : 'selectedPdfTitle'),
        language,
        includeTranslations: includePdfTranslations,
        labels: {
          synonyms: copy('synonymsShort'), antonyms: copy('antonymsShort'),
          professionalExample: copy('professionalShort'), forms: copy('formsShort'),
          memory: copy('memorySort'),
        },
      });
    } catch (error) {
      toast(error?.message || t('pdf.exportFailed'), 'error');
    } finally { setPdfExporting(''); }
  };

  const tabs = [
    ['all', t('voc.all')], ['word', t('voc.words')], ['phrase', t('voc.phrases')],
    ['due', t('voc.due')], ['saved', t('voc.saved')], ['personal', copy('personal')],
  ];
  const inputClass = 'w-full rounded-lg border border-[var(--border-secondary)] bg-[var(--bg-container)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--text-tertiary)] focus:outline-none';

  return (
    <div className="grid gap-4">
      {toastNode}
      <h1 className="route-title">{t('voc.title')}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder={t('voc.search')} aria-label={t('voc.search')}
          className="min-w-0 flex-1 rounded-lg border border-[var(--border-secondary)] bg-[var(--bg-container)] px-4 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--text-tertiary)] focus:outline-none" />
        <label className="text-xs text-[var(--text-secondary)]">{copy('sort')}
          <select value={sort} onChange={event => setSort(event.target.value)} className="ml-1 rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-2 py-2 text-sm">
            <option value="term">{copy('termSort')}</option><option value="due">{copy('dueSort')}</option>
            <option value="recent">{copy('recentSort')}</option><option value="memory">{copy('memorySort')}</option>
          </select>
        </label>
        {domains.length > 0 && <select aria-label="Domain" value={domainFilter} onChange={event => setDomainFilter(event.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg-container)] px-2 py-2 text-sm">
          <option value="all">{copy('allEntries')}</option>{domains.map(domain => <option key={domain} value={domain}>{domainName(domain)}</option>)}
        </select>}
        <button type="button" onClick={() => openEditor(null)} className="rounded-lg bg-[var(--primary)] px-3 py-2 text-sm font-semibold text-[var(--on-primary)]">{copy('add')}</button>
        <span className="text-xs text-[var(--text-tertiary)]">{t('voc.showing', { shown: Math.min(visibleCount, shown.length), total: state.cards.length })}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {tabs.map(([id, label]) => <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id}
          className={`rounded-lg px-3 py-1.5 text-sm transition-all ${filter === id ? 'bg-[var(--primary)] font-semibold text-[var(--on-primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--fill)] hover:text-[var(--text)]'}`}>{label}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-3">
        <label className="mr-auto flex items-center gap-2 text-sm text-[var(--text-secondary)]">
          <input type="checkbox" checked={includePdfTranslations} onChange={event => setIncludePdfTranslations(event.target.checked)} />
          {t('pdf.includeTranslations')}
        </label>
        <span className="text-xs text-[var(--text-tertiary)]">{selectedCards.length} {copy('selectedCount')}</span>
        <button type="button" onClick={selectFiltered} disabled={!shown.length} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-50">{copy('selectFiltered')}</button>
        <button type="button" onClick={() => setSelectedTerms(new Set())} disabled={!selectedCards.length} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-50">{copy('clearSelection')}</button>
        <button type="button" onClick={() => exportPdf('all')} disabled={!state.cards.length || !!pdfExporting} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-50">{pdfExporting === 'all' ? t('pdf.exporting') : copy('exportAllPdf')}</button>
        <button type="button" onClick={() => exportPdf('selected')} disabled={!selectedCards.length || !!pdfExporting} className="rounded-lg bg-[var(--primary)] px-3 py-2 text-sm font-semibold text-[var(--on-primary)] disabled:opacity-50">{pdfExporting === 'selected' ? t('pdf.exporting') : copy('exportSelectedPdf')}</button>
      </div>
      {editor !== null && <form onSubmit={submitEntry} className="grid gap-3 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-xs text-[var(--text-secondary)]">{copy('term')}<input className={inputClass} required maxLength={120} value={form.term} onChange={event => setForm(current => ({ ...current, term: event.target.value }))} /></label>
          <label className="grid gap-1 text-xs text-[var(--text-secondary)]">{copy('translation')}<input className={inputClass} required maxLength={240} value={form.translation} onChange={event => setForm(current => ({ ...current, translation: event.target.value }))} /></label>
          <label className="grid gap-1 text-xs text-[var(--text-secondary)]">{t('voc.words')} / {t('voc.phrases')}<select className={inputClass} value={form.kind} onChange={event => setForm(current => ({ ...current, kind: event.target.value }))}><option value="word">{t('voc.words')}</option><option value="phrase">{t('voc.phrases')}</option></select></label>
          <label className="grid gap-1 text-xs text-[var(--text-secondary)]">{copy('pos')}<input className={inputClass} maxLength={40} value={form.part_of_speech} onChange={event => setForm(current => ({ ...current, part_of_speech: event.target.value }))} /></label>
          <label className="grid gap-1 text-xs text-[var(--text-secondary)] sm:col-span-2">{copy('definition')}<textarea className={inputClass} maxLength={1000} rows="2" value={form.definition} onChange={event => setForm(current => ({ ...current, definition: event.target.value }))} /></label>
          <label className="grid gap-1 text-xs text-[var(--text-secondary)]">{copy('synonyms')}<input className={inputClass} value={form.synonyms} onChange={event => setForm(current => ({ ...current, synonyms: event.target.value }))} /></label>
          <label className="grid gap-1 text-xs text-[var(--text-secondary)]">{copy('antonyms')}<input className={inputClass} value={form.antonyms} onChange={event => setForm(current => ({ ...current, antonyms: event.target.value }))} /></label>
          <label className="grid gap-1 text-xs text-[var(--text-secondary)] sm:col-span-2">{copy('professional')}<textarea className={inputClass} maxLength={400} rows="2" value={form.professional_example} onChange={event => setForm(current => ({ ...current, professional_example: event.target.value }))} /></label>
          <label className="grid gap-1 text-xs text-[var(--text-secondary)] sm:col-span-2">{copy('forms')}<input className={inputClass} value={form.forms} onChange={event => setForm(current => ({ ...current, forms: event.target.value }))} /></label>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={enrichEntry} disabled={enriching || !form.term.trim()} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-50">{enriching ? copy('enriching') : copy('enrich')}</button>
          <button type="button" onClick={() => setEditor(null)} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm">{copy('cancel')}</button>
          <button type="submit" disabled={!!saving} className="rounded-lg bg-[var(--primary)] px-3 py-2 text-sm font-semibold text-[var(--on-primary)] disabled:opacity-50">{copy('save')}</button>
        </div>
      </form>}
      {!state.cards.length ? <p className="text-sm text-[var(--text-secondary)]">{t('voc.empty')}</p>
        : !shown.length ? <p className="text-sm text-[var(--text-secondary)]">{filter === 'personal' ? copy('noPersonal') : t('voc.none')}</p>
          : <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {shown.slice(0, visibleCount).map(card => {
              const due = card.due_on && card.due_on <= todayStr();
              const memory = (card.reps || 0) >= 5 ? copy('memoryStrong') : (card.reps || 0) > 0 ? copy('memoryBuilding') : copy('memoryNew');
              return <article key={`${card.kind}:${card.term}`} className="page-section vocab-card surface-enter flex h-full items-start justify-between gap-3 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] px-4 py-3">
                <div className="grid min-w-0 gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="checkbox" checked={selectedTerms.has(card.term)} onChange={() => toggleSelected(card.term)} aria-label={`${copy('selectEntry')}: ${card.term}`} />
                    <span className="text-[15px] font-semibold">{card.term}</span>
                    <button type="button" onClick={() => playWord(card.term)} title={t('les.listen')} aria-label={t('les.listen')} className={`grid h-7 w-7 place-items-center rounded-lg border border-[var(--border)] transition-colors hover:text-[var(--primary)] ${playing === card.term ? 'text-[var(--primary)]' : 'text-[var(--text-secondary)]'}`}>{SPEAKER}</button>
                    <span className="rounded-lg bg-[var(--fill)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">{card.kind === 'phrase' ? t('voc.phrases') : t('voc.words')}</span>
                    {card.is_personal && <span className="rounded-lg bg-[var(--fill-strong)] px-2 py-0.5 text-[11px]">{copy('personal')}</span>}
                    {due && <span className="rounded-lg bg-[var(--fill-strong)] px-2 py-0.5 text-[11px] font-semibold text-[var(--danger-text)]">{t('voc.due')}</span>}
                    <button type="button" onClick={() => toggleSaved(card)} disabled={saving === card.term} title={t(card.is_saved ? 'voc.removeSaved' : 'voc.save')} aria-label={t(card.is_saved ? 'voc.removeSaved' : 'voc.save')} aria-pressed={!!card.is_saved} className={`grid h-7 w-7 place-items-center rounded-lg border transition-colors disabled:opacity-50 ${card.is_saved ? 'border-[var(--primary)] bg-[var(--fill)] text-[var(--primary)]' : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text)]'}`}>{BOOKMARK}</button>
                  </div>
                  <span className="text-sm text-[var(--text-secondary)]">{card.translation}</span>
                  {card.definition && <span className="text-xs text-[var(--text-secondary)]">{card.definition}</span>}
                  {(card.part_of_speech || card.synonyms?.length || card.antonyms?.length) && <span className="text-xs text-[var(--text-tertiary)]">{[card.part_of_speech, card.synonyms?.length && `Syn: ${card.synonyms.join(', ')}`, card.antonyms?.length && `Ant: ${card.antonyms.join(', ')}`].filter(Boolean).join(' · ')}</span>}
                  {(card.professional_example || card.example) && <span className="text-xs italic text-[var(--text-tertiary)]">{card.professional_example || card.example}</span>}
                  {card.forms && Object.keys(card.forms).length > 0 && <span className="text-xs text-[var(--text-tertiary)]">{Object.entries(card.forms).map(([name, value]) => `${name}: ${value}`).join(' · ')}</span>}
                  <span className="text-xs text-[var(--text-tertiary)]">{memory}{card.domain_slug ? ` · ${domainName(card.domain_slug)}` : ''}{card.topic ? ` › ${card.topic}` : ''}</span>
                  {card.is_personal && <div className="flex gap-2 pt-1">
                    <button type="button" onClick={() => openEditor(card)} className="text-xs text-[var(--primary)]">{copy('edit')}</button>
                    <button type="button" onClick={() => removeEntry(card)} disabled={saving === card.term} className="text-xs text-[var(--danger-text)] disabled:opacity-50">{copy('remove')}</button>
                  </div>}
                </div>
              </article>;
            })}
          </div>}
      {shown.length > visibleCount && <button type="button" onClick={() => setVisibleCount(count => count + 60)} className="justify-self-center rounded-lg border border-[var(--border)] px-4 py-2 text-sm text-[var(--text-secondary)] hover:bg-[var(--fill)]">{t('voc.showMore')}</button>}
    </div>
  );
}
