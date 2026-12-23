import { headers } from "next/headers";
import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { EmailConfig } from "next-auth/providers/email";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";

const FROM = process.env.EMAIL_FROM ?? "StarMap BA <onboarding@resend.dev>";
const ENLACE_MIN = 30; // cuánto dura el enlace de ingreso

/**
 * Provider de magic link.
 * - Producción: envía el email vía Resend (si hay RESEND_API_KEY).
 * - Desarrollo: imprime el link en la consola del server (no requiere
 *   ningún servicio externo para probar el flujo).
 */
const magicLink: EmailConfig = {
  id: "email",
  type: "email",
  name: "Email",
  from: FROM,
  maxAge: ENLACE_MIN * 60,
  options: {},
  async sendVerificationRequest({ identifier, url }) {
    const apiKey = process.env.RESEND_API_KEY;

    if (!apiKey) {
      // En producción NUNCA loggear el link: iría a los logs de Vercel y
      // cualquiera con acceso a los logs podría secuestrar el login. Fallar
      // ruidosamente es más seguro que filtrar el token.
      if (process.env.NODE_ENV === "production") {
        throw new Error(
          "RESEND_API_KEY no está configurada en producción: no se puede enviar el magic link.",
        );
      }
      console.log("\n════════════════ MAGIC LINK (dev) ════════════════");
      console.log(`Para: ${identifier}`);
      console.log(url);
      console.log("═══════════════════════════════════════════════════\n");
      // Conveniencia de desarrollo: escribir el link a un archivo local
      // (gitignored) para poder abrirlo fácil. Solo en dev sin Resend.
      try {
        const { writeFile } = await import("node:fs/promises");
        await writeFile(".dev-magic-link.txt", url, "utf-8");
      } catch {
        /* no-op */
      }
      return;
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        to: identifier,
        subject: "Entrá a StarMap BA",
        html: `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto">
          <h2 style="color:#0b0f17">StarMap BA</h2>
          <p>Tocá el botón para entrar a tu cuenta:</p>
          <p><a href="${url}" style="display:inline-block;background:#e0a96d;color:#0b0f17;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600">Entrar a StarMap BA</a></p>
          <p style="color:#888;font-size:12px">Si no pediste esto, ignorá este mail. El enlace vence en 30 minutos.</p>
        </div>`,
      }),
    });

    if (!res.ok) {
      throw new Error(`Resend respondió ${res.status}`);
    }
  },
};

/**
 * Hasta 3 enlaces por mail cada 15 minutos, para que nadie use el formulario para
 * llenarle la casilla a otro. No hace falta un contador: cada pedido ya deja una fila
 * que vence a los 30 minutos, así que las que todavía tienen más de 15 por delante
 * se pidieron en los últimos 15.
 */
async function pidioDemasiados(identifier: string): Promise<boolean> {
  const recientes = await prisma.verificationToken.count({
    where: {
      identifier,
      expires: { gt: new Date(Date.now() + (ENLACE_MIN - 15) * 60_000) },
    },
  });
  return recientes >= 3;
}

// Config perezosa (se arma en cada request, no al importar el módulo): en
// Cloudflare los secretos llegan recién en runtime, y `next build` importa
// este archivo para recolectar las rutas. Así el fail-fast de AUTH_SECRET
// sigue avisando claro, pero cuando se usa, no al compilar.
export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: PrismaAdapter(prisma),
  secret: env.AUTH_SECRET,
  session: { strategy: "database" },
  providers: [magicLink],
  pages: { signIn: "/login", verifyRequest: "/login/revisa" },
  callbacks: {
    // El límite va acá y no en la página de login: este paso corre siempre que está
    // por salir un mail, también si alguien le pega directo a /api/auth/signin/email.
    // Al tocar el enlace corre otra vez, sin `verificationRequest`.
    async signIn({ user, email }) {
      if (!email?.verificationRequest) return true;
      const { ok } = await checkRateLimit("login", clientIp(await headers()));
      if (!ok || (await pidioDemasiados(user.email ?? ""))) return "/login?error=rate";
      return true;
    },
    // Solo el id. Lo que salga de acá también lo devuelve /api/auth/session, y la sesión
    // completa trae el `sessionToken`: con él a la vista, la cookie httpOnly no protege nada.
    session({ session, user }) {
      return { expires: session.expires, user: { id: user.id } };
    },
  },
}));
