/**
 * El viaje puesto en la página: crea el canvas, mantiene viva la galaxia del
 * inicio y, al tocar "Abrir el mapa", corre el recorrido hasta que las nubes se
 * abren sobre el mapa real. No sabe de React ni de rutas: avisa qué va pasando
 * y `components/Viaje.tsx` decide.
 */
import { crearEscena } from "./escena";
import {
  type Drift,
  type Parada,
  T_APERTURA,
  T_CUBIERTO,
  T_NAVEGAR,
  T_SOLO_GALAXIA,
  paradaEn,
  solEnInicio,
} from "./guion";
import { clamp } from "./math";

export interface Avisos {
  /** Dónde se ve el Sol en el inicio, en px desde la esquina de la caja. */
  sol: (x: number, y: number) => void;
  /** Cambió el lugar que se está mirando. */
  parada: (p: Parada | null) => void;
  /** Hay que pasar a la página del mapa: el viaje la tapa mientras carga. */
  navegar: () => void;
  /** Empieza a verse el mapa: ya se puede usar. */
  abrir: () => void;
  fin: () => void;
}

export interface Viaje {
  /** Arranca. Devuelve false si no puede (por ejemplo, se perdió la placa). */
  partir: () => boolean;
  /** La niebla se cierra ya mismo y se abre sobre el mapa. */
  saltar: () => void;
  mapaListo: () => void;
  /** Vuelve a la galaxia quieta del inicio. */
  volver: () => void;
  destruir: () => void;
}

type Estado = "inicio" | "viaje" | "cierre" | "niebla" | "apertura" | "simple" | "fin";

const MS_INICIO = 1000 / 30; // el inicio se mueve despacio: con 30 cuadros sobra
const MS_REPOSO = 60_000; // sin nadie tocando nada, la galaxia se detiene
const PIXELES_INICIO = 2_300_000;
const PIXELES_VIAJE = 1_250_000;
/** Segundos que se está dispuesto a esperar por las imágenes y por el mapa. */
const ESPERA_IMAGENES = 2.5;
const ESPERA_MAPA = 4;
const S_CIERRE = 0.35;
const MS_FUNDIDO = 400;
/**
 * El viaje nunca retiene a nadie: si la placa no da (se atrasó más de esto) o se
 * pasa del tiempo máximo, se va al mapa con un fundido común.
 */
const MS_ATRASO = 1500;
const MS_MAXIMO = 14_000;
const MS_MAXIMO_SALTO = 3_500;
/** Un instante de cada etapa: Sistema Solar, Tierra y nubes. */
const ENSAYO = [2.4, 4.6, 5.9] as const;
/** La primera vez se ve entero; las siguientes, apurado. */
const VELOCIDAD_REPETIDO = 1.7;
const CLAVE = "starmap:viaje";

const yaViajo = () => {
  try {
    return localStorage.getItem(CLAVE) !== null;
  } catch {
    return false; // almacenamiento bloqueado: se muestra entero y listo
  }
};
const recordarViaje = () => {
  try {
    localStorage.setItem(CLAVE, "1");
  } catch {}
};

export async function crearViaje(
  caja: HTMLElement,
  avisos: Avisos,
  signal: AbortSignal,
): Promise<Viaje> {
  const canvas = document.createElement("canvas");
  caja.append(canvas);
  const liviana = matchMedia("(pointer: coarse)").matches;
  const escena = await crearEscena(canvas, "/viaje/", { liviana, signal }).catch((e) => {
    canvas.remove();
    throw e;
  });

  let estado: Estado = "inicio";
  let t = 0;
  let apertura: number | null = null;
  let cierre: { op: number; t: number } | null = null;
  let velocidad = 1;
  let marcha = 1; // baja suave a 0 si hay que esperar a las imágenes
  let espera = 0;
  let atraso = 0; // ms perdidos en cuadros demasiado largos
  let idLimite: ReturnType<typeof setTimeout> | undefined;
  let idSimple: ReturnType<typeof setTimeout> | undefined;
  let navego = false;
  let hayMapa = false;
  let roto = false;
  let parada: Parada | null = null;

  // Deriva del inicio
  let drift: Drift = { az: 0, el: 0 };
  let fase = 0;
  let ritmo = 0;
  let ultimaSenal = performance.now();
  const puntero = { x: 0, y: 0 };
  const mira = { x: 0, y: 0 };

  // ── Tamaño y calidad ──────────────────────────────────────────────────
  let vista = { width: 1, height: 1 };
  let calidad = 1; // se achica sola si la placa no da
  let msCuadro = 0;
  let cuadrosMedidos = 0;

  function medir() {
    vista = { width: caja.clientWidth || 1, height: caja.clientHeight || 1 };
    const tope = estado === "inicio" ? PIXELES_INICIO : PIXELES_VIAJE;
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      liviana ? 1.5 : 2,
      Math.sqrt(tope / (vista.width * vista.height)),
    );
    escena.ajustar(vista.width, vista.height, dpr * calidad);
  }

  /** Si los cuadros tardan, dibuja con menos píxeles: mejor fluido que nítido. */
  function cuidarRitmo(ms: number) {
    // Cargar el mapa traba un poco la página: eso no es culpa de la placa.
    if (navego || ms > 250) return;
    msCuadro += (ms - msCuadro) * 0.2;
    if (++cuadrosMedidos < 10) return;
    if (msCuadro > (estado === "inicio" ? MS_INICIO + 16 : 25) && calidad > 0.55) {
      calidad *= 0.8;
      cuadrosMedidos = 0;
      msCuadro = 0;
      medir();
    }
  }

  // ── Reloj ─────────────────────────────────────────────────────────────
  let idCuadro = 0;
  let ultimo = 0;
  const pintar = () => escena.dibujar(t, { drift, apertura, cierre });

  function dormir() {
    cancelAnimationFrame(idCuadro);
    idCuadro = 0;
  }
  function despertar() {
    if (idCuadro || roto || estado === "fin") return;
    ultimo = performance.now();
    idCuadro = requestAnimationFrame(paso);
  }
  function paso(ahora: number) {
    idCuadro = requestAnimationFrame(paso);
    const ms = ahora - ultimo;
    if (estado === "inicio" && ms < MS_INICIO - 4) return;
    ultimo = ahora;
    const dt = clamp(ms, 0, 100) / 1000;
    if (estado === "inicio") animarInicio(dt, ahora);
    else {
      avanzar(dt);
      // Entre que se cambia de página y se abren las nubes, lo que traba es armar
      // el mapa. Está todo tapado: no se nota, y no es culpa de la placa.
      if (!navego || estado === "apertura") atraso += Math.max(0, ms - 100);
      if (atraso > MS_ATRASO) cortar();
    }
    if (!idCuadro) return; // se durmió o terminó en este mismo paso
    cuidarRitmo(ms);
    pintar();
  }

  function animarInicio(dt: number, ahora: number) {
    if (window.scrollY > vista.height * 0.95) return dormir(); // ya no se ve
    const quieto = ahora - ultimaSenal > MS_REPOSO;
    ritmo += ((quieto ? 0 : 1) - ritmo) * (1 - Math.exp(-dt * 0.9));
    fase += dt * ritmo * 0.14;
    const k = 1 - Math.exp(-dt * 2.2);
    mira.x += (puntero.x - mira.x) * k;
    mira.y += (puntero.y - mira.y) * k;
    drift = {
      az: 0.15 * Math.sin(fase) + 0.06 * mira.x,
      el: 0.04 * Math.sin(fase * 1.6) - 0.04 * mira.y,
    };
    const [x, y] = solEnInicio(vista, drift);
    avisos.sol(vista.width / 2 + x * vista.height, vista.height * (0.5 + y));
    if (quieto && ritmo < 0.004) dormir();
  }

  // ── Recorrido ─────────────────────────────────────────────────────────
  function navegar() {
    if (navego) return;
    navego = true;
    avisos.navegar();
  }
  function rotular(p: Parada | null) {
    if (p === parada) return;
    parada = p;
    avisos.parada(p);
  }
  function terminar() {
    dormir();
    clearTimeout(idLimite);
    clearTimeout(idSimple);
    estado = "fin";
    recordarViaje();
    avisos.fin();
  }
  /**
   * Sin nubes (no llegaron las imágenes, se perdió la placa o no da abasto): el
   * último cuadro queda quieto y se funde con el mapa. Va por reloj y no por
   * cuadros, porque puede ser justamente que no haya cuadros.
   */
  function salirSimple() {
    rotular(null);
    navegar();
    estado = "simple";
    dormir();
    clearTimeout(idLimite);
    idSimple = setTimeout(fundir, hayMapa ? 60 : ESPERA_MAPA * 1000);
  }
  function fundir() {
    clearTimeout(idSimple);
    avisos.abrir();
    canvas.style.transitionDuration = `${MS_FUNDIDO}ms`;
    canvas.style.opacity = "0";
    idSimple = setTimeout(terminar, MS_FUNDIDO + 20);
  }
  /** Se acabó el tiempo: a mostrar el mapa como sea. */
  function cortar() {
    if (estado === "inicio" || estado === "simple" || estado === "fin") return;
    if (estado !== "apertura") return salirSimple();
    estado = "simple"; // el mapa ya se está viendo: se funde lo que queda de nube
    dormir();
    clearTimeout(idLimite);
    fundir();
  }

  function avanzar(dt: number) {
    const avance = dt * velocidad;
    espera += dt;
    if (estado === "viaje") {
      const completa = escena.completa();
      const meta = completa ? 1 : clamp((T_SOLO_GALAXIA - t) / 0.5, 0, 1);
      marcha += (meta - marcha) * (1 - Math.exp(-dt * 8));
      if (completa || t < T_SOLO_GALAXIA - 0.6) espera = 0;
      else if (espera > ESPERA_IMAGENES) return salirSimple();
      t += avance * marcha;
      if (velocidad === 1) rotular(paradaEn(t));
      if (t >= T_NAVEGAR) navegar();
      if (t >= T_CUBIERTO) {
        estado = "niebla";
        espera = 0;
      }
    } else if (estado === "cierre" && cierre) {
      cierre = { op: Math.min(1, cierre.op + dt / S_CIERRE), t: cierre.t + dt };
      if (cierre.op === 1) {
        t = T_CUBIERTO + cierre.t;
        cierre = null;
        estado = "niebla";
        espera = 0;
      }
    } else if (estado === "niebla") {
      t += avance;
      if ((hayMapa && espera > 0.25) || espera > ESPERA_MAPA) {
        estado = "apertura";
        apertura = 0;
        avisos.abrir();
      }
    } else if (estado === "apertura" && apertura !== null) {
      t += avance;
      apertura += avance;
      if (apertura >= T_APERTURA) terminar();
    }
  }

  // ── Eventos ───────────────────────────────────────────────────────────
  const oir = new AbortController();
  const pasivo = { passive: true, signal: oir.signal } as const;
  const senal = () => {
    ultimaSenal = performance.now();
    if (estado === "inicio") despertar();
  };
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "mouse") {
        puntero.x = (e.clientX / window.innerWidth) * 2 - 1;
        puntero.y = (e.clientY / window.innerHeight) * 2 - 1;
      }
      senal();
    },
    pasivo,
  );
  window.addEventListener("scroll", senal, pasivo);
  window.addEventListener("keydown", senal, pasivo);
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      roto = true;
      canvas.style.opacity = "0"; // abajo está la imagen fija
      if (estado === "inicio") dormir();
      else cortar();
    },
    { signal: oir.signal },
  );
  const tamano = new ResizeObserver(() => {
    medir();
    pintar(); // cambiar el tamaño borra el canvas: se repinta en el momento
  });

  medir();
  pintar();
  tamano.observe(caja);
  canvas.style.opacity = "1";
  despertar();
  // Con la galaxia ya en pantalla, se baja lo que hace falta para el viaje.
  const idPreparar = setTimeout(() => {
    escena
      .preparar()
      .then(calentar)
      .catch((e) => {
        if (!signal.aborted) console.warn("El viaje al mapa va sin nubes:", e);
      });
  }, 700);

  /**
   * La placa termina de compilar cada efecto la primera vez que lo dibuja, y eso
   * traba. Se dibuja una vez cada etapa ahora, tapada en el mismo cuadro por la
   * galaxia, para que no pase en pleno viaje.
   */
  async function calentar() {
    for (const s of ENSAYO) {
      await new Promise((listo) => setTimeout(listo, 250));
      if (estado !== "inicio" || roto) return;
      escena.dibujar(s);
      pintar();
    }
  }

  return {
    partir() {
      if (estado !== "inicio" || roto) return false;
      clearTimeout(idPreparar);
      escena.preparar().catch(() => {}); // si falla, `completa()` queda en false
      estado = "viaje";
      t = 0;
      espera = 0;
      atraso = 0;
      marcha = 1;
      velocidad = yaViajo() ? VELOCIDAD_REPETIDO : 1;
      idLimite = setTimeout(cortar, MS_MAXIMO);
      msCuadro = 0;
      cuadrosMedidos = 0;
      medir();
      pintar();
      despertar();
      return true;
    },
    saltar() {
      if (estado === "inicio" || estado === "simple" || estado === "fin") return;
      clearTimeout(idLimite);
      idLimite = setTimeout(cortar, MS_MAXIMO_SALTO);
      if (estado === "viaje") {
        rotular(null);
        velocidad = 2;
        if (!escena.completa()) return salirSimple();
        navegar();
        estado = "cierre";
        cierre = { op: 0, t: 0 };
      } else {
        velocidad = 2.5;
      }
    },
    mapaListo() {
      if (hayMapa) return;
      hayMapa = true;
      if (estado === "simple") fundir();
    },
    volver() {
      if (estado === "inicio" || roto) return;
      clearTimeout(idLimite);
      clearTimeout(idSimple);
      rotular(null);
      estado = "inicio";
      t = 0;
      apertura = null;
      cierre = null;
      navego = false;
      hayMapa = false;
      canvas.style.transitionDuration = "";
      canvas.style.opacity = "1";
      medir();
      pintar();
      despertar();
    },
    destruir() {
      clearTimeout(idPreparar);
      clearTimeout(idLimite);
      clearTimeout(idSimple);
      dormir();
      estado = "fin";
      oir.abort();
      tamano.disconnect();
      escena.destruir();
      canvas.remove();
    },
  };
}
