/**
 * Guion del viaje del inicio al mapa: dónde está la cámara y qué se ve en cada
 * segundo. Son tres escenas a escalas distintas (galaxia, Sistema Solar con la
 * Tierra, y nubes) que se pasan la posta sin cortes. Acá no se dibuja nada:
 * de eso se ocupa `escena.ts`.
 */
import { BA_CENTER, INITIAL_ZOOM } from "../mapa-inicial";
import {
  type Basis,
  type Vec3,
  RAD,
  add,
  clamp,
  descentrar,
  fromCamera,
  lerp,
  lookAt,
  normalize,
  reframe,
  scale,
  slerp,
  sub,
  toCamera,
  track,
  zoomTrack,
} from "./math";

// ── Tiempos (segundos, a velocidad normal) ──────────────────────────────
/** Momento en que las nubes tapan toda la pantalla: ahí se cambia de página. */
export const T_CUBIERTO = 6.3;
/** Cuánto tardan las nubes en abrirse sobre el mapa. */
export const T_APERTURA = 2.1;
/** Cuándo se pide /mapa, para que cargue mientras se termina de llegar. */
export const T_NAVEGAR = 5.9;
/**
 * Hasta acá alcanza con la galaxia. Si todavía falta cargar algo del resto, la
 * cámara frena en este punto y espera con la galaxia girando.
 */
export const T_ESPERA = 1.05;

// ── Escalas ─────────────────────────────────────────────────────────────
/** Lugar del Sol en la imagen de la galaxia (medido sobre la versión anotada de ESO). */
export const SOL_EN_GALAXIA: Vec3 = [0, -0.379, 0];
const EJE_Z: Vec3 = [0, 0, 1];
const TIERRA_KM = 6371;

/** Radio de la Tierra en unidades de la escena del Sistema Solar (1 = su órbita). */
export const RADIO_TIERRA = 0.018;
const TIERRA: Vec3 = [Math.cos(38 * RAD), Math.sin(38 * RAD), 0];

/** El viaje termina con el mismo centro y la misma escala con que abre el mapa. */
export const BA = { lat: BA_CENTER[0], lng: BA_CENTER[1] };
const METROS_POR_PX = (156543.034 * Math.cos(BA.lat * RAD)) / 2 ** INITIAL_ZOOM;

/**
 * Planetas en orden desde el Sol. Las distancias y los tamaños están
 * comprimidos: a escala real no se vería ninguno. `angulo` en grados.
 */
export const PLANETAS = [
  { nombre: "Mercurio", orbita: 0.4, radio: 0.008, angulo: 205 },
  { nombre: "Venus", orbita: 0.68, radio: 0.016, angulo: 118 },
  { nombre: "Tierra", orbita: 1, radio: RADIO_TIERRA, angulo: 38 },
  { nombre: "Marte", orbita: 1.42, radio: 0.012, angulo: 160 },
  { nombre: "Júpiter", orbita: 2.5, radio: 0.13, angulo: 150 },
  { nombre: "Saturno", orbita: 3.75, radio: 0.13, angulo: 331 },
  { nombre: "Urano", orbita: 5.1, radio: 0.05, angulo: 22 },
  { nombre: "Neptuno", orbita: 6.5, radio: 0.05, angulo: 196 },
] as const;

export interface Viewport {
  width: number;
  height: number;
}

/** Medio campo visual vertical (tangente). En pantallas altas se abre un poco. */
export function tanFov({ width, height }: Viewport): number {
  const aspect = width / height;
  return Math.tan(22.5 * RAD) * clamp(0.78 / aspect, 1, 1.3);
}

/** Qué tan "vertical" es la pantalla: 0 = apaisada, 1 = celular parado. */
const portrait = ({ width, height }: Viewport) => clamp((1.15 - width / height) / 0.55, 0, 1);

// ── Escena 1: la galaxia ────────────────────────────────────────────────
const galDist = zoomTrack([
  [0, 1.95],
  [0.5, 1.66],
  [1.1, 0.68],
  [1.7, 0.11],
  [2.3, 0.006],
]);
const galElev = track([
  [0, 40],
  [1, 27],
  [1.9, 9],
  [2.3, 5],
]);
const galAzim = track([
  [0, 1],
  [0.8, 0.62],
  [1.9, 0],
]);
const galCentro = track([
  [0, 0],
  [1.05, 1],
]);
const galOp = track([
  [1.7, 1],
  [2.25, 0],
]);

/** Exposición: al meterse de canto en el disco hay mucha más luz por delante. */
const galExpo = track([
  [0, 1.9],
  [1, 1.25],
  [1.6, 0.42],
  [2.1, 0.16],
]);

/**
 * Encuadre de la galaxia en el inicio, según la forma de la pantalla. El núcleo
 * va arriba y a la derecha: abajo a la izquierda está el título, sobre cielo
 * oscuro. `nucleo` se mide desde el centro, en medias alturas de pantalla, así
 * la imagen fija del inicio coincide en cualquier ancho.
 */
function encuadre(v: Viewport) {
  const p = portrait(v);
  return {
    nucleo: [lerp(0.7, 0.06, p), lerp(0.3, 0.5, p)] as const,
    azimut: lerp(26, 24, p) * RAD,
    roll: lerp(13, 24, p) * RAD,
    acerca: lerp(1, 1.42, p),
  };
}

/** Cuánto se apartó el inicio de la imagen fija, en radianes. */
export interface Drift {
  /** Lo que giró la galaxia, en el sentido de las agujas del reloj: como gira de verdad. */
  giro: number;
  /** Lo que se corrió la cámara, hacia el costado y hacia arriba. */
  az: number;
  el: number;
}
export const QUIETA: Drift = { giro: 0, az: 0, el: 0 };

/**
 * La galaxia gira sin parar, así que el viaje puede arrancar con el Sol en
 * cualquier lado. Al acercarse, la cámara rodea hasta 60 grados para llegar
 * mirando al centro de la galaxia, que es la vista más linda. Si falta más, llega
 * mirando para otro lado: rodear más en tan poco tiempo marea.
 */
const RODEO = 60 * RAD;
function azimutDeLlegada(v: Viewport, drift: Drift) {
  const desde = encuadre(v).azimut + drift.giro + drift.az;
  return desde - clamp(desde, -RODEO, RODEO);
}

const VUELTA = 2 * Math.PI;
/** El mismo giro contado por el lado corto: así el viaje no desanda vueltas enteras. */
export const acortarGiro = (giro: number) =>
  giro - VUELTA * Math.round((giro + 25 * RAD) / VUELTA);

const girarZ = ([x, y, z]: Vec3, a: number): Vec3 => [
  x * Math.cos(a) - y * Math.sin(a),
  x * Math.sin(a) + y * Math.cos(a),
  z,
];

function camaraGalaxia(t: number, v: Viewport, drift: Drift) {
  const e = encuadre(v);
  const k = galAzim(t);
  const az = lerp(azimutDeLlegada(v, drift), e.azimut + drift.giro + drift.az, k);
  const el = galElev(t) * RAD + drift.el * k;
  const dir: Vec3 = [Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)];
  // Del núcleo de la galaxia al Sol, que termina en el centro de la pantalla.
  const c = galCentro(t);
  const centro = scale(SOL_EN_GALAXIA, c);
  const eye = add(centro, scale(dir, galDist(t) * lerp(1, e.acerca, k)));
  const corre = tanFov(v) * (1 - c);
  const cam = descentrar(
    lookAt(eye, centro, EJE_Z, e.roll),
    e.nucleo[0] * corre,
    e.nucleo[1] * corre,
  );
  return { eye, cam };
}

/**
 * Dónde se ve el Sol en el inicio: distancia al centro de la pantalla, en
 * alturas de pantalla (hacia la derecha y hacia abajo).
 */
export function solEnInicio(v: Viewport, drift: Drift = QUIETA): [x: number, y: number] {
  const { eye, cam } = camaraGalaxia(0, v, drift);
  const s = toCamera(cam, sub(SOL_EN_GALAXIA, eye));
  const k = 0.5 / tanFov(v) / s[2];
  return [s[0] * k, -s[1] * k];
}

// ── Escena 2: el Sistema Solar y la Tierra ──────────────────────────────
const T_POSTA = 1.95; // momento en que las dos primeras escenas coinciden

const sisOp = track([
  [1.6, 0],
  [2.15, 1],
]);
const sisFoco = track([
  [2.5, 0],
  [3.45, 1],
]);
const sisElev = track([
  [1.6, 24],
  [3, 17],
  [4.1, 5],
]);
const sisAzim = track([
  [1.6, 6],
  [3, -7],
  [4.1, 3],
]);
/** La inclinación de la cámara se va perdiendo: al llegar, el norte queda arriba. */
const sisRoll = track([
  [2.7, 1],
  [4.9, 0],
]);
const orbitas = track([
  [1.95, 0],
  [2.5, 1],
  [3.45, 1],
  [4, 0],
]);

/** Altura de la cámara sobre la Tierra, en radios terrestres. */
function altura(v: Viewport) {
  const final = (v.height * METROS_POR_PX) / 2 / tanFov(v) / (TIERRA_KM * 1000);
  return zoomTrack([
    [1.6, 7000],
    [2.2, 1700],
    [2.8, 520],
    [3.35, 150],
    [3.85, 18],
    [4.35, 3.7],
    [4.95, 1.4],
    [5.5, 0.6],
    [T_CUBIERTO, final],
  ]);
}

// Por dónde se sobrevuela: del Atlántico a Buenos Aires.
const lat = track([
  [3.4, 6],
  [4.4, -9],
  [5.2, -30],
  [5.9, BA.lat],
]);
const lng = track([
  [3.4, -6],
  [4.4, -33],
  [5.2, -54],
  [5.9, BA.lng],
]);
const rumbo = track([
  [3.4, -20],
  [5.2, -3],
  [5.9, 0],
]);
/** 0 = el Sol está donde se lo vio pasar; 1 = ya se hizo de noche en Buenos Aires. */
const anochece = track([
  [4.2, 0],
  [5.45, 1],
]);

/** Con la Tierra iluminada adelante, el fondo se apaga: como en cualquier foto. */
const cielo = track([
  [1.6, 0.66],
  [3.1, 0.66],
  [4.2, 0.17],
]);

const desdeLatLng = (la: number, lo: number): Vec3 => [
  Math.cos(la * RAD) * Math.cos(lo * RAD),
  Math.cos(la * RAD) * Math.sin(lo * RAD),
  Math.sin(la * RAD),
];
// Sol 9° bajo el horizonte de Buenos Aires, hacia el oeste.
const SOL_AL_ANOCHECER = desdeLatLng(-23.4, BA.lng - 121.5);

function camaraSistema(t: number, v: Viewport) {
  const foco = scale(TIERRA, sisFoco(t));
  const az = sisAzim(t) * RAD;
  const el = sisElev(t) * RAD;
  const dir: Vec3 = [Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)];
  const eye = add(foco, scale(dir, RADIO_TIERRA * (1 + altura(v)(t))));
  return { eye, cam: lookAt(eye, foco, EJE_Z, encuadre(v).roll * sisRoll(t)) };
}

/** La misma cámara, vista desde la superficie de la Tierra (norte arriba al llegar). */
function camaraTierra(t: number, sis: { eye: Vec3; cam: Basis }) {
  const radial = desdeLatLng(lat(t), lng(t));
  const cam = lookAt(scale(radial, 2), [0, 0, 0], EJE_Z, rumbo(t) * RAD);
  // De la escena al marco terrestre: la dirección en que se ve la Tierra es la
  // misma en los dos, así que alcanza con igualar ejes.
  const haciaTierra = lookAt(sis.eye, TIERRA, EJE_Z, 0);
  const eye = scale(
    fromCamera(cam, toCamera(haciaTierra, add(sis.eye, scale(TIERRA, -1)))),
    1 / RADIO_TIERRA,
  );
  const real = fromCamera(cam, toCamera(haciaTierra, normalize(scale(TIERRA, -1))));
  return {
    eye,
    cam: reframe(sis.cam, haciaTierra, cam),
    sol: slerp(real, SOL_AL_ANOCHECER, anochece(t)),
  };
}

// ── Escena 3: las nubes ─────────────────────────────────────────────────
// Unidades propias; la cámara está en 0 y mira hacia abajo (z negativo).
const nubesTecho = track([
  [5.3, -9],
  [5.75, -4.6],
  [T_CUBIERTO, 0.9],
]);
const nubesOp = track([
  [5.3, 0],
  [5.55, 1],
]);
const nubesTapa = track([
  [5.95, 0],
  [T_CUBIERTO, 1],
]);
/** 0 = cerrado, 1 = despejado. En 0,6 ya quedan apenas unos jirones. */
const nubesAbre = track([
  [0, 0],
  [0.5, 0.15],
  [1.85, 0.6],
  [T_APERTURA, 1],
]);
const nubesDestapa = track([
  [0, 1],
  [0.65, 0],
]);

export interface Nubes {
  op: number;
  /** Altura de la cara de arriba respecto de la cámara. */
  techo: number;
  /** Cuánto se despejó: 0 = cerrado, 1 = no queda nube. */
  abre: number;
  /** Cuánto bajó la cámara dentro de la nube (mueve la textura). */
  avance: number;
  /** El viento: corrimiento lateral. */
  deriva: readonly [number, number];
  /** 1 = pantalla totalmente tapada. */
  tapa: number;
}

export interface Cuadro {
  /** Tangente del medio campo visual: horizontal y vertical. */
  fov: readonly [number, number];
  galaxia: {
    op: number;
    expo: number;
    eye: Vec3;
    cam: Basis;
    /** La cámara para lo que está detrás: la galaxia gira, el fondo no. */
    camFondo: Basis;
  } | null;
  sistema: {
    op: number;
    eye: Vec3;
    cam: Basis;
    /** La cámara en coordenadas galácticas: orienta la Vía Láctea del fondo. */
    camCielo: Basis;
    orbitas: number;
    /** Brillo de la Vía Láctea y las estrellas del fondo. */
    cielo: number;
    tierra: { eye: Vec3; cam: Basis; sol: Vec3 };
  } | null;
  nubes: Nubes | null;
}

/** Cómo está la cámara en el instante en que la galaxia le pasa la posta al Sistema Solar. */
const posta = (v: Viewport, drift: Drift) => ({
  de: camaraSistema(T_POSTA, v).cam,
  a: camaraGalaxia(T_POSTA, v, drift).cam,
});

const VELOCIDAD_NUBES = 5.2; // unidades por segundo dentro de la nube

function nubesEn(t: number, op: number, apertura: number | null): Nubes {
  return {
    op,
    techo: nubesTecho(t),
    abre: apertura === null ? 0 : nubesAbre(apertura),
    avance: Math.max(0, t - 5.3) * VELOCIDAD_NUBES,
    deriva: [3.7 + t * 0.12, 1.9 + t * 0.05],
    tapa: apertura === null ? nubesTapa(t) : nubesDestapa(apertura),
  };
}

export interface OpcionesCuadro {
  drift?: Drift;
  /**
   * Segundos desde que las nubes empezaron a abrirse (null = todavía no). `t`
   * sigue corriendo mientras se espera adentro de la nube.
   */
  apertura?: number | null;
  /**
   * Atajo de "Saltar": la niebla se cierra (0 a 1) encima de lo que se esté
   * viendo, `t` segundos después del momento en que taparía todo.
   */
  cierre?: { op: number; t: number } | null;
}

/** Todo lo que hay que dibujar en el segundo `t`. */
export function cuadro(t: number, v: Viewport, opts: OpcionesCuadro = {}): Cuadro {
  const { drift = QUIETA, apertura = null, cierre = null } = opts;
  const tan = tanFov(v);
  const fov = [tan * (v.width / v.height), tan] as const;

  const gOp = galOp(t);
  const sOp = t >= T_CUBIERTO ? 0 : sisOp(t);
  const nOp = nubesOp(t);

  let galaxia: Cuadro["galaxia"] = null;
  if (gOp > 0) {
    const { eye, cam } = camaraGalaxia(t, v, drift);
    const quieto = (eje: Vec3) => girarZ(eje, -drift.giro);
    const camFondo = { right: quieto(cam.right), up: quieto(cam.up), fwd: quieto(cam.fwd) };
    galaxia = { op: gOp, expo: galExpo(t), eye, cam, camFondo };
  }

  let sistema: Cuadro["sistema"] = null;
  if (sOp > 0) {
    const sis = camaraSistema(t, v);
    const p = posta(v, drift);
    sistema = {
      op: sOp,
      eye: sis.eye,
      cam: sis.cam,
      camCielo: reframe(sis.cam, p.de, p.a),
      orbitas: orbitas(t),
      cielo: cielo(t),
      tierra: camaraTierra(t, sis),
    };
  }

  let nubes: Nubes | null = null;
  if (cierre) nubes = nubesEn(T_CUBIERTO + cierre.t, cierre.op, null);
  else if (nOp > 0) nubes = nubesEn(t, nOp, apertura);

  return { fov, galaxia, sistema, nubes };
}

// ── Carteles ────────────────────────────────────────────────────────────
export type Parada = "galaxia" | "sistema" | "tierra";
const PARADAS: readonly (readonly [Parada, desde: number, hasta: number])[] = [
  ["galaxia", 0.35, 1.6],
  ["sistema", 2.1, 3.5],
  ["tierra", 3.85, 5.25],
];
/** Qué lugar se está mirando, para rotularlo. */
export const paradaEn = (t: number): Parada | null =>
  PARADAS.find(([, desde, hasta]) => t >= desde && t < hasta)?.[0] ?? null;
