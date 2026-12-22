import { describe, it, expect } from "vitest";
import { Observer } from "astronomy-engine";
import { getMapaBuscador, RUTAS } from "./buscador";
import { getCieloProfundo } from "./cielo-profundo";

const OBS = new Observer(-36.05, -58.25, 30);
const PILA = { lat: -36.05, lng: -58.25, bortle: 2 };
const mapa = (nombre: string, ra: number, dec: number, iso: string) =>
  getMapaBuscador({ nombre, ra, dec }, new Date(iso), "", OBS);

describe("getMapaBuscador", () => {
  it("mirando al norte en enero, Orión se ve 'cabeza abajo': Betelgeuse más abajo que las Tres Marías", () => {
    const m = mapa("Nebulosa de Orión", 5.588, -5.39, "2027-01-08T23:20:00-03:00")!;
    const [betelgeuse, alnilam] = m.guias;
    expect(m.mirando).toBe("Norte");
    expect(betelgeuse.y).toBeGreaterThan(alnilam.y); // y de SVG crece hacia abajo
    expect(m.objetivo.y).toBeLessThan(alnilam.y); // la espada queda arriba
  });

  it("no se ve espejado: mirando al norte, el este queda a la derecha", () => {
    const m = mapa("Pléyades", 3.79, 24.12, "2027-01-08T22:00:00-03:00")!;
    const [alnilam, aldebaran] = m.guias;
    expect(alnilam.x).toBeGreaterThan(aldebaran.x); // Orión está al este de Tauro
  });

  it("si Sirio no está a la vista, usa la ruta alternativa a la Nube Mayor", () => {
    const m = mapa("Nube Mayor de Magallanes", 5.393, -69.76, "2027-07-05T05:00:00-03:00")!;
    expect(m.guias.map((g) => g.nombre)).toEqual(["Achernar", "Canopus"]);
  });

  it("casi en el cenit, el mapa mira hacia donde está el objeto", () => {
    const m = mapa("Nube Mayor de Magallanes", 5.393, -69.76, "2026-12-28T23:21:00-03:00")!;
    expect(m.casiCenit).toBe(true);
    expect(m.mirando).toBe("Sur");
    const [sirio, canopus] = m.guias; // mirando al sur, bajan desde lo alto hacia la Nube
    expect(sirio.y).toBeLessThan(canopus.y);
    expect(canopus.y).toBeLessThan(m.objetivo.y);
  });

  it("cada ruta tiene un paso por guía más el final", () => {
    for (const rutas of Object.values(RUTAS))
      for (const r of rutas) expect(r.pasos).toHaveLength(r.guias.length + 1);
  });

  it("todo el año: guías y objeto entran en el cuadro", () => {
    let total = 0;
    let conMapa = 0;
    for (let mes = 1; mes <= 12; mes++) {
      const mm = String(mes).padStart(2, "0");
      const noche = {
        duskMs: Date.parse(`2027-${mm}-08T21:00:00-03:00`),
        dawnMs: Date.parse(`2027-${mm}-09T04:00:00-03:00`),
      };
      for (const o of getCieloProfundo(PILA, noche)) {
        total++;
        if (!o.mapa) continue;
        conMapa++;
        for (const p of [...o.mapa.guias, o.mapa.objetivo]) {
          expect(Math.abs(p.x)).toBeLessThan(97);
          expect(Math.abs(p.y)).toBeLessThan(97);
        }
      }
    }
    expect(conMapa / total).toBeGreaterThan(0.9);
  });
});
