import test from 'node:test';
import assert from 'node:assert/strict';
import { isLessonFavorite, setLessonFavorite } from './lesson-favorites.js';

const favorite = { userId: 'user-1', lessonId: 'lesson-1', nativeLanguage: 'ro' };

test('reads favorite state scoped to user, lesson and localized version', async () => {
  const calls = [];
  const sb = {
    from(table) {
      calls.push(['from', table]);
      return {
        select(columns) { calls.push(['select', columns]); return this; },
        eq(column, value) { calls.push(['eq', column, value]); return this; },
        async maybeSingle() { return { data: { lesson_id: favorite.lessonId }, error: null }; },
      };
    },
  };

  assert.equal(await isLessonFavorite(sb, favorite), true);
  assert.deepEqual(calls, [
    ['from', 'user_lesson_favorites'],
    ['select', 'lesson_id'],
    ['eq', 'user_id', favorite.userId],
    ['eq', 'lesson_id', favorite.lessonId],
    ['eq', 'native_language', favorite.nativeLanguage],
  ]);
});

test('upserts favorite idempotently and deletes only the selected localized version', async () => {
  const operations = [];
  const sb = {
    from(table) {
      assert.equal(table, 'user_lesson_favorites');
      return {
        async upsert(row, options) { operations.push({ type: 'upsert', row, options }); return { error: null }; },
        delete() {
          return {
            eq(column, value) {
              operations.push({ type: 'delete-filter', column, value });
              return this;
            },
            then(resolve) { return resolve({ error: null }); },
          };
        },
      };
    },
  };

  await setLessonFavorite(sb, { ...favorite, favorite: true });
  await setLessonFavorite(sb, { ...favorite, favorite: false });

  assert.deepEqual(operations[0], {
    type: 'upsert',
    row: { user_id: favorite.userId, lesson_id: favorite.lessonId, native_language: favorite.nativeLanguage },
    options: { onConflict: 'user_id,lesson_id,native_language', ignoreDuplicates: true },
  });
  assert.deepEqual(operations.slice(1), [
    { type: 'delete-filter', column: 'user_id', value: favorite.userId },
    { type: 'delete-filter', column: 'lesson_id', value: favorite.lessonId },
    { type: 'delete-filter', column: 'native_language', value: favorite.nativeLanguage },
  ]);
});

test('does not hide database failures', async () => {
  const failure = new Error('database unavailable');
  const sb = {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        async maybeSingle() { return { data: null, error: failure }; },
      };
    },
  };

  await assert.rejects(isLessonFavorite(sb, favorite), failure);
});
