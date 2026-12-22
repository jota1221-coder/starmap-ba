/**
 * Qué ver además de la Luna y los planetas: los objetos que justifican viajar
 * a un cielo oscuro. Catálogo curado para ~35° S (posiciones J2000).
 */
import { Horizon, Observer } from "astronomy-engine";
import { getMoonInfo } from "./astronomy";
import { formatBATime } from "./observation-time";
import { getMapaBuscador, type MapaBuscador } from "./buscador";

const STEP_MS = 20 * 60 * 1000;
const MIN_ALT = 20; // más bajo que esto, la bruma del horizonte lo arruina
const MAX_OBJETOS = 6;
const LUNA_MOLESTA = 0.25; // iluminación desde la que tapa lo tenue

interface Objeto {
  nombre: string;
  ra: number; // horas
  dec: number; // grados
  /** Con qué se disfruta. */
  con: "A simple vista" | "Con binoculares" | "Con telescopio";
  /** Cielo más brillante en el que todavía vale la pena. */
  bortleMax: number;
  /** Luz difusa: la Luna lo borra. */
  tenue: boolean;
  detalle: string;
}

// El orden es la prioridad: lo más impactante primero.
const CATALOGO: Objeto[] = [
  { nombre: "Centro de la Vía Láctea", ra: 17.761, dec: -29.01, con: "A simple vista", bortleMax: 4, tenue: true, detalle: "La zona más ancha y brillante de nuestra galaxia, cruzada por nubes oscuras de polvo." },
  { nombre: "Nube Mayor de Magallanes", ra: 5.393, dec: -69.76, con: "A simple vista", bortleMax: 4, tenue: true, detalle: "Una galaxia vecina. Parece una nubecita que no se mueve, y solo se ve bien desde el sur." },
  { nombre: "Nebulosa de Orión", ra: 5.588, dec: -5.39, con: "Con binoculares", bortleMax: 8, tenue: false, detalle: "Una nube de gas donde nacen estrellas, en la espada de Orión, junto a las Tres Marías." },
  { nombre: "Nebulosa de Carina", ra: 10.752, dec: -59.87, con: "Con binoculares", bortleMax: 5, tenue: true, detalle: "Más grande y brillante que la de Orión, en plena Vía Láctea del sur." },
  { nombre: "Omega Centauri", ra: 13.446, dec: -47.48, con: "Con binoculares", bortleMax: 6, tenue: true, detalle: "El cúmulo globular más brillante del cielo: millones de estrellas en una bola difusa." },
  { nombre: "47 Tucanae", ra: 0.402, dec: -72.08, con: "Con binoculares", bortleMax: 6, tenue: true, detalle: "El segundo cúmulo globular más brillante, al lado de la Nube Menor de Magallanes." },
  { nombre: "Nube Menor de Magallanes", ra: 0.877, dec: -72.8, con: "A simple vista", bortleMax: 4, tenue: true, detalle: "La otra galaxia vecina, más chica y débil que la Mayor." },
  { nombre: "Pléyades", ra: 3.79, dec: 24.12, con: "A simple vista", bortleMax: 8, tenue: false, detalle: "Los Siete Cabritos: un grupito apretado de estrellas azules. Con binoculares aparecen decenas." },
  { nombre: "Cúmulo de Ptolomeo", ra: 17.898, dec: -34.79, con: "Con binoculares", bortleMax: 6, tenue: false, detalle: "Un puñado de estrellas brillantes cerca del aguijón de Escorpio." },
  { nombre: "El Joyero", ra: 12.893, dec: -60.36, con: "Con telescopio", bortleMax: 8, tenue: false, detalle: "Un cúmulo pegado a la Cruz del Sur, con una estrella anaranjada entre las azules." },
  { nombre: "Nebulosa de la Laguna", ra: 18.06, dec: -24.38, con: "Con binoculares", bortleMax: 5, tenue: true, detalle: "Una mancha de gas brillante cerca del centro de la galaxia." },
  { nombre: "Nebulosa de la Tarántula", ra: 5.645, dec: -69.1, con: "Con telescopio", bortleMax: 5, tenue: true, detalle: "Una fábrica gigante de estrellas dentro de la Nube Mayor de Magallanes." },
  { nombre: "Alfa Centauri", ra: 14.66, dec: -60.83, con: "Con telescopio", bortleMax: 9, tenue: false, detalle: "El sistema estelar más cercano al Sol: el telescopio la separa en dos estrellas." },
];

export interface ObjetoVisible {
  nombre: string;
  con: Objeto["con"];
  detalle: string;
  timeLabel: string;
  altitude: number;
  azimuth: number;
  /** En ningún momento de la noche se lo ve sin Luna molestando. */
  tapadoPorLuna: boolean;
  /** Cómo llegar desde estrellas fáciles; null si las guías no están a la vista. */
  mapa: MapaBuscador | null;
}

/**
 * Lo mejor para ver esa noche desde ese lugar, en orden de horario.
 * El mejor momento es cuando está más alto; si es tenue, cuando está más alto
 * SIN Luna, aunque eso implique esperar a que se ponga.
 */
export function getCieloProfundo(
  { lat, lng, bortle }: { lat: number; lng: number; bortle: number },
  { duskMs, dawnMs }: { duskMs: number; dawnMs: number },
): ObjetoVisible[] {
  const observer = new Observer(lat, lng, 30);
  const momentos: { date: Date; luna: boolean }[] = [];
  for (let t = duskMs; t <= dawnMs; t += STEP_MS) {
    const date = new Date(t);
    const moon = getMoonInfo(date, lat, lng);
    momentos.push({ date, luna: moon.isUp && moon.illumination >= LUNA_MOLESTA });
  }

  const visibles = CATALOGO.filter((o) => bortle <= o.bortleMax).flatMap((o) => {
    let best: { date: Date; altitude: number; azimuth: number; tapado: boolean } | null = null;
    for (const { date, luna } of momentos) {
      const { altitude, azimuth } = Horizon(date, observer, o.ra, o.dec, "normal");
      if (altitude < MIN_ALT) continue;
      const tapado = o.tenue && luna;
      const mejora =
        !best ||
        (best.tapado && !tapado) ||
        (best.tapado === tapado && altitude > best.altitude);
      if (mejora) best = { date, altitude, azimuth, tapado };
    }
    return best ? [{ objeto: o, best }] : [];
  });

  return visibles
    // sort es estable: dentro de cada grupo se conserva la prioridad del catálogo.
    .sort((a, b) => Number(a.best.tapado) - Number(b.best.tapado))
    .slice(0, MAX_OBJETOS)
    .sort((a, b) => a.best.date.getTime() - b.best.date.getTime())
    .map(({ objeto, best }) => ({
      nombre: objeto.nombre,
      con: objeto.con,
      detalle: objeto.detalle,
      timeLabel: formatBATime(best.date),
      altitude: best.altitude,
      azimuth: best.azimuth,
      tapadoPorLuna: best.tapado,
      mapa: getMapaBuscador(objeto, best.date, formatBATime(best.date), observer),
    }));
}
