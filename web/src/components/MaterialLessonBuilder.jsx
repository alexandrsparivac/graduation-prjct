import { useEffect, useMemo, useState } from 'react';
import { LEVELS } from '../../../shared/dash-stats.js';
import { domainName, t, topicName, UI_LANGS } from '../lib/legacy.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 60;
const MAX_SOURCE_CHARS = 12000;

async function extractPdfText(file, onProgress) {
  const { default: workerSrc } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') {
    throw new Error(t('material.invalidPdf'));
  }
  const document = await pdfjs.getDocument({ data: bytes, maxImageSize: 1024 * 1024 }).promise;
  try {
    if (document.numPages > MAX_PDF_PAGES) throw new Error(t('material.tooManyPages', { max: MAX_PDF_PAGES }));
    const pages = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => item.str).filter(Boolean).join(' '));
      page.cleanup();
      onProgress(pageNumber, document.numPages);
    }
    return pages.join('\n\n').trim();
  } finally {
    await document.destroy();
  }
}

export default function MaterialLessonBuilder({ items, language, level, onStartLesson }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState(language || 'en');
  const [targetLevel, setTargetLevel] = useState(level || 'A1');
  const [topicKey, setTopicKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const topics = useMemo(() => (items || []).filter(item => item?.domain && item?.topic), [items]);
  const selectedTopic = topics.find(item => `${item.domain}:${item.topic}` === topicKey) || topics[0];
  useEffect(() => {
    if (language) setTargetLanguage(language);
    if (level) setTargetLevel(level);
  }, [language, level]);

  const addFile = async file => {
    setError('');
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) {
      setError(t('material.pdfOnly'));
      return;
    }
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      setError(t('material.fileSize'));
      return;
    }
    setBusy(true);
    setStatus(t('material.extracting'));
    try {
      const extracted = await extractPdfText(file, (page, total) => setStatus(t('material.extractProgress', { page, total })));
      if (!extracted) throw new Error(t('material.noText'));
      if (extracted.length > MAX_SOURCE_CHARS) throw new Error(t('material.textTooLong'));
      setText(extracted);
      setStatus(t('material.extracted', { count: extracted.length }));
    } catch (reason) {
      setStatus('');
      setError(reason?.message || t('material.extractFailed'));
    } finally {
      setBusy(false);
    }
  };

  const submit = event => {
    event.preventDefault();
    const sourceText = text.trim();
    if (!sourceText || sourceText.length > MAX_SOURCE_CHARS || !selectedTopic) return;
    onStartLesson({
      lang: targetLanguage,
      domain: selectedTopic.domain,
      topic: selectedTopic.topic,
      level: targetLevel,
      sourceText,
    });
  };

  return (
    <section className="rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-container)] p-4">
      <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}
        className="text-sm font-semibold text-[var(--text-primary)]">
        {t(open ? 'material.close' : 'material.open')}
      </button>
      {open && <form onSubmit={submit} className="mt-4 grid gap-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm">
            <span>{t('material.language')}</span>
            <select value={targetLanguage} onChange={event => setTargetLanguage(event.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2">
              {UI_LANGS.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>{t('material.level')}</span>
            <select value={targetLevel} onChange={event => setTargetLevel(event.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2">
              {LEVELS.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>{t('material.topic')}</span>
            <select value={selectedTopic ? `${selectedTopic.domain}:${selectedTopic.topic}` : ''}
              onChange={event => setTopicKey(event.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2">
              {topics.map(item => <option key={`${item.domain}:${item.topic}`} value={`${item.domain}:${item.topic}`}>
                {domainName(item.domain)} — {topicName(item.domain, item.topic)}
              </option>)}
            </select>
          </label>
        </div>
        <label onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault();
          void addFile(event.dataTransfer.files?.[0]);
        }} className="grid cursor-pointer gap-1 rounded-lg border border-dashed border-[var(--border)] p-3 text-sm">
          <span>{t('material.dropPdf')}</span>
          <input type="file" accept="application/pdf,.pdf" disabled={busy}
            onChange={event => { void addFile(event.target.files?.[0]); event.target.value = ''; }} />
        </label>
        <label className="grid gap-1 text-sm">
          <span>{t('material.textLabel')}</span>
          <textarea value={text} onChange={event => setText(event.target.value)}
            maxLength={MAX_SOURCE_CHARS + 1} rows={7} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
            placeholder={t('material.textPlaceholder')} />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span>{status || t('material.privateNotice')}</span>
          <span>{text.length}/{MAX_SOURCE_CHARS}</span>
        </div>
        {error && <p role="alert" className="text-sm text-[var(--error)]">{error}</p>}
        <button type="submit" disabled={busy || !text.trim() || text.length > MAX_SOURCE_CHARS || !selectedTopic}
          className="w-fit rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--on-primary)] disabled:opacity-50">
          {t(busy ? 'material.processing' : 'material.generate')}
        </button>
      </form>}
    </section>
  );
}
