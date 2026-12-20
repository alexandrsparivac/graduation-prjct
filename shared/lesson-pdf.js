const asText = value => typeof value === 'string' ? value.trim() : '';

export function buildLessonPdfDefinition({
  lesson,
  title,
  language,
  level,
  date = new Date(),
  includeTranslations = true,
  includeAnswers = false,
  labels = {},
  logoSvg = null,
}) {
  if (!lesson || typeof lesson !== 'object' || !asText(title) || !asText(language)
    || !/^[ABC][12]$/.test(level || '') || Number.isNaN(new Date(date).getTime())) {
    throw new Error('invalid_lesson_pdf_input');
  }
  const label = (key, fallback) => asText(labels[key]) || fallback;
  const content = [];
  const heading = text => content.push({ text, style: 'sectionHeading', margin: [0, 14, 0, 5], keepWithNext: true });
  const line = (text, style = 'body') => {
    const clean = asText(text);
    if (clean) content.push({ text: clean, style, margin: [0, 0, 0, 4] });
  };
  const translation = value => {
    const clean = asText(value);
    if (includeTranslations && clean) content.push({ text: clean, style: 'translation', margin: [0, 0, 0, 4] });
  };
  const items = (rows, getLines) => {
    if (!Array.isArray(rows)) return;
    rows.forEach((row, index) => {
      const lines = getLines(row, index).filter(Boolean);
      if (lines.length) content.push({ stack: lines, margin: [0, 0, 0, 8], unbreakable: true });
    });
  };
  const correctOption = (options, answer) => Array.isArray(options)
    && Number.isInteger(answer) && answer >= 0 && answer < options.length
    ? asText(options[answer]) : '';
  const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(date));

  if (logoSvg) content.push({ svg: logoSvg, width: 42, height: 42, alignment: 'left', margin: [0, 0, 0, 6] });
  content.push({ text: 'LinguaDeck', style: 'brand' });
  content.push({ text: asText(title), style: 'title' });
  content.push({ text: `${language} · ${level} · ${dateLabel}`, style: 'metadata', margin: [0, 0, 0, 12] });
  line(lesson.intro);
  if (Array.isArray(lesson.objectives) && lesson.objectives.some(asText)) {
    content.push({ ul: lesson.objectives.map(asText).filter(Boolean), style: 'body', margin: [0, 0, 0, 8] });
  }

  if (lesson.vocabulary?.length) {
    heading(label('vocabulary', 'Vocabulary'));
    items(lesson.vocabulary, word => [
      { text: `${asText(word?.term)}${word?.partOfSpeech ? ` · ${asText(word.partOfSpeech)}` : ''}`, style: 'itemTitle' },
      includeTranslations ? { text: asText(word?.translation), style: 'translation' } : '',
      word?.definition ? { text: asText(word.definition), style: 'body' } : '',
      word?.example ? { text: asText(word.example), style: 'example' } : '',
      includeTranslations && word?.exampleTranslation ? { text: asText(word.exampleTranslation), style: 'translation' } : '',
    ]);
  }
  if (lesson.phrases?.length) {
    heading(label('phrases', 'Useful phrases'));
    items(lesson.phrases, phrase => [
      { text: asText(phrase?.phrase), style: 'itemTitle' },
      includeTranslations ? { text: asText(phrase?.translation), style: 'translation' } : '',
      { text: asText(phrase?.usage), style: 'example' },
    ]);
  }
  if (lesson.dialogue?.lines?.length) {
    heading(label('dialogue', 'Dialogue'));
    line(lesson.dialogue.context, 'translation');
    items(lesson.dialogue.lines, dialogue => [
      { text: `${asText(dialogue?.speaker)}: ${asText(dialogue?.text)}`, style: 'body' },
      includeTranslations ? { text: asText(dialogue?.translation), style: 'translation' } : '',
    ]);
  }
  if (lesson.reading?.passage) {
    heading(label('reading', 'Reading'));
    line(lesson.reading.title, 'itemTitle');
    line(lesson.reading.passage);
    translation(lesson.reading.translation);
    items(lesson.reading.questions, question => [
      { text: asText(question?.question), style: 'itemTitle' },
      Array.isArray(question?.options) ? { ol: question.options.map(asText).filter(Boolean), style: 'body' } : '',
      includeAnswers && correctOption(question?.options, question?.answer)
        ? { text: `${label('answer', 'Answer')}: ${correctOption(question.options, question.answer)}`, style: 'answer' } : '',
      includeAnswers ? { text: asText(question?.explanation), style: 'translation' } : '',
    ]);
  }
  if (lesson.grammar) {
    heading(label('grammar', 'Grammar'));
    line(lesson.grammar.title, 'itemTitle');
    line(lesson.grammar.explanation);
    items(lesson.grammar.examples, example => [{ text: asText(example), style: 'example' }]);
    items(lesson.grammar.practice, exercise => [
      { text: asText(exercise?.sentence), style: 'body' },
      includeAnswers ? { text: `${label('answer', 'Answer')}: ${asText(exercise?.answer)}`, style: 'answer' } : '',
      includeAnswers ? { text: asText(exercise?.hint), style: 'translation' } : '',
    ]);
  }
  if (lesson.listening?.length) {
    heading(label('listening', 'Listening'));
    items(lesson.listening, question => [
      { text: asText(question?.question), style: 'itemTitle' },
      Array.isArray(question?.options) ? { ol: question.options.map(asText).filter(Boolean), style: 'body' } : '',
      includeAnswers && correctOption(question?.options, question?.answer)
        ? { text: `${label('answer', 'Answer')}: ${correctOption(question.options, question.answer)}`, style: 'answer' } : '',
      includeAnswers ? { text: asText(question?.text), style: 'translation' } : '',
      includeAnswers ? { text: asText(question?.explanation), style: 'translation' } : '',
    ]);
  }
  if (lesson.quiz?.length) {
    heading(label('quiz', 'Quiz'));
    items(lesson.quiz, question => [
      { text: asText(question?.question), style: 'itemTitle' },
      Array.isArray(question?.options) ? { ol: question.options.map(asText).filter(Boolean), style: 'body' } : '',
      includeAnswers && correctOption(question?.options, question?.answer)
        ? { text: `${label('answer', 'Answer')}: ${correctOption(question.options, question.answer)}`, style: 'answer' } : '',
      includeAnswers ? { text: asText(question?.explanation), style: 'translation' } : '',
    ]);
  }
  if (lesson.tips?.length) {
    heading(label('tips', 'Study tips'));
    items(lesson.tips, tip => [{ text: tip, style: 'body' }]);
  }

  return {
    info: { title: `${asText(title)} - LinguaDeck`, subject: `${language} ${level}`, creator: 'LinguaDeck' },
    pageSize: 'A4',
    pageMargins: [42, 44, 42, 48],
    content,
    defaultStyle: { font: 'Roboto', fontSize: 10, color: '#222222', lineHeight: 1.25 },
    styles: {
      brand: { fontSize: 12, bold: true, color: '#315b79', margin: [0, 0, 0, 7] },
      title: { fontSize: 20, bold: true, margin: [0, 0, 0, 5] },
      metadata: { fontSize: 9, color: '#58636b' },
      sectionHeading: { fontSize: 13, bold: true, color: '#315b79' },
      itemTitle: { bold: true, margin: [0, 2, 0, 3] },
      body: { fontSize: 10 },
      translation: { fontSize: 9, color: '#58636b' },
      example: { fontSize: 9, italics: true, color: '#404b52' },
      answer: { fontSize: 9, bold: true, color: '#315b79', margin: [0, 3, 0, 2] },
    },
    footer: (currentPage, pageCount) => ({
      columns: [
        { text: 'LinguaDeck', alignment: 'left' },
        { text: `${currentPage} / ${pageCount}`, alignment: 'right' },
      ],
      fontSize: 8,
      color: '#68757c',
      margin: [42, 14, 42, 0],
    }),
  };
}

export function buildVocabularyPdfDefinition({
  items, title = 'Personal vocabulary', language, date = new Date(),
  includeTranslations = true, labels = {}, logoSvg = null,
}) {
  if (!Array.isArray(items) || !items.length || !asText(language) || Number.isNaN(new Date(date).getTime())) {
    throw new Error('invalid_vocabulary_pdf_input');
  }
  const label = (key, fallback) => asText(labels[key]) || fallback;
  const content = [];
  if (logoSvg) content.push({ svg: logoSvg, width: 42, height: 42, alignment: 'left', margin: [0, 0, 0, 6] });
  content.push(
    { text: 'LinguaDeck', style: 'brand' },
    { text: asText(title), style: 'title' },
    { text: `${language} · ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(date))}`, style: 'metadata', margin: [0, 0, 0, 12] },
  );
  items.forEach(item => {
    const term = asText(item?.term || item?.word);
    if (!term) return;
    const partOfSpeech = asText(item.partOfSpeech || item.part_of_speech);
    const translationText = asText(item.translation);
    const definition = asText(item.definition);
    const example = asText(item.example || item.exampleSentence || item.example_sentence);
    const professionalExample = asText(item.professionalExample || item.professional_example);
    const synonyms = Array.isArray(item.synonyms) ? item.synonyms.map(asText).filter(Boolean) : [];
    const antonyms = Array.isArray(item.antonyms) ? item.antonyms.map(asText).filter(Boolean) : [];
    const forms = item.forms && typeof item.forms === 'object'
      ? Object.entries(item.forms).filter(([, value]) => typeof value === 'string' && value.trim())
      : [];
    const memory = asText(item.memoryLevel || item.memory_level || item.repetitions);
    content.push({ stack: [
      { text: `${term}${partOfSpeech ? ` · ${partOfSpeech}` : ''}`, style: 'itemTitle' },
      includeTranslations && translationText ? { text: translationText, style: 'translation' } : '',
      definition ? { text: definition, style: 'body' } : '',
      synonyms.length ? { text: `${label('synonyms', 'Synonyms')}: ${synonyms.join(', ')}`, style: 'body' } : '',
      antonyms.length ? { text: `${label('antonyms', 'Antonyms')}: ${antonyms.join(', ')}`, style: 'body' } : '',
      example ? { text: example, style: 'example' } : '',
      professionalExample ? { text: `${label('professionalExample', 'Professional')}: ${professionalExample}`, style: 'example' } : '',
      forms.length ? { text: `${label('forms', 'Forms')}: ${forms.map(([key, value]) => `${key}: ${value}`).join(', ')}`, style: 'body' } : '',
      memory ? { text: `${label('memory', 'Memory')}: ${memory}`, style: 'metadata' } : '',
    ].filter(Boolean), margin: [0, 0, 0, 9], unbreakable: true });
  });
  if (!content.length) throw new Error('invalid_vocabulary_pdf_input');
  return {
    info: { title: `${asText(title)} - LinguaDeck`, subject: language, creator: 'LinguaDeck' },
    pageSize: 'A4',
    pageMargins: [42, 44, 42, 48],
    content,
    defaultStyle: { font: 'Roboto', fontSize: 10, color: '#222222', lineHeight: 1.25 },
    styles: {
      brand: { fontSize: 12, bold: true, color: '#315b79', margin: [0, 0, 0, 7] },
      title: { fontSize: 20, bold: true, margin: [0, 0, 0, 5] },
      metadata: { fontSize: 9, color: '#58636b' },
      itemTitle: { bold: true, margin: [0, 2, 0, 3] },
      body: { fontSize: 10 },
      translation: { fontSize: 9, color: '#58636b' },
      example: { fontSize: 9, italics: true, color: '#404b52' },
    },
    footer: (currentPage, pageCount) => ({
      columns: [
        { text: 'LinguaDeck', alignment: 'left' },
        { text: `${currentPage} / ${pageCount}`, alignment: 'right' },
      ],
      fontSize: 8,
      color: '#68757c',
      margin: [42, 14, 42, 0],
    }),
  };
}
