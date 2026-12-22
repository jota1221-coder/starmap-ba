/**
 * Con qué vista abre /mapa. Está aparte de `LeafletMap` porque también lo usa el
 * viaje del inicio (`lib/viaje`), que termina exactamente en esta vista y
 * adelanta la descarga de los mosaicos.
 */
export const BA_CENTER: [lat: number, lng: number] = [-36.2, -59.5];
export const INITIAL_ZOOM = 6;

export const TILES_SATELITE =
  "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg";

/** Se dispara en `window` cuando ya se ven los mosaicos del mapa. */
export const MAPA_LISTO = "starmap:mapa-listo";
export const avisarMapaListo = () => window.dispatchEvent(new Event(MAPA_LISTO));

/** Direcciones de los mosaicos que hacen falta para llenar una pantalla al abrir. */
export function mosaicosIniciales(width: number, height: number): string[] {
  const n = 2 ** INITIAL_ZOOM;
  const [lat, lng] = BA_CENTER;
  const seno = Math.sin((lat * Math.PI) / 180);
  const cx = ((lng + 180) / 360) * n;
  const cy = (0.5 - Math.log((1 + seno) / (1 - seno)) / (4 * Math.PI)) * n;
  const mx = width / 512; // media pantalla, en mosaicos de 256 px
  const my = height / 512;
  const urls: string[] = [];
  for (let y = Math.floor(cy - my); y <= Math.floor(cy + my); y++) {
    for (let x = Math.floor(cx - mx); x <= Math.floor(cx + mx); x++) {
      urls.push(
        TILES_SATELITE.replace("{z}", `${INITIAL_ZOOM}`).replace("{y}", `${y}`).replace("{x}", `${x}`),
      );
    }
  }
  return urls;
}
