import { describe, expect, it } from "vitest";
import { BA_CENTER, INITIAL_ZOOM } from "../mapa-inicial";
import {
  type Drift,
  QUIETA,
  SOL_EN_GALAXIA,
  T_APERTURA,
  T_CUBIERTO,
  T_ESPERA,
  T_NAVEGAR,
  type Viewport,
  acortarGiro,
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

/** La galaxia gira sin parar: el viaje puede arrancar en cualquier punto de la vuelta. */
const VUELTA: Drift[] = Array.from({ length: 24 }, (_, i) => ({
  ...QUIETA,
  giro: acortarGiro(i * 15 * RAD),
}));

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
    const aLaTierra = pasos(1.7, T_CUBIERTO).map((t) => length(cuadro(t, v).sistema!.tierra.eye));
    // Con el Sol del otro lado, primero rodea el núcleo: por eso se mira ya en camino.
    const alSol = VUELTA.map((drift) =>
      pasos(1, 2.1).map((t) => length(sub(cuadro(t, v, { drift }).galaxia!.eye, SOL_EN_GALAXIA))),
    );
    for (const d of [aLaTierra, ...alSol]) {
      for (let i = 1; i < d.length; i++) expect(d[i]).toBeLessThanOrEqual(d[i - 1] + 1e-9);
    }
  });

  it("no pega saltos: entre dos cuadros la cámara gira menos de 2 grados", () => {
    const giro = (a: Basis, b: Basis) =>
      Math.max(
        Math.acos(Math.min(1, dot(a.fwd, b.fwd))),
        Math.acos(Math.min(1, dot(a.up, b.up))),
      ) / RAD;
    for (const drift of VUELTA) {
      let antes = cuadro(0, v, { drift });
      for (const t of pasos(1 / 60, T_CUBIERTO)) {
        const c = cuadro(t, v, { drift });
        if (c.galaxia && antes.galaxia) {
          expect(giro(c.galaxia.cam, antes.galaxia.cam)).toBeLessThan(2);
          expect(giro(c.galaxia.camFondo, antes.galaxia.camFondo)).toBeLessThan(2);
        }
        if (c.sistema && antes.sistema) {
          expect(giro(c.sistema.cam, antes.sistema.cam)).toBeLessThan(2);
          expect(giro(c.sistema.camCielo, antes.sistema.camCielo)).toBeLessThan(2);
        }
        antes = c;
      }
    }
  });

  it("la galaxia y el cielo del Sistema Solar coinciden cuando se pasan la posta", () => {
    for (const drift of VUELTA) {
      const { galaxia, sistema } = cuadro(1.95, v, { drift });
      for (const eje of ["right", "up", "fwd"] as const) {
        expect(dot(galaxia!.cam[eje], sistema!.camCielo[eje])).toBeCloseTo(1, 6);
      }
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

  it("la marca del Sol da toda la vuelta sin salirse de la pantalla", () => {
    for (const drift of VUELTA) {
      const [x, y] = solEnInicio(v, drift);
      expect(Math.abs(x) * v.height).toBeLessThan(v.width / 2 - 44); // medio cartel, con aire
      expect(y).toBeLessThan(0.05); // por debajo del título, nunca (si lo cruza, se apaga)
      expect((0.5 + y) * v.height - 52).toBeGreaterThan(48); // el cartel, más abajo que el menú
    }
  });
});

describe("la galaxia del inicio", () => {
  const v = PANTALLAS[0][1];

  it("arranca igual que la imagen fija", () => {
    expect(cuadro(0, v, { drift: QUIETA })).toEqual(cuadro(0, v));
  });

  it("gira en el sentido de las agujas del reloj, y el fondo queda quieto", () => {
    const angulo = (giro: number) => {
      const { eye } = cuadro(0, v, { drift: { ...QUIETA, giro } }).galaxia!;
      return Math.atan2(eye[1], eye[0]);
    };
    // Vista desde la galaxia, la cámara va en contra: es la galaxia la que gira a favor.
    expect(angulo(0.1) - angulo(0)).toBeCloseTo(0.1, 6);
    const fondo = (giro: number) => cuadro(0, v, { drift: { ...QUIETA, giro } }).galaxia!.camFondo;
    for (const eje of ["right", "up", "fwd"] as const) {
      expect(dot(fondo(2)[eje], fondo(0)[eje])).toBeCloseTo(1, 9);
    }
  });

  it("al partir no desanda vueltas enteras", () => {
    for (const vueltas of [0, 1, 7]) {
      for (let g = 0; g < 360; g += 10) {
        const corto = acortarGiro((vueltas * 360 + g) * RAD) / RAD;
        expect(corto).toBeGreaterThanOrEqual(-205 - 1e-6);
        expect(corto).toBeLessThanOrEqual(155 + 1e-6);
        expect((((corto - g) % 360) + 360.0000001) % 360).toBeLessThan(1e-3);
      }
    }
  });

  it("si hay que esperar, se frena antes de que haga falta el resto", () => {
    expect(cuadro(T_ESPERA + 0.3, v).sistema).toBeNull();
    expect(paradaEn(T_ESPERA)).toBe("galaxia");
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
