import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

// Caché de Next (ISR de /mapa y /sitemap, unstable_cache del plan de la noche,
// fetch de Open-Meteo con revalidate) persistida en R2. La revalidación por
// tiempo usa la cola en memoria del worker: alcanza para un sitio chico y evita
// sumar Durable Objects. /punto es force-dynamic, así que no hace falta tag cache.
export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
  queue: memoryQueue,
});
