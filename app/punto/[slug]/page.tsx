import { notFound } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import {
  getPointBySlug,
  getReviews,
  getUserReview,
  getProfile,
} from "@/lib/points";
import { isProfileComplete, reviewerName, experienceLabel } from "@/lib/profile";
import Avatar from "@/components/Avatar";
import Stars from "@/components/Stars";
import Badge from "@/components/Badge";
import ReviewForm from "@/components/ReviewForm";
import { getNight } from "@/lib/night";
import { getSkyConditions } from "@/lib/astronomy";
import { explainScore } from "@/lib/score";
import { bortleColor, bortleLabel, scoreColor } from "@/lib/bortle";
import { ogFor, SITE_URL, jsonLdScript } from "@/lib/site";
import { TIPO_LABEL, ACCESO_LABEL, CAMINO_LABEL } from "@/lib/labels";
import { CATEGORIA_COLOR } from "@/lib/theme";
import { parseHospedajes } from "@/lib/hospedaje";
import DatePicker from "@/components/DatePicker";
import Wordmark from "@/components/Wordmark";
import NightPlan from "@/components/NightPlan";
import AnimatedScore from "@/components/AnimatedScore";
import FadeIn from "@/components/FadeIn";
import { getCachedObservationPlan } from "@/lib/observation-plan";
import { getCieloProfundo } from "@/lib/cielo-profundo";
import {
  nightOf,
  tonightInBA,
  formatBATime,
  maxForecastDate,
  formatBADate,
} from "@/lib/observation-time";

export const dynamic = "force-dynamic"; // condiciones en vivo

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const point = await getPointBySlug(slug);
  if (!point) return { title: "Punto no encontrado" };

  const description = `Guía de observación astronómica: ${point.nombre} (${point.partido}). Cielo Bortle ${point.bortle}, a ${point.distanciaCabaKm} km de CABA.`;
  return {
    title: point.nombre,
    description,
    ...ogFor(point.nombre, description, `/punto/${slug}`),
  };
}

/** Encabezado de sección consistente (sin emojis estructurales). */
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-fg-faint">
      {children}
    </h2>
  );
}

export default async function PuntoPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const { slug } = await params;
  const { date: dateParam } = await searchParams;

  const point = await getPointBySlug(slug);
  if (!point) notFound();

  const { dateStr } = nightOf(dateParam);

  // Plan de la noche (cacheado: es determinístico para slug+fecha).
  const plan = await getCachedObservationPlan(
    point.slug,
    dateStr,
    point.lat,
    point.lng,
  );

  // Llamadas independientes en paralelo (antes eran 3 round-trips en serie).
  // El score es el de la mejor franja de la noche, no el de un instante.
  const [night, session, reviews] = await Promise.all([
    getNight(point, plan),
    auth(),
    getReviews(point.id),
  ]);

  const moon = getSkyConditions(
    new Date(plan.midnightMs),
    point.lat,
    point.lng,
  ).moon;
  const weather = night?.weather;
  const franja = night
    ? `${formatBATime(new Date(night.desdeMs))}–${formatBATime(new Date(night.hastaMs))}`
    : null;
  const hospedajes = parseHospedajes(point.hospedajes);

  // Ambas dependen de la sesión y son independientes entre sí → en paralelo.
  const [myReview, myProfile] = session?.user?.id
    ? await Promise.all([
        getUserReview(point.id, session.user.id),
        getProfile(session.user.id),
      ])
    : [null, null];
  const canReview = isProfileComplete(myProfile);
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TouristAttraction",
    name: point.nombre,
    description: point.descripcion,
    url: `${SITE_URL}/punto/${point.slug}`,
    address: {
      "@type": "PostalAddress",
      addressRegion: point.partido,
      addressCountry: "AR",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: point.lat,
      longitude: point.lng,
    },
    ...(point.ratingCount > 0 && {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: point.ratingAvg,
        reviewCount: point.ratingCount,
        bestRating: 5,
        worstRating: 1,
      },
    }),
  };

  return (
    <div className="min-h-dvh bg-ink text-fg">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }}
      />
      {/* Nav */}
      <header className="border-b border-white/5 px-4 py-3.5">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <Link
            href="/mapa"
            className="-my-3 py-3 text-sm text-fg-muted transition-colors duration-200 hover:text-fg"
          >
            ← Volver al mapa
          </Link>
          <Wordmark className="text-sm" />
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-10 px-5 py-8">
        {/* Título + badges */}
        <FadeIn>
          <section>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-balance">
              {point.nombre}
            </h1>
            <p className="mt-1 text-sm text-fg-muted">{point.partido}</p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <Badge color={bortleColor(point.bortle)} filled>
                Bortle {point.bortle} · {bortleLabel(point.bortle)}
              </Badge>
              {point.categoria === "observatorio" && (
                <Badge color={CATEGORIA_COLOR.observatorio}>Observatorio</Badge>
              )}
              <Badge>{TIPO_LABEL[point.tipo] ?? point.tipo}</Badge>
              <Badge>
                <span className="tnum">{point.distanciaCabaKm} km de CABA</span>
              </Badge>
              <Badge>{ACCESO_LABEL[point.accesoTipo] ?? point.accesoTipo}</Badge>
            </div>
          </section>
        </FadeIn>

        {/* Selector de fecha */}
        <FadeIn delay={0.05}>
          <section className="flex flex-col gap-3 border-y border-white/5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-fg-muted">
              Noche del{" "}
              <span className="font-medium text-fg">{formatBADate(dateStr)}</span>{" "}
              <span className="tnum text-fg-faint">
                · {plan.duskLabel}–{plan.dawnLabel}
              </span>
            </p>
            <DatePicker current={dateStr} min={tonightInBA()} max={maxForecastDate()} />
          </section>
        </FadeIn>

        {/* Score — animado */}
        <section>
          {point.categoria === "observatorio" && point.bortle >= 6 && (
            <p
              className="mb-5 rounded-xl border bg-surface px-4 py-3 text-sm leading-relaxed text-fg-muted"
              style={{ borderColor: `${CATEGORIA_COLOR.observatorio}66` }}
            >
              <span
                className="font-medium"
                style={{ color: CATEGORIA_COLOR.observatorio }}
              >
                Observatorio:
              </span>{" "}
              acá el valor es el instrumento y la visita guiada, no el cielo
              oscuro. El score refleja un cielo urbano — coordiná la visita y
              dejá que el telescopio haga el resto.
            </p>
          )}
          {night ? (
            <AnimatedScore
              score={night.score}
              rating={night.rating}
              color={scoreColor(night.score)}
              breakdown={night.breakdown}
              explanation={explainScore(night)}
              franja={franja}
              esHoy={dateStr === tonightInBA()}
            />
          ) : dateStr > maxForecastDate() || dateStr < tonightInBA() ? (
            <p className="text-sm text-fg-muted">
              Esa fecha está fuera del rango de pronóstico. Elegí una entre
              hoy y el {formatBADate(maxForecastDate())}.
            </p>
          ) : (
            <p className="text-sm text-fg-muted">
              No pudimos consultar el clima ahora. Probá recargar la página
              en unos minutos.
            </p>
          )}
        </section>

        {/* Cielo + Clima */}
        <FadeIn>
          <section className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
            <div>
              <SectionTitle>La Luna</SectionTitle>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-fg-muted">Fase</dt>
                  <dd className="text-fg">{moon.phaseName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-fg-muted">Iluminación</dt>
                  <dd className="tnum text-fg">
                    {Math.round(moon.illumination * 100)}%
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-fg-muted">Recorrido</dt>
                  <dd className="text-fg-faint">ver abajo ↓</dd>
                </div>
              </dl>
            </div>

            <div>
              <SectionTitle>El clima{franja && ` · ${franja}`}</SectionTitle>
              {weather ? (
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-fg-muted">Nubes bajas</dt>
                    <dd className="tnum text-fg">{weather.cloudCoverLow}%</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-fg-muted">Nubes medias / altas</dt>
                    <dd className="tnum text-fg">
                      {weather.cloudCoverMid}% / {weather.cloudCoverHigh}%
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-fg-muted">Temperatura</dt>
                    <dd className="tnum text-fg">
                      {Math.round(weather.temperature)}°C
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-fg-muted">Humedad</dt>
                    <dd className="tnum text-fg">{weather.humidity}%</dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-3 text-sm text-fg-faint">Sin datos de clima.</p>
              )}
            </div>
          </section>
        </FadeIn>

        {/* Dónde apuntar esta noche */}
        <FadeIn>
          <section>
            <SectionTitle>Dónde apuntar y a qué hora</SectionTitle>
            <p className="mt-2 mb-5 text-sm text-fg-muted">
              Lo mejor para ver desde acá en la noche elegida. El{" "}
              <span className="text-accent">★</span> marca el mejor momento de cada
              uno: cuando está más alto y, si es tenue, sin Luna.
            </p>
            <NightPlan
              objects={plan.objects}
              cieloProfundo={getCieloProfundo(point, plan)}
              duskMs={plan.duskMs}
              dawnMs={plan.dawnMs}
              duskLabel={plan.duskLabel}
              dawnLabel={plan.dawnLabel}
            />
          </section>
        </FadeIn>

        {/* Cómo llegar */}
        <FadeIn>
          <section>
            <SectionTitle>Cómo llegar</SectionTitle>
            <p className="mt-3 text-sm leading-relaxed text-fg-muted">
              {point.notasAcceso}
            </p>
            <p className="mt-2 text-xs text-fg-faint">
              {ACCESO_LABEL[point.accesoTipo] ?? point.accesoTipo} · camino de{" "}
              {CAMINO_LABEL[point.accesoCamino] ?? point.accesoCamino}
            </p>
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-block rounded-2xl border border-white/10 px-4 py-2.5 text-sm font-medium text-fg transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-accent hover:text-accent"
            >
              Abrir en Google Maps →
            </a>
          </section>
        </FadeIn>

        {/* Info del lugar */}
        <FadeIn>
          <section className="space-y-6 border-t border-white/5 pt-8">
            <div>
              <SectionTitle>Sobre el lugar</SectionTitle>
              <p className="mt-3 text-sm leading-relaxed text-fg-muted">
                {point.descripcion}
              </p>
            </div>

            {point.experiencia && (
              <p className="text-base leading-relaxed text-fg italic">
                &ldquo;{point.experiencia}&rdquo;
              </p>
            )}

            <div className="grid gap-6 sm:grid-cols-2">
              {point.mejorEpoca && (
                <div>
                  <SectionTitle>Mejor época</SectionTitle>
                  <p className="mt-2 text-sm text-fg-muted">{point.mejorEpoca}</p>
                </div>
              )}
              {point.dondeDormir && (
                <div>
                  <SectionTitle>Dónde dormir</SectionTitle>
                  <p className="mt-2 text-sm text-fg-muted">{point.dondeDormir}</p>
                </div>
              )}
            </div>

            {hospedajes.length > 0 && (
              <div>
                <SectionTitle>Hospedajes cercanos</SectionTitle>
                <ul className="mt-1.5">
                  {hospedajes.map((h) => (
                    <li
                      key={h.nombre}
                      className="flex items-baseline justify-between gap-3 text-sm"
                    >
                      <a
                        href={h.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-1.5 text-fg transition-colors duration-200 hover:text-accent"
                      >
                        {h.nombre}
                      </a>
                      <span className="tnum shrink-0 text-fg-faint">
                        ~{h.distancia_km} km
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {point.seguridad && (
              <div className="rounded-xl border border-amber-400/25 bg-amber-400/5 px-4 py-3">
                <SectionTitle>Seguridad</SectionTitle>
                <p className="mt-1.5 text-sm text-fg-muted">{point.seguridad}</p>
              </div>
            )}

            {point.tips.length > 0 && (
              <div>
                <SectionTitle>Tips</SectionTitle>
                <ul className="mt-3 space-y-2">
                  {point.tips.map((tip, i) => (
                    <li key={i} className="flex gap-2.5 text-sm text-fg-muted">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                      {tip}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {point.referencia && (
              <p className="text-xs text-fg-faint">Fuente: {point.referencia}</p>
            )}
          </section>
        </FadeIn>

        {/* Reseñas de la comunidad */}
        <FadeIn>
          <section className="border-t border-white/5 pt-8">
            <div className="flex items-center justify-between">
              <SectionTitle>Reseñas de la comunidad</SectionTitle>
              {point.ratingCount > 0 && (
                <div className="flex items-center gap-2 text-sm">
                  <Stars value={point.ratingAvg} />
                  <span className="tnum font-medium text-fg">
                    {point.ratingAvg.toFixed(1)}
                  </span>
                  <span className="tnum text-fg-faint">({point.ratingCount})</span>
                </div>
              )}
            </div>

            <div className="mt-5">
              {!session?.user ? (
                <p className="text-sm text-fg-muted">
                  <Link
                    href="/login"
                    className="text-accent underline-offset-2 hover:underline"
                  >
                    Entrá
                  </Link>{" "}
                  para dejar tu reseña y ayudar a otros a elegir.
                </p>
              ) : canReview ? (
                <ReviewForm pointId={point.id} initial={myReview} />
              ) : (
                <p className="text-sm text-fg-muted">
                  <Link
                    href="/perfil"
                    className="text-accent underline-offset-2 hover:underline"
                  >
                    Completá tu perfil
                  </Link>{" "}
                  para poder dejar reseñas.
                </p>
              )}
            </div>

            {reviews.length > 0 ? (
              <ul className="mt-8 space-y-5">
                {reviews.map((r) => {
                  const autor = reviewerName(r.user);
                  const nivel = experienceLabel(r.user.experience);
                  const fecha = new Intl.DateTimeFormat("es-AR", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  }).format(r.createdAt);
                  return (
                    <li
                      key={r.id}
                      className="border-t border-white/5 pt-5 first:border-0 first:pt-0"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={autor} size={32} />
                          <span className="truncate text-sm font-medium text-fg">
                            {autor}
                          </span>
                          {nivel && (
                            <span className="shrink-0 rounded-full border border-white/10 px-2 py-0.5 text-[11px] text-fg-faint">
                              {nivel}
                            </span>
                          )}
                        </div>
                        <Stars value={r.rating} size={14} />
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                        {r.cuerpo}
                      </p>
                      {r.consejo && (
                        <p className="mt-2 text-xs text-fg-faint">
                          <span className="text-accent">Consejo:</span> {r.consejo}
                        </p>
                      )}
                      <p className="mt-1.5 text-xs text-fg-faint">{fecha}</p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-6 text-sm text-fg-faint">
                Todavía no hay reseñas. Si fuiste, sé el primero en contar cómo te
                fue.
              </p>
            )}
          </section>
        </FadeIn>
      </main>
    </div>
  );
}
