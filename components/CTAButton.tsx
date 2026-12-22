"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { useViaje } from "@/components/Viaje";

const MotionLink = motion.create(Link);

export default function CTAButton() {
  const { iniciar, preparar } = useViaje();
  return (
    /* La entrada va por CSS y en un contenedor aparte: el botón se ve aunque la
       página todavía no haya terminado de cargar, y no pisa la escala al tocarlo. */
    <div className="animate-rise mt-9 flex [animation-delay:400ms]">
      <MotionLink
        href="/mapa"
        /* Solo corre en la navegación dentro del sitio: con Ctrl+clic o "abrir en
           otra pestaña" sigue siendo un enlace común. */
        onNavigate={(e) => {
          if (iniciar()) e.preventDefault();
        }}
        onPointerEnter={preparar}
        onFocus={preparar}
        className="inline-flex items-center gap-3 border border-white/70 bg-ink/20 px-9 py-4 text-base font-medium tracking-tight text-fg hover:border-accent hover:bg-accent hover:text-ink"
        /* Hover + press con spring */
        whileHover="hover"
        whileTap={{ scale: 0.96 }}
        style={{ WebkitTapHighlightColor: "transparent" }}
      >
        Abrir el mapa
        <motion.span
          variants={{ hover: { x: 5 } }}
          transition={{ type: "spring", stiffness: 500, damping: 22 }}
        >
          →
        </motion.span>
      </MotionLink>
    </div>
  );
}
