import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

// Caché de Next (ISR de /sitemap, unstable_cache de los lugares y del plan de la noche,
// fetch de Open-Meteo con revalidate) persistida en Workers KV (incluido en el plan Paid; R2 pedía activar otra suscripción). La revalidación por
// tiempo usa la cola en memoria del worker: alcanza para un sitio chico y evita
// sumar Durable Objects. /punto es force-dynamic, así que no hace falta tag cache.
export default defineCloudflareConfig({
  incrementalCache: kvIncrementalCache,
  queue: memoryQueue,
});
