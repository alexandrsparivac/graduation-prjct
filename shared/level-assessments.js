export const ASSESSMENT_LEVELS = Object.freeze(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
export const PLACEMENT_MIN_QUESTIONS = 20;
export const PLACEMENT_MAX_QUESTIONS = 30;
export const PLACEMENT_QUESTION_COUNT = 24;
export const PROMOTION_QUESTION_COUNT = 30;

export function nextAssessmentLevel(level) {
  const index = ASSESSMENT_LEVELS.indexOf(level);
  return index < 0 || index === ASSESSMENT_LEVELS.length - 1
    ? null
    : ASSESSMENT_LEVELS[index + 1];
}

export function normalizeAssessmentQuestion(question) {
  if (!question || typeof question !== 'object') {
    throw new TypeError('Assessment question is missing.');
  }
  const { id, prompt, options, number, total } = question;
  if (
    typeof id !== 'string'
    || typeof prompt !== 'string'
    || !Array.isArray(options)
    || options.length !== 4
    || options.some(option => typeof option !== 'string')
  ) {
    throw new TypeError('Assessment question is invalid.');
  }
  return { id, prompt, options, number, total };
}
