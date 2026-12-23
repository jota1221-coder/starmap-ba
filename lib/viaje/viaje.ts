/**
 * El viaje puesto en la página: crea el canvas, mantiene viva la galaxia del
 * inicio y, al tocar "Abrir el mapa", corre el recorrido hasta que las nubes se
 * abren sobre el mapa real. No sabe de React ni de rutas: avisa qué va pasando
 * y `components/Viaje.tsx` decide.
 *
 * Regla de oro: nunca una imagen congelada. Si falta cargar algo, la galaxia
 * sigue girando; si no se puede seguir, la imagen se acerca y se apaga por CSS.
 */
import { anotar, crearEscena } from "./escena";
import {
  type Drift,
  type Parada,
  QUIETA,
  T_APERTURA,
  T_CUBIERTO,
  T_ESPERA,
  T_NAVEGAR,
  acortarGiro,
  paradaEn,
  solEnInicio,
} from "./guion";
import { clamp } from "./math";

export interface Avisos {
  /** Dónde se ve el Sol en el inicio, en px desde la esquina de la caja. */
  sol: (x: number, y: number) => void;
  /** Cambió el lugar que se está mirando. */
  parada: (p: Parada | null) => void;
  /** Se está esperando algo: lo que falta del viaje, o el mapa. */
  espera: (que: Espera | null) => void;
  /** Hay que pasar a la página del mapa: el viaje la tapa mientras carga. */
  navegar: () => void;
  /** Empieza a verse el mapa: ya se puede usar. */
  abrir: () => void;
  fin: () => void;
}
export type Espera = "viaje" | "mapa";

export interface Viaje {
  /** Se cumple cuando terminó de cargar todo (o cuando ya no hay nada que esperar). */
  cargado: Promise<void>;
  /** Arranca. Devuelve false si no puede (por ejemplo, se perdió la placa). */
  partir: () => boolean;
  /** La niebla se cierra ya mismo y se abre sobre el mapa. */
  saltar: () => void;
  mapaListo: () => void;
  /** Vuelve a la galaxia del inicio. */
  volver: () => void;
  destruir: () => void;
}

type Estado = "inicio" | "viaje" | "cierre" | "niebla" | "apertura" | "simple" | "fin";

const MS_INICIO = 1000 / 30; // el inicio se mueve despacio: con 30 cuadros sobra
/** La galaxia da una vuelta en un minuto y medio: se ve que gira, sin apuro. */
const GIRO = (2 * Math.PI) / 90;

const PIXELES_INICIO = 2_300_000;
const PIXELES_VIAJE = 1_250_000;
/** Lo mínimo a lo que se achica el dibujo cuando la placa no da. */
const CALIDAD_MINIMA = 0.5;
/** Por encima de esto (en ms por cuadro) el viaje ya no se ve fluido. */
const MS_FLUIDO = 22;
/** Y por encima de esto no hay viaje que valga: se va al mapa por el camino simple. */
const MS_IMPOSIBLE = 160;
/** Lo que se tolera perder en tirones mientras se abren las nubes: después, se funden. */
const MS_TIRONES = 700;

/** Segundos que se está dispuesto a esperar por el resto del viaje y por el mapa. */
const ESPERA_RESTO = 6;
const ESPERA_MAPA = 4;
/** Recién después de este rato se explica la espera: antes, el texto solo molesta. */
const ESPERA_CALLADA = 0.9;
const S_CIERRE = 0.35;
/** Lo que duran las transiciones de `.viaje-caja` en globals.css. */
const MS_ACERCAR = 900;
const MS_FUNDIDO = 400;
/** El viaje nunca retiene a nadie: pasado este tiempo, se va al mapa como sea. */
const MS_MAXIMO = 20_000;
const MS_MAXIMO_SALTO = 3_500;
/** La primera vez se ve entero; las siguientes, apurado. */
const VELOCIDAD_REPETIDO = 1.7;
/** Se anota recién cuando se abren las nubes: un viaje cortado no cuenta como visto. */
const CLAVE = "starmap:viaje-visto";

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

  /** La pantalla, y con cuántos píxeles por px CSS conviene dibujar en ella. */
  function medidas() {
    const width = caja.clientWidth || 1;
    const height = caja.clientHeight || 1;
    const tope = (pixeles: number) => Math.sqrt(pixeles / (width * height));
    const dpr = Math.min(window.devicePixelRatio || 1, liviana ? 1.5 : 2, tope(PIXELES_INICIO));
    const dprViaje = Math.min(dpr, liviana ? 1.25 : 2, tope(PIXELES_VIAJE));
    return { width, height, dpr, dprViaje };
  }
  let vista = medidas();
  // Ya con su tamaño: cambiarlo después de crear la escena cuesta caro en un celular.
  canvas.width = Math.round(vista.width * vista.dpr);
  canvas.height = Math.round(vista.height * vista.dpr);

  const escena = await crearEscena(canvas, "/viaje/", { liviana, signal }).catch((e) => {
    canvas.remove();
    throw e;
  });

  let estado: Estado = "inicio";
  let t = 0;
  let apertura: number | null = null;
  let cierre: { op: number; t: number } | null = null;
  let velocidad = 1;
  let marcha = 1; // baja suave a 0 si hay que esperar al resto del viaje
  let espera = 0;
  let fallo = false; // el resto del viaje no se pudo cargar
  let idLimite: ReturnType<typeof setTimeout> | undefined;
  let idSimple: ReturnType<typeof setTimeout> | undefined;
  let inicioSimple = 0;
  let navego = false;
  let hayMapa = false;
  let roto = false;
  let parada: Parada | null = null;
  let esperando: Espera | null = null;

  // Movimiento del inicio
  let drift: Drift = QUIETA;
  let giro = 0;
  let impulso = 0; // arranca de a poco: la imagen fija está quieta
  let vaiven = 0;
  const puntero = { x: 0, y: 0 };
  const mira = { x: 0, y: 0 };

  // ── Tamaño y calidad ──────────────────────────────────────────────────
  let calidad = 1; // se achica sola si la placa no da
  let medidos: { ms: number; tarde: boolean }[] = [];
  let imposibles = 0;
  let tirones = 0; // ms perdidos en la apertura, en cuadros demasiado largos
  /** Lo que tarda la pantalla entre cuadros: 8 a 17 ms, o 33 si ahorra batería. */
  let pantalla = 34;
  let msPrevio = 34;

  function medir() {
    vista = medidas();
    escena.ajustar(vista.width, vista.height, vista.dpr, vista.dprViaje);
  }

  /**
   * Mejor fluido que nítido: si los cuadros tardan por culpa de la placa, dibuja con
   * menos píxeles. `tarde`: al llegar este cuadro, la placa seguía con el anterior.
   * Si no, lo que traba es otra cosa y achicar la imagen no arregla nada.
   */
  function cuidarRitmo(ms: number, tarde: boolean) {
    if (estado === "apertura") {
      tirones += Math.max(0, ms - 100);
      if (tirones > MS_TIRONES) cortar("las nubes se abren a los tirones");
      return;
    }
    // Mientras se carga algo (el viaje o el mapa), los tiempos no dicen nada.
    if (navego || !escena.completa()) return;
    medidos.push({ ms, tarde });
    if (medidos.length < 7) return;
    const cinco = medidos.slice(2); // los primeros todavía venían con la calidad anterior
    medidos = [];
    const medio = cinco.map((x) => x.ms).sort((a, b) => a - b)[2];
    const meta = estado === "inicio" ? MS_INICIO + 12 : Math.max(MS_FLUIDO, pantalla * 1.3);
    if (medio > meta && calidad > CALIDAD_MINIMA && cinco.filter((x) => x.tarde).length >= 3) {
      calidad = Math.max(CALIDAD_MINIMA, calidad * clamp(Math.sqrt(meta / medio), 0.6, 0.9));
      anotar(`la placa tarda ${medio.toFixed(0)} ms por cuadro: calidad ${calidad.toFixed(2)}`);
    } else if (estado !== "inicio" && medio > MS_IMPOSIBLE) {
      if (++imposibles === 2) cortar("va demasiado lento");
    } else imposibles = 0;
  }

  // ── Reloj ─────────────────────────────────────────────────────────────
  let idCuadro = 0;
  let ultimo = 0; // último cuadro dibujado
  let ultimoAviso = 0; // último aviso de la pantalla, se haya dibujado o no
  const pintar = () =>
    escena.dibujar(t, {
      drift,
      apertura,
      cierre,
      densidad: calidad * (estado === "inicio" ? vista.dpr : vista.dprViaje),
    });

  function dormir() {
    cancelAnimationFrame(idCuadro);
    idCuadro = 0;
  }
  function despertar() {
    if (idCuadro || roto || estado === "fin") return;
    ultimo = ultimoAviso = performance.now();
    idCuadro = requestAnimationFrame(paso);
  }
  function paso(ahora: number) {
    idCuadro = requestAnimationFrame(paso);
    const msAviso = ahora - ultimoAviso;
    ultimoAviso = ahora;
    pantalla = Math.min(pantalla, Math.max(msAviso, msPrevio)); // dos seguidos: no fue casualidad
    msPrevio = msAviso;

    const ms = ahora - ultimo;
    if (estado === "inicio" && ms < MS_INICIO - 4) return;
    ultimo = ahora;
    cuidarRitmo(ms, !escena.alDia());
    const dt = clamp(ms, 0, 100) / 1000;
    if (estado === "inicio") animarInicio(dt);
    else avanzar(dt);
    if (!idCuadro) return; // se durmió o terminó en este mismo paso
    pintar();
    contar(ahora);
  }

  /** Un renglón por segundo de viaje, para poder ver después qué pasó. */
  let cuadros = 0;
  let desdeCuenta = 0;
  function contar(ahora: number) {
    if (estado === "inicio") return;
    cuadros++;
    if (ahora - desdeCuenta < 1000) return;
    const porSegundo = (cuadros * 1000) / (ahora - desdeCuenta);
    anotar(`t=${t.toFixed(1)}: ${porSegundo.toFixed(0)} cuadros/s, calidad ${calidad.toFixed(2)}`);
    cuadros = 0;
    desdeCuenta = ahora;
  }

  function animarInicio(dt: number) {
    if (window.scrollY > vista.height * 0.95) return dormir(); // ya no se ve
    impulso += (1 - impulso) * (1 - Math.exp(-dt * 0.8));
    giro += dt * impulso * GIRO;
    vaiven += dt * 0.2;
    const k = 1 - Math.exp(-dt * 2.2);
    mira.x += (puntero.x - mira.x) * k;
    mira.y += (puntero.y - mira.y) * k;
    drift = {
      giro,
      az: 0.06 * mira.x,
      el: 0.04 * impulso * Math.sin(vaiven) - 0.04 * mira.y,
    };
    const [x, y] = solEnInicio(vista, drift);
    avisos.sol(vista.width / 2 + x * vista.height, vista.height * (0.5 + y));
  }

  // ── Recorrido ─────────────────────────────────────────────────────────
  function navegar() {
    if (navego) return;
    navego = true;
    anotar("pide el mapa");
    avisos.navegar();
  }
  function rotular(p: Parada | null) {
    if (p === parada) return;
    parada = p;
    avisos.parada(p);
  }
  function explicarEspera(que: Espera | null) {
    if (que === esperando) return;
    esperando = que;
    avisos.espera(que);
  }
  function terminar() {
    dormir();
    clearTimeout(idLimite);
    clearTimeout(idSimple);
    estado = "fin";
    explicarEspera(null);
    anotar("fin");
    avisos.fin();
  }
  /**
   * Sin nubes (no llegó el resto, se perdió la placa o no da abasto): la imagen se
   * acerca, se apaga y del otro lado aparece el mapa. Lo mueve el navegador por
   * CSS, y por reloj: sigue fluido aunque la placa o la página estén trabadas.
   */
  function salirSimple(motivo: string) {
    anotar(`salida simple: ${motivo}`);
    dormir();
    clearTimeout(idLimite);
    estado = "simple";
    inicioSimple = performance.now();
    caja.dataset.salida = "";
    rotular(null);
    explicarEspera("mapa");
    navegar();
    idSimple = setTimeout(fundir, hayMapa ? MS_ACERCAR : ESPERA_MAPA * 1000);
  }
  function fundir() {
    clearTimeout(idSimple);
    explicarEspera(null);
    avisos.abrir();
    caja.style.opacity = "0";
    idSimple = setTimeout(terminar, MS_FUNDIDO + 20);
  }
  /** Se acabó el tiempo: a mostrar el mapa como sea. */
  function cortar(motivo: string) {
    if (estado === "inicio" || estado === "simple" || estado === "fin") return;
    if (estado !== "apertura") return salirSimple(motivo);
    anotar(`corte: ${motivo}`);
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
      const meta = completa ? 1 : clamp((T_ESPERA - t) / 0.5, 0, 1);
      marcha += (meta - marcha) * (1 - Math.exp(-dt * 8));
      // El giro del inicio se va apagando con la partida, y sigue si hay que esperar.
      drift = {
        ...drift,
        giro: drift.giro + dt * GIRO * Math.max(1 - t / T_ESPERA, 2 * (1 - marcha), 0),
      };
      if (completa || t < T_ESPERA - 0.4) {
        espera = 0;
        explicarEspera(null);
      } else if (fallo || espera > ESPERA_RESTO) {
        return salirSimple(fallo ? "no se pudo cargar el resto" : "el resto tarda demasiado");
      } else if (espera > ESPERA_CALLADA) explicarEspera("viaje");
      t += avance * marcha;
      if (velocidad === 1) rotular(paradaEn(t));
      // En un celular, armar el mapa traba un rato: recién con todo tapado.
      if (t >= (liviana ? T_CUBIERTO : T_NAVEGAR)) navegar();
      if (t >= T_CUBIERTO) {
        estado = "niebla";
        espera = 0;
      }
    } else if (estado === "cierre" && cierre) {
      cierre = { op: Math.min(1, cierre.op + dt / S_CIERRE), t: cierre.t + dt };
      if (cierre.op === 1) {
        t = T_CUBIERTO + cierre.t;
        cierre = null;
        navegar();
        estado = "niebla";
        espera = 0;
      }
    } else if (estado === "niebla") {
      t += avance;
      if ((hayMapa && espera > 0.25) || espera > ESPERA_MAPA) {
        estado = "apertura";
        apertura = 0;
        explicarEspera(null);
        recordarViaje();
        avisos.abrir();
      } else if (espera > ESPERA_CALLADA) explicarEspera("mapa");
    } else if (estado === "apertura" && apertura !== null) {
      t += avance;
      apertura += avance;
      if (apertura >= T_APERTURA) terminar();
    }
  }

  // ── Eventos ───────────────────────────────────────────────────────────
  const oir = new AbortController();
  const pasivo = { passive: true, signal: oir.signal } as const;
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      puntero.x = (e.clientX / window.innerWidth) * 2 - 1;
      puntero.y = (e.clientY / window.innerHeight) * 2 - 1;
    },
    pasivo,
  );
  // Al volver a subir, la galaxia sigue girando desde donde quedó.
  window.addEventListener("scroll", () => estado === "inicio" && despertar(), pasivo);
  canvas.addEventListener(
    "webglcontextlost",
    (e) => {
      roto = true;
      anotar(`se perdió la placa ${(e as WebGLContextEvent).statusMessage}`);
      canvas.style.opacity = "0"; // abajo está la imagen fija
      if (estado === "inicio") dormir();
      else cortar("se perdió la placa");
    },
    { signal: oir.signal },
  );
  const tamano = new ResizeObserver(() => {
    medir();
    pintar(); // cambiar el tamaño borra el canvas: se repinta en el momento
  });

  /** Baja y prepara lo que falta. Si una vez falló, vuelve a intentar. */
  const preparar = () => {
    fallo = false;
    return escena.preparar().catch((e) => {
      fallo = true;
      if (signal.aborted) return;
      anotar(`falta una parte del viaje: ${e instanceof Error ? e.message : e}`.slice(0, 60));
      console.warn("El viaje al mapa va sin nubes:", e);
    });
  };

  medir();
  pintar();
  tamano.observe(caja);
  canvas.style.opacity = "1";
  anotar(`galaxia a la vista: ${canvas.width}x${canvas.height}, el viaje a ${vista.dprViaje.toFixed(2)}`);
  despertar();

  return {
    cargado: preparar(),
    partir() {
      if (estado !== "inicio" || roto) return false;
      anotar(escena.completa() ? "toque, con todo listo" : "toque, todavía falta cargar");
      if (fallo) void preparar();
      estado = "viaje";
      drift = { ...drift, giro: acortarGiro(drift.giro) };
      t = 0;
      espera = 0;
      marcha = 1;
      medidos = [];
      imposibles = 0;
      tirones = 0;
      cuadros = 0;
      desdeCuenta = performance.now();
      velocidad = yaViajo() ? VELOCIDAD_REPETIDO : 1;
      idLimite = setTimeout(cortar, MS_MAXIMO, "se pasó del tiempo máximo");
      despertar();
      return true;
    },
    saltar() {
      if (estado === "inicio" || estado === "simple" || estado === "fin") return;
      if (estado === "viaje" && !escena.completa()) return salirSimple("salteado sin cargar");
      clearTimeout(idLimite);
      idLimite = setTimeout(cortar, MS_MAXIMO_SALTO, "el salto tarda demasiado");
      if (estado === "viaje") {
        rotular(null);
        explicarEspera(null);
        velocidad = 2;
        if (!liviana) navegar();
        estado = "cierre";
        cierre = { op: 0, t: 0 };
      } else {
        velocidad = 2.5;
      }
    },
    mapaListo() {
      if (hayMapa) return;
      hayMapa = true;
      anotar("mapa listo");
      if (estado !== "simple") return;
      clearTimeout(idSimple);
      // Que la imagen termine de apagarse antes de mostrar el mapa.
      idSimple = setTimeout(fundir, Math.max(0, inicioSimple + MS_ACERCAR - performance.now()));
    },
    volver() {
      if (estado === "inicio" || roto) return;
      clearTimeout(idLimite);
      clearTimeout(idSimple);
      rotular(null);
      explicarEspera(null);
      estado = "inicio";
      t = 0;
      giro = drift.giro;
      impulso = 0;
      apertura = null;
      cierre = null;
      navego = false;
      hayMapa = false;
      delete caja.dataset.salida;
      caja.style.opacity = "";
      pintar();
      despertar();
    },
    destruir() {
      clearTimeout(idLimite);
      clearTimeout(idSimple);
      dormir();
      estado = "fin";
      oir.abort();
      tamano.disconnect();
      escena.destruir();
      canvas.remove();
      delete caja.dataset.salida;
      caja.style.opacity = "";
    },
  };
}
