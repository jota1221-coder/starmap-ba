import { describe, it, expect } from "vitest";
import { scoreNight } from "./night";
import type { ParsedForecast } from "./weather";

const PILA = { lat: -36.05, lng: -58.25, bortle: 2 };
const HOUR = 3600_000;

/** Pronóstico horario desde `start` con esa cobertura de nubes bajas. */
function forecast(start: string, low: number[]): ParsedForecast {
  const t0 = Date.parse(start);
  return {
    utcOffsetSeconds: -10800,
    utcMillis: low.map((_, i) => t0 + i * HOUR),
    snapshots: low.map((c) => ({
      time: "",
      cloudCoverLow: c,
      cloudCoverMid: 0,
      cloudCoverHigh: 0,
      cloudCoverTotal: c,
      visibilityKm: 20,
      humidity: 60,
      temperature: 18,
    })),
  };
}

// Luna nueva: 7/1/2027. Noche cerrada aproximada, 22:00 a 04:00 ART.
const nueva = {
  duskMs: Date.parse("2027-01-08T01:00:00Z"),
  dawnMs: Date.parse("2027-01-08T07:00:00Z"),
};
// Luna llena: 23/12/2026.
const llena = {
  duskMs: Date.parse("2026-12-24T01:00:00Z"),
  dawnMs: Date.parse("2026-12-24T07:00:00Z"),
};

describe("scoreNight", () => {
  it("nublado a la medianoche pero despejado después: encuentra la franja buena", () => {
    const n = scoreNight(
      forecast("2027-01-08T01:00:00Z", [100, 100, 100, 100, 0, 0, 0]),
      PILA,
      nueva,
    )!;
    expect(n.score).toBeGreaterThan(80);
    expect(n.desdeMs).toBeGreaterThanOrEqual(Date.parse("2027-01-08T04:30:00Z"));
    expect(n.hastaMs).toBe(nueva.dawnMs);
  });

  it("despejado toda la noche: la franja es la noche entera", () => {
    const n = scoreNight(
      forecast("2027-01-08T01:00:00Z", Array(7).fill(0)),
      PILA,
      nueva,
    )!;
    expect([n.desdeMs, n.hastaMs]).toEqual([nueva.duskMs, nueva.dawnMs]);
  });

  it("luna llena y despejado: no es una noche que convenga en un cielo oscuro", () => {
    const n = scoreNight(
      forecast("2026-12-24T01:00:00Z", Array(7).fill(0)),
      PILA,
      llena,
    )!;
    expect(n.score).toBeLessThan(40);
  });

  it("si el pronóstico no llega a cubrir la noche, no inventa un score", () => {
    expect(
      scoreNight(forecast("2027-01-08T01:00:00Z", [0, 0, 0]), PILA, nueva),
    ).toBeNull();
  });
});
