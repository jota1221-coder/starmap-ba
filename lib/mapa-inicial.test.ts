import { describe, expect, it } from "vitest";
import { BA_CENTER, INITIAL_ZOOM, mosaicosIniciales } from "./mapa-inicial";

/** Mosaico que contiene un punto, según la convención de los mapas web. */
function mosaico(lat: number, lng: number): [x: number, y: number] {
  const n = 2 ** INITIAL_ZOOM;
  const r = (lat * Math.PI) / 180;
  return [
    Math.floor(((lng + 180) / 360) * n),
    Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n),
  ];
}
const leer = (url: string) => {
  const [, z, y, x] = url.match(/\/g\/(\d+)\/(\d+)\/(\d+)\.jpg$/)!;
  return { z: Number(z), x: Number(x), y: Number(y) };
};

describe("mosaicosIniciales", () => {
  it("incluye el mosaico donde está el centro del mapa", () => {
    const [x, y] = mosaico(...BA_CENTER);
    const urls = mosaicosIniciales(390, 844).map(leer);
    expect(urls).toContainEqual({ z: INITIAL_ZOOM, x, y });
  });

  it("cubre la pantalla entera sin pedir de más", () => {
    const t = mosaicosIniciales(1280, 800).map(leer);
    const ancho = new Set(t.map((m) => m.x)).size;
    const alto = new Set(t.map((m) => m.y)).size;
    expect(ancho * 256).toBeGreaterThanOrEqual(1280);
    expect(alto * 256).toBeGreaterThanOrEqual(800);
    expect(t.length).toBe(ancho * alto);
    expect(t.length).toBeLessThanOrEqual(7 * 5);
  });
});
