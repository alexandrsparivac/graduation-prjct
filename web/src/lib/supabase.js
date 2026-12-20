import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — check web/.env');
}

// Supabase consumes the callback hash before React finishes loading.
export const recoveryCallback = new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery';
export const supabase = createClient(url, anonKey);
