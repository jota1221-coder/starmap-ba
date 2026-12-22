/** Rumbo del celular (0 = norte, 90 = este, sentido horario). */
export function compassHeading(
  e: {
    alpha: number | null;
    absolute?: boolean;
    webkitCompassHeading?: number;
  },
  screenAngle = 0,
): number | null {
  // iOS ya entrega el rumbo en sentido horario.
  if (typeof e.webkitCompassHeading === "number") {
    return (e.webkitCompassHeading + screenAngle + 360) % 360;
  }
  // Sin `absolute`, alpha parte de una dirección cualquiera: no es una brújula.
  if (!e.absolute || e.alpha === null) return null;
  // `alpha` crece en sentido ANTIhorario: mirando al este vale 270, no 90.
  return (360 - e.alpha + screenAngle + 360) % 360;
}
