/**
 * Score de una noche completa: recorre la noche cerrada cada 30 minutos y se
 * queda con la mejor franja. Evaluar un solo instante hacía que una nube a la
 * medianoche tirara a 0 una noche que después despejaba.
 */
import { getMoonInfo, type MoonInfo } from "./astronomy";
import {
  computeScore,
  cloudLabel,
  moonLabel,
  ratingFor,
  type ScoreResult,
} from "./score";
import { fetchForecast, type ParsedForecast, type WeatherSnapshot } from "./weather";

const STEP_MS = 30 * 60 * 1000;
const WINDOW_SAMPLES = 5; // 5 muestras cada 30 min = 2 horas
const EXTEND_RATIO = 0.85; // la franja se estira mientras el score no caiga más que esto
const MAX_GAP_MS = 60 * 60 * 1000; // pronóstico más lejos que esto = no hay dato

export interface NightPlace {
  lat: number;
  lng: number;
  bortle: number;
}

export interface NightWindow {
  duskMs: number;
  dawnMs: number;
}

export interface NightScore extends ScoreResult {
  desdeMs: number;
  hastaMs: number;
  /** Promedios de la franja. */
  weather: {
    cloudCoverLow: number;
    cloudCoverMid: number;
    cloudCoverHigh: number;
    temperature: number;
    humidity: number;
  };
}

interface Sample {
  t: number;
  weather: WeatherSnapshot;
  moon: MoonInfo;
  result: ScoreResult;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function nearestSnapshot(forecast: ParsedForecast, t: number) {
  let best = -1;
  let bestDiff = MAX_GAP_MS;
  forecast.utcMillis.forEach((ms, i) => {
    const diff = Math.abs(ms - t);
    if (diff < bestDiff) {
      best = i;
      bestDiff = diff;
    }
  });
  return best === -1 ? null : forecast.snapshots[best];
}

/** Score de la mejor franja, o null si el pronóstico no cubre la noche. */
export function scoreNight(
  forecast: ParsedForecast,
  { lat, lng, bortle }: NightPlace,
  { duskMs, dawnMs }: NightWindow,
): NightScore | null {
  const samples: Sample[] = [];
  for (let t = duskMs; t <= dawnMs; t += STEP_MS) {
    const weather = nearestSnapshot(forecast, t);
    if (!weather || weather.cloudCoverLow == null) return null;
    const moon = getMoonInfo(new Date(t), lat, lng);
    const result = computeScore({
      cloudCoverLow: weather.cloudCoverLow,
      cloudCoverMid: weather.cloudCoverMid,
      cloudCoverHigh: weather.cloudCoverHigh,
      bortle,
      moonIllumination: moon.illumination,
      moonAltitude: moon.altitude,
    });
    samples.push({ t, weather, moon, result });
  }
  if (samples.length === 0) return null;

  const scores = samples.map((s) => s.result.score);
  const size = Math.min(WINDOW_SAMPLES, samples.length);
  let from = 0;
  let best = -1;
  for (let i = 0; i + size <= samples.length; i++) {
    const m = mean(scores.slice(i, i + size));
    if (m > best) {
      best = m;
      from = i;
    }
  }
  let to = from + size - 1;
  while (from > 0 && scores[from - 1] >= best * EXTEND_RATIO) from--;
  while (to < samples.length - 1 && scores[to + 1] >= best * EXTEND_RATIO) to++;

  const franja = samples.slice(from, to + 1);
  const avg = (pick: (s: Sample) => number) =>
    Math.round(mean(franja.map(pick)));
  const factor = (i: number) =>
    mean(franja.map((s) => s.result.breakdown[i].value));

  const weather = {
    cloudCoverLow: avg((s) => s.weather.cloudCoverLow),
    cloudCoverMid: avg((s) => s.weather.cloudCoverMid),
    cloudCoverHigh: avg((s) => s.weather.cloudCoverHigh),
    temperature: avg((s) => s.weather.temperature),
    humidity: avg((s) => s.weather.humidity),
  };
  const score = avg((s) => s.result.score);
  const luna = factor(2);

  return {
    score,
    rating: ratingFor(score),
    breakdown: [
      {
        factor: "nubes",
        value: factor(0),
        label: cloudLabel(
          weather.cloudCoverLow,
          weather.cloudCoverMid,
          weather.cloudCoverHigh,
        ),
      },
      franja[0].result.breakdown[1], // Bortle no cambia en la noche
      {
        factor: "luna",
        value: luna,
        label: moonLabel(
          mean(franja.map((s) => s.moon.illumination)),
          Math.max(...franja.map((s) => s.moon.altitude)),
          luna,
        ),
      },
    ],
    desdeMs: franja[0].t,
    hastaMs: franja[franja.length - 1].t,
    weather,
  };
}

/** Score de la noche de un punto. Null si el clima no está disponible. */
export async function getNight(
  place: NightPlace,
  window: NightWindow,
): Promise<NightScore | null> {
  try {
    return scoreNight(await fetchForecast(place.lat, place.lng), place, window);
  } catch (err) {
    console.error("No se pudo calcular la noche", err);
    return null;
  }
}
