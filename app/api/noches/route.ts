import type { NextRequest } from "next/server";
import { getMapPoints } from "@/lib/points";
import { getNightWindow } from "@/lib/astronomy";
import { fetchForecasts } from "@/lib/weather";
import { scoreNight } from "@/lib/night";
import { addDays, formatBATime, nightOf, tonightInBA } from "@/lib/observation-time";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import type { NocheCelda, Noches } from "@/lib/noches";

const NOCHES = 7;
const FRENO_MAX = 0.6; // un factor por debajo de esto es lo que arruina la noche

export const dynamic = "force-dynamic"; // depende de la hora: "esta noche" cambia

/**
 * GET /api/noches
 * Score de todos los puntos para las próximas 7 noches (una sola llamada a
 * Open-Meteo para los 22).
 */
export async function GET(request: NextRequest) {
  const { ok } = await checkRateLimit("conditions", clientIp(request.headers));
  if (!ok) {
    return Response.json(
      { error: "Demasiadas consultas. Esperá un momento." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const points = await getMapPoints();
    const forecasts = await fetchForecasts(points);
    const hoy = tonightInBA();
    const fechas = Array.from({ length: NOCHES }, (_, i) => addDays(hoy, i));

    const puntos: Noches["puntos"] = {};
    points.forEach((p, i) => {
      puntos[p.slug] = fechas.map((fecha): NocheCelda | null => {
        const { dusk, dawn } = getNightWindow(nightOf(fecha).date, p.lat, p.lng);
        const night = scoreNight(forecasts[i], p, {
          duskMs: dusk.getTime(),
          dawnMs: dawn.getTime(),
        });
        if (!night) return null;
        const [nubes, , luna] = night.breakdown;
        const peor = nubes.value <= luna.value ? nubes : luna;
        return {
          score: night.score,
          desde: formatBATime(new Date(night.desdeMs)),
          hasta: formatBATime(new Date(night.hastaMs)),
          freno:
            peor.value < FRENO_MAX ? (peor.factor as "nubes" | "luna") : null,
        };
      });
    });

    return Response.json({ fechas, puntos } satisfies Noches, {
      headers: { "Cache-Control": "public, max-age=300, s-maxage=600" },
    });
  } catch (err) {
    console.error("No se pudieron calcular las noches", err);
    return Response.json(
      { error: "No se pudo consultar el pronóstico" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
