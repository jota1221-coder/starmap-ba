import { describe, it, expect } from "vitest";
import { getCieloProfundo } from "./cielo-profundo";

const PILA = { lat: -36.05, lng: -58.25, bortle: 2 };
const noche = (dusk: string, dawn: string) => ({
  duskMs: Date.parse(dusk),
  dawnMs: Date.parse(dawn),
});
const ENERO = noche("2027-01-08T22:05:00-03:00", "2027-01-09T04:00:00-03:00"); // luna nueva
const JULIO = noche("2027-07-04T19:25:00-03:00", "2027-07-05T06:30:00-03:00"); // luna nueva
const LLENA = noche("2026-12-23T22:00:00-03:00", "2026-12-24T03:45:00-03:00");
const nombres = (xs: { nombre: string }[]) => xs.map((x) => x.nombre);

describe("getCieloProfundo", () => {
  it("sigue las estaciones: Orión en enero, centro galáctico en julio", () => {
    const enero = nombres(getCieloProfundo(PILA, ENERO));
    const julio = nombres(getCieloProfundo(PILA, JULIO));
    expect(enero).toContain("Nebulosa de Orión");
    expect(enero).not.toContain("Centro de la Vía Láctea");
    expect(julio).toContain("Centro de la Vía Láctea");
    expect(julio).not.toContain("Nebulosa de Orión");
  });

  it("en un cielo urbano no promete galaxias ni la Vía Láctea", () => {
    const xs = nombres(getCieloProfundo({ ...PILA, bortle: 8 }, ENERO));
    expect(xs).toContain("Nebulosa de Orión");
    expect(xs).not.toContain("Nube Mayor de Magallanes");
  });

  it("con luna llena prioriza lo que la Luna no tapa y avisa del resto", () => {
    const xs = getCieloProfundo(PILA, LLENA);
    expect(nombres(xs)).toEqual(expect.arrayContaining(["Nebulosa de Orión", "Pléyades"]));
    expect(xs.find((x) => x.nombre === "Nube Mayor de Magallanes")?.tapadoPorLuna).toBe(true);
    expect(getCieloProfundo(PILA, ENERO).some((x) => x.tapadoPorLuna)).toBe(false);
  });

  it("como mucho 6, siempre altos y en orden de horario", () => {
    const xs = getCieloProfundo(PILA, JULIO);
    expect(xs.length).toBeLessThanOrEqual(6);
    for (const x of xs) expect(x.altitude).toBeGreaterThanOrEqual(20);
    const minutos = xs.map(({ timeLabel }) => {
      const [h, m] = timeLabel.split(":").map(Number);
      return (h < 12 ? h + 24 : h) * 60 + m; // después de medianoche sigue la misma noche
    });
    expect(minutos).toEqual([...minutos].sort((x, y) => x - y));
  });
});
