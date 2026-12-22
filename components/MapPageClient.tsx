"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import MapView from "@/components/MapView";
import PointsDropdown from "@/components/PointsDropdown";
import NochesBar from "@/components/NochesBar";
import Wordmark from "@/components/Wordmark";
import type { MapPoint } from "@/lib/points";
import type { PendingSelection } from "@/components/LeafletMap";
import type { Noches } from "@/lib/noches";

/**
 * Header + mapa de /mapa, unidos en un solo Client Component: el dropdown
 * del header y el mapa son hermanos en el árbol, así que necesitan un
 * ancestro común con estado para que elegir un punto en la lista abra el
 * mismo panel que clickear su marker (en vez de navegar a /punto/[slug]).
 * `authStatus` llega ya resuelto desde el Server Component padre — es un
 * Server Component (lee la sesión), así que no puede importarse acá adentro.
 */
export default function MapPageClient({
  points,
  authStatus,
}: {
  points: MapPoint[];
  authStatus: ReactNode;
}) {
  const [pendingSelection, setPendingSelection] = useState<PendingSelection | null>(null);
  const [noches, setNoches] = useState<Noches | "cargando" | "error">("cargando");
  const [noche, setNoche] = useState<number | null>(0);

  // Se pide aparte, desde el cliente: el mapa aparece sin esperar al clima.
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/noches", { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`/api/noches respondió ${res.status}`);
        return res.json() as Promise<Noches>;
      })
      .then(setNoches)
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        console.error(err);
        setNoches("error");
      });
    return () => ctrl.abort();
  }, []);

  const elegida =
    typeof noches === "string" || noche === null
      ? null
      : {
          fecha: noches.fechas[noche],
          esHoy: noche === 0,
          celdas: Object.fromEntries(
            Object.entries(noches.puntos).map(([slug, celdas]) => [slug, celdas[noche]]),
          ),
        };

  return (
    <>
      {/* Grid de 3 columnas (no flex+justify-between): así "puntos" queda
          centrado de verdad en la barra, sin importar cuánto midan Wordmark
          o AuthStatus a los costados. De paso, el panel cae en el medio del
          mapa, lejos tanto de la leyenda (izquierda) como de Satélite/Oscuro
          (derecha) — no hace falta pelear con overlaps. */}
      <header className="grid grid-cols-3 items-center border-b border-white/5 bg-ink px-4 py-3">
        <Wordmark className="text-sm" />
        <div className="flex justify-center">
          <PointsDropdown
            points={points}
            noche={elegida}
            onSelectPoint={(point) => setPendingSelection({ point })}
          />
        </div>
        <div className="flex items-center justify-end">{authStatus}</div>
      </header>

      <h1 className="sr-only">
        Mapa de cielos oscuros de la Provincia de Buenos Aires
      </h1>

      <NochesBar
        noches={noches}
        points={points}
        noche={noche}
        onNoche={setNoche}
        onSelectPoint={(point) => setPendingSelection({ point })}
      />

      <main className="relative min-h-0 flex-1">
        <MapView points={points} noche={elegida} pendingSelection={pendingSelection} />
      </main>
    </>
  );
}
