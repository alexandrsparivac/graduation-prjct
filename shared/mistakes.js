const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORIES = new Set(['grammar', 'vocabulary', 'reading', 'listening', 'comprehension', 'other']);

export async function recordMistakeAttempt(sb, {
  lessonId, category, question, options = [], userAnswer, correctAnswer, explanation = '', isCorrect,
}) {
  if (!UUID.test(lessonId || '') || !CATEGORIES.has(category)
    || typeof question !== 'string' || !question.trim() || question.length > 1000
    || !Array.isArray(options) || options.length > 4
    || !options.every(option => typeof option === 'string' && option.length <= 500)
    || typeof userAnswer !== 'string' || !userAnswer.trim() || userAnswer.length > 1000
    || typeof correctAnswer !== 'string' || !correctAnswer.trim() || correctAnswer.length > 1000
    || typeof explanation !== 'string' || explanation.length > 1000
    || typeof isCorrect !== 'boolean') {
    throw new Error('invalid_mistake_attempt');
  }
  const { data, error } = await sb.rpc('record_lesson_mistake', {
    p_lesson_id: lessonId,
    p_category: category,
    p_question: question.trim(),
    p_options: options,
    p_user_answer: userAnswer.trim(),
    p_correct_answer: correctAnswer.trim(),
    p_explanation: explanation,
    p_is_correct: isCorrect,
  });
  if (error) throw error;
  return data;
}

export async function loadMistakes(sb, { userId, language, level, category, includeResolved = false }) {
  let query = sb.from('user_mistakes')
    .select('id,lesson_id,language_code,level,category,question,options,user_answer,correct_answer,explanation,wrong_count,correct_streak,resolved,created_at,updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (language) query = query.eq('language_code', language);
  if (level) query = query.eq('level', level);
  if (category) query = query.eq('category', category);
  if (!includeResolved) query = query.eq('resolved', false);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}
