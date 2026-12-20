import { supabase } from './supabase.js';
import { loadCatalogTranslations, restoreProfileLanguage } from './legacy.js';

export async function signOut() {
  await supabase.auth.signOut();
}

// Coalesce overlapping reads only; completed reads are never cached so edits
// and account changes are visible immediately.
const profileRequests = new Map();
export function getProfile(userId, { fresh = false } = {}) {
  if (!fresh && profileRequests.has(userId)) return profileRequests.get(userId);
  const request = (async () => {
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    await restoreProfileLanguage(supabase, userId, data);
    void loadCatalogTranslations(supabase).catch(() => {});
    return data;
  })();
  profileRequests.set(userId, request);
  const clear = () => { if (profileRequests.get(userId) === request) profileRequests.delete(userId); };
  request.then(clear, clear);
  return request;
}

export const missingSession = (error) =>
  error?.name === 'AuthSessionMissingError' ||
  ['session_not_found', 'refresh_token_not_found', 'refresh_token_already_used'].includes(error?.code) ||
  error?.message === 'Auth session missing!';
