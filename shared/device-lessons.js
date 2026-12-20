// Browser-only lessons never have a Supabase lesson id. Keep their scores
// separate from server-verified attempts used for level promotion.
const cacheKey = (userId, params, native, ...version) =>
  'ld:lesson:' + JSON.stringify([userId, params.lang, params.domain, params.topic, params.level, native, ...version]);
const scoresKey = userId => 'ld:scores:' + userId;

export function deviceLesson(userId, params, native, id) {
  try {
    let row = JSON.parse(localStorage.getItem(cacheKey(userId, params, native)));
    if (id && row?.id !== id) row = JSON.parse(localStorage.getItem(cacheKey(userId, params, native, id)));
    if (id && row?.id !== id) return null;
    return row?.localOnly && row.id && row.content ? row : null;
  } catch { return null; }
}

export function saveDeviceLesson(userId, params, native, row) {
  const previous = deviceLesson(userId, params, native);
  // Archive first. If storage is full, leave the previous version intact.
  if (previous && previous.id !== row.id) {
    localStorage.setItem(cacheKey(userId, params, native, previous.id), JSON.stringify(previous));
  }
  localStorage.setItem(cacheKey(userId, params, native), JSON.stringify({ ...row, savedAt: new Date().toISOString() }));
}

export function listDeviceLessons(userId) {
  const items = new Map();
  const prefix = 'ld:lesson:[' + JSON.stringify(userId) + ',';
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const [, lang, domain, topic, level, savedNative] = JSON.parse(key.slice('ld:lesson:'.length));
      const row = JSON.parse(localStorage.getItem(key));
      if (!row?.localOnly || !row.id || !row.content?.title) continue;
      items.set(row.id, {
        title: row.content.title, date: row.savedAt,
        params: { lang, domain, topic, level, savedNative, savedId: row.id, savedSource: 'device' },
      });
    } catch { /* Ignore a damaged entry without hiding the rest. */ }
  }
  return [...items.values()];
}

export function deviceScores(userId, language) {
  try {
    const rows = JSON.parse(localStorage.getItem(scoresKey(userId)) || '[]');
    return rows.filter(row => row?.lessons && (!language || row.language_code === language));
  } catch { return []; }
}

export function saveDeviceScore(userId, params, content, { lessonId, attemptId, answers }) {
  const { lang: language_code, level, topic, domain: domain_slug } = params;
  const score = content.quiz.filter((item, i) => item.answer === answers[i]).length;
  const result = {
    lesson_id: lessonId, attempt_id: attemptId, language_code, level, score, total: answers.length,
    completed: true, completed_at: new Date().toISOString(), localOnly: true,
    lessons: { id: lessonId, language_code, level, topic, domain_slug },
  };
  const rows = deviceScores(userId).filter(row => row.attempt_id !== attemptId);
  localStorage.setItem(scoresKey(userId), JSON.stringify([result, ...rows].slice(0, 500)));
  return result;
}
