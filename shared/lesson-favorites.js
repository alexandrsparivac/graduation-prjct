export async function isLessonFavorite(sb, { userId, lessonId, nativeLanguage }) {
  const { data, error } = await sb.from('user_lesson_favorites')
    .select('lesson_id')
    .eq('user_id', userId)
    .eq('lesson_id', lessonId)
    .eq('native_language', nativeLanguage)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function setLessonFavorite(sb, { userId, lessonId, nativeLanguage, favorite }) {
  const query = sb.from('user_lesson_favorites');
  const result = favorite
    ? await query.upsert(
      { user_id: userId, lesson_id: lessonId, native_language: nativeLanguage },
      { onConflict: 'user_id,lesson_id,native_language', ignoreDuplicates: true },
    )
    : await query.delete()
      .eq('user_id', userId)
      .eq('lesson_id', lessonId)
      .eq('native_language', nativeLanguage);
  if (result.error) throw result.error;
}
