"use client";

import type { ReactNode } from "react";
import type { MapPoint } from "@/lib/points";
import { scoreColor } from "@/lib/bortle";
import {
  mejorDeLaNoche,
  mejorNoche,
  SCORE_CONVIENE,
  type Noches,
} from "@/lib/noches";

const FRENO_TEXTO = {
  nubes: "va a estar nublado",
  luna: "la Luna aclara demasiado el cielo",
} as const;

// Se crean una sola vez: armar un formateador es lo más lento de esta barra.
const DIA_CORTO = new Intl.DateTimeFormat("es-AR", {
  weekday: "short",
  day: "numeric",
  timeZone: "UTC",
});
const DIA_LARGO = new Intl.DateTimeFormat("es-AR", {
  weekday: "long",
  day: "numeric",
  timeZone: "UTC",
});

function diaCorto(fecha: string): string {
  return DIA_CORTO.format(new Date(`${fecha}T12:00:00Z`)).replace(",", "");
}

function diaLargo(fecha: string): string {
  return DIA_LARGO.format(new Date(`${fecha}T12:00:00Z`)).replace(",", "");
}

/**
 * La respuesta a "¿adónde y cuándo voy?" arriba del mapa: una frase para la
 * noche elegida y las 7 noches para comparar. `noche` null = modo "Cielo del
 * lugar" (Bortle, sin clima).
 */
export default function NochesBar({
  noches,
  points,
  noche,
  onNoche,
  onSelectPoint,
}: {
  noches: Noches | "cargando" | "error";
  points: MapPoint[];
  noche: number | null;
  onNoche: (idx: number | null) => void;
  onSelectPoint: (p: MapPoint) => void;
}) {
  if (typeof noches === "string") {
    return (
      <div className="flex min-h-14 items-center border-b border-white/5 bg-ink px-4 py-3 text-sm text-fg-muted">
        <span role="status">
          {noches === "cargando"
            ? "Calculando las próximas noches…"
            : "No pudimos consultar el pronóstico. El mapa muestra la oscuridad de cada lugar."}
        </span>
      </div>
    );
  }

  const lugarBtn = (p: MapPoint) => (
    <button
      onClick={() => onSelectPoint(p)}
      className="-my-1.5 py-1.5 font-semibold text-accent underline-offset-4 transition-colors duration-200 hover:text-accent-soft hover:underline"
    >
      {p.nombre}
    </button>
  );

  let frase: ReactNode;
  if (noche === null) {
    frase = "Qué tan oscuro es cada lugar, sin contar el clima ni la Luna.";
  } else {
    const cuando = noche === 0 ? "Esta noche" : `El ${diaLargo(noches.fechas[noche])}`;
    const mejor = mejorDeLaNoche(noches, noche, points);
    const idxSemana = mejorNoche(noches, points);
    if (!mejor) {
      frase = `${cuando}: sin pronóstico todavía.`;
    } else if (mejor.celda.score >= SCORE_CONVIENE) {
      frase = (
        <>
          {cuando} conviene {lugarBtn(mejor.lugar)}
          <span className="tnum text-fg-muted">
            {" "}
            · {mejor.celda.desde}–{mejor.celda.hasta} · {mejor.lugar.distanciaCabaKm} km de CABA
          </span>
        </>
      );
    } else {
      const semana = idxSemana === null ? null : mejorDeLaNoche(noches, idxSemana, points);
      const freno = mejor.celda.freno;
      frase = (
        <>
          {cuando} no conviene salir{freno && `: ${FRENO_TEXTO[freno]}`}.{" "}
          <span className="text-fg-muted">
            {semana && idxSemana !== null ? (
              <>
                La mejor noche es el {diaLargo(noches.fechas[idxSemana])}, en{" "}
                {lugarBtn(semana.lugar)}.
              </>
            ) : (
              "Tampoco hay una noche buena en los próximos días."
            )}
          </span>
        </>
      );
    }
  }

  return (
    <section
      aria-label="Las próximas noches"
      className="flex flex-col gap-2.5 border-b border-white/5 bg-ink px-4 py-3 lg:flex-row lg:items-center lg:justify-between lg:gap-6"
    >
      <p aria-live="polite" className="text-sm leading-snug text-fg text-pretty">
        {frase}
      </p>

      <div className="-mx-4 flex shrink-0 gap-1 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
        {noches.fechas.map((fecha, i) => {
          const score = mejorDeLaNoche(noches, i, points)?.celda.score;
          const activo = noche === i;
          return (
            <button
              key={fecha}
              onClick={() => onNoche(i)}
              aria-pressed={activo}
              aria-label={`${i === 0 ? "Esta noche" : diaLargo(fecha)}: ${score === undefined ? "sin pronóstico" : `mejor puntaje ${score} de 100`}`}
              className={`flex min-w-14 shrink-0 flex-col items-center rounded-lg px-2.5 py-1.5 transition-colors duration-200 ${activo ? "bg-surface-2" : "hover:bg-white/5"}`}
            >
              <span className={`text-xs ${activo ? "text-fg" : "text-fg-muted"}`}>
                {i === 0 ? "Hoy" : diaCorto(fecha)}
              </span>
              <span
                className="tnum text-base font-semibold leading-tight"
                style={score === undefined ? undefined : { color: scoreColor(score) }}
              >
                {score ?? "—"}
              </span>
            </button>
          );
        })}
        <button
          onClick={() => onNoche(null)}
          aria-pressed={noche === null}
          className={`ml-1 shrink-0 rounded-lg px-3 py-1.5 text-xs transition-colors duration-200 ${noche === null ? "bg-surface-2 text-fg" : "text-fg-muted hover:bg-white/5 hover:text-fg"}`}
        >
          Solo oscuridad
        </button>
      </div>
    </section>
  );
}
