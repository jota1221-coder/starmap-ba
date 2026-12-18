// Corre `prisma migrate deploy` antes del build (con un reintento por el
// cold-start de Neon). Si no hay conexión directa configurada (por ejemplo,
// en un build de Cloudflare antes de cargar la variable), avisa y sigue:
// el build no tiene por qué fallar por eso, pero las migraciones quedan sin correr.
import { execSync } from "node:child_process";
if (process.env.VERCEL_ENV === "preview") process.exit(0); // previews de Vercel: sin migraciones

if (!process.env.DIRECT_DATABASE_URL && !process.env.DATABASE_URL) {
  console.warn("[migrate] Sin DIRECT_DATABASE_URL ni DATABASE_URL: salteo las migraciones.");
  process.exit(0);
}
const run = () => execSync("npx prisma migrate deploy", { stdio: "inherit" });
try {
  run();
} catch {
  console.warn("[migrate] Falló el primer intento (¿Neon dormido?). Reintento en 5 s...");
  await new Promise((r) => setTimeout(r, 5000));
  run();
}
