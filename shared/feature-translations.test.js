import test from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_TRANSLATIONS, FEATURE_TRANSLATION_KEYS } from './feature-translations.js';

const locales = [
  'ar', 'cs', 'da', 'de', 'el', 'en', 'es', 'fi', 'fr', 'he', 'hi', 'hu', 'it',
  'ja', 'ko', 'nl', 'no', 'pl', 'pt', 'ro', 'ru', 'sv', 'tr', 'uk', 'zh',
];

test('all supported locales have every new UI translation and matching placeholders', () => {
  for (const locale of locales) {
    const translations = FEATURE_TRANSLATIONS[locale];
    assert.ok(translations, `missing feature translations for ${locale}`);
    for (const key of FEATURE_TRANSLATION_KEYS) {
      assert.equal(typeof translations[key], 'string', `${locale} is missing ${key}`);
      assert.ok(translations[key].trim(), `${locale} has an empty translation for ${key}`);
    }
  }
  for (const key of FEATURE_TRANSLATION_KEYS) {
    const placeholders = (FEATURE_TRANSLATIONS.en[key].match(/\{\w+\}/g) || []).sort();
    for (const locale of locales) {
      assert.deepEqual((FEATURE_TRANSLATIONS[locale][key].match(/\{\w+\}/g) || []).sort(), placeholders,
        `${locale} placeholder mismatch for ${key}`);
    }
  }
});
