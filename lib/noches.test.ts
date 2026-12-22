import { describe, it, expect } from "vitest";
import { mejorDeLaNoche, mejorNoche, type NocheCelda, type Noches } from "./noches";

const c = (score: number): NocheCelda => ({ score, desde: "22:00", hasta: "00:00", freno: null });
const lugares = [
  { slug: "lejos", nombre: "Lejos", distanciaCabaKm: 400 },
  { slug: "cerca", nombre: "Cerca", distanciaCabaKm: 100 },
];
const noches = (lejos: (NocheCelda | null)[], cerca: (NocheCelda | null)[]): Noches => ({
  fechas: lejos.map((_, i) => `2027-01-0${i + 1}`),
  puntos: { lejos, cerca },
});

describe("mejorDeLaNoche", () => {
  it("gana el puntaje más alto; a igual puntaje, el más cercano", () => {
    const n = noches([c(80), c(50)], [c(60), c(50)]);
    expect(mejorDeLaNoche(n, 0, lugares)?.lugar.slug).toBe("lejos");
    expect(mejorDeLaNoche(n, 1, lugares)?.lugar.slug).toBe("cerca");
  });

  it("sin pronóstico para nadie, null", () => {
    expect(mejorDeLaNoche(noches([null], [null]), 0, lugares)).toBeNull();
  });
});

describe("mejorNoche", () => {
  it("elige la noche con el mejor puntaje de la semana", () => {
    expect(mejorNoche(noches([c(10), c(82), c(60)], [c(5), c(30), c(70)]), lugares)).toBe(1);
  });

  it("si ninguna noche conviene, null en vez de recomendar la menos mala", () => {
    expect(mejorNoche(noches([c(10), c(39)], [c(5), c(20)]), lugares)).toBeNull();
  });
});
