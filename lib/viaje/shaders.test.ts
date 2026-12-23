import { describe, expect, it } from "vitest";
import * as shaders from "./shaders";

/**
 * Lo que se sabe que alguna placa no acepta, aunque ande en la compu. Un solo
 * efecto rechazado deja sin viaje a ese celular (se va directo al mapa).
 */
describe("los efectos del viaje se entienden en cualquier placa", () => {
  const efectos = Object.entries(shaders);

  it("son todos los que usa la escena", () => {
    expect(efectos.map(([nombre]) => nombre).sort()).toEqual([
      "FRAG_COMPONER",
      "FRAG_GALAXIA",
      "FRAG_NUBES",
      "FRAG_PUNTOS",
      "FRAG_RUIDO",
      "FRAG_SISTEMA",
      "FRAG_TIERRA",
      "VERT_PANTALLA",
      "VERT_PUNTOS",
    ]);
  });

  // Mali (Samsung, Motorola, Xiaomi…): "no default precision defined for variable 'vec2[3]'".
  it.each(efectos)("%s no arma listas en el lugar", (_, codigo) => {
    expect(codigo).not.toMatch(/\w+\s*\[\s*\w*\s*\]\s*\(/);
  });
});
