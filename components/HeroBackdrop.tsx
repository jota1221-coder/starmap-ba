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
        <source media="(max-aspect-ratio: 3/4)" srcSet="/viaje/portada-vertical.webp" />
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
          <svg width="132" height="44" viewBox="0 0 132 44" className="absolute -left-2 -top-9">
            <circle cx="8" cy="36" r="5" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" />
            <path d="M12 32.5 28 16h8" fill="none" stroke="var(--color-accent)" strokeWidth="1.25" />
          </svg>
          <span className="absolute -top-8 left-8 whitespace-nowrap text-sm font-medium text-fg">
            Estás acá
          </span>
        </div>
        <motion.div style={{ opacity: apagado }} className="absolute inset-0 bg-ink" />
      </div>
    </>
  );
}
