import { describe, it, expect } from "vitest";
import { compassHeading } from "./compass";

describe("compassHeading", () => {
  it("Android: alpha es antihorario, así que mirar al este (270) da 90", () => {
    expect(compassHeading({ alpha: 270, absolute: true })).toBe(90);
    expect(compassHeading({ alpha: 90, absolute: true })).toBe(270);
    expect(compassHeading({ alpha: 0, absolute: true })).toBe(0);
  });

  it("iOS: usa webkitCompassHeading tal cual, aunque venga alpha", () => {
    expect(compassHeading({ alpha: 12, webkitCompassHeading: 90 })).toBe(90);
  });

  it("sin referencia absoluta no inventa un rumbo", () => {
    expect(compassHeading({ alpha: 45, absolute: false })).toBeNull();
    expect(compassHeading({ alpha: null, absolute: true })).toBeNull();
  });

  it("compensa la pantalla apaisada", () => {
    expect(compassHeading({ alpha: 0, absolute: true }, 90)).toBe(90);
  });
});
