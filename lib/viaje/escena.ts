/**
 * Dibuja el viaje en un canvas con WebGL2, sin librerías. Recibe del guion qué
 * hay que mostrar en cada instante (`cuadro`) y lo pinta. Se carga en dos
 * partes: primero la galaxia (lo único que hace falta en el inicio) y después
 * el resto, para que el inicio no espere por algo que todavía no se ve.
 */
import { type Cuadro, type OpcionesCuadro, PLANETAS, SOL_EN_GALAXIA, cuadro } from "./guion";
import { type Basis, type Vec3, clamp, length, scale, toCamera } from "./math";
import {
  FRAG_COMPONER,
  FRAG_GALAXIA,
  FRAG_NUBES,
  FRAG_PUNTOS,
  FRAG_RUIDO,
  FRAG_SISTEMA,
  FRAG_TIERRA,
  VERT_PANTALLA,
  VERT_PUNTOS,
} from "./shaders";

/** `ink` (app/globals.css) en sRGB: el espacio es del color del fondo del sitio. */
const INK = [8 / 255, 11 / 255, 17 / 255] as const;
const RUIDO = 64; // lado del cubo de ruido de las nubes
/** Las nubes se dibujan a media resolución y nunca con más píxeles que estos. */
const ESCALA_NUBES = 0.5;
const PIXELES_NUBES = 260_000;

const COLOR_PLANETA: readonly Vec3[] = [
  [0.42, 0.38, 0.35],
  [0.86, 0.72, 0.48],
  [0.3, 0.45, 0.7],
  [0.78, 0.36, 0.2],
  [0.84, 0.66, 0.48],
  [0.88, 0.74, 0.5],
  [0.5, 0.74, 0.8],
  [0.28, 0.42, 0.86],
];

type Programa = { id: WebGLProgram; u: Record<string, WebGLUniformLocation> };
type Puntos = { vao: WebGLVertexArrayObject; buf: WebGLBuffer; total: number };
type Formato = "color" | "gris";

export interface Escena {
  /** Ya está todo cargado para hacer el viaje entero. */
  completa: () => boolean;
  /** Compila y descarga lo que falta. Se puede llamar más de una vez. */
  preparar: () => Promise<void>;
  /** Tamaño de la pantalla en px CSS y densidad a la que conviene dibujar. */
  ajustar: (width: number, height: number, dpr: number) => void;
  dibujar: (t: number, opts?: OpcionesCuadro) => void;
  destruir: () => void;
}

/** Deja respirar a la página. Con la pestaña de fondo no hay cuadros: sigue igual, por reloj. */
const proximoCuadro = () =>
  new Promise<void>((listo) => {
    const id = setTimeout(listo, 120);
    requestAnimationFrame(() => {
      clearTimeout(id);
      listo();
    });
  });

/** Números al azar pero siempre los mismos: el cielo no cambia entre visitas. */
function azar(semilla: number) {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Color de una estrella según su temperatura: 0 = anaranjada, 1 = azulada. */
const colorEstrella = (k: number): Vec3 =>
  k < 0.5
    ? [1, 0.72 + k * 0.5, 0.48 + k * 0.94]
    : [1 - (k - 0.5) * 0.56, 0.97 - (k - 0.5) * 0.2, 0.95 + (k - 0.5) * 0.1];

export async function crearEscena(
  canvas: HTMLCanvasElement,
  base: string,
  opts: { liviana?: boolean; signal?: AbortSignal } = {},
): Promise<Escena> {
  const ctx = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    failIfMajorPerformanceCaveat: true, // sin placa (dibujo por software) sería un suplicio
  });
  if (!ctx) throw new Error("Sin WebGL2");
  const gl = ctx;
  const cantidad = opts.liviana ? 0.5 : 1;
  const paralelo = gl.getExtension("KHR_parallel_shader_compile");
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  const texturas: WebGLTexture[] = [];
  const programas: Programa[] = [];
  const grupos: Puntos[] = [];

  // ── Utilidades ────────────────────────────────────────────────────────
  async function programa(vert: string, frag: string): Promise<Programa> {
    const id = gl.createProgram();
    for (const [tipo, codigo] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const s = gl.createShader(tipo)!;
      gl.shaderSource(s, codigo);
      gl.compileShader(s);
      gl.attachShader(id, s);
      gl.deleteShader(s); // queda viva mientras el programa la use
    }
    gl.linkProgram(id);
    if (paralelo) {
      // La placa compila aparte; se espera sin trabar la página.
      while (!gl.isContextLost() && !gl.getProgramParameter(id, paralelo.COMPLETION_STATUS_KHR)) {
        await proximoCuadro();
      }
    }
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
      const detalle = (gl.getAttachedShaders(id) ?? []).map((s) => gl.getShaderInfoLog(s)).join("\n");
      throw new Error(`Shader: ${gl.getProgramInfoLog(id) ?? ""}\n${detalle}`);
    }
    const u: Programa["u"] = {};
    const n = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const nombre = gl.getActiveUniform(id, i)!.name;
      u[nombre.replace("[0]", "")] = gl.getUniformLocation(id, nombre)!;
    }
    const p = { id, u };
    programas.push(p);
    return p;
  }

  async function imagen(archivo: string): Promise<ImageBitmap> {
    const res = await fetch(`${base}${archivo}`, { signal: opts.signal });
    if (!res.ok) throw new Error(`${archivo}: ${res.status}`);
    return createImageBitmap(await res.blob(), {
      premultiplyAlpha: "none",
      colorSpaceConversion: "none",
    });
  }

  function textura(img: ImageBitmap, formato: Formato, repiteX = false): WebGLTexture {
    const tex = gl.createTexture();
    texturas.push(tex);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (formato === "color") {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repiteX ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return tex;
  }

  function puntos(datos: number[]): Puntos {
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(datos), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);
    const p = { vao, buf, total: datos.length / 7 };
    grupos.push(p);
    return p;
  }

  // ── Estrellas ─────────────────────────────────────────────────────────
  const rnd = azar(20261222);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const direccion = (): Vec3 => {
    const z = rnd() * 2 - 1;
    const a = rnd() * 2 * Math.PI;
    const r = Math.sqrt(1 - z * z);
    return [r * Math.cos(a), r * Math.sin(a), z];
  };

  /** Estrellas sueltas repartidas donde la imagen de la galaxia tiene luz. */
  function estrellasDelDisco(img: ImageBitmap): Puntos {
    const n = 192;
    const c = document.createElement("canvas");
    c.width = c.height = n;
    const c2 = c.getContext("2d", { willReadFrequently: true })!;
    c2.drawImage(img, 0, 0, n, n);
    const px = c2.getImageData(0, 0, n, n).data;
    const datos: number[] = [];
    const meta = Math.round(7000 * cantidad);
    for (let i = 0; datos.length < meta * 7 && i < meta * 60; i++) {
      const x = rnd() * 2 - 1;
      const y = rnd() * 2 - 1;
      const k = (Math.floor((1 - y) * 0.5 * n) * n + Math.floor((x + 1) * 0.5 * n)) * 4;
      const lum = (px[k] + px[k + 1] + px[k + 2]) / 765;
      if (rnd() > (lum * 1.5) ** 2.2) continue;
      const r2 = x * x + y * y;
      const bulbo = Math.exp(-r2 / 0.016);
      const z = gauss() * (0.007 + 0.045 * bulbo);
      const frio = rnd() < bulbo * 0.9 ? rnd() * 0.45 : 0.35 + rnd() * 0.65;
      datos.push(x, y, z, ...colorEstrella(frio), 0.1 + 1.7 * (1 / (rnd() * 12 + 0.35) - 0.05));
    }
    // Alrededor del Sol, la misma cantidad en cada escala: así siempre hay
    // estrellas pasando cerca mientras la cámara se acerca.
    const cerca = Math.round(2400 * cantidad);
    for (let i = 0; i < cerca; i++) {
      const r = Math.exp(Math.log(9e-4) + rnd() * Math.log(0.55 / 9e-4));
      const d = direccion();
      const z = d[2] * Math.min(r, 0.016);
      datos.push(
        SOL_EN_GALAXIA[0] + d[0] * r,
        SOL_EN_GALAXIA[1] + d[1] * r,
        z,
        ...colorEstrella(0.2 + rnd() * 0.8),
        r * r * (0.05 + 0.5 * rnd() ** 3 * 2.4),
      );
    }
    datos.push(...SOL_EN_GALAXIA, 1, 0.9, 0.72, 0.0016);
    return puntos(datos);
  }

  /** Fondo del inicio: galaxias lejanas, apenas visibles. */
  function fondoLejano(): Puntos {
    const datos: number[] = [];
    for (let i = 0; i < 520 * cantidad; i++) {
      datos.push(...direccion(), ...colorEstrella(rnd()), 0.03 + 0.42 * rnd() ** 7);
    }
    return puntos(datos);
  }

  /** Cielo del Sistema Solar: más estrellas hacia el plano de la Vía Láctea. */
  function estrellasDelCielo(): Puntos {
    const datos: number[] = [];
    for (let i = 0; i < 5200 * cantidad; i++) {
      const lon = rnd() * 2 * Math.PI;
      const dispersa = rnd() < 0.45;
      const la = dispersa ? Math.asin(rnd() * 2 - 1) : gauss() * 0.2;
      const c = Math.cos(la);
      datos.push(Math.sin(lon) * c, Math.cos(lon) * c, Math.sin(la));
      datos.push(...colorEstrella(0.15 + rnd() * 0.85), 0.14 + 1.5 * rnd() ** 8);
    }
    return puntos(datos);
  }

  // ── Primera parte: lo que se ve en el inicio ──────────────────────────
  const [pGalaxia, pPuntos, imgGalaxia] = await Promise.all([
    programa(VERT_PANTALLA, FRAG_GALAXIA),
    programa(VERT_PUNTOS, FRAG_PUNTOS),
    imagen("galaxia.webp"),
  ]);
  const vacio = gl.createVertexArray();
  const tGalaxia = textura(imgGalaxia, "color");
  const disco = estrellasDelDisco(imgGalaxia);
  const lejos = fondoLejano();
  imgGalaxia.close();

  // ── Segunda parte: Sistema Solar, Tierra y nubes ──────────────────────
  interface Resto {
    pSistema: Programa;
    pTierra: Programa;
    pNubes: Programa;
    pComponer: Programa;
    cielo: WebGLTexture;
    tierra: WebGLTexture;
    luces: WebGLTexture;
    nubes: WebGLTexture;
    zona: WebGLTexture;
    zonaLuces: WebGLTexture;
    ruido: WebGLTexture;
    estrellas: Puntos;
  }
  let resto: Resto | null = null;
  let preparando: Promise<void> | null = null;

  /** Cubo de ruido, rebanada por rebanada y repartido en varios cuadros. */
  async function crearRuido(): Promise<WebGLTexture> {
    const p = await programa(VERT_PANTALLA, FRAG_RUIDO);
    const tex = gl.createTexture();
    texturas.push(tex);
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.texStorage3D(gl.TEXTURE_3D, Math.log2(RUIDO) + 1, gl.RGBA8, RUIDO, RUIDO, RUIDO);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const eje of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) {
      gl.texParameteri(gl.TEXTURE_3D, eje, gl.REPEAT);
    }
    const fb = gl.createFramebuffer();
    for (let z = 0; z < RUIDO; z++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z);
      gl.viewport(0, 0, RUIDO, RUIDO);
      gl.disable(gl.BLEND);
      gl.useProgram(p.id);
      gl.uniform1f(p.u.uCapaZ, (z + 0.5) / RUIDO);
      gl.bindVertexArray(vacio);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (z % 8 === 7) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        await proximoCuadro();
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.generateMipmap(gl.TEXTURE_3D);
    return tex;
  }

  async function cargarResto(): Promise<void> {
    const bajar = Promise.all([
      imagen("cielo.webp"),
      imagen("tierra.webp"),
      imagen("luces.webp"),
      imagen("nubes.webp"),
      imagen("zona.webp"),
      imagen("zona-luces.webp"),
    ]);
    bajar.catch(() => {}); // si falla, el error sale por el await de abajo
    const pSistema = await programa(VERT_PANTALLA, FRAG_SISTEMA);
    const pTierra = await programa(VERT_PANTALLA, FRAG_TIERRA);
    const pNubes = await programa(VERT_PANTALLA, FRAG_NUBES);
    const pComponer = await programa(VERT_PANTALLA, FRAG_COMPONER);
    const ruido = await crearRuido();
    const imgs = await bajar;
    const formatos: Formato[] = ["color", "color", "gris", "gris", "color", "gris"];
    const t: WebGLTexture[] = [];
    for (let i = 0; i < imgs.length; i++) {
      // De a una por cuadro: subirlas todas juntas a la placa pega un tirón.
      await proximoCuadro();
      if (gl.isContextLost()) return;
      t.push(textura(imgs[i], formatos[i], i >= 1 && i <= 3));
      imgs[i].close();
    }
    const [cielo, tierra, luces, nubes, zona, zonaLuces] = t;
    resto = {
      pSistema,
      pTierra,
      pNubes,
      pComponer,
      cielo,
      tierra,
      luces,
      nubes,
      zona,
      zonaLuces,
      ruido,
      estrellas: estrellasDelCielo(),
    };
  }

  // ── Tamaños ───────────────────────────────────────────────────────────
  let vista = { width: 1, height: 1 };
  let densidad = 1;
  let capa: { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } | null = null;

  function capaNubes() {
    const area = canvas.width * canvas.height;
    const k = Math.min(ESCALA_NUBES, Math.sqrt(PIXELES_NUBES / area));
    const w = Math.max(2, Math.round(canvas.width * k));
    const h = Math.max(2, Math.round(canvas.height * k));
    if (capa && capa.w === w && capa.h === h) return capa;
    const tex = capa?.tex ?? gl.createTexture();
    const fb = capa?.fb ?? gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    capa = { fb, tex, w, h };
    return capa;
  }

  // ── Dibujo ────────────────────────────────────────────────────────────
  const m3 = new Float32Array(9);
  const ejes = (loc: WebGLUniformLocation, b: Basis) => {
    m3.set(b.right, 0);
    m3.set(b.up, 3);
    m3.set(b.fwd, 6);
    gl.uniformMatrix3fv(loc, false, m3);
  };
  const datosPlanetas = new Float32Array(
    PLANETAS.flatMap((p) => {
      const a = (p.angulo * Math.PI) / 180;
      return [Math.cos(a) * p.orbita, Math.sin(a) * p.orbita, 0, p.radio];
    }),
  );
  const datosOrbitas = new Float32Array(
    PLANETAS.flatMap((p) => [p.orbita, (p.angulo * Math.PI) / 180]),
  );
  const coloresPlanetas = new Float32Array(COLOR_PLANETA.flat());

  function usar(p: Programa, c: Cuadro, cam: Basis | null, op: number) {
    gl.useProgram(p.id);
    gl.uniform2f(p.u.uFov, c.fov[0], c.fov[1]);
    if (cam && p.u.uCam) ejes(p.u.uCam, cam);
    if (p.u.uPx) gl.uniform1f(p.u.uPx, (2 * c.fov[1]) / canvas.height);
    if (p.u.uOp) gl.uniform1f(p.u.uOp, op);
  }
  function enlazar(p: Programa, nombre: string, unidad: number, tex: WebGLTexture, tipo?: number) {
    gl.activeTexture(gl.TEXTURE0 + unidad);
    gl.bindTexture(tipo ?? gl.TEXTURE_2D, tex);
    gl.uniform1i(p.u[nombre], unidad);
  }
  const triangulo = () => {
    gl.bindVertexArray(vacio);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  function dibujarPuntos(c: Cuadro, g: Puntos, cam: Basis, eye: Vec3, lejosDe: boolean, op: number) {
    usar(pPuntos, c, cam, op);
    gl.uniform3fv(pPuntos.u.uEye, eye as unknown as Float32List);
    gl.uniform1f(pPuntos.u.uLejos, lejosDe ? 1 : 0);
    gl.uniform1f(pPuntos.u.uFlujo, 1);
    // En pantallas chicas los puntos también son más chicos: si no, parecen nieve.
    gl.uniform1f(pPuntos.u.uDpr, densidad * clamp(Math.min(vista.width, vista.height) / 760, 0.72, 1));
    gl.bindVertexArray(g.vao);
    gl.drawArrays(gl.POINTS, 0, g.total);
  }
  const vec3 = (loc: WebGLUniformLocation, v: Vec3) => gl.uniform3f(loc, v[0], v[1], v[2]);

  /**
   * Limita el dibujo a donde está la Tierra: de lejos es un punto, y recorrer
   * toda la pantalla por ella es trabajo tirado. Devuelve si hay algo que ver.
   */
  function recortarTierra(c: Cuadro, eye: Vec3, cam: Basis): boolean {
    const lejos = length(eye);
    if (lejos < 4) return true;
    const [x, y, z] = toCamera(cam, scale(eye, -1));
    if (z <= 0) return false;
    const w = canvas.width;
    const h = canvas.height;
    const radio = ((1.4 / lejos) * h) / 2 / c.fov[1] + 8; // en píxeles, con lugar para el halo
    const cx = (x / z / c.fov[0] + 1) * 0.5 * w;
    const cy = (y / z / c.fov[1] + 1) * 0.5 * h;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor(cx - radio), Math.floor(cy - radio), Math.ceil(radio * 2), Math.ceil(radio * 2));
    return true;
  }

  function dibujar(t: number, o: OpcionesCuadro = {}) {
    if (gl.isContextLost()) return;
    const c = cuadro(t, vista, o);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    // Mientras las nubes se abren, lo que no es nube queda transparente: atrás
    // está el mapa de verdad.
    const abierto = o.apertura != null;
    if (abierto) gl.clearColor(0, 0, 0, 0);
    else gl.clearColor(INK[0], INK[1], INK[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);

    if (c.sistema && resto) {
      const { op, eye, cam, camCielo, tierra } = c.sistema;
      const s = resto.pSistema;
      gl.blendFunc(gl.ONE, gl.ONE);
      usar(s, c, cam, op);
      ejes(s.u.uCamCielo, camCielo);
      vec3(s.u.uEye, eye);
      gl.uniform1f(s.u.uOrbitas, c.sistema.orbitas);
      gl.uniform1f(s.u.uCieloBrillo, c.sistema.cielo);
      gl.uniform4fv(s.u.uPlaneta, datosPlanetas);
      gl.uniform2fv(s.u.uOrbita, datosOrbitas);
      gl.uniform3fv(s.u.uColor, coloresPlanetas);
      enlazar(s, "uCielo", 0, resto.cielo);
      triangulo();
      dibujarPuntos(c, resto.estrellas, camCielo, [0, 0, 0], true, op * c.sistema.cielo * 1.15);

      if (recortarTierra(c, tierra.eye, tierra.cam)) {
        const e = resto.pTierra;
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        usar(e, c, tierra.cam, op);
        vec3(e.u.uEye, tierra.eye);
        vec3(e.u.uSol, tierra.sol);
        enlazar(e, "uTierra", 0, resto.tierra);
        enlazar(e, "uLuces", 1, resto.luces);
        enlazar(e, "uNubes", 2, resto.nubes);
        enlazar(e, "uZona", 3, resto.zona);
        enlazar(e, "uZonaLuces", 4, resto.zonaLuces);
        enlazar(e, "uRuido", 5, resto.ruido, gl.TEXTURE_3D);
        triangulo();
        gl.disable(gl.SCISSOR_TEST);
      }
    }

    if (c.galaxia) {
      const { op, expo, eye, cam } = c.galaxia;
      gl.blendFunc(gl.ONE, gl.ONE);
      dibujarPuntos(c, lejos, cam, [0, 0, 0], true, op);
      usar(pGalaxia, c, cam, op);
      vec3(pGalaxia.u.uEye, eye);
      gl.uniform1f(pGalaxia.u.uExpo, expo);
      enlazar(pGalaxia, "uGalaxia", 0, tGalaxia);
      triangulo();
      dibujarPuntos(c, disco, cam, eye, false, op);
    }

    if (c.nubes && resto) {
      const n = c.nubes;
      const k = capaNubes();
      const p = resto.pNubes;
      gl.bindFramebuffer(gl.FRAMEBUFFER, k.fb);
      gl.viewport(0, 0, k.w, k.h);
      gl.disable(gl.BLEND);
      usar(p, c, null, n.op);
      gl.uniform1f(p.u.uTecho, n.techo);
      gl.uniform1f(p.u.uAbre, n.abre);
      gl.uniform1f(p.u.uAvance, n.avance);
      gl.uniform1f(p.u.uTapa, n.tapa);
      gl.uniform2f(p.u.uDeriva, n.deriva[0], n.deriva[1]);
      gl.uniform1f(p.u.uAnochecer, 0.14);
      enlazar(p, "uRuido", 0, resto.ruido, gl.TEXTURE_3D);
      triangulo();

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(resto.pComponer.id);
      enlazar(resto.pComponer, "uCapa", 0, k.tex);
      triangulo();
    }
  }

  return {
    completa: () => resto !== null,
    preparar: () => (preparando ??= cargarResto()),
    ajustar(width, height, dpr) {
      vista = { width, height };
      densidad = dpr;
      const w = Math.max(1, Math.round(width * dpr));
      const h = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    },
    dibujar,
    destruir() {
      for (const t of texturas) gl.deleteTexture(t);
      for (const p of programas) gl.deleteProgram(p.id);
      for (const g of grupos) {
        gl.deleteBuffer(g.buf);
        gl.deleteVertexArray(g.vao);
      }
      if (capa) {
        gl.deleteFramebuffer(capa.fb);
        gl.deleteTexture(capa.tex);
      }
      gl.deleteVertexArray(vacio);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
