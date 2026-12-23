/**
 * Límite de pedidos con el contador propio de Cloudflare (`ratelimits` en
 * wrangler.jsonc): sin servicio externo ni secretos. Es aproximado y cuenta por
 * ubicación de Cloudflare; alcanza para frenar abusos. La ventana más larga que
 * permite es 1 minuto: el tope de mails de ingreso cada 15 está en auth.ts.
 *
 * Si no hay contador o falla, deja pasar: preferimos eso a trabar a alguien.
 */
import { getCloudflareContext } from "@opennextjs/cloudflare";

const BINDINGS = {
  conditions: "RATE_LIMIT_CONDITIONS", // protege la cuota de Open-Meteo (por IP)
  review: "RATE_LIMIT_REVIEW", // anti-spam de reseñas (por usuario)
  login: "RATE_LIMIT_LOGIN", // pedidos del mail de ingreso (por IP)
} as const;

export type RateLimitKind = keyof typeof BINDINGS;

/** `identifier`: IP para acciones anónimas, userId para acciones con sesión. */
export async function checkRateLimit(
  kind: RateLimitKind,
  identifier: string | null,
): Promise<{ ok: boolean }> {
  if (!identifier) return { ok: true };
  try {
    const limiter = getCloudflareContext().env[BINDINGS[kind]];
    if (!limiter) return { ok: true };
    const { success } = await limiter.limit({ key: identifier });
    return { ok: success };
  } catch {
    return { ok: true };
  }
}

/**
 * IP real del visitante. `cf-connecting-ip` la escribe Cloudflare y no se puede
 * inventar; el primer valor de `x-forwarded-for`, que se usaba antes, sí.
 */
export function clientIp(headers: Headers): string | null {
  return headers.get("cf-connecting-ip");
}
