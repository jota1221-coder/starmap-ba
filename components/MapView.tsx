"use client";

import dynamic from "next/dynamic";
import type { MapPoint } from "@/lib/points";
import type { PendingSelection } from "@/components/LeafletMap";
import type { NocheElegida } from "@/lib/noches";

// Leaflet depende de `window`, así que el mapa se carga solo en el cliente.
// `ssr: false` debe vivir dentro de un Client Component (regla de Next.js 16).
const LeafletMap = dynamic(() => import("./LeafletMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-ink text-fg-muted">
      <span className="animate-pulse text-sm">Cargando mapa…</span>
    </div>
  ),
});

export default function MapView({
  points,
  noche,
  pendingSelection,
}: {
  points: MapPoint[];
  noche: NocheElegida | null;
  pendingSelection?: PendingSelection | null;
}) {
  return <LeafletMap points={points} noche={noche} pendingSelection={pendingSelection} />;
}
