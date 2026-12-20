import { buildLessonPdfDefinition, buildVocabularyPdfDefinition } from '../../../shared/lesson-pdf.js';

function safeFilename(title) {
  const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
  return `${slug || 'lesson'}-linguadeck.pdf`;
}

async function loadPdfRuntime() {
  const [pdfModule, fontModule, logoResponse] = await Promise.all([
    import('pdfmake/build/pdfmake.js'),
    import('pdfmake/build/vfs_fonts.js'),
    fetch('/img/logo-linguadeck.svg'),
  ]);
  if (!logoResponse.ok) throw new Error('lesson_pdf_logo_unavailable');
  const logoSvg = await logoResponse.text();
  const pdfMake = pdfModule.default;
  pdfMake.addVirtualFileSystem(fontModule.default);
  return { pdfMake, logoSvg };
}

export async function downloadLessonPdf({
  lesson, title, language, level, includeTranslations, includeAnswers, labels,
}) {
  const { pdfMake, logoSvg } = await loadPdfRuntime();
  const definition = buildLessonPdfDefinition({
    lesson, title, language, level, includeTranslations, includeAnswers, labels, logoSvg,
  });
  pdfMake.createPdf(definition).download(safeFilename(title));
}

export async function downloadVocabularyPdf({ items, title, language, includeTranslations, labels }) {
  const { pdfMake, logoSvg } = await loadPdfRuntime();
  const definition = buildVocabularyPdfDefinition({
    items, title, language, includeTranslations, labels, logoSvg,
  });
  pdfMake.createPdf(definition).download(safeFilename(title));
}
