/**
 * Genera data/estrellas.json: las estrellas y figuras de constelaciones que usan
 * los mapas de "Cómo encontrarlo" (lib/buscador.ts).
 * Fuente: d3-celestial (BSD-3, ver data/LICENSE-d3-celestial.txt).
 * Correr con: npx tsx scripts/build-estrellas.ts
 */
import { writeFileSync } from "node:fs";

const BASE = "https://raw.githubusercontent.com/ofrohn/d3-celestial/master/";
const MAG_MAX = 4.6;
const DEC_MAX = 50; // más al norte no asoma lo suficiente desde la provincia

// Número Hipparcos de cada estrella guía.
const GUIAS: Record<string, number> = {
  Sirio: 32349,
  Canopus: 30438,
  Achernar: 7588,
  "Beta Hydri": 2021,
  Betelgeuse: 27989,
  Alnilam: 26311,
  Aldebarán: 21421,
  Hadar: 68702,
  Acrux: 60718,
  Gacrux: 61084,
  Mimosa: 62434,
  "Épsilon Centauri": 66657,
  Antares: 80763,
  Shaula: 85927,
  Alnasl: 88635,
  "Phi Sagittarii": 92041,
  "Kaus Borealis": 90496,
};

type LngLat = [number, number];
interface Star { id: number; properties: { mag: number }; geometry: { coordinates: LngLat } }
interface Lines { geometry: { coordinates: LngLat[][] } }

async function get<T>(file: string): Promise<{ features: T[] }> {
  const res = await fetch(BASE + file);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return res.json();
}

// La fuente da la ascensión recta en grados (-180 a 180); acá va en horas.
const pos = ([lng, dec]: LngLat): [number, number] => [
  Number((((lng + 360) % 360) / 15).toFixed(4)),
  Number(dec.toFixed(3)),
];

async function main() {
  const [stars, lines, license] = await Promise.all([
    get<Star>("data/stars.6.json"),
    get<Lines>("data/constellations.lines.json"),
    fetch(`${BASE}LICENSE`).then((r) => r.text()),
  ]);
  const byId = new Map(stars.features.map((s) => [s.id, s]));

  const guias = Object.fromEntries(
    Object.entries(GUIAS).map(([nombre, hip]) => {
      const star = byId.get(hip);
      if (!star) throw new Error(`Falta la estrella ${nombre} (HIP ${hip})`);
      return [nombre, pos(star.geometry.coordinates)];
    }),
  );
  const estrellas = stars.features
    .filter((s) => s.properties.mag <= MAG_MAX && s.geometry.coordinates[1] <= DEC_MAX)
    .map((s) => [...pos(s.geometry.coordinates), s.properties.mag]);
  const lineas = lines.features
    .flatMap((f) => f.geometry.coordinates)
    .filter((l) => l.every(([, dec]) => dec <= DEC_MAX))
    .map((l) => l.map(pos));

  writeFileSync("data/estrellas.json", JSON.stringify({ guias, estrellas, lineas }) + "\n");
  writeFileSync("data/LICENSE-d3-celestial.txt", license);
  console.log(`${estrellas.length} estrellas, ${lineas.length} líneas`);
}

void main();
