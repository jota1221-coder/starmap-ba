"use client";

import { motion, useScroll, useTransform } from "framer-motion";
import type { CSSProperties } from "react";
import { useViaje } from "@/components/Viaje";
import { solEnInicio } from "@/lib/viaje/guion";

// Dónde cae el Sol en cada una de las dos imágenes fijas, en alturas de pantalla.
const [HX, HY] = solEnInicio({ width: 1600, height: 1000 });
const [VX, VY] = solEnInicio({ width: 390, height: 844 });
const lvh = (x: number) => `${(x * 100).toFixed(2)}lvh`;
const SOL = {
  "--sol-x": lvh(HX),
  "--sol-y": lvh(HY),
  "--sol-vx": lvh(VX),
  "--sol-vy": lvh(VY),
} as CSSProperties;

/**
 * Fondo del inicio: la Vía Láctea vista desde afuera, con el Sol marcado.
 * Acá va una imagen fija (carga al toque y es lo que queda con movimiento
 * reducido). Encima, `Viaje` dibuja la misma vista en 3D, y desde ahí arranca
 * el viaje al mapa.
 */
export default function HeroBackdrop() {
  const { marca } = useViaje();
  const { scrollY } = useScroll();
  // Al bajar, el cielo se apaga para que se lea lo que pasa por encima.
  const apagado = useTransform(scrollY, [0, 560], [0, 0.88]);

  return (
    <>
      <picture className="viaje-lienzo -z-[12]">
        <source media="(max-aspect-ratio: 3/4)" srcSet="/viaje/portada-vertical-2.webp" />
        <img
          src="/viaje/portada.webp"
          alt=""
          fetchPriority="high"
          className="h-full w-full object-cover"
        />
      </picture>

      <div aria-hidden className="viaje-lienzo viaje-velo -z-[8]">
        {/* Sombra del lado del título: el resto de la galaxia queda sin tocar */}
        <div className="viaje-sombra absolute inset-0" />
        <div ref={marca} className="viaje-sol" style={SOL}>
          {/* Va derecho hacia arriba: el Sol da la vuelta entera y así el cartel
              entra en cualquier pantalla, esté donde esté. Con fondo y borde
              oscuros: pasa por lo más claro y por lo más negro de la galaxia. */}
          <svg
            width="18"
            height="38"
            viewBox="0 0 18 38"
            fill="none"
            className="absolute -left-[9px] -top-[29px]"
          >
            <g stroke="var(--color-ink)" strokeOpacity="0.6" strokeWidth="4.5">
              <circle cx="9" cy="29" r="5" />
              <path d="M9 24V0" />
            </g>
            <g stroke="var(--color-accent)" strokeWidth="1.5">
              <circle cx="9" cy="29" r="5" />
              <path d="M9 24V0" />
            </g>
          </svg>
          <span className="absolute bottom-[28px] left-0 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink/80 px-2 py-0.5 text-sm font-medium text-fg">
            Estás acá
          </span>
        </div>
        <motion.div style={{ opacity: apagado }} className="absolute inset-0 bg-ink" />
      </div>
    </>
  );
}
