import { describe, expect, it } from "vitest";
import { BA_CENTER, INITIAL_ZOOM } from "../mapa-inicial";
import {
  SOL_EN_GALAXIA,
  T_APERTURA,
  T_CUBIERTO,
  T_NAVEGAR,
  type Viewport,
  cuadro,
  paradaEn,
  solEnInicio,
  tanFov,
} from "./guion";
import { type Basis, RAD, type Vec3, descentrar, dot, length, lookAt, sub, toCamera } from "./math";

const PANTALLAS: [string, Viewport][] = [
  ["compu", { width: 1440, height: 900 }],
  ["tablet", { width: 820, height: 1180 }],
  ["celular", { width: 390, height: 844 }],
];
const pasos = (desde: number, hasta: number, dt = 1 / 60) =>
  Array.from({ length: Math.round((hasta - desde) / dt) }, (_, i) => desde + i * dt);

const enTierra = (lat: number, lng: number): Vec3 => [
  Math.cos(lat * RAD) * Math.cos(lng * RAD),
  Math.cos(lat * RAD) * Math.sin(lng * RAD),
  Math.sin(lat * RAD),
];

/** Dónde cae un punto en la pantalla, en px desde el centro (y hacia abajo). */
function enPantalla(p: Vec3, eye: Vec3, cam: Basis, v: Viewport): [number, number] {
  const c = toCamera(cam, sub(p, eye));
  const k = v.height / 2 / tanFov(v) / c[2];
  return [c[0] * k, -c[1] * k];
}

describe.each(PANTALLAS)("el viaje en %s", (_, v) => {
  it("siempre se acerca: nunca retrocede", () => {
    const alSol = pasos(0.5, 2.1).map((t) => length(sub(cuadro(t, v).galaxia!.eye, SOL_EN_GALAXIA)));
    const aLaTierra = pasos(1.7, T_CUBIERTO).map((t) => length(cuadro(t, v).sistema!.tierra.eye));
    for (const d of [alSol, aLaTierra]) {
      for (let i = 1; i < d.length; i++) expect(d[i]).toBeLessThanOrEqual(d[i - 1] + 1e-9);
    }
  });

  it("no pega saltos: entre dos cuadros la cámara gira menos de 2 grados", () => {
    const giro = (a: Basis, b: Basis) =>
      Math.max(
        Math.acos(Math.min(1, dot(a.fwd, b.fwd))),
        Math.acos(Math.min(1, dot(a.up, b.up))),
      ) / RAD;
    let antes = cuadro(0, v);
    for (const t of pasos(1 / 60, T_CUBIERTO)) {
      const c = cuadro(t, v);
      if (c.galaxia && antes.galaxia) expect(giro(c.galaxia.cam, antes.galaxia.cam)).toBeLessThan(2);
      if (c.sistema && antes.sistema) {
        expect(giro(c.sistema.cam, antes.sistema.cam)).toBeLessThan(2);
        expect(giro(c.sistema.camCielo, antes.sistema.camCielo)).toBeLessThan(2);
      }
      antes = c;
    }
  });

  it("la galaxia y el cielo del Sistema Solar coinciden cuando se pasan la posta", () => {
    const { galaxia, sistema } = cuadro(1.95, v);
    for (const eje of ["right", "up", "fwd"] as const) {
      expect(dot(galaxia!.cam[eje], sistema!.camCielo[eje])).toBeCloseTo(1, 6);
    }
  });

  it("siempre hay algo en pantalla", () => {
    for (const t of pasos(0, T_CUBIERTO)) {
      const { galaxia, sistema, nubes } = cuadro(t, v);
      expect(Math.max(galaxia?.op ?? 0, sistema?.op ?? 0, nubes?.tapa ?? 0)).toBeGreaterThan(0.45);
    }
  });

  it("termina en la misma vista con que abre el mapa", () => {
    const { eye, cam } = cuadro(T_CUBIERTO - 1e-6, v).sistema!.tierra;
    const [lat, lng] = BA_CENTER;
    const [x0, y0] = enPantalla(enTierra(lat, lng), eye, cam, v);
    expect(Math.hypot(x0, y0)).toBeLessThan(2);

    // Un grado al este y uno al norte, contra lo que mide Leaflet con ese zoom.
    const pxPorGrado = (256 * 2 ** INITIAL_ZOOM) / 360;
    const [xe] = enPantalla(enTierra(lat, lng + 1), eye, cam, v);
    expect(xe / pxPorGrado).toBeCloseTo(1, 1);
    const [xn, yn] = enPantalla(enTierra(lat + 1, lng), eye, cam, v);
    expect(Math.abs(xn)).toBeLessThan(2); // el norte, arriba
    expect(-yn * Math.cos(lat * RAD) / pxPorGrado).toBeCloseTo(1, 1);
  });

  it("la marca del Sol cae dentro de la pantalla y arriba del título", () => {
    const [x, y] = solEnInicio(v);
    expect(Math.abs(x) * v.height).toBeLessThan(v.width / 2 - 40);
    expect(y).toBeLessThan(0.05);
  });
});

describe("las nubes", () => {
  const v = PANTALLAS[0][1];

  it("tapan todo antes de mostrar el mapa, y se pide la página un poco antes", () => {
    const n = cuadro(T_CUBIERTO, v).nubes!;
    expect([n.op, n.tapa]).toEqual([1, 1]);
    expect(T_NAVEGAR).toBeLessThan(T_CUBIERTO);
  });

  it("siguen cerradas mientras se espera al mapa, y al empezar a abrirse no cambian de golpe", () => {
    const t = T_CUBIERTO + 3;
    expect(cuadro(t, v).nubes!.tapa).toBe(1);
    const cerradas = cuadro(t, v).nubes!;
    const abriendo = cuadro(t, v, { apertura: 0 }).nubes!;
    expect(abriendo).toEqual(cerradas);
  });

  it("terminan de abrirse del todo", () => {
    const n = cuadro(T_CUBIERTO + 2, v, { apertura: T_APERTURA }).nubes!;
    expect([n.abre, n.tapa]).toEqual([1, 0]);
  });

  it("al saltar, se cierran encima de lo que se esté viendo", () => {
    const c = cuadro(2.4, v, { cierre: { op: 0.5, t: 0.2 } });
    expect(c.sistema).not.toBeNull();
    expect([c.nubes!.op, c.nubes!.tapa]).toEqual([0.5, 1]);
  });
});

describe("los carteles", () => {
  it("nombran cada lugar en orden y se callan antes de las nubes", () => {
    const vistos = pasos(0, T_CUBIERTO).map(paradaEn);
    expect([...new Set(vistos.filter(Boolean))]).toEqual(["galaxia", "sistema", "tierra"]);
    expect(paradaEn(5.5)).toBeNull();
  });
});

describe("descentrar", () => {
  it("lleva lo que estaba en el centro al punto pedido, sin deformar la cámara", () => {
    const cam = lookAt([3, -2, 1], [0, 0, 0], [0, 0, 1], 0.4);
    const d = descentrar(cam, 0.3, -0.2);
    const [x, y, z] = toCamera(d, cam.fwd);
    expect(x / z).toBeCloseTo(0.3, 9);
    expect(y / z).toBeCloseTo(-0.2, 9);
    for (const eje of [d.right, d.up, d.fwd]) expect(length(eje)).toBeCloseTo(1, 9);
    expect(dot(d.right, d.up)).toBeCloseTo(0, 9);
    expect(dot(d.right, d.fwd)).toBeCloseTo(0, 9);
    expect(dot(d.up, d.fwd)).toBeCloseTo(0, 9);
  });

  it("con (0, 0) no cambia nada", () => {
    const cam = lookAt([1, 1, 1], [0, 0, 0], [0, 0, 1], 0);
    expect(dot(descentrar(cam, 0, 0).fwd, cam.fwd)).toBeCloseTo(1, 12);
  });
});
