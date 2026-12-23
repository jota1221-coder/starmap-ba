/**
 * Muestra sobre la página lo que fue pasando en el viaje, con sus tiempos: para
 * mandar una captura cuando algo anda mal en un teléfono que no tenemos a mano.
 * Se activa entrando con `?diagnostico` y sigue a la vista en el mapa.
 */
const ID = "viaje-diagnostico";
const PREFIJO = "viaje: "; // el de `anotar`, en escena.ts

function placa(): string {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return "sin WebGL2";
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const nombre = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) as string;
  const compila = gl.getExtension("KHR_parallel_shader_compile") ? "aparte" : "en la página";
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return `${nombre}, compila ${compila}`;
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
    "background:rgb(8 11 17/.72);color:#fff;font:11px/1.35 ui-monospace,monospace;white-space:pre-wrap";
  cartel.textContent = `${datos}\n${placa()}\n`;
  document.body.append(cartel);
  // Tiene que salir todo en una sola captura: si no entra, se achica la letra.
  const acomodar = () => {
    for (let px = 11; px >= 6; px -= 0.5) {
      cartel.style.fontSize = `${px}px`;
      if (cartel.offsetHeight <= window.innerHeight) return;
    }
  };

  new PerformanceObserver((lista) => {
    for (const { name, startTime } of lista.getEntries()) {
      if (!name.startsWith(PREFIJO)) continue;
      cartel.append(`${(startTime / 1000).toFixed(2).padStart(6)}  ${name.slice(PREFIJO.length)}\n`);
    }
    acomodar();
  }).observe({ type: "mark", buffered: true });
}
