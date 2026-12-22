/** Vectores, cámaras y curvas del viaje. Puro: no toca el navegador. */

export type Vec3 = readonly [number, number, number];

/** Orientación de una cámara: ejes derecha, arriba y adelante. */
export interface Basis {
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
}

export const RAD = Math.PI / 180;

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const mix = (a: Vec3, b: Vec3, k: number): Vec3 => add(scale(a, 1 - k), scale(b, k));
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

/** Gira de `a` a `b` por el camino corto, a velocidad angular pareja. */
export function slerp(a: Vec3, b: Vec3, k: number): Vec3 {
  const ang = Math.acos(clamp(dot(a, b), -1, 1));
  if (ang < 1e-4) return normalize(mix(a, b, k));
  const s = Math.sin(ang);
  return add(scale(a, Math.sin((1 - k) * ang) / s), scale(b, Math.sin(k * ang) / s));
}

/** Cámara en `eye` mirando a `target`; `roll` la inclina sobre su propio eje. */
export function lookAt(eye: Vec3, target: Vec3, upRef: Vec3, roll = 0): Basis {
  const fwd = normalize(sub(target, eye));
  const r = normalize(cross(fwd, upRef));
  const u = cross(r, fwd);
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  return {
    right: add(scale(r, c), scale(u, s)),
    up: sub(scale(u, c), scale(r, s)),
    fwd,
  };
}

/** Pasa un vector del mundo a los ejes de la cámara. */
export const toCamera = (b: Basis, v: Vec3): Vec3 => [dot(b.right, v), dot(b.up, v), dot(b.fwd, v)];

/** Pasa un vector de los ejes de la cámara al mundo. */
export const fromCamera = (b: Basis, v: Vec3): Vec3 =>
  add(add(scale(b.right, v[0]), scale(b.up, v[1])), scale(b.fwd, v[2]));

/**
 * Re-expresa la cámara `b` en otro marco de referencia, sabiendo que la cámara
 * `from` de este marco es la misma que `to` en el otro.
 */
export function reframe(b: Basis, from: Basis, to: Basis): Basis {
  const map = (v: Vec3) => fromCamera(to, toCamera(from, v));
  return { right: map(b.right), up: map(b.up), fwd: map(b.fwd) };
}

export type Keys = readonly (readonly [time: number, value: number])[];

/**
 * Curva suave por una lista de [tiempo, valor]. Interpolación cúbica monótona
 * (Fritsch–Carlson): pasa por cada punto sin frenar en seco en ninguno y sin
 * pasarse de largo, así el zoom nunca retrocede ni pega tirones.
 */
export function track(keys: Keys): (t: number) => number {
  const n = keys.length;
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(keys[i + 1][0] - keys[i][0]);
    d.push((keys[i + 1][1] - keys[i][1]) / h[i]);
  }
  const m = keys.map((_, i) => {
    if (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0) return 0;
    const w1 = 2 * h[i] + h[i - 1];
    const w2 = h[i] + 2 * h[i - 1];
    return (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  });

  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (t > keys[i + 1][0]) i++;
    const s = (t - keys[i][0]) / h[i];
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * keys[i][1] +
      (s3 - 2 * s2 + s) * h[i] * m[i] +
      (-2 * s3 + 3 * s2) * keys[i + 1][1] +
      (s3 - s2) * h[i] * m[i + 1]
    );
  };
}

/** Como `track`, pero para distancias: interpola en escala logarítmica. */
export function zoomTrack(keys: Keys): (t: number) => number {
  const f = track(keys.map(([t, v]) => [t, Math.log(v)] as const));
  return (t) => Math.exp(f(t));
}

/**
 * Gira la cámara lo justo para que lo que estaba en el centro pase a verse en
 * (x, y), en tangentes: x hacia la derecha, y hacia arriba.
 */
export function descentrar(b: Basis, x: number, y: number): Basis {
  const n = Math.hypot(x, y, 1);
  const [bx, by, bz] = [x / n, y / n, 1 / n];
  const k = 1 / (1 + bz);
  const combinar = (r: number, u: number, f: number): Vec3 =>
    add(add(scale(b.right, r), scale(b.up, u)), scale(b.fwd, f));
  return {
    right: combinar(1 - bx * bx * k, -bx * by * k, bx),
    up: combinar(-bx * by * k, 1 - by * by * k, by),
    fwd: combinar(-bx, -by, bz),
  };
}
