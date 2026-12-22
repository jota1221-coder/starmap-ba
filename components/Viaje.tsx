"use client";

import { AnimatePresence, motion } from "framer-motion";
import { usePathname, useRouter } from "next/navigation";
import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { MAPA_LISTO, mosaicosIniciales } from "@/lib/mapa-inicial";
import type { Parada } from "@/lib/viaje/guion";
import type { Espera, Viaje } from "@/lib/viaje/viaje";

/**
 * El viaje del inicio al mapa: la galaxia de fondo del inicio y, al tocar
 * "Abrir el mapa", un solo acercamiento hasta Buenos Aires que atraviesa las
 * nubes y termina en /mapa. Vive en el layout porque tiene que seguir en
 * pantalla mientras se cambia de página por debajo.
 *
 * Es un agregado: con movimiento reducido, ahorro de datos o sin WebGL2, queda
 * la imagen fija y el botón navega como cualquier enlace.
 */

/** Se refleja en `<html data-viaje>` (estilos en globals.css). */
type Fase =
  | "sale" // el contenido del inicio se va; la galaxia sigue atrás
  | "encima" // el viaje tapa toda la pantalla
  | "abre" // las nubes se abren: el mapa ya se puede usar
  | "corta"; // no se pudo animar: se navega como siempre

const RUTA = "/mapa";
const MS_SALIDA = 400;
/** Cuánto se espera a que cargue la galaxia si tocan el botón enseguida. */
const MS_ESPERA = 2200;

const CARTELES: Record<Parada, readonly [lugar: string, dato: string]> = {
  galaxia: ["La Vía Láctea", "100.000 años luz de punta a punta"],
  sistema: ["El Sistema Solar", "Tamaños y distancias achicados para que entren"],
  tierra: ["La Tierra", "12.742 km de diámetro"],
};
const AVISOS: Record<Espera, string> = {
  viaje: "Cargando el resto del viaje…",
  mapa: "Abriendo el mapa…",
};

interface ViajeCtx {
  /** Arranca el viaje. False = que el enlace navegue como siempre. */
  iniciar: () => boolean;
  /** Adelanta la descarga del mapa. Conviene llamarla ante la primera intención. */
  preparar: () => void;
  /** La marca "Estás acá": el viaje la mueve junto con la cámara. */
  marca: RefObject<HTMLDivElement | null>;
}

const Contexto = createContext<ViajeCtx | null>(null);

export function useViaje(): ViajeCtx {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error("useViaje se usa dentro de <ViajeProvider>");
  return ctx;
}

const REDUCIDO = "(prefers-reduced-motion: reduce)";
function suscribir(avisar: () => void) {
  const m = matchMedia(REDUCIDO);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
}
function sePuede() {
  const red = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  const lenta = red?.saveData === true || /2g/.test(red?.effectiveType ?? "");
  return !matchMedia(REDUCIDO).matches && !lenta;
}

/** Lo que ocupa la marca "Estás acá" alrededor del Sol, en px y con algo de aire. */
const MARCA = { lado: 44, arriba: 58, abajo: 10 };

/** Si la marca quedaría encimada con el título, visto así como está la pantalla ahora. */
function pisaElTitulo(x: number, y: number): boolean {
  const titulo = document.querySelector("h1");
  if (!titulo) return false;
  const texto = document.createRange(); // renglón por renglón: la caja del título es más ancha
  texto.selectNodeContents(titulo);
  return [...texto.getClientRects()].some(
    (r) =>
      x + MARCA.lado > r.left &&
      x - MARCA.lado < r.right &&
      y + MARCA.abajo > r.top &&
      y - MARCA.arriba < r.bottom,
  );
}

/** Espera un hueco libre: primero que el inicio se vea y se pueda usar. */
const huecoLibre = () =>
  new Promise<void>((listo) => {
    if ("requestIdleCallback" in window) requestIdleCallback(() => listo(), { timeout: 1000 });
    else setTimeout(listo, 250);
  });

export default function ViajeProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const permitido = useSyncExternalStore(suscribir, sePuede, () => false);

  const caja = useRef<HTMLDivElement>(null);
  const marca = useRef<HTMLDivElement>(null);
  const viaje = useRef<Viaje | null>(null);
  const cargando = useRef<Promise<Viaje | null> | null>(null);
  const preparado = useRef(false);
  /** Tocaron el botón y todavía se está esperando a la galaxia. */
  const pendiente = useRef(false);

  const [fase, setFase] = useState<Fase | null>(null);
  const [parada, setParada] = useState<Parada | null>(null);
  const [espera, setEspera] = useState<Espera | null>(null);

  // Navegación común (sin animación) terminada: el contenido vuelve a verse.
  const [ruta, setRuta] = useState(pathname);
  if (ruta !== pathname) {
    setRuta(pathname);
    if (fase === "corta") setFase(null);
  }

  const enViaje = fase !== null && fase !== "corta";
  const activo = permitido && (pathname === "/" || enViaje);

  const preparar = useCallback(() => {
    if (preparado.current || !permitido) return;
    preparado.current = true;
    router.prefetch(RUTA, { kind: "full" });
    void import("@/components/LeafletMap");
    // Los mosaicos hacen falta recién al final: que no le saquen conexión al viaje.
    void Promise.resolve(cargando.current)
      .then((v) => v?.cargado)
      .then(() => {
        for (const url of mosaicosIniciales(window.innerWidth, window.innerHeight)) {
          new Image().src = url; // quedan en la caché del navegador
        }
      });
  }, [permitido, router]);

  const partir = useCallback(
    (v: Viaje | null) => {
      if (!pendiente.current) return;
      pendiente.current = false;
      if (v?.partir()) return;
      setFase("corta");
      router.push(RUTA);
    },
    [router],
  );
  const iniciar = useCallback(() => {
    if (!cargando.current) return false;
    preparar();
    setFase("sale");
    pendiente.current = true;
    if (viaje.current) partir(viaje.current);
    else {
      const limite = new Promise<null>((listo) => setTimeout(listo, MS_ESPERA, null));
      void Promise.race([cargando.current, limite]).then(partir);
    }
    return true;
  }, [preparar, partir]);
  function saltar() {
    if (pendiente.current) partir(null);
    else viaje.current?.saltar();
  }

  const navegar = useEffectEvent(() => router.push(RUTA));
  const alSaltar = useEffectEvent(saltar);

  // Crea la escena al entrar al inicio y la desarma cuando ya no hace falta.
  useEffect(() => {
    const donde = caja.current;
    if (!activo || !donde) return;
    const corte = new AbortController();
    let vueltas = 0;
    cargando.current = huecoLibre()
      .then(() => import("@/lib/viaje/viaje"))
      .then(({ crearViaje }) =>
        crearViaje(
          donde,
          {
            sol: (x, y) => {
              const m = marca.current;
              if (!m) return;
              // Se mueve despacio: alcanza con mirar el título unas cuatro veces por segundo.
              if (vueltas++ % 8 === 0) m.style.opacity = pisaElTitulo(x, y) ? "0" : "";
              m.style.transform = `translate3d(${x}px, ${y}px, 0)`;
            },
            parada: setParada,
            espera: setEspera,
            navegar: () => navegar(),
            abrir: () => setFase("abre"),
            fin: () => setFase(null),
          },
          corte.signal,
        ),
      )
      .then((listo) => {
        if (corte.signal.aborted) {
          listo.destruir();
          return null;
        }
        viaje.current = listo;
        // El código del mapa, cuando no molesta: en un celular tarda en arrancar y,
        // si se deja para el viaje, lo traba.
        void listo.cargado.then(huecoLibre).then(() => import("@/components/LeafletMap"));
        return listo;
      })
      .catch((e) => {
        if (!corte.signal.aborted) console.warn("El inicio queda con la imagen fija:", e);
        return null;
      });
    return () => {
      corte.abort();
      viaje.current?.destruir();
      viaje.current = null;
      cargando.current = null;
    };
  }, [activo]);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("diagnostico")) return;
    void import("@/lib/viaje/diagnostico").then((m) => m.mostrarDiagnostico());
  }, []);

  useEffect(() => {
    if (!fase) return;
    document.documentElement.dataset.viaje = fase;
    const id =
      fase === "sale"
        ? setTimeout(() => setFase((f) => (f === "sale" ? "encima" : f)), MS_SALIDA)
        : undefined;
    return () => {
      clearTimeout(id);
      delete document.documentElement.dataset.viaje;
    };
  }, [fase]);

  useEffect(() => {
    if (!enViaje) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") alSaltar();
    };
    // "Atrás" en pleno viaje: se corta y vuelve a quedar el inicio.
    const alVolver = () => {
      pendiente.current = false;
      viaje.current?.volver();
      setFase(null);
    };
    const alLlegar = () => viaje.current?.mapaListo();
    window.addEventListener("keydown", alTeclear);
    window.addEventListener("popstate", alVolver);
    window.addEventListener(MAPA_LISTO, alLlegar);
    return () => {
      window.removeEventListener("keydown", alTeclear);
      window.removeEventListener("popstate", alVolver);
      window.removeEventListener(MAPA_LISTO, alLlegar);
    };
  }, [enViaje]);

  const valor = useMemo(() => ({ iniciar, preparar, marca }), [iniciar, preparar]);
  const lugar = parada && CARTELES[parada];
  const dato = espera ? AVISOS[espera] : lugar?.[1];

  return (
    <Contexto value={valor}>
      <div className="contents" inert={enViaje && fase !== "abre"}>
        {children}
      </div>
      <div ref={caja} aria-hidden className="viaje-lienzo viaje-caja" />
      <AnimatePresence>
        {enViaje && fase !== "abre" && (
          <motion.div
            key="controles"
            className="fixed inset-x-0 bottom-0 z-[2001] flex items-end justify-between gap-6 px-5 pb-8 sm:px-8 sm:pb-10"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: 0.35, duration: 0.4 } }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
          >
            <div role="status" className="viaje-cartel min-h-12">
              <AnimatePresence mode="wait">
                {dato && (
                  <motion.p
                    key={parada ?? "espera"}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0, transition: { duration: 0.35 } }}
                    exit={{ opacity: 0, transition: { duration: 0.2 } }}
                  >
                    {lugar && (
                      <span
                        className="mb-1 block text-xl font-semibold tracking-tight sm:text-2xl"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        {lugar[0]}
                      </span>
                    )}
                    <span className="block text-sm text-fg/80">{dato}</span>
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
            <button
              type="button"
              autoFocus
              onClick={saltar}
              className="shrink-0 rounded-xl border border-white/25 bg-ink/50 px-5 py-3 text-sm font-medium text-fg transition-colors duration-200 hover:border-accent hover:text-accent"
            >
              Saltar
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </Contexto>
  );
}
