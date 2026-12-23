import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { cache } from "react";

/** Campos que el mapa necesita de un punto (Client Component, serializable). */
const mapPointSelect = {
  id: true,
  slug: true,
  nombre: true,
  partido: true,
  lat: true,
  lng: true,
  bortle: true,
  sqm: true,
  distanciaCabaKm: true,
  tipo: true,
  categoria: true,
  accesoTipo: true,
  descripcion: true,
  ratingAvg: true,
  ratingCount: true,
  updatedAt: true,
} satisfies Prisma.ObservationPointSelect;

/**
 * Forma serializable de un punto para pasar al mapa. Deriva del `select` de
 * arriba: agregar o sacar un campo actualiza el tipo solo (sin doble mantenimiento).
 */
export type MapPoint = Prisma.ObservationPointGetPayload<{
  select: typeof mapPointSelect;
}>;

/**
 * Devuelve un punto completo por su slug (o null si no existe).
 * `cache()` deduplica la llamada dentro de un mismo request: la página y su
 * `generateMetadata` la piden por separado y así pega a la DB una sola vez.
 */
export const getPointBySlug = cache((slug: string) => {
  return prisma.observationPoint.findUnique({ where: { slug } });
});

/** Reseñas APROBADAS de un punto, más recientes primero. */
export async function getReviews(pointId: number) {
  return prisma.review.findMany({
    where: { pointId, status: "APPROVED" },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      rating: true,
      cuerpo: true,
      consejo: true,
      createdAt: true,
      user: {
        select: { nickname: true, firstName: true, experience: true },
      },
    },
  });
}

/** Reseña del usuario para un punto (para precargar el formulario de edición). */
export async function getUserReview(pointId: number, userId: string) {
  return prisma.review.findUnique({
    where: { pointId_userId: { pointId, userId } },
    select: { rating: true, cuerpo: true, consejo: true },
  });
}

/**
 * Los lugares cambian rarísimo y la base queda lejos (Estados Unidos) y se duerme a
 * los 5 minutos sin uso: pedírselos en cada visita sumaba 0,7 s al mapa, y hasta 5 s
 * con la base dormida. A los 5 minutos la lista vence, pero nadie espera: esa visita
 * recibe la guardada y la nueva se trae por atrás. Por eso el promedio de una reseña
 * recién publicada tarda un rato en verse en el mapa; en la ficha se ve al instante.
 */
const listaGuardada = unstable_cache(
  // `async` para que, si la base falla, siga valiendo la lista guardada.
  async () =>
    prisma.observationPoint.findMany({
      orderBy: [{ bortle: "asc" }, { distanciaCabaKm: "asc" }],
      select: mapPointSelect,
    }),
  ["map-points"],
  { revalidate: 300 },
);

/** Devuelve los puntos para el mapa, ordenados del cielo más oscuro al menos. */
export async function getMapPoints(): Promise<MapPoint[]> {
  const points = await listaGuardada();
  // Se guarda como JSON, así que la fecha vuelve hecha texto.
  return points.map((p) => ({ ...p, updatedAt: new Date(p.updatedAt) }));
}

/** Campos de perfil de comunidad de un usuario (o null si no existe). */
export async function getProfile(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      firstName: true,
      lastName: true,
      nickname: true,
      experience: true,
    },
  });
}
