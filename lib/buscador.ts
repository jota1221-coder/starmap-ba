/**
 * "Cómo encontrarlo": el camino desde estrellas fáciles hasta cada objeto, y el
 * mapa del cielo tal como se ve desde ese lugar y a esa hora (arriba = cenit).
 */
import { Horizon, type Observer } from "astronomy-engine";
import cielo from "../data/estrellas.json";
import { azimuthToCardinal } from "./astronomy";

const RAD = Math.PI / 180;
const MIN_ALT_GUIA = 3; // una guía pegada al horizonte no guía a nadie
const RADIO_MIN = 9; // grados: que siempre entre algo de contexto

type Ecuatorial = [number, number]; // [ascensión recta en horas, declinación en grados]

const NUBE_MAYOR: Ecuatorial = [5.393, -69.76];
const PUNTOS = {
  ...cielo.guias,
  "Nube Mayor": NUBE_MAYOR,
} as unknown as Record<string, Ecuatorial>;

interface Ruta {
  guias: string[];
  /** Un texto por guía, más uno final para llegar al objeto. */
  pasos: string[];
}

/** Rutas por objeto, en orden de preferencia (se usa la primera con todas sus guías visibles). */
export const RUTAS: Record<string, Ruta[]> = {
  "Centro de la Vía Láctea": [
    {
      guias: ["Antares", "Alnasl"],
      pasos: [
        "Buscá Antares, la estrella anaranjada que es el corazón de Escorpio.",
        "Andá hasta Alnasl, el pico de la Tetera de Sagitario.",
        "El centro está sobre esa línea, tres dedos antes de llegar a Alnasl.",
      ],
    },
  ],
  "Nube Mayor de Magallanes": [
    {
      guias: ["Sirio", "Canopus"],
      pasos: [
        "Buscá Sirio, la estrella más brillante de la noche.",
        "Andá hasta Canopus, la segunda más brillante.",
        "Seguí en la misma dirección la mitad de esa distancia: casi dos puños.",
      ],
    },
    {
      guias: ["Achernar", "Canopus"],
      pasos: [
        "Buscá Achernar, sola y brillante hacia el sur.",
        "Ubicá Canopus, la segunda estrella más brillante de la noche.",
        "La Nube forma un triángulo con las dos, a casi dos puños de Canopus.",
      ],
    },
  ],
  "Nebulosa de Orión": [
    {
      guias: ["Betelgeuse", "Alnilam"],
      pasos: [
        "Buscá Betelgeuse, la estrella anaranjada de Orión.",
        "Andá hasta las Tres Marías. La del medio es Alnilam.",
        "Seguí tres dedos más, casi derecho: es la manchita borrosa de la espada.",
      ],
    },
  ],
  "Nebulosa de Carina": [
    {
      guias: ["Hadar", "Acrux"],
      pasos: [
        "Buscá los Punteros, las dos estrellas brillantes junto a la Cruz del Sur. Hadar es la más cercana a la Cruz.",
        "Andá hasta Acrux, la más brillante de la Cruz.",
        "Seguí derecho la misma distancia: un puño y un poco más.",
      ],
    },
  ],
  "Omega Centauri": [
    {
      guias: ["Hadar", "Épsilon Centauri"],
      pasos: [
        "Buscá Hadar, el Puntero más cercano a la Cruz del Sur.",
        "Andá hasta Épsilon Centauri, a menos de un puño.",
        "Seguí derecho casi lo mismo: parece una estrella desenfocada.",
      ],
    },
  ],
  "47 Tucanae": [
    {
      guias: ["Achernar", "Beta Hydri"],
      pasos: [
        "Buscá Achernar, sola y brillante hacia el sur.",
        "Andá hacia Beta Hydri, más débil, a dos puños.",
        "A tres cuartos del camino está la Nube Menor; 47 Tucanae es la estrella borrosa pegada a ella.",
      ],
    },
  ],
  "Nube Menor de Magallanes": [
    {
      guias: ["Achernar", "Beta Hydri"],
      pasos: [
        "Buscá Achernar, sola y brillante hacia el sur.",
        "Andá hacia Beta Hydri, más débil, a dos puños.",
        "La Nube está sobre esa línea, a tres cuartos del camino.",
      ],
    },
  ],
  Pléyades: [
    {
      guias: ["Alnilam", "Aldebarán"],
      pasos: [
        "Buscá las Tres Marías, el cinturón de Orión.",
        "Seguí su línea hasta Aldebarán, una estrella anaranjada.",
        "Seguí casi derecho un puño y medio más: es un grupito apretado.",
      ],
    },
  ],
  "Cúmulo de Ptolomeo": [
    {
      guias: ["Shaula", "Alnasl"],
      pasos: [
        "Buscá Shaula, el aguijón en la punta de la cola de Escorpio.",
        "Ubicá Alnasl, el pico de la Tetera de Sagitario, a un puño.",
        "El cúmulo está justo a mitad de camino entre las dos.",
      ],
    },
  ],
  "El Joyero": [
    {
      guias: ["Gacrux", "Mimosa"],
      pasos: [
        "Buscá Gacrux, la estrella anaranjada en la cabeza de la Cruz del Sur.",
        "Andá hasta Mimosa, la segunda más brillante de la Cruz.",
        "Seguí derecho apenas un dedo meñique.",
      ],
    },
  ],
  "Nebulosa de la Laguna": [
    {
      guias: ["Phi Sagittarii", "Kaus Borealis"],
      pasos: [
        "Buscá la Tetera de Sagitario. Phi Sagittarii es donde nace la manija.",
        "Andá hasta Kaus Borealis, la punta de la tapa.",
        "Seguí casi derecho tres dedos más.",
      ],
    },
  ],
  "Nebulosa de la Tarántula": [
    {
      guias: ["Canopus", "Nube Mayor"],
      pasos: [
        "Buscá Canopus, la segunda estrella más brillante de la noche.",
        "Andá hasta la Nube Mayor de Magallanes, a casi dos puños.",
        "La Tarántula es el punto más brillante de la Nube, hacia un borde.",
      ],
    },
  ],
  "Alfa Centauri": [
    {
      guias: ["Mimosa", "Hadar"],
      pasos: [
        "Buscá la Cruz del Sur. Mimosa es la segunda más brillante.",
        "A un puño está Hadar, el primero de los Punteros.",
        "Alfa Centauri es el otro Puntero, tres dedos más allá: el más brillante de los dos.",
      ],
    },
  ],
};

interface XY {
  x: number;
  y: number;
}

/** Mapa listo para dibujar en un viewBox de -100 a 100 (y crece hacia abajo, como en SVG). */
export interface MapaBuscador {
  mirando: string;
  timeLabel: string;
  casiCenit: boolean;
  estrellas: (XY & { r: number })[];
  lineas: string[]; // atributo `points` de cada polyline
  horizonte: string | null; // `points` del polígono del suelo
  guias: (XY & { nombre: string })[];
  objetivo: XY;
  pasos: string[];
}

interface AltAz {
  alt: number;
  az: number;
}

function separation(a: AltAz, b: AltAz): number {
  const c =
    Math.sin(a.alt * RAD) * Math.sin(b.alt * RAD) +
    Math.cos(a.alt * RAD) * Math.cos(b.alt * RAD) * Math.cos((a.az - b.az) * RAD);
  return Math.acos(Math.min(1, Math.max(-1, c))) / RAD;
}

/** Proyección estereográfica: derecha = azimut creciente, arriba = hacia el cenit. */
function project(p: AltAz, c: AltAz): XY {
  const dAz = (p.az - c.az) * RAD;
  const [sp, cp, sc, cc] = [
    Math.sin(p.alt * RAD),
    Math.cos(p.alt * RAD),
    Math.sin(c.alt * RAD),
    Math.cos(c.alt * RAD),
  ];
  const k = 2 / (1 + sc * sp + cc * cp * Math.cos(dAz));
  return { x: k * cp * Math.sin(dAz), y: -k * (cc * sp - sc * cp * Math.cos(dAz)) };
}

/** Punto medio sobre la esfera. */
function midpoint(a: AltAz, b: AltAz): AltAz {
  const vec = ({ alt, az }: AltAz) => [
    Math.cos(alt * RAD) * Math.cos(az * RAD),
    Math.cos(alt * RAD) * Math.sin(az * RAD),
    Math.sin(alt * RAD),
  ];
  const [va, vb] = [vec(a), vec(b)];
  const [x, y, z] = va.map((v, i) => v + vb[i]);
  return {
    alt: Math.atan2(z, Math.hypot(x, y)) / RAD,
    az: (Math.atan2(y, x) / RAD + 360) % 360,
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

/** Mapa para llegar a un objeto, o null si sus guías están bajo el horizonte. */
export function getMapaBuscador(
  objeto: { nombre: string; ra: number; dec: number },
  date: Date,
  timeLabel: string,
  observer: Observer,
): MapaBuscador | null {
  const at = ([ra, dec]: Ecuatorial | number[]): AltAz => {
    const h = Horizon(date, observer, ra, dec, "normal");
    return { alt: h.altitude, az: h.azimuth };
  };

  const ruta = RUTAS[objeto.nombre]?.find((r) =>
    r.guias.every((g) => at(PUNTOS[g]).alt >= MIN_ALT_GUIA),
  );
  if (!ruta) return null;

  const guias = ruta.guias.map((nombre) => ({ nombre, ...at(PUNTOS[nombre]) }));
  const objetivo = at([objeto.ra, objeto.dec]);

  // Encuadre: centrado entre los dos puntos más separados del camino.
  const puntos: AltAz[] = [...guias, objetivo];
  let [a, b] = [puntos[0], puntos[1]];
  for (const p of puntos)
    for (const q of puntos) if (separation(p, q) > separation(a, b)) [a, b] = [p, q];
  const centro = midpoint(a, b);
  const radio = Math.max(
    RADIO_MIN,
    Math.max(...puntos.map((p) => separation(p, centro))) * 1.2 + 2,
  );
  const escala = 100 / (2 * Math.tan((radio * RAD) / 2));
  // Cerca del cenit el azimut del centro no dice nada: se gira el mapa para que
  // coincida con mirar hacia el objeto (la misma dirección que marca la brújula).
  const casiCenit = centro.alt > 65;
  const giro = casiCenit ? (centro.az - objetivo.az) * RAD * Math.sin(centro.alt * RAD) : 0;
  const xy = (p: AltAz): XY => {
    const { x, y } = project(p, centro);
    return {
      x: round((x * Math.cos(giro) + y * Math.sin(giro)) * escala),
      y: round((y * Math.cos(giro) - x * Math.sin(giro)) * escala),
    };
  };
  // El recuadro es cuadrado: las esquinas llegan más lejos que el radio.
  const enCuadro = (p: AltAz) => separation(p, centro) < radio * 1.45;

  // Cuanto más cielo entra, menos estrellas débiles: que se reconozca la figura.
  const magMax = radio > 20 ? 3.4 : radio > 12 ? 4 : 4.6;
  const estrellas = cielo.estrellas.flatMap(([ra, dec, mag]) => {
    if (mag > magMax) return [];
    const p = at([ra, dec]);
    if (p.alt < 0 || !enCuadro(p)) return [];
    return [{ ...xy(p), r: round(Math.max(0.6, 2.9 - mag * 0.5)) }];
  });

  const lineas = cielo.lineas.flatMap((linea) => {
    const ps = linea.map(at);
    if (!ps.every((p) => p.alt >= 0 && separation(p, centro) < radio * 2) || !ps.some(enCuadro)) {
      return [];
    }
    return [ps.map((p) => { const { x, y } = xy(p); return `${x},${y}`; }).join(" ")];
  });

  let horizonte: string | null = null;
  if (centro.alt < radio * 1.45) {
    const borde = [];
    for (let d = -80; d <= 80; d += 8) {
      const { x, y } = xy({ alt: 0, az: centro.az + d });
      borde.push(`${x},${y}`);
    }
    horizonte = [...borde, "400,400", "-400,400"].join(" ");
  }

  return {
    mirando: azimuthToCardinal(casiCenit ? objetivo.az : centro.az),
    timeLabel,
    casiCenit,
    estrellas,
    lineas,
    horizonte,
    guias: guias.map((g) => ({ nombre: g.nombre, ...xy(g) })),
    objetivo: xy(objetivo),
    pasos: ruta.pasos,
  };
}
