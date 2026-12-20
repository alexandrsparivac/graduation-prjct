import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import PdfPrinter from 'pdfmake';
import vfs from 'pdfmake/build/vfs_fonts.js';
import { buildLessonPdfDefinition, buildVocabularyPdfDefinition } from '../../../shared/lesson-pdf.js';

const font = name => Buffer.from(vfs[name], 'base64');
const printer = new PdfPrinter({
  Roboto: {
    normal: font('Roboto-Regular.ttf'),
    bold: font('Roboto-Medium.ttf'),
    italics: font('Roboto-Regular.ttf'),
    bolditalics: font('Roboto-Medium.ttf'),
  },
});

async function renderPdf(definition) {
  const document = printer.createPdfKitDocument(definition);
  const chunks = [];
  const complete = new Promise((resolve, reject) => {
    document.on('data', chunk => chunks.push(chunk));
    document.on('end', resolve);
    document.on('error', reject);
  });
  document.end();
  await complete;
  return Buffer.concat(chunks);
}

test('lesson and vocabulary definitions render valid PDFs with brand mark and diacritics', async () => {
  const logoSvg = await readFile(new URL('../../public/img/logo-linguadeck.svg', import.meta.url), 'utf8');
  const lesson = await renderPdf(buildLessonPdfDefinition({
    lesson: { title: 'Lecție', intro: 'Învățare și comunicare.' },
    title: 'Lecție profesională', language: 'Romanian', level: 'A1', logoSvg,
  }));
  const vocabulary = await renderPdf(buildVocabularyPdfDefinition({
    items: [{ term: 'învățare', translation: 'learning' }],
    language: 'Romanian', logoSvg,
  }));

  for (const pdf of [lesson, vocabulary]) {
    assert.ok(pdf.subarray(0, 5).equals(Buffer.from('%PDF-')));
    assert.ok(pdf.length > 1000);
  }
});
