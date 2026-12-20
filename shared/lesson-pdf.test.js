import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLessonPdfDefinition, buildVocabularyPdfDefinition } from './lesson-pdf.js';

const sample = {
  title: 'Une leçon',
  intro: 'Bienvenue.',
  objectives: ['Lire'],
  vocabulary: [{ term: 'été', translation: 'summer', partOfSpeech: 'noun', example: 'C’est l’été.' }],
  phrases: [{ phrase: 'Bonjour', translation: 'Hello', usage: 'Greeting' }],
  reading: { title: 'Texte', passage: 'Été à Paris.', translation: 'Summer in Paris.', questions: [
    { question: 'Choose.', options: ['A', 'B'], answer: 1, explanation: 'B is correct.' },
  ] },
  grammar: { title: 'Accord', explanation: 'Règle.', examples: ['Ils sont prêts.'], practice: [
    { sentence: 'Elle ___ ici.', answer: 'est', hint: 'être' },
  ] },
  listening: [{ question: 'What did you hear?', options: ['Oui', 'Non'], answer: 0, text: 'Oui.', explanation: 'Affirmative.' }],
  quiz: [{ question: 'Question?', options: ['A', 'B'], answer: 0, explanation: 'First option.' }],
  tips: ['Relisez la leçon.'],
};

const stringify = value => JSON.stringify(value);

test('lesson PDF definition includes complete sections and only includes answer keys when requested', () => {
  const withoutAnswers = buildLessonPdfDefinition({
    lesson: sample, title: sample.title, language: 'French', level: 'B1', date: new Date('2026-12-01T00:00:00Z'),
    includeTranslations: false, includeAnswers: false,
  });
  const privateContent = stringify(withoutAnswers.content);
  assert.match(privateContent, /Été à Paris/);
  assert.match(privateContent, /Ils sont prêts/);
  assert.doesNotMatch(privateContent, /B is correct|Answer.*summer|Answer.*est/);
  assert.equal(withoutAnswers.footer(1, 2).columns[1].text, '1 / 2');

  const withAnswers = buildLessonPdfDefinition({
    lesson: sample, title: sample.title, language: 'French', level: 'B1', includeTranslations: true, includeAnswers: true,
  });
  const publicContent = stringify(withAnswers.content);
  assert.match(publicContent, /B is correct/);
  assert.match(publicContent, /Summer in Paris/);
  assert.match(publicContent, /Answer.*est/);
});

test('lesson PDF builder rejects missing metadata and invalid CEFR level', () => {
  assert.throws(() => buildLessonPdfDefinition({ lesson: sample, title: '', language: 'French', level: 'B1' }), /invalid_lesson_pdf_input/);
  assert.throws(() => buildLessonPdfDefinition({ lesson: sample, title: sample.title, language: 'French', level: 'C3' }), /invalid_lesson_pdf_input/);
});

test('vocabulary PDF supports full entries and omits translations when requested', () => {
  const definition = buildVocabularyPdfDefinition({
    language: 'English',
    includeTranslations: false,
    items: [{
      term: 'deploy', translation: 'a lansa', part_of_speech: 'verb',
      definition: 'To release software for use.', synonyms: ['launch'], antonyms: ['withdraw'],
      example: 'They deploy the update on Friday.',
      professional_example: 'The engineering team deploys after review.',
      forms: { past: 'deployed' }, memory_level: 'learning',
    }],
  });
  const rendered = JSON.stringify(definition.content);
  assert.match(rendered, /LinguaDeck/);
  assert.match(rendered, /deploy/);
  assert.match(rendered, /Professional/);
  assert.doesNotMatch(rendered, /a lansa/);
  assert.throws(() => buildVocabularyPdfDefinition({ language: 'English', items: [] }), /invalid_vocabulary/i);
});
