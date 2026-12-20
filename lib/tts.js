// Voice presets for the private Bark worker (suno-ai/bark, bark-service/).
// Each preset is a history prompt that biases the speaker's timbre; the text
// itself decides the spoken language. Languages without a native Bark v2
// preset reuse the closest-sounding one — see bark-service/server.py.
export const FEMALE_NEURAL_VOICES = Object.freeze({
  en: 'v2/en_speaker_9', de: 'v2/de_speaker_9',
  fr: 'v2/fr_speaker_9', es: 'v2/es_speaker_9',
  it: 'v2/it_speaker_9', pt: 'v2/pt_speaker_9',
  nl: 'v2/de_speaker_9', sv: 'v2/de_speaker_9', no: 'v2/de_speaker_9',
  da: 'v2/de_speaker_9', fi: 'v2/de_speaker_9', pl: 'v2/pl_speaker_9',
  cs: 'v2/pl_speaker_9', hu: 'v2/de_speaker_9', el: 'v2/tr_speaker_9',
  tr: 'v2/tr_speaker_9', ru: 'v2/ru_speaker_9', uk: 'v2/ru_speaker_9',
  ar: 'v2/en_speaker_9', he: 'v2/en_speaker_9', hi: 'v2/hi_speaker_9',
  zh: 'v2/zh_speaker_9', ja: 'v2/ja_speaker_9', ko: 'v2/ko_speaker_9',
  ro: 'v2/it_speaker_9'
});

export const NEURAL_VOICES = Object.freeze({
  en: 'v2/en_speaker_6', de: 'v2/de_speaker_6',
  fr: 'v2/fr_speaker_6', es: 'v2/es_speaker_6',
  it: 'v2/it_speaker_6', pt: 'v2/pt_speaker_6',
  nl: 'v2/de_speaker_6', sv: 'v2/de_speaker_6', no: 'v2/de_speaker_6',
  da: 'v2/de_speaker_6', fi: 'v2/de_speaker_6', pl: 'v2/pl_speaker_6',
  cs: 'v2/pl_speaker_6', hu: 'v2/de_speaker_6', el: 'v2/tr_speaker_6',
  tr: 'v2/tr_speaker_6', ru: 'v2/ru_speaker_6', uk: 'v2/ru_speaker_6',
  ar: 'v2/en_speaker_6', he: 'v2/en_speaker_6', hi: 'v2/hi_speaker_6',
  zh: 'v2/zh_speaker_6', ja: 'v2/ja_speaker_6', ko: 'v2/ko_speaker_6',
  ro: 'v2/it_speaker_6'
});

const VOICE_TYPES = Object.freeze({ male: NEURAL_VOICES, female: FEMALE_NEURAL_VOICES });

export function speechInput(input = {}) {
  if (!input || typeof input !== 'object') throw new Error('Invalid speech input');
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  if (!text || text.length > 8000) throw new Error('Speech text must contain 1–8000 characters');
  const language = typeof input.locale === 'string' ? input.locale.toLowerCase().split('-')[0] : '';
  const code = language === 'nb' ? 'no' : language;
  if (!Object.hasOwn(NEURAL_VOICES, code)) throw new Error('Unsupported speech language');
  const voiceType = input.voiceType === undefined ? 'female' : input.voiceType;
  if (typeof voiceType !== 'string' || !Object.hasOwn(VOICE_TYPES, voiceType)) {
    throw new Error('Unsupported speech voice type');
  }
  const rate = input.rate === undefined ? 0.95 : input.rate;
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0.5 || rate > 1.5) {
    throw new Error('Speech rate must be between 0.5 and 1.5');
  }
  return { text, language: code, voice: VOICE_TYPES[voiceType][code], voiceType, rate: Math.round(rate * 100) / 100 };
}

// Bark receives plain text; keep control characters and XML markup out of it
// so lesson vocabulary like <div> or A&B is spoken as written.
export const escapeSpeechText = text => text
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/[&<>]/g, c => ({ '&': 'and', '<': 'less than', '>': 'greater than' }[c]));

/** Send only the lesson text to the private Bark worker; it returns WAV audio. */
export async function synthesizeSpeech(input, { serviceUrl = process.env.BARK_SERVICE_URL || 'http://127.0.0.1:8764',
  serviceToken = process.env.BARK_SERVICE_TOKEN, fetchImpl = fetch, timeoutMs = 300_000 } = {}) {
  const unavailable = Object.assign(new Error('speech_unavailable'), { code: 'speech_unavailable' });
  if (!serviceToken) throw unavailable;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
  try {
    const response = await fetchImpl(`${serviceUrl.replace(/\/$/, '')}/tts?language=${encodeURIComponent(input.language)}&voice=${encodeURIComponent(input.voiceType)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${serviceToken}`, 'Content-Type': 'text/plain; charset=utf-8' },
      body: escapeSpeechText(input.text),
      signal: controller.signal,
    });
    if (!response.ok) throw unavailable;
    const audio = Buffer.from(await response.arrayBuffer());
    if (!audio.length) throw unavailable;
    return audio;
  } finally {
    clearTimeout(timer);
  }
}

/** Bounded memory cache: identical clicks share one request; failures retry. */
export function createSpeechService({ synthesize = synthesizeSpeech, maxBytes = 32 * 1024 * 1024, maxEntries = 128, ttlMs = 3600_000 } = {}) {
  const cache = new Map();
  const pending = new Map();
  let bytes = 0;
  const drop = key => { bytes -= cache.get(key).audio.length; cache.delete(key); };
  return async input => {
    const key = JSON.stringify(input);
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) {
      cache.delete(key); cache.set(key, hit);
      return hit.audio;
    }
    if (hit) drop(key);
    if (pending.has(key)) return pending.get(key);
    if (pending.size >= 6) throw new Error('Speech provider is busy');
    const job = (async () => {
      const audio = await synthesize(input);
      if (audio.length <= maxBytes) {
        cache.set(key, { audio, expires: Date.now() + ttlMs });
        bytes += audio.length;
        while (bytes > maxBytes || cache.size > maxEntries) drop(cache.keys().next().value);
      }
      return audio;
    })();
    pending.set(key, job);
    try { return await job; } finally { pending.delete(key); }
  };
}
