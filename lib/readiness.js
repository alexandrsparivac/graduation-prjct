const REQUIRED_CONFIG = ['SUPABASE_URL', 'SUPABASE_ANON_KEY'];

export function isApplicationReady(environment = process.env) {
  const hasAiProvider = ['GEMINI_API_KEY', 'GROQ_API_KEY']
    .some(key => typeof environment[key] === 'string' && environment[key].trim().length > 0);
  return hasAiProvider && REQUIRED_CONFIG.every(key => typeof environment[key] === 'string' && environment[key].trim().length > 0);
}

/** Optional integrations that degrade gracefully when their key is missing. */
export function optionalIntegrations(environment = process.env) {
  return {
    // Shared lesson cache and admin writes go through the service key;
    serviceKey: Boolean(environment.SUPABASE_SERVICE_ROLE_KEY),
  };
}
