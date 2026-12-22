/**
 * Las próximas 7 noches de todos los puntos, para "Esta noche" en /mapa.
 * Acá va solo lo puro (tipos y texto); el cálculo vive en /api/noches.
 */

/** Score de un punto en una noche, con el largo mínimo para viajar al cliente. */
export interface NocheCelda {
  score: number;
  desde: string; // HH:mm
  hasta: string;
  /** Qué arruina la noche, si algo la arruina. */
  freno: "nubes" | "luna" | null;
}

export interface Noches {
  fechas: string[]; // YYYY-MM-DD, la primera es la noche en curso
  /** slug → una celda por fecha (null = sin pronóstico). */
  puntos: Record<string, (NocheCelda | null)[]>;
}

/** La noche que se está mirando en el mapa. */
export interface NocheElegida {
  fecha: string;
  esHoy: boolean;
  celdas: Record<string, NocheCelda | null>;
}

/** Desde acá una noche "conviene" (banda "Bueno" de SCORE_BANDS). */
export const SCORE_CONVIENE = 40;

interface Lugar {
  slug: string;
  nombre: string;
  distanciaCabaKm: number;
}

export interface MejorLugar<T extends Lugar = Lugar> {
  lugar: T;
  celda: NocheCelda;
}

/** Mejor punto de una noche; a igual score, el más cercano. */
export function mejorDeLaNoche<T extends Lugar>(
  noches: Noches,
  idx: number,
  lugares: T[],
): MejorLugar<T> | null {
  let mejor: MejorLugar<T> | null = null;
  for (const lugar of lugares) {
    const celda = noches.puntos[lugar.slug]?.[idx];
    if (!celda) continue;
    if (
      !mejor ||
      celda.score > mejor.celda.score ||
      (celda.score === mejor.celda.score &&
        lugar.distanciaCabaKm < mejor.lugar.distanciaCabaKm)
    ) {
      mejor = { lugar, celda };
    }
  }
  return mejor;
}

/** Índice de la mejor noche de la semana, o null si ninguna conviene. */
export function mejorNoche(noches: Noches, lugares: Lugar[]): number | null {
  let idx: number | null = null;
  let score = SCORE_CONVIENE - 1;
  noches.fechas.forEach((_, i) => {
    const m = mejorDeLaNoche(noches, i, lugares);
    if (m && m.celda.score > score) {
      score = m.celda.score;
      idx = i;
    }
  });
  return idx;
}
