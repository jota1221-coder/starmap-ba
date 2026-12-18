import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { env } from "@/lib/env";

function createPrismaClient() {
  // Prisma 7 requiere un driver adapter. Usamos el de Neon (serverless).
  // env.DATABASE_URL valida y falla con mensaje claro si falta.
  const adapter = new PrismaNeon({ connectionString: env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

// En Cloudflare Workers una conexión (WebSocket) abierta durante una request
// no se puede usar desde otra: el runtime corta con "Cannot perform I/O on
// behalf of a different request" y la página queda colgada. Por eso en el
// worker hay UN cliente por request, guardado contra el `ctx` de esa request
// (WeakMap: se libera solo cuando termina). Fuera del worker (next dev, tests,
// build) no hay contexto de Cloudflare y se usa un único cliente compartido.
const perRequest = new WeakMap<object, PrismaClient>();
let shared: PrismaClient | undefined;

function requestKey(): object | undefined {
  try {
    return getCloudflareContext().ctx as object;
  } catch {
    return undefined;
  }
}

export function getPrisma(): PrismaClient {
  const key = requestKey();
  if (!key) return (shared ??= createPrismaClient());
  let client = perRequest.get(key);
  if (!client) {
    client = createPrismaClient();
    perRequest.set(key, client);
  }
  return client;
}

// `prisma` se mantiene como antes para no tocar cada import: es un proxy que
// resuelve el cliente de la request actual en cada acceso.
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrisma();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
