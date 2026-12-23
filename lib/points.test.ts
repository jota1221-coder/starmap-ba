import { expect, it, vi } from "vitest";
import { getMapPoints } from "./points";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { observationPoint: { findMany } } }));
// Como la caché de Next: guarda el resultado en JSON y no vuelve a preguntar.
vi.mock("next/cache", () => ({
  unstable_cache: (pedir: () => Promise<unknown>) => {
    let guardado: string | undefined;
    return async () => JSON.parse((guardado ??= JSON.stringify(await pedir())));
  },
}));

it("le pide los lugares a la base una sola vez y no pierde las fechas", async () => {
  const lugar = { slug: "tandil", updatedAt: new Date("2026-12-01T03:00:00Z") };
  findMany.mockResolvedValue([lugar]);

  expect(await getMapPoints()).toEqual([lugar]);
  expect(await getMapPoints()).toEqual([lugar]);
  expect(findMany).toHaveBeenCalledTimes(1);
});
