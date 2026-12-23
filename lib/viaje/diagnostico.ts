/**
 * Muestra sobre la página lo que fue pasando en el viaje, con sus tiempos: para
 * mandar una captura cuando algo anda mal en un teléfono que no tenemos a mano.
 * Se activa entrando con `?diagnostico` y sigue a la vista en el mapa.
 */
const ID = "viaje-diagnostico";
const PREFIJO = "viaje: "; // el de `anotar`, en escena.ts

/** Efectos mínimos, cada uno con una sola cosa rara: cuál no le gusta a esta placa. */
const PIEZAS: Record<string, readonly [globales: string, main: string]> = {
  arreglos: ["", "vec2 a[3] = vec2[3](vP, vec2(.5), vP * 2.); for (int i = 0; i < 3; i++) o.xy += a[i];"],
  listas: ["uniform vec4 uA[8];", "for (int i = 0; i < 8; i++) { if (i == 2) continue; o += uA[i]; }"],
  "3D": ["uniform sampler3D uR;", "o = textureLod(uR, vec3(vP, .5), 0.);"],
  derivadas: ["uniform sampler2D uT;", "vec2 d = dFdx(vP); o = textureGrad(uT, vP, d - round(d), dFdy(vP)) + fwidth(vP.x);"],
  enteros: [
    "uint r(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x; }",
    "uvec3 c = uvec3(mod(vP.xyx * 9., 4.)); uint h = r(c.x + 1619u * c.y); o = vec4(vec3(h, r(h), c.z) / 4294967295., 1.);",
  ],
  "bucle decimal": ["", "for (float p = 4.; p < 40.; p *= 2.) o += sin(vP.x * p);"],
  "bucle triple": [
    "",
    "for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) o += vec4(x, y, z, 1) * vP.x;",
  ],
  constantes: ["const vec3 L = normalize(vec3(-.66, .30, .46));", "o = vec4(L * vP.x, 1.);"],
  bits: ["", "ivec2 p = ivec2(gl_FragCoord.xy); int x = p.x & 3, v = x ^ (p.y & 3); o = vec4(float(((v & 1) << 3) | (x >> 1)));"],
};

function probarPiezas(gl: WebGL2RenderingContext): string {
  const compila = (tipo: number, codigo: string) => {
    const s = gl.createShader(tipo)!;
    gl.shaderSource(s, `#version 300 es\nprecision highp float; precision highp int; precision highp sampler3D;\n${codigo}`);
    gl.compileShader(s);
    return s;
  };
  return Object.entries(PIEZAS)
    .map(([nombre, [globales, main]]) => {
      const id = gl.createProgram();
      const vert = compila(gl.VERTEX_SHADER, "out vec2 vP; void main() { vP = vec2(gl_VertexID); gl_Position = vec4(vP, 0., 1.); }");
      const frag = compila(gl.FRAGMENT_SHADER, `in vec2 vP; out vec4 o;\n${globales}\nvoid main() { o = vec4(0); ${main} }`);
      gl.attachShader(id, vert);
      gl.attachShader(id, frag);
      gl.linkProgram(id);
      if (gl.getProgramParameter(id, gl.LINK_STATUS)) return `${nombre} ok`;
      return `${nombre} FALLA (${gl.getShaderInfoLog(frag) || gl.getProgramInfoLog(id)})`.slice(0, 160);
    })
    .join(", ");
}

function placa(): string {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return "sin WebGL2";
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const nombre = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) as string;
  const datos = [
    gl.getExtension("KHR_parallel_shader_compile") ? "compila aparte" : "compila en la página",
    `texturas ${gl.getParameter(gl.MAX_TEXTURE_SIZE)}`,
    `uniformes ${gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)}`,
  ].join(", ");
  const piezas = probarPiezas(gl);
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return `${nombre} (${datos})\npiezas: ${piezas}`;
}

export function mostrarDiagnostico(): void {
  if (document.getElementById(ID)) return;
  const red = (navigator as Navigator & { connection?: { effectiveType?: string; downlink?: number } })
    .connection;
  const datos = [
    `pantalla ${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio.toFixed(2)}`,
    `red ${red?.effectiveType ?? "?"} ${red?.downlink ?? "?"} Mb/s`,
    `${navigator.hardwareConcurrency ?? "?"} núcleos`,
    navigator.userAgent.replace(/^Mozilla\/5\.0 |AppleWebKit\S+ |\(KHTML, like Gecko\) /g, ""),
  ].join(" · ");

  const cartel = document.createElement("pre");
  cartel.id = ID;
  cartel.style.cssText =
    "position:fixed;inset:0 0 auto;z-index:3000;margin:0;padding:8px 10px;pointer-events:none;" +
    "background:rgb(8 11 17/.72);color:#fff;font:11px/1.4 ui-monospace,monospace;white-space:pre-wrap";
  cartel.textContent = `${datos}\n${placa()}\n`;
  document.body.append(cartel);

  new PerformanceObserver((lista) => {
    for (const { name, startTime } of lista.getEntries()) {
      if (!name.startsWith(PREFIJO)) continue;
      cartel.append(`${(startTime / 1000).toFixed(2).padStart(6)}  ${name.slice(PREFIJO.length)}\n`);
    }
  }).observe({ type: "mark", buffered: true });
}
