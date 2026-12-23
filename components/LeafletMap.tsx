"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Map as LMap, PathOptions } from "leaflet";
import { MapContainer, TileLayer, CircleMarker, Tooltip, GeoJSON, ImageOverlay, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { MapPoint } from "@/lib/points";
import { bortleColor, bortleLabel, scoreColor, BORTLE_LEGEND } from "@/lib/bortle";
import { SCORE_BANDS, ratingFor } from "@/lib/score";
import type { NocheElegida } from "@/lib/noches";
import { BA_PROVINCE_RING } from "@/lib/ba-province";
import { haversineKm } from "@/lib/distance";
import { BA_CENTER, INITIAL_ZOOM, TILES_SATELITE, avisarMapaListo } from "@/lib/mapa-inicial";
import { TIPO_LABEL, ACCESO_LABEL } from "@/lib/labels";
import { CATEGORIA_COLOR, CATEGORIA_LABEL, ACCENT_CYAN, ACCENT_ERROR } from "@/lib/theme";
import Stars from "@/components/Stars";
import Badge from "@/components/Badge";

// ── Máscara de Buenos Aires Province ─────────────────────────────────────
// Polígono real de la provincia (lib/ba-province.ts — 277 puntos, IGN).
const BA_COORDS = BA_PROVINCE_RING;

// Máscara invertida: rectángulo mundial con BA Province como hueco.
// fillRule evenodd (default en Leaflet) hace que el hueco quede sin relleno.
const WORLD_MASK = {
  type: "Feature" as const,
  geometry: {
    type: "Polygon" as const,
    coordinates: [
      [[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]],
      BA_COORDS,
    ],
  },
  properties: {},
};

// Solo el polígono de la provincia — para dibujar el contorno.
const BA_BORDER = {
  type: "Feature" as const,
  geometry: {
    type: "Polygon" as const,
    coordinates: [BA_COORDS],
  },
  properties: {},
};

const maskStyle: PathOptions = {
  fillColor: "#0a0e1a",
  fillOpacity: 0.72,
  stroke: false,
  weight: 0,
};

const borderStyle: PathOptions = {
  fill: false,
  stroke: true,
  color: "rgba(255, 255, 255, 0.18)",
  weight: 1.5,
};

const POINT_ZOOM = 12;

// Caja de paneo: la provincia + un margen de contexto (Uruguay, costa, vecinas).
// Evita que el usuario se vaya al otro lado del mundo, sin encerrarlo.
const PAN_BOUNDS: [[number, number], [number, number]] = [
  [-43.8, -66.5], // SW
  [-30.6, -53.8], // NE
];

// Bounds del overlay VIIRS (EPSG:3857, de notebooks/make_overlay.py).
const VIIRS_BOUNDS: [[number, number], [number, number]] = [
  [-41.037166, -63.397916],
  [-33.281251, -56.673410],
];

// Link a Google Maps con la ruta desde la ubicación del usuario (si la tenemos).
function comoLlegarUrl(p: MapPoint, from: [number, number] | null): string {
  const origin = from ? `&origin=${from[0]},${from[1]}` : "";
  return `https://www.google.com/maps/dir/?api=1${origin}&destination=${p.lat},${p.lng}`;
}

type BaseLayer = "satelite" | "oscuro";

/** Señal de selección disparada desde afuera del mapa (ver PointsDropdown).
 * Objeto nuevo en cada pedido — así dos clicks seguidos al mismo punto
 * igual disparan el efecto, aunque el `point` en sí sea el mismo objeto. */
export interface PendingSelection {
  point: MapPoint;
}

// Un toque elige el punto más cercano hasta esta distancia en px. El círculo
// dibujado mide 20 px de lado a lado; un dedo necesita unos 44.
const TOQUE_PX = 22;

/** Escucha el toque en el mapa y no en cada círculo: si dos puntos están juntos,
 * gana el más cercano al dedo y no el último que se dibujó. */
function ElegirAlTocar({
  points,
  onSelect,
}: {
  points: MapPoint[];
  onSelect: (p: MapPoint) => void;
}) {
  const map = useMapEvents({
    click(e) {
      const [cercano] = points
        .map((point) => ({
          point,
          px: map.latLngToContainerPoint([point.lat, point.lng]).distanceTo(e.containerPoint),
        }))
        .sort((a, b) => a.px - b.px);
      if (cercano && cercano.px <= TOQUE_PX) onSelect(cercano.point);
    },
  });
  return null;
}

export default function LeafletMap({
  points,
  noche,
  pendingSelection,
}: {
  points: MapPoint[];
  /** Noche elegida: los puntos se pintan por su puntaje. Null = por Bortle. */
  noche: NocheElegida | null;
  pendingSelection?: PendingSelection | null;
}) {
  const mapRef = useRef<LMap | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const [selected, setSelected] = useState<MapPoint | null>(null);
  const [base, setBase] = useState<BaseLayer>("satelite");
  const [showOverlay, setShowOverlay] = useState(true);
  const [userLoc, setUserLoc] = useState<[number, number] | null>(null);
  const [locStatus, setLocStatus] = useState<"idle" | "loading" | "error">("idle");
  const [locMsg, setLocMsg] = useState<string | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);

  const celdaSel = selected ? noche?.celdas[selected.slug] : null;

  function flyToPoint(p: MapPoint) {
    mapRef.current?.flyTo([p.lat, p.lng], POINT_ZOOM, { duration: 1.2 });
  }

  function selectPoint(p: MapPoint) {
    setSelected(p);
    flyToPoint(p);
  }

  // Selección pedida desde el dropdown del header (fuera del mapa, prop en
  // vez de evento DOM): mismo resultado que clickear el marker, pero el
  // setState se ajusta durante el render comparando contra OTRO estado
  // (patrón oficial: https://react.dev/reference/react/useState#storing-information-from-previous-renders
  // — un ref no sirve acá, leer/escribir refs durante el render no está
  // permitido). El efecto de abajo queda solo con la llamada imperativa a
  // Leaflet (flyTo), que sí es tarea de un efecto.
  const [lastPending, setLastPending] = useState<PendingSelection | null | undefined>(undefined);
  if (pendingSelection && pendingSelection !== lastPending) {
    setLastPending(pendingSelection);
    setSelected(pendingSelection.point);
  }

  // Guard con ref (leer/escribir refs SÍ está permitido dentro de un efecto,
  // a diferencia de durante el render): sin esto, React Strict Mode invoca
  // este efecto dos veces seguidas en dev, disparando dos flyTo() casi
  // simultáneos al mismo punto — Leaflet interpola mal esa carrera y tira
  // "Invalid LatLng: NaN, NaN" a mitad de la animación (visto y reproducido
  // acá mismo). El click directo sobre un marker nunca lo sufre porque
  // llama flyTo desde un handler de evento real, no desde un efecto.
  const flownToRef = useRef<PendingSelection | null | undefined>(undefined);
  useEffect(() => {
    if (pendingSelection && pendingSelection !== flownToRef.current) {
      flownToRef.current = pendingSelection;
      flyToPoint(pendingSelection.point);
    }
  }, [pendingSelection]);

  /** Cierra el panel y devuelve el foco al mapa (el marker que lo abrió no es
   * un elemento enfocable real — es un <path> SVG dentro del canvas de Leaflet). */
  function closePanel() {
    setSelected(null);
    mapRef.current?.getContainer().focus();
  }

  // Panel de detalle como diálogo no-modal: foco al abrir + Escape para cerrar.
  useEffect(() => {
    if (!selected) return;
    panelRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") closePanel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected]);

  function locateMe() {
    if (!("geolocation" in navigator)) {
      setLocStatus("error");
      setLocMsg("Tu navegador no soporta geolocalización.");
      return;
    }
    setLocStatus("loading");
    setLocMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const c: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserLoc(c);
        setLocStatus("idle");
        mapRef.current?.flyTo(c, 9, { duration: 1.2 });
      },
      (err) => {
        setLocStatus("error");
        setLocMsg(
          err.code === err.PERMISSION_DENIED
            ? "Permiso denegado. Tocá el candado de la barra de direcciones y permití la ubicación."
            : err.code === err.POSITION_UNAVAILABLE
              ? "No se pudo ubicarte (en PC sin GPS depende del WiFi y de la ubicación de Windows)."
              : "La ubicación tardó demasiado. Probá de nuevo.",
        );
        console.error("Geolocation error", err.code, err.message);
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
    );
  }

  return (
    <div className="relative h-full w-full">
      <MapContainer
        ref={mapRef}
        center={BA_CENTER}
        zoom={INITIAL_ZOOM}
        minZoom={6}
        maxZoom={14}
        maxBounds={PAN_BOUNDS}
        maxBoundsViscosity={0.75}
        scrollWheelZoom
        zoomControl={false}
        className="h-full w-full"
        /* Inline: el gris claro de leaflet.css le gana a una clase de Tailwind. */
        style={{ background: "var(--color-ink)" }}
      >
        <ElegirAlTocar points={points} onSelect={selectPoint} />

        {/* ── Capas base ── */}
        {base === "satelite" && (
          <>
            {/* Base: Sentinel-2 cloudless (EOX). Satélite global UNIFORME —
                el campo bonaerense se ve tan nítido como la ciudad, a diferencia
                de Esri (foto aérea con huecos en zona rural). 10m/px → detalle
                real hasta z14. URL WMTS: .../g/{z}/{y}/{x} (TileRow antes que Col). */}
            <TileLayer
              attribution='Sentinel-2 cloudless 2024 by <a href="https://s2maps.eu">EOX</a> (Modified Copernicus Sentinel data)'
              url={TILES_SATELITE}
              className="sat-nocturnal"
              maxNativeZoom={14}
              eventHandlers={{ load: avisarMapaListo }}
            />
            {/* Rutas (Ruta 2, Ruta 3, autopistas…) — blancas sobre satélite */}
            <TileLayer
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}"
              className="sat-nocturnal-labels"
            />
            {/* Nombres de ciudades, pueblos y límites */}
            <TileLayer
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
              className="sat-nocturnal-labels"
            />
          </>
        )}

        {base === "oscuro" && (
          <>
            {/* Base oscura de Esri (World Dark Gray), sin API key. Reemplaza a
                CARTO dark_all, que sin key estampa "API KEY REQUIRED". */}
            <TileLayer
              attribution='Tiles &copy; <a href="https://www.esri.com">Esri</a> &mdash; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
            />
            {/* Nombres de ciudades y límites, en gris claro */}
            <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}" />
          </>
        )}

        {/* ── Overlay de contaminación lumínica (VIIRS 2024) ── */}
        {showOverlay && (
          <ImageOverlay url="/mapa/viirs-overlay-2.webp" bounds={VIIRS_BOUNDS} opacity={0.7} />
        )}

        {/* ── Máscara: oscurece todo fuera de BA Province ── */}
        <GeoJSON data={WORLD_MASK} style={maskStyle} />

        {/* ── Contorno sutil de la provincia ── */}
        <GeoJSON data={BA_BORDER} style={borderStyle} />

        {/* ── Puntos de observación ── */}
        {points.map((p) => {
          const isSelected = selected?.id === p.id;
          const score = noche?.celdas[p.slug]?.score;
          return (
            <CircleMarker
              key={p.id}
              center={[p.lat, p.lng]}
              radius={isSelected ? 12 : 9}
              pathOptions={{
                color: isSelected
                  ? "#ffffff"
                  : (CATEGORIA_COLOR[p.categoria] ?? "#0f172a"),
                weight: isSelected ? 2.5 : 2,
                fillColor: score === undefined ? bortleColor(p.bortle) : scoreColor(score),
                fillOpacity: 0.95,
              }}
            >
              <Tooltip direction="top" offset={[0, -6]}>
                {p.nombre}
                {score !== undefined && ` · ${score}/100`}
              </Tooltip>
            </CircleMarker>
          );
        })}

        {/* ── Tu ubicación ── */}
        {userLoc && (
          <CircleMarker
            center={userLoc}
            radius={8}
            pathOptions={{ color: "#ffffff", weight: 2, fillColor: ACCENT_CYAN, fillOpacity: 1 }}
          >
            <Tooltip direction="top" offset={[0, -6]}>
              Tu ubicación
            </Tooltip>
          </CircleMarker>
        )}
      </MapContainer>

      {/* ── Zoom (el control default de Leaflet está oculto para respetar el
          estilo; estos botones matchean el resto de la UI) ── */}
      <div className="absolute bottom-3 left-3 z-[1000] flex flex-col overflow-hidden rounded-xl border border-white/10 bg-surface/60 text-fg-muted backdrop-blur-md">
        <button
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="Acercar el mapa"
          className="px-3 py-1.5 text-lg leading-none transition-colors duration-200 hover:text-fg"
        >
          +
        </button>
        <button
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="Alejar el mapa"
          className="border-t border-white/10 px-3 py-1.5 text-lg leading-none transition-colors duration-200 hover:text-fg"
        >
          −
        </button>
      </div>

      {/* ── Toggle de capa base ── */}
      <div className="absolute right-3 top-3 z-[1000] flex overflow-hidden rounded-xl border border-white/10 bg-surface/60 text-xs font-medium backdrop-blur-md">
        <button
          onClick={() => setBase("satelite")}
          aria-pressed={base === "satelite"}
          className={`px-3.5 py-2 transition-colors duration-200 ${base === "satelite" ? "bg-accent text-ink" : "text-fg-muted hover:text-fg"}`}
        >
          Satélite
        </button>
        <button
          onClick={() => setBase("oscuro")}
          aria-pressed={base === "oscuro"}
          className={`px-3.5 py-2 transition-colors duration-200 ${base === "oscuro" ? "bg-accent text-ink" : "text-fg-muted hover:text-fg"}`}
        >
          Oscuro
        </button>
      </div>

      {/* ── Controles: overlay de luz + mi ubicación ── */}
      <div className="absolute right-3 top-14 z-[1000] flex flex-col items-end gap-2 text-xs font-medium">
        <button
          onClick={() => setShowOverlay((v) => !v)}
          aria-pressed={showOverlay}
          className={`rounded-xl border border-white/10 px-3.5 py-2 backdrop-blur-md transition-colors duration-200 ${showOverlay ? "bg-accent text-ink" : "bg-surface/60 text-fg-muted hover:text-fg"}`}
        >
          Luz urbana
        </button>
        <button
          onClick={locateMe}
          className="rounded-xl border border-white/10 bg-surface/60 px-3.5 py-2 text-fg-muted backdrop-blur-md transition-colors duration-200 hover:text-fg"
        >
          {locStatus === "loading" ? "Buscando…" : "Mi ubicación"}
        </button>
        {locStatus === "error" && locMsg && (
          <span
            className="max-w-[13rem] rounded-lg bg-surface/80 px-2.5 py-1.5 text-right text-[11px] leading-snug backdrop-blur-md"
            style={{ color: ACCENT_ERROR }}
          >
            {locMsg}
          </span>
        )}
      </div>

      {/* ── Leyenda Bortle (colapsable en mobile: en 375px se pisaba con los
          controles de la derecha si quedaba siempre abierta) ── */}
      <div className="pointer-events-none absolute left-3 top-3 z-[1000] text-xs text-fg-muted">
        <button
          onClick={() => setLegendOpen((v) => !v)}
          aria-expanded={legendOpen}
          className="pointer-events-auto rounded-xl border border-white/10 bg-surface/60 px-3.5 py-2 font-medium text-fg backdrop-blur-md transition-colors duration-200 hover:text-accent sm:hidden"
        >
          {legendOpen ? "Ocultar leyenda ▲" : "Leyenda ▼"}
        </button>

        <div
          className={`${legendOpen ? "block" : "hidden"} mt-2 rounded-xl border border-white/10 bg-surface/60 p-3.5 backdrop-blur-md sm:mt-0 sm:block`}
        >
          <p className="mb-2.5 font-semibold tracking-tight text-fg">
            {noche ? "Puntaje de la noche" : "Calidad de cielo"}
          </p>
          <ul className="space-y-1.5">
            {(noche
              ? SCORE_BANDS.map((b) => ({
                  color: b.color as string,
                  label: b.min === 0 ? `${b.rating} (menos de 20)` : `${b.rating} (${b.min} o más)`,
                }))
              : BORTLE_LEGEND.map((b) => ({ color: bortleColor(b.bortle), label: b.label }))
            ).map((item) => (
              <li key={item.label} className="flex items-center gap-2.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
              </li>
            ))}
          </ul>
          <p className="mb-2 mt-3.5 font-semibold tracking-tight text-fg">
            Tipo de lugar
          </p>
          <ul className="space-y-1.5">
            {Object.entries(CATEGORIA_LABEL).map(([key, label]) => (
              <li key={key} className="flex items-center gap-2.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ border: `2px solid ${CATEGORIA_COLOR[key]}` }}
                />
                {label}
              </li>
            ))}
          </ul>
          {showOverlay && (
            <p className="mt-3 flex items-center gap-2.5 border-t border-white/10 pt-2.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ background: "linear-gradient(135deg, #fed976, #e31a1c)" }}
              />
              Halo cálido = luz urbana
            </p>
          )}
        </div>
      </div>

      {/* ── Panel de detalle del punto (diálogo no-modal: el mapa detrás sigue
          interactivo, pero recibe foco al abrir y Escape lo cierra) ── */}
      {selected && (
        <aside
          ref={panelRef}
          role="dialog"
          aria-label={selected.nombre}
          tabIndex={-1}
          className="absolute inset-x-0 bottom-0 z-[1100] max-h-[62%] overflow-y-auto border-t border-white/10 bg-surface/70 p-6 backdrop-blur-xl transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus:outline-none sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[24rem] sm:border-l sm:border-t-0"
        >
          <button
            onClick={closePanel}
            className="absolute right-2 top-2 rounded-full p-3.5 text-fg-faint transition-colors duration-200 hover:bg-white/5 hover:text-fg"
            aria-label="Cerrar"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>

          <h2 className="pr-8 text-xl font-semibold tracking-tight text-fg">
            {selected.nombre}
          </h2>
          <p className="mt-0.5 text-sm text-fg-muted">{selected.partido}</p>

          <div className="mt-4 flex flex-wrap gap-1.5">
            <Badge color={bortleColor(selected.bortle)} filled>
              Bortle {selected.bortle} · {bortleLabel(selected.bortle)}
            </Badge>
            <Badge color={CATEGORIA_COLOR[selected.categoria]}>
              {selected.categoria === "observatorio" ? "Observatorio" : "Escapada"}
            </Badge>
            <Badge>{TIPO_LABEL[selected.tipo] ?? selected.tipo}</Badge>
            <Badge>
              <span className="tnum">{selected.distanciaCabaKm} km</span>
            </Badge>
            <Badge>{ACCESO_LABEL[selected.accesoTipo] ?? selected.accesoTipo}</Badge>
            {userLoc && (
              <Badge color="rgba(34,211,238,0.4)">
                <span className="tnum">
                  a {Math.round(haversineKm({ lat: userLoc[0], lng: userLoc[1] }, { lat: selected.lat, lng: selected.lng }))} km de vos
                </span>
              </Badge>
            )}
          </div>

          {noche && celdaSel && (
            <p className="mt-5 flex items-baseline gap-2.5 border-y border-white/5 py-3 text-sm text-fg-muted">
              <span
                className="tnum text-2xl font-semibold leading-none"
                style={{ color: scoreColor(celdaSel.score) }}
              >
                {celdaSel.score}
              </span>
              <span>
                {ratingFor(celdaSel.score)} {noche.esHoy ? "esta noche" : "esa noche"}
                {celdaSel.score >= 20 && (
                  <span className="tnum"> · mejor de {celdaSel.desde} a {celdaSel.hasta}</span>
                )}
              </span>
            </p>
          )}

          <p className="mt-5 text-sm leading-relaxed text-fg-muted">
            {selected.descripcion}
          </p>

          {selected.ratingCount > 0 ? (
            <div className="mt-5 flex items-center gap-2 text-sm">
              <Stars value={selected.ratingAvg} size={14} />
              <span className="tnum font-medium text-fg">
                {selected.ratingAvg.toFixed(1)}
              </span>
              <span className="tnum text-fg-faint">
                ({selected.ratingCount})
              </span>
            </div>
          ) : (
            <p className="mt-5 text-xs text-fg-faint">
              Todavía no hay reseñas para este punto.
            </p>
          )}

          <div className="mt-5 flex flex-col gap-2">
            <Link
              href={`/punto/${selected.slug}${noche && !noche.esHoy ? `?date=${noche.fecha}` : ""}`}
              className="block rounded-2xl bg-accent px-4 py-3 text-center text-sm font-semibold text-ink transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-accent-soft"
            >
              Ver guía de observación →
            </Link>
            <a
              href={comoLlegarUrl(selected, userLoc)}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-2xl border border-white/10 px-4 py-3 text-center text-sm font-medium text-fg transition-colors duration-200 hover:border-accent hover:text-accent"
            >
              Cómo llegar{userLoc ? " desde donde estás" : ""} →
            </a>
          </div>
        </aside>
      )}
    </div>
  );
}
