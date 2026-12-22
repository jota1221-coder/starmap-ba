"use client";

import { useState, useEffect, useCallback } from "react";
import SkyPointer from "./SkyPointer";
import Buscador from "./Buscador";
import AltitudeCurve from "./AltitudeCurve";
import type { ObjectPlan } from "@/lib/observation-plan";
import type { ObjetoVisible } from "@/lib/cielo-profundo";
import { BODY_COLOR } from "@/lib/theme";
import { compassHeading } from "@/lib/compass";

interface NightPlanProps {
  objects: ObjectPlan[];
  cieloProfundo: ObjetoVisible[];
  duskMs: number;
  dawnMs: number;
  duskLabel: string;
  dawnLabel: string;
}

type CompassState = "idle" | "requesting" | "active" | "unavailable";

export default function NightPlan({
  objects,
  cieloProfundo,
  duskMs,
  dawnMs,
  duskLabel,
  dawnLabel,
}: NightPlanProps) {
  const [heading, setHeading] = useState<number | null>(null);
  const [compassState, setCompassState] = useState<CompassState>("idle");

  function handleOrientation(e: DeviceOrientationEvent) {
    const next = compassHeading(e, window.screen.orientation?.angle ?? 0);
    if (next !== null) {
      setHeading(next);
      setCompassState("active");
    }
  }

  const stopCompass = useCallback(() => {
    window.removeEventListener("deviceorientationabsolute", handleOrientation as EventListener);
    window.removeEventListener("deviceorientation", handleOrientation as EventListener);
    setHeading(null);
    setCompassState("idle");
  }, []);

  async function activateCompass() {
    setCompassState("requesting");
    const DOE = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<string>;
    };
    if (typeof DOE.requestPermission === "function") {
      try {
        if ((await DOE.requestPermission()) !== "granted") {
          setCompassState("unavailable");
          return;
        }
      } catch {
        setCompassState("unavailable");
        return;
      }
    }
    const event =
      "ondeviceorientationabsolute" in window
        ? "deviceorientationabsolute"
        : "deviceorientation";
    window.addEventListener(event, handleOrientation as EventListener, {
      passive: true,
    });
    setTimeout(() => {
      setCompassState((prev) => (prev === "requesting" ? "unavailable" : prev));
    }, 2000);
  }

  useEffect(() => stopCompass, [stopCompass]);

  if (objects.length === 0 && cieloProfundo.length === 0) {
    return (
      <p className="text-sm text-fg-faint">
        Ningún astro mayor se eleva lo suficiente sobre el horizonte esta noche.
        Probá otra fecha.
      </p>
    );
  }

  return (
    <div>
      {/* Ventana de noche + botón de brújula */}
      <div className="mb-6 flex items-center justify-between">
        <p className="tnum text-xs text-fg-faint">
          Noche cerrada: <span className="text-fg-muted">{duskLabel}</span> →{" "}
          <span className="text-fg-muted">{dawnLabel}</span>
        </p>
        {compassState === "active" ? (
          <button
            onClick={stopCompass}
            className="rounded-xl border border-white/10 px-3 py-1.5 text-xs font-medium text-night transition-colors duration-200 hover:border-night/40"
          >
            Desactivar brújula
          </button>
        ) : compassState === "unavailable" ? (
          <span className="text-xs text-fg-faint">Giroscopio no disponible</span>
        ) : (
          <button
            onClick={activateCompass}
            disabled={compassState === "requesting"}
            className="rounded-xl border border-accent/40 px-3 py-1.5 text-xs font-medium text-accent transition-all duration-200 hover:border-accent hover:bg-accent/10 disabled:opacity-50"
          >
            {compassState === "requesting" ? "Solicitando…" : "Activar brújula"}
          </button>
        )}
      </div>

      {cieloProfundo.length > 0 && (
        <>
          <h3 className="mb-4 font-semibold tracking-tight text-fg">
            Estrellas, nebulosas y galaxias
          </h3>
          <ul className="mb-10 space-y-6">
            {cieloProfundo.map((o) => (
              <li key={o.nombre}>
                <SkyPointer
                  nombre={o.nombre}
                  azimuth={o.azimuth}
                  altitude={o.altitude}
                  timeLabel={o.timeLabel}
                  deviceHeading={heading}
                >
                  <p className="mt-1 text-sm leading-relaxed text-pretty text-fg-muted">
                    <span className="text-fg">{o.con}.</span> {o.detalle}
                  </p>
                  {o.tapadoPorLuna && (
                    <p className="mt-1 text-xs text-accent">
                      Con esta Luna casi no se va a ver.
                    </p>
                  )}
                </SkyPointer>
                {o.mapa && <Buscador nombre={o.nombre} mapa={o.mapa} />}
              </li>
            ))}
          </ul>
        </>
      )}

      {/* Un bloque por astro */}
      {objects.length > 0 && (
        <h3 className="mb-4 font-semibold tracking-tight text-fg">
          Luna y planetas
        </h3>
      )}
      <div className="space-y-8">
        {objects.map((obj) => (
          <div key={obj.key}>
            <SkyPointer
              nombre={obj.nombre}
              azimuth={obj.best.azimuth}
              altitude={obj.best.altitude}
              timeLabel={obj.best.timeLabel}
              deviceHeading={heading}
              color={BODY_COLOR[obj.key]}
            />
            <AltitudeCurve
              track={obj.track}
              duskMs={duskMs}
              dawnMs={dawnMs}
              color={BODY_COLOR[obj.key]}
              nombre={obj.nombre}
            />
            <div className="tnum flex justify-between text-[10px] text-fg-faint">
              <span>{duskLabel}</span>
              <span>{dawnLabel}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
