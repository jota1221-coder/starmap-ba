/**
 * Score de observación de StarMap BA (0-100).
 *
 * Modelo multiplicativo de 3 factores (cada uno 0-1):
 *   score = 100 · factorNubes · factorBortle · factorLuna
 *
 * Es multiplicativo a propósito: si está totalmente nublado, no importa
 * lo oscuro del cielo — el score se va a cero. Igual que en la realidad.
 *
 * Decisiones (basadas en feedback de revisión):
 *  - Las nubes BAJAS tapan todo; las MEDIAS bastante; las ALTAS (cirros) poco.
 *  - Bortle es el factor de fondo más pesado: define el techo del cielo.
 *  - La Luna solo molesta si está SOBRE el horizonte; el daño depende de su
 *    iluminación, su altitud y lo oscuro que era el cielo sin ella.
 */

export interface ScoreInput {
  cloudCoverLow: number; // %
  cloudCoverMid: number; // %
  cloudCoverHigh: number; // %
  bortle: number; // 1-9
  moonIllumination: number; // 0-1
  moonAltitude: number; // grados (negativo = bajo el horizonte)
}

export interface ScoreFactor {
  factor: "nubes" | "bortle" | "luna";
  value: number; // 0-1 (1 = ideal)
  label: string; // explicación corta para el usuario
}

export interface ScoreResult {
  score: number; // 0-100 (entero)
  rating: string; // etiqueta cualitativa
  breakdown: ScoreFactor[];
}

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

/**
 * Umbrales y color por banda de score. Única fuente de verdad para
 * `ratingFor` (acá abajo) y `scoreColor` (lib/bortle.ts) — antes los mismos
 * 4 umbrales (80/60/40/20) estaban codificados dos veces y podían desincronizarse.
 */
export const SCORE_BANDS = [
  { min: 80, rating: "Excelente", color: "#7fb08a" },
  { min: 60, rating: "Muy bueno", color: "#a9b97e" },
  { min: 40, rating: "Bueno", color: "#d6a862" },
  { min: 20, rating: "Regular", color: "#c8804b" },
  { min: 0, rating: "Malo", color: "#b65c4d" },
] as const;

/**
 * Ancla de cada clase Bortle: calidad (techo del score) y brillo de fondo del
 * cielo en SQM (mag/arcsec²). Los SQM de 2 a 8 son los que ya usan los puntos
 * del seed; 1, 6 y 9 completan la escala.
 */
const BORTLE_ANCHORS = [
  { sqm: 22.0, factor: 1.0 }, // 1
  { sqm: 21.6, factor: 0.95 }, // 2
  { sqm: 21.3, factor: 0.85 }, // 3
  { sqm: 20.4, factor: 0.7 }, // 4
  { sqm: 19.5, factor: 0.5 }, // 5
  { sqm: 18.9, factor: 0.33 }, // 6
  { sqm: 18.2, factor: 0.2 }, // 7
  { sqm: 17.8, factor: 0.1 }, // 8
  { sqm: 17.0, factor: 0.05 }, // 9
] as const;

function bortleAnchor(bortle: number) {
  return BORTLE_ANCHORS[clamp(Math.round(bortle), 1, 9) - 1];
}

/** Calidad de cielo por Bortle (techo del score). */
function bortleFactor(bortle: number): number {
  return bortleAnchor(bortle).factor;
}

/** Calidad de un cielo con brillo `sqm`, interpolando entre clases Bortle. */
function skyQuality(sqm: number): number {
  if (sqm >= BORTLE_ANCHORS[0].sqm) return BORTLE_ANCHORS[0].factor;
  for (let i = 1; i < BORTLE_ANCHORS.length; i++) {
    const a = BORTLE_ANCHORS[i - 1];
    const b = BORTLE_ANCHORS[i];
    if (sqm >= b.sqm) {
      const t = (sqm - b.sqm) / (a.sqm - b.sqm);
      return b.factor + t * (a.factor - b.factor);
    }
  }
  return BORTLE_ANCHORS[BORTLE_ANCHORS.length - 1].factor;
}

/** Fracción de cielo NO bloqueada por nubes (1 = despejado). */
function cloudFactor(low: number, mid: number, high: number): number {
  // Pesos: baja=1.0, media=0.7, alta=0.3 (cirros dejan ver planetas/Luna).
  const blocked = clamp(
    (low * 1.0 + mid * 0.7 + high * 0.3) / 100,
    0,
    1,
  );
  return 1 - blocked;
}

const RAD = Math.PI / 180;
const EXTINCTION = 0.2; // mag por masa de aire, cielo rural típico
const MOONRISE_RAMP_DEG = 8;

/**
 * Brillo que la Luna le suma al cielo en el cenit, en nanolamberts.
 * Modelo de Krisciunas & Schaefer (1991, PASP 103, 1033). La rampa de los
 * primeros grados es nuestra: evita un escalón justo cuando la Luna sale.
 */
function moonSkyBrightness(illumination: number, altitude: number): number {
  if (altitude <= 0) return 0;
  const phase = Math.acos(2 * clamp(illumination, 0, 1) - 1) / RAD; // 0 = llena
  const zenithDist = 90 - Math.min(altitude, 90); // también es la separación Luna-cenit
  const moonlight = 10 ** (-0.4 * (3.84 + 0.026 * phase + 4e-9 * phase ** 4));
  const scattering =
    10 ** 5.36 * (1.06 + Math.cos(zenithDist * RAD) ** 2) +
    10 ** (6.15 - zenithDist / 40);
  const airmass = (1 - 0.96 * Math.sin(zenithDist * RAD) ** 2) ** -0.5;
  const brightness =
    scattering *
    moonlight *
    10 ** (-0.4 * EXTINCTION * airmass) *
    (1 - 10 ** (-0.4 * EXTINCTION));
  return brightness * clamp(altitude / MOONRISE_RAMP_DEG, 0, 1);
}

const sqmToNanolamberts = (sqm: number) =>
  34.08 * Math.exp(20.7233 - 0.92104 * sqm);
const nanolambertsToSqm = (nl: number) =>
  (20.7233 - Math.log(nl / 34.08)) / 0.92104;

/**
 * Penalización por luz lunar (1 = sin impacto): cuánta calidad pierde ESTE
 * cielo al sumarle la Luna. La misma Luna arruina un Bortle 2 y casi no cambia
 * un cielo urbano, que ya era brillante.
 */
function moonFactor(
  illumination: number,
  altitude: number,
  bortle: number,
): number {
  const { sqm, factor } = bortleAnchor(bortle);
  const moon = moonSkyBrightness(illumination, altitude);
  if (moon === 0) return 1;
  return skyQuality(nanolambertsToSqm(sqmToNanolamberts(sqm) + moon)) / factor;
}

export function ratingFor(score: number): string {
  return SCORE_BANDS.find((b) => score >= b.min)!.rating;
}

export function cloudLabel(low: number, mid: number, high: number): string {
  if (low >= 60 || low + mid >= 100) return "Nubes bajas: cielo tapado";
  if (low + mid + high < 20) return "Cielo despejado";
  if (high >= 50 && low + mid < 30) return "Cirros altos: observación posible";
  return "Nubosidad parcial";
}

export function moonLabel(
  illumination: number,
  altitude: number,
  factor: number,
): string {
  if (altitude <= 0) return "Luna bajo el horizonte: no molesta";
  const luna = `Luna al ${Math.round(illumination * 100)}%`;
  if (factor >= 0.85) return `${luna}: casi no molesta`;
  if (factor >= 0.6) return `${luna}: aclara un poco el cielo`;
  return `${luna}: tapa lo más tenue`;
}

const enumerar = (xs: string[]) =>
  new Intl.ListFormat("es", { type: "conjunction" }).format(xs);

/**
 * Explicación en lenguaje natural de por qué la noche es buena o mala.
 * Se arma a partir de qué factores ayudan y cuáles complican.
 */
export function explainScore(result: ScoreResult): string {
  const byFactor = Object.fromEntries(
    result.breakdown.map((f) => [f.factor, f.value]),
  ) as Record<"nubes" | "bortle" | "luna", number>;

  const positivos: string[] = [];
  const negativos: string[] = [];

  if (byFactor.nubes >= 0.8) positivos.push("el cielo va a estar despejado");
  else if (byFactor.nubes < 0.5) negativos.push("hay nubes que tapan el cielo");

  if (byFactor.luna >= 0.85) positivos.push("la Luna casi no va a interferir");
  else if (byFactor.luna < 0.6) negativos.push("la Luna va a iluminar mucho");

  if (byFactor.bortle >= 0.85)
    positivos.push("es un cielo naturalmente muy oscuro");
  else if (byFactor.bortle <= 0.45)
    negativos.push("el lugar tiene contaminación lumínica");

  if (result.score >= 70) {
    const motivo = positivos.length
      ? enumerar(positivos)
      : "las condiciones acompañan";
    return `Buena noche para observar: ${motivo}.`;
  }
  if (result.score >= 40) {
    const motivo = negativos[0] ?? "las condiciones son intermedias";
    return `Noche aceptable, aunque ${motivo}.`;
  }
  const motivo = negativos.length
    ? enumerar(negativos)
    : "las condiciones no acompañan";
  return `No es buena noche para observar: ${motivo}.`;
}

export function computeScore(input: ScoreInput): ScoreResult {
  const fNubes = cloudFactor(
    input.cloudCoverLow,
    input.cloudCoverMid,
    input.cloudCoverHigh,
  );
  const fBortle = bortleFactor(input.bortle);
  const fLuna = moonFactor(
    input.moonIllumination,
    input.moonAltitude,
    input.bortle,
  );

  const score = Math.round(100 * fNubes * fBortle * fLuna);

  return {
    score,
    rating: ratingFor(score),
    breakdown: [
      {
        factor: "nubes",
        value: fNubes,
        label: cloudLabel(
          input.cloudCoverLow,
          input.cloudCoverMid,
          input.cloudCoverHigh,
        ),
      },
      {
        factor: "bortle",
        value: fBortle,
        label: `Bortle ${input.bortle}: calidad de cielo de fondo`,
      },
      {
        factor: "luna",
        value: fLuna,
        label: moonLabel(input.moonIllumination, input.moonAltitude, fLuna),
      },
    ],
  };
}
