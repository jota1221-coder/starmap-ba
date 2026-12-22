"use client";

import { useEffect, useId, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { MapaBuscador } from "@/lib/buscador";

const PASO_MS = 2800;
const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Nombre de un punto, centrado arriba o abajo: del lado contrario a `vecino`,
 * que es por donde pasa la línea del camino.
 */
function Etiqueta({ x, y, vecino, children, fuerte }: { x: number; y: number; vecino: { y: number }; children: string; fuerte?: boolean }) {
  const mitad = children.length * 2.1 + 3; // ancho aproximado del texto
  const abajo = vecino.y < y ? y < 85 : y < -85;
  return (
    <text
      x={Math.max(-98 + mitad, Math.min(98 - mitad, x))}
      y={abajo ? y + 13 : y - 7.5}
      textAnchor="middle"
      className={fuerte ? "fill-accent font-semibold" : "fill-fg"}
      stroke="var(--color-ink)"
      strokeWidth={2.5}
      paintOrder="stroke"
      fontSize={7.5}
    >
      {children}
    </text>
  );
}

/**
 * "Cómo encontrarlo": mapa del cielo que dibuja, paso a paso, el camino desde
 * una estrella fácil hasta el objeto. Se reproduce solo al abrirlo; tocar un
 * paso lo muestra y frena la reproducción.
 */
export default function Buscador({ nombre, mapa }: { nombre: string; mapa: MapaBuscador }) {
  const [abierto, setAbierto] = useState(false);
  const panelId = useId();

  return (
    <div className="mt-3">
      <button
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        aria-controls={panelId}
        className="rounded-xl border border-white/10 px-3 py-2 text-sm font-medium text-fg transition-colors duration-200 hover:border-accent hover:text-accent"
      >
        {abierto ? "Cerrar el mapa" : "Cómo encontrarlo"}
        <span className="sr-only">: {nombre}</span>
      </button>
      <div id={panelId}>{abierto && <Recorrido nombre={nombre} mapa={mapa} />}</div>
    </div>
  );
}

function Recorrido({ nombre, mapa }: { nombre: string; mapa: MapaBuscador }) {
  const quieto = useReducedMotion();
  const ultimo = mapa.pasos.length - 1;
  const [paso, setPaso] = useState(quieto ? ultimo : 0);
  const [solo, setSolo] = useState(!quieto); // se reproduce solo
  const clipId = useId();

  useEffect(() => {
    if (!solo || paso >= ultimo) return;
    const t = setTimeout(() => setPaso((p) => p + 1), PASO_MS);
    return () => clearTimeout(t);
  }, [solo, paso, ultimo]);

  const camino = [...mapa.guias, mapa.objetivo];
  const llegó = paso === ultimo;

  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,20rem)_1fr] sm:gap-6">
      <figure>
        <svg
          viewBox="-100 -100 200 200"
          role="img"
          aria-label={`Mapa del cielo para encontrar ${nombre}, mirando al ${mapa.mirando}. ${mapa.pasos.join(" ")}`}
          className="block w-full rounded-xl border border-white/10 bg-ink"
        >
          <clipPath id={clipId}>
            <rect x={-100} y={-100} width={200} height={200} />
          </clipPath>
          <g clipPath={`url(#${clipId})`}>
            {mapa.lineas.map((points) => (
              <polyline key={points} points={points} fill="none" stroke="var(--color-fg-faint)" strokeOpacity={0.45} strokeWidth={0.5} />
            ))}
            {mapa.estrellas.map((e) => (
              <circle key={`${e.x},${e.y}`} cx={e.x} cy={e.y} r={e.r} className="fill-fg" />
            ))}
            {mapa.horizonte && (
              <polygon points={mapa.horizonte} className="fill-surface-2" stroke="var(--color-fg-faint)" strokeWidth={0.5} />
            )}

            {/* Tramos ya recorridos; el último, punteado hasta el objeto */}
            {camino.slice(1, paso + 1).map((hasta, i) => {
              const desde = camino[i];
              return (
                <motion.line
                  key={i}
                  x1={desde.x}
                  y1={desde.y}
                  initial={quieto ? false : { x2: desde.x, y2: desde.y }}
                  animate={{ x2: hasta.x, y2: hasta.y }}
                  transition={{ duration: 1.1, ease: EASE }}
                  stroke="var(--color-accent)"
                  strokeWidth={1.2}
                  strokeLinecap="round"
                  strokeDasharray={i === ultimo - 1 ? "0.5 3" : undefined}
                />
              );
            })}

            {mapa.guias.slice(0, paso + 1).map((g, i) => (
              <g key={g.nombre}>
                <circle cx={g.x} cy={g.y} r={4.5} fill="none" stroke="var(--color-accent)" strokeWidth={0.8} />
                <Etiqueta x={g.x} y={g.y} vecino={camino[i + 1]}>{g.nombre}</Etiqueta>
              </g>
            ))}

            {llegó && (
              <motion.g
                initial={quieto ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: quieto ? 0 : 0.9, duration: 0.4 }}
              >
                {!quieto && (
                  <motion.circle
                    cx={mapa.objetivo.x}
                    cy={mapa.objetivo.y}
                    fill="none"
                    stroke="var(--color-accent)"
                    strokeWidth={0.8}
                    initial={{ r: 4, opacity: 0.9 }}
                    animate={{ r: 13, opacity: 0 }}
                    transition={{ duration: 1.8, repeat: 3, delay: 0.9, ease: "easeOut" }}
                  />
                )}
                <circle cx={mapa.objetivo.x} cy={mapa.objetivo.y} r={3.6} className="fill-accent" fillOpacity={0.85} />
                <Etiqueta x={mapa.objetivo.x} y={mapa.objetivo.y} vecino={camino[ultimo - 1]} fuerte>{nombre}</Etiqueta>
              </motion.g>
            )}
          </g>
        </svg>
        <figcaption className="mt-2 text-xs leading-relaxed text-fg-faint">
          El cielo a las <span className="tnum">{mapa.timeLabel}</span>, mirando al {mapa.mirando}.
          {mapa.casiCenit && " Está casi arriba tuyo: mejor acostado."}
        </figcaption>
      </figure>

      <div>
        <ol className="space-y-1">
          {mapa.pasos.map((texto, i) => (
            <li key={texto}>
              <button
                onClick={() => {
                  setSolo(false);
                  setPaso(i);
                }}
                aria-current={i === paso ? "step" : undefined}
                className={`flex w-full gap-3 rounded-lg px-2.5 py-2 text-left text-sm leading-relaxed transition-colors duration-200 ${i === paso ? "bg-surface-2 text-fg" : "text-fg-muted hover:text-fg"}`}
              >
                <span className="tnum font-semibold text-accent">{i + 1}</span>
                {texto}
              </button>
            </li>
          ))}
        </ol>
        {llegó && !quieto && (
          <button
            onClick={() => {
              setPaso(0);
              setSolo(true);
            }}
            className="mt-2 px-2.5 py-1.5 text-sm font-medium text-accent transition-colors duration-200 hover:text-accent-soft"
          >
            Ver de nuevo
          </button>
        )}
        <p className="mt-3 px-2.5 text-xs leading-relaxed text-fg-faint">
          Para medir, estirá el brazo: el meñique tapa 1°, tres dedos juntos 5° y el puño 10°.
        </p>
      </div>
    </div>
  );
}
