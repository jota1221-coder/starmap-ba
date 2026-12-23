/** Bindings propios de wrangler.jsonc. `npm run cf-typegen` reemplaza este archivo por la lista completa. */
interface CloudflareEnv {
  RATE_LIMIT_CONDITIONS?: RateLimit;
  RATE_LIMIT_REVIEW?: RateLimit;
  RATE_LIMIT_LOGIN?: RateLimit;
}
