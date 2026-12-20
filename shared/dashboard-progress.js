/** Activity uses every recorded completion, independently of selected study level.
 * Attempts preserve repeat lessons; progress supplies older completions which
 * predate attempt history. Never manufacture a completion from a draft.
 */
export function dashboardActivity(progress = [], attempts = [], language) {
  const result = [], seenAttempts = new Set(), attemptedLessons = new Set();
  const metadata = new Map(progress.map(p => [p.lesson_id, Array.isArray(p.lessons) ? p.lessons[0] : p.lessons]));
  for (const attempt of attempts) {
    if (attempt.language_code !== language || !attempt.completed_at || Number.isNaN(Date.parse(attempt.completed_at))) continue;
    const id = attempt.attempt_id || attempt.sequence || `${attempt.lesson_id}:${attempt.completed_at}`;
    if (seenAttempts.has(id)) continue;
    seenAttempts.add(id); attemptedLessons.add(attempt.lesson_id);
    result.push({...attempt, completed:true, lessons:(Array.isArray(attempt.lessons) ? attempt.lessons[0] : attempt.lessons) || metadata.get(attempt.lesson_id) || {language_code:attempt.language_code,level:attempt.level}});
  }
  for (const row of progress) {
    const lesson = Array.isArray(row.lessons) ? row.lessons[0] : row.lessons;
    if (lesson?.language_code !== language || !row.completed || !row.completed_at || Number.isNaN(Date.parse(row.completed_at))) continue;
    if (attemptedLessons.has(row.lesson_id)) continue;
    result.push({...row,lessons:lesson});
  }
  return result;
}
