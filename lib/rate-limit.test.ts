import { readFileSync } from "node:fs";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { checkRateLimit, clientIp } from "./rate-limit";

vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: vi.fn() }));

const conEnv = (env: object) =>
  vi.mocked(getCloudflareContext).mockReturnValue({ env } as never);

afterEach(() => vi.resetAllMocks());

describe("checkRateLimit", () => {
  it("frena cuando el contador dice que se pasó", async () => {
    const limit = vi.fn().mockResolvedValue({ success: false });
    conEnv({ RATE_LIMIT_LOGIN: { limit } });
    expect(await checkRateLimit("login", "1.2.3.4")).toEqual({ ok: false });
    expect(limit).toHaveBeenCalledWith({ key: "1.2.3.4" });
  });

  it("deja pasar si el contador falla, si no existe o si no hay a quién contar", async () => {
    conEnv({ RATE_LIMIT_LOGIN: { limit: vi.fn().mockRejectedValue(new Error("caído")) } });
    expect(await checkRateLimit("login", "1.2.3.4")).toEqual({ ok: true });

    conEnv({});
    expect(await checkRateLimit("login", "1.2.3.4")).toEqual({ ok: true });

    const limit = vi.fn().mockResolvedValue({ success: false });
    conEnv({ RATE_LIMIT_LOGIN: { limit } });
    expect(await checkRateLimit("login", null)).toEqual({ ok: true });
    expect(limit).not.toHaveBeenCalled();
  });

  // Como el código deja pasar si falta el contador, borrarlo de la configuración no
  // daría ningún error: el sitio quedaría sin límite en silencio, que ya pasó una vez.
  it("cada contador que usa el código está en wrangler.jsonc", async () => {
    const { config } = ts.parseConfigFileTextToJson(
      "wrangler.jsonc",
      readFileSync("wrangler.jsonc", "utf-8"),
    );
    const enWrangler: string[] = config.ratelimits.map((r: { name: string }) => r.name);
    const pedidos: string[] = [];
    conEnv(new Proxy({}, { get: (_, nombre) => void pedidos.push(String(nombre)) }));
    for (const kind of ["conditions", "review", "login"] as const) {
      await checkRateLimit(kind, "x");
    }
    expect(pedidos).toHaveLength(3);
    expect(enWrangler.sort()).toEqual(pedidos.sort());

    const ids = config.ratelimits.map((r: { namespace_id: string }) => r.namespace_id);
    expect(new Set(ids).size).toBe(ids.length); // un id repetido compartiría la cuenta
  });
});

describe("clientIp", () => {
  it("usa la IP que pone Cloudflare e ignora la que manda el visitante", () => {
    const headers = new Headers({
      "x-forwarded-for": "9.9.9.9, 1.2.3.4",
      "cf-connecting-ip": "1.2.3.4",
    });
    expect(clientIp(headers)).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "x-forwarded-for": "9.9.9.9" }))).toBeNull();
  });
});
