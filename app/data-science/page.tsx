import Link from "next/link";
import Image, { type StaticImageData } from "next/image";
import Wordmark from "@/components/Wordmark";
import FadeIn from "@/components/FadeIn";
import BeforeAfterSlider from "@/components/BeforeAfterSlider";
import { ogFor, SITE_URL, jsonLdScript } from "@/lib/site";
// Importadas y no por ruta: así el archivo publicado cambia de nombre cuando cambia
// el gráfico, y la caché no deja uno viejo al lado de números nuevos.
import distribucion from "@/public/data-science/distribucion.png";
import heatmap from "@/public/data-science/heatmap.png";
import tendencia from "@/public/data-science/tendencia.png";
import validacion from "@/public/data-science/validacion.png";

const TITLE = "Data Science — Validando los cielos con datos satelitales";
const DESCRIPTION =
  "Análisis exploratorio de contaminación lumínica en la Provincia de Buenos Aires con datos VIIRS (NASA/NOAA), validando los ratings de cielo oscuro de StarMap BA. Correlación de Spearman +0.76.";

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  ...ogFor(TITLE, DESCRIPTION, "/data-science"),
};

const NOTEBOOK_URL =
  "https://github.com/jota1221-coder/starmap-ba/blob/main/notebooks/01_contaminacion_luminica_ba.ipynb";

const NOTEBOOK_2_URL =
  "https://github.com/jota1221-coder/starmap-ba/blob/main/notebooks/02_pronostico_2035_ba.ipynb";

const NOTEBOOK_3_URL =
  "https://github.com/jota1221-coder/starmap-ba/blob/main/notebooks/03_modelo_radiancia_bortle.ipynb";

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent">
      {children}
    </p>
  );
}

function Figure({
  src,
  alt,
  caption,
  narrow = false,
}: {
  src: StaticImageData;
  alt: string;
  caption: string;
  narrow?: boolean;
}) {
  return (
    <figure className={narrow ? "mx-auto max-w-lg" : undefined}>
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-surface">
        <Image
          src={src}
          alt={alt}
          sizes={narrow ? "(max-width: 640px) 100vw, 512px" : "(max-width: 768px) 100vw, 688px"}
          className="h-auto w-full"
        />
      </div>
      <figcaption className="mt-2.5 text-xs leading-relaxed text-fg-faint">
        {caption}
      </figcaption>
    </figure>
  );
}

const ARTICLE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: TITLE,
  description: DESCRIPTION,
  url: `${SITE_URL}/data-science`,
  author: { "@type": "Person", name: "Joaquin Rao" },
};

export default function DataSciencePage() {
  return (
    <div className="min-h-dvh bg-ink text-fg">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(ARTICLE_JSON_LD) }}
      />
      {/* Nav */}
      <header className="border-b border-white/5 px-4 py-3.5">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <Link
            href="/"
            className="-my-3 py-3 text-sm text-fg-muted transition-colors duration-200 hover:text-fg"
          >
            ← StarMap BA
          </Link>
          <Wordmark className="text-sm" />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-16 px-5 py-12">
        {/* Hero */}
        <FadeIn>
          <section>
            <Eyebrow>Data Science</Eyebrow>
            <h1
              className="mt-3 text-4xl font-semibold leading-[1.05] tracking-tight text-balance sm:text-5xl"
            >
              Validando los cielos con datos satelitales
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-fg-muted">
              StarMap BA rankea lugares para ver estrellas según la oscuridad del
              cielo (escala <strong className="text-fg">Bortle</strong>). Esos
              valores los asigné a mano con una grilla gruesa, de unos 5.5 km. La
              pregunta de este análisis:{" "}
              <strong className="text-fg">
                ¿se sostienen con diez veces más detalle?
              </strong>{" "}
              Tomé el producto VIIRS de luz nocturna de la NASA/NOAA (463 m) y lo
              contrasté con mis puntos de observación.
            </p>

            {/* Stats */}
            <div className="mt-8 grid grid-cols-1 gap-6 border-y border-white/5 py-6 sm:grid-cols-3 sm:gap-4">
              {[
                ["+0.76", "correlación Bortle ↔ satélite (Spearman, 13 puntos)"],
                ["91.7%", "de la Provincia casi sin luz (menos de 0.5 nW/cm²/sr)"],
                ["22", "puntos en el mapa (escapadas + observatorios)"],
              ].map(([n, label]) => (
                <div key={n}>
                  <p className="tnum text-2xl font-semibold text-accent sm:text-3xl">
                    {n}
                  </p>
                  <p className="mt-1 text-xs leading-snug text-fg-muted">{label}</p>
                </div>
              ))}
            </div>
          </section>
        </FadeIn>

        {/* Mapa */}
        <FadeIn>
          <section className="space-y-5">
            <div>
              <Eyebrow>El mapa</Eyebrow>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight">
                Dónde está la luz (y dónde no)
              </h2>
            </div>
            <Figure
              src={heatmap}
              alt="Mapa de contaminación lumínica VIIRS de la Provincia de Buenos Aires, con los 22 puntos de observación"
              narrow
              caption="Radiancia VIIRS 2024 recortada a la Provincia (escala log). En cyan, los 22 puntos de StarMap BA. El AMBA concentra casi toda la luz; el resto del territorio es mayormente oscuro."
            />
            <p className="text-sm leading-relaxed text-fg-muted">
              El <strong className="text-fg">91.7%</strong> de la Provincia casi no
              emite luz: menos de 0.5 nW/cm²/sr vistos desde el satélite, el umbral que
              uso en toda la página. Ahí están 15 de las 18 escapadas del mapa. Eso solo
              no asegura un cielo oscuro, porque el resplandor de una ciudad se ve desde
              decenas de kilómetros.
            </p>
          </section>
        </FadeIn>

        {/* Validación */}
        <FadeIn>
          <section className="space-y-5">
            <div>
              <Eyebrow>La validación</Eyebrow>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight">
                El satélite vs. mis ratings
              </h2>
            </div>
            <Figure
              src={validacion}
              alt="Gráfico de radiancia satelital contra el Bortle asignado a mano, mostrando correlación positiva"
              caption="Radiancia satelital (promedio en 3 km) según el Bortle asignado a mano, en los 13 puntos originales. La mediana por clase sube de forma monótona: más Bortle, más luz."
            />
            <div className="space-y-3 text-sm leading-relaxed text-fg-muted">
              <p>
                Validé sobre los <strong className="text-fg">13 puntos originales</strong>,
                los que rankeé a mano. (Los otros 9 del mapa vinieron después y tomaron su
                Bortle de este mismo satélite, así que no entran acá: validarlos contra el
                mismo dato sería trampa.)
              </p>
              <p>
                La relación es fuerte y monótona:{" "}
                <strong className="text-fg">Spearman +0.76</strong> (n = 13, p &lt; 0.005).
                Con tan pocos puntos el margen es ancho: el intervalo de confianza del 95%
                va de 0.41 a 0.94. La relación existe, pero su fuerza exacta no la puedo
                asegurar.
              </p>
              <p>
                Un detalle clave: el píxel <em>exacto</em> casi no correlaciona (+0.32),
                pero el entorno de 3 km sí (+0.76). Esto{" "}
                <strong className="text-fg">respalda la metodología</strong>: las
                coordenadas apuntan adrede a la celda oscura, y el entorno captura el
                resplandor del pueblo cercano (que es lo que define el Bortle del lugar).
              </p>
              <p>
                Y un hallazgo honesto: <strong className="text-fg">Vedia</strong> (partido
                de Leandro N. Alem, Bortle 4) sale más brillante de lo esperado — está a
                2 km del pueblo. El dato sugiere revisarlo.
              </p>
              <p>
                <strong className="text-fg">Lo que esto no prueba:</strong> la grilla con
                la que asigné los Bortle también se calcula con datos VIIRS. Mis ratings se
                sostienen con más resolución, pero todavía no los comparé con una medición
                independiente. Para eso hacen falta lecturas desde el suelo (SQM).
              </p>
              <p>
                <a
                  href={NOTEBOOK_3_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block py-1 text-sm font-medium text-accent transition-colors duration-200 hover:text-accent-soft"
                >
                  Ver el modelo radiancia → Bortle en GitHub →
                </a>
              </p>
            </div>
          </section>
        </FadeIn>

        {/* Metodología */}
        <FadeIn>
          <section className="space-y-4">
            <div>
              <Eyebrow>Cómo lo medí</Eyebrow>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight">
                Metodología
              </h2>
            </div>
            <ol className="space-y-3 text-sm leading-relaxed text-fg-muted">
              {[
                ["Dato", "VIIRS VNL v2.2 anual 2024 (median_masked) de EOG/NOAA — dominio público, ~500 m de resolución."],
                ["Recorte", "Del archivo global (312 MB) a la Provincia, con el polígono oficial del IGN, el mismo límite que usa el mapa de la app. Los porcentajes son sobre la superficie de adentro."],
                ["Muestreo", "Radiancia en cada punto: el píxel exacto y el promedio en un radio de 3 km."],
                ["Validación", "Correlación de Spearman (sobre rangos), porque el Bortle es ordinal y la radiancia está muy sesgada. El p-valor sale de permutaciones; el intervalo, de bootstrap."],
              ].map(([k, v]) => (
                <li key={k} className="flex gap-3">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    <strong className="text-fg">{k}.</strong> {v}
                  </span>
                </li>
              ))}
            </ol>
            <Figure
              src={distribucion}
              alt="Histograma de la distribución de radiancia en Buenos Aires"
              caption="Distribución de radiancia (log) de los píxeles con luz. Es bimodal: un pico grande de luz baja (pueblos y rutas) y una joroba de luz alta (el AMBA)."
            />
          </section>
        </FadeIn>

        {/* Forecast */}
        <FadeIn>
          <section className="space-y-5 border-t border-white/5 pt-8">
            <div>
              <Eyebrow>El futuro</Eyebrow>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight">
                ¿Qué pasa con el cielo oscuro en 10 años?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                Conseguí cuatro fotos satelitales de la misma Provincia, separadas
                en el tiempo (2012, 2016, 2020 y 2024), y miré cómo se movió la luz.
              </p>
            </div>

            <BeforeAfterSlider
              beforeSrc="/data-science/radiancia_2012.png"
              afterSrc="/data-science/radiancia_2024.png"
              beforeLabel="2012"
              afterLabel="2024"
              width={910}
              height={1049}
              alt="Comparación de la contaminación lumínica de Buenos Aires entre 2012 y 2024"
              caption="Arrastrá la barra: la misma Provincia en 2012 y en 2024 (radiancia VIIRS, escala log). El Gran Buenos Aires y las ciudades del interior se encienden con más fuerza; el campo sigue oscuro."
            />

            {/* Cómo proyectamos — en simple */}
            <div className="rounded-2xl border border-white/10 bg-surface p-5">
              <p className="text-sm font-medium text-fg">
                ¿Cómo proyectamos el 2035?
              </p>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                Para cada pedacito del mapa tengo cuatro números: cuánta luz tenía
                en 2012, 2016, 2020 y 2024. Es como marcar cuatro puntos en un
                gráfico y trazar la recta que mejor los une — después la estiro once
                años más, hasta 2035. Si una zona viene sumando luz a cierto ritmo,
                asumo que sigue al mismo ritmo.
              </p>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                El único ingrediente es la{" "}
                <strong className="text-fg">tendencia que ya muestra cada lugar</strong>.
                No metí supuestos sobre nuevas ciudades, crecimiento de población ni
                recambio a LED: es seguir la inercia del dato, no adivinar el futuro.
              </p>
            </div>

            <Figure
              src={tendencia}
              alt="Porcentaje de la Provincia que casi no emite luz, por año, con proyección a 2035"
              caption="El porcentaje de la Provincia que casi no emite luz (menos de 0.5 nW/cm²/sr), año a año y proyectado a 2035 estirando esa tendencia. El eje no arranca en cero."
            />

            <p className="text-sm leading-relaxed text-fg-muted">
              El territorio casi sin luz se achicó de{" "}
              <strong className="text-fg">95.1%</strong> (2012) a{" "}
              <strong className="text-fg">91.7%</strong> (2024). Visto al revés, lo
              iluminado pasó de 4.9% a 8.3% de la Provincia. Si la inercia se mantiene, la
              proyección da <strong className="text-fg">90.7%</strong> para 2035.
            </p>

            <div className="space-y-3 text-sm leading-relaxed text-fg-muted">
              <p>
                <strong className="text-fg">La buena noticia para el observador:</strong>{" "}
                las 15 escapadas que hoy están en zonas casi sin luz{" "}
                <strong className="text-fg">seguirían ahí en 2035</strong>.
              </p>
              <p className="text-xs text-fg-faint">
                Es una proyección de tendencia, no un pronóstico exacto: extrapolar
                10 años es incierto, y la serie mezcla VNL v2.1 (2012-2020) con v2.2
                (2024), así que parte del salto puede ser de calibración.
              </p>
              <p>
                <a
                  href={NOTEBOOK_2_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block py-1 text-sm font-medium text-accent transition-colors duration-200 hover:text-accent-soft"
                >
                  Ver el notebook del pronóstico en GitHub →
                </a>
              </p>
            </div>
          </section>
        </FadeIn>

        {/* Predicción operativa */}
        <FadeIn>
          <section className="space-y-5 border-t border-white/5 pt-8">
            <div>
              <Eyebrow>Predicción · corto plazo</Eyebrow>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight">
                Predecir si vale la pena salir esta noche
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                La otra cara de &ldquo;predecir&rdquo; no es a 10 años, es a 10
                días. Para cada lugar y cada noche, StarMap BA convierte el
                pronóstico meteorológico (Open-Meteo) en una predicción de{" "}
                <strong className="text-fg">calidad de cielo</strong>: un score
                de 0 a 100.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-surface p-5">
              <p className="text-sm font-medium text-fg">
                No es un modelo del clima — es feature engineering
              </p>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                El pronóstico del tiempo ya lo hace el servicio meteorológico. Mi
                aporte es transformar esas variables crudas en una decisión, con
                pesos pensados para astronomía:
              </p>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-fg-muted">
                <li className="flex gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    Las <strong className="text-fg">nubes bajas</strong> penalizan
                    ~3× más que las altas: tapan más para observar.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    La <strong className="text-fg">Luna</strong> resta según fase,
                    altura y lugar: un modelo de brillo del cielo (Krisciunas y
                    Schaefer, 1991) estima cuánto aclara cada cielo.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>
                    El <strong className="text-fg">Bortle</strong> del lugar pone el
                    piso: el mejor pronóstico no salva a un cielo urbano.
                  </span>
                </li>
              </ul>
            </div>

            <p className="text-sm leading-relaxed text-fg-muted">
              Así se cierra el arco del análisis:{" "}
              <strong className="text-fg">describir</strong> (el mapa) →{" "}
              <strong className="text-fg">validar</strong> (Bortle vs. satélite) →{" "}
              <strong className="text-fg">predecir</strong>, tanto a largo plazo
              (2035) como noche a noche.
            </p>
            <p className="text-xs text-fg-faint">
              Su techo de acierto es el del pronóstico de Open-Meteo. El próximo
              paso sería validar el score contra observaciones reales de la
              comunidad.
            </p>
          </section>
        </FadeIn>

        {/* Conclusiones */}
        <FadeIn>
          <section className="space-y-4 border-t border-white/5 pt-8">
            <Eyebrow>Conclusiones</Eyebrow>
            <ul className="space-y-2.5 text-sm leading-relaxed text-fg-muted">
              <li className="flex gap-2.5">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                <span>
                  Los ratings de Bortle de StarMap BA se sostienen con un producto satelital
                  diez veces más fino. Falta compararlos con mediciones desde el suelo.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                <span>
                  La metodología de &ldquo;apuntar a la celda oscura accesible&rdquo; se
                  sostiene con el dato.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                <span>
                  Con el mismo satélite sumé <strong className="text-fg">9 puntos nuevos</strong>{" "}
                  (uno lo sugirió la comunidad) y una{" "}
                  <strong className="text-fg">proyección a 2035</strong>: el territorio oscuro se
                  achica, pero las 15 escapadas que hoy están en zonas casi sin luz seguirían ahí.
                </span>
              </li>
            </ul>
          </section>
        </FadeIn>

        {/* CTA */}
        <FadeIn>
          <section className="flex flex-col gap-3 border-t border-white/5 pt-8 sm:flex-row">
            <a
              href={NOTEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-2xl bg-accent px-5 py-3 text-center text-sm font-semibold text-ink transition-colors duration-300 hover:bg-accent-soft"
            >
              Ver el notebook completo en GitHub →
            </a>
            <Link
              href="/mapa"
              className="rounded-2xl border border-white/10 px-5 py-3 text-center text-sm font-medium text-fg transition-colors duration-300 hover:border-accent hover:text-accent"
            >
              Explorar el mapa
            </Link>
          </section>
        </FadeIn>

        <p className="pt-4 text-center text-xs text-fg-faint">
          Dato: VIIRS VNL 2012–2024 (EOG/NOAA, dominio público) · Análisis: Joaquin Rao
        </p>
      </main>
    </div>
  );
}
