/**
 * Programas de la placa de video para el viaje (WebGL2 / GLSL ES 3.00).
 * Cada escena se dibuja con un triángulo que cubre la pantalla: por cada píxel
 * se calcula el rayo de la cámara y qué toca. Los colores se trabajan en luz
 * lineal y se pasan a sRGB recién al final (`salida`).
 */

const CABECERA = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
`;

export const VERT_PANTALLA = `#version 300 es
out vec2 vP;
void main() {
  vP = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1.;
  gl_Position = vec4(vP, 0., 1.);
}`;

const COMUN = `${CABECERA}
in vec2 vP;
out vec4 o;
uniform mat3 uCam;   // columnas: derecha, arriba, adelante
uniform vec2 uFov;   // tangente del medio campo visual (x, y)
uniform float uPx;   // ángulo que ocupa un píxel
uniform float uOp;
const float PI = 3.14159265359;

vec3 rayo() { return normalize(uCam * vec3(vP * uFov, 1.)); }

// Ruido parejo para romper escalones de color y de muestreo.
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

// De luz a pantalla. Comprime las luces altas cuidando el tono: el núcleo de la
// galaxia y el Sol quedan dorados en vez de quemarse en blanco.
vec3 revelar(vec3 c) {
  c = max(c, 0.);
  float m = max(c.r, max(c.g, c.b));
  vec3 porCanal = 1. - exp(-c);
  vec3 porTono = c * ((1. - exp(-m)) / max(m, 1e-4));
  return pow(mix(porCanal, porTono, .62), vec3(1. / 2.2));
}
vec4 salida(vec3 c) { return vec4(revelar(c) + (ign(gl_FragCoord.xy) - .5) / 255., 1.); }
`;

// ── Galaxia ─────────────────────────────────────────────────────────────
// La imagen es plana, vista de arriba. Se la levanta en un disco con espesor
// real (fino en los brazos, abultado en el centro) y se lo recorre con el rayo:
// así cambia de forma al mover la cámara, como un objeto y no como una foto.
//
// Casi toda la luz está pegada al plano. Por eso las muestras no van parejas a lo
// largo del rayo sino donde está la luz, y con pocas alcanza: es lo que permite
// tener la galaxia girando todo el tiempo en un celular.
export const FRAG_GALAXIA = `${COMUN}
uniform vec3 uEye;
uniform float uExpo;
uniform int uPasos;      // impar: así siempre hay una muestra justo en el plano
uniform float uAzar;     // 0 = muestras fijas; 1 = corridas al azar en cada píxel
uniform float uCuadro;   // cambia en cada cuadro: el azar no deja una trama quieta
uniform sampler2D uGalaxia;
const vec3 LUM = vec3(.3, .5, .2);
const float H = .009;      // grosor del disco
const float ALTO = .045;   // cinco veces eso: más allá no queda luz

// Qué parte de la luz queda por debajo de la altura z, y a qué altura queda esa parte.
float debajo(float z) { return z < 0. ? .5 * exp(z / H) : 1. - .5 * exp(-z / H); }
float altura(float f) { return f < .5 ? H * log(2. * f) : -H * log(2. - 2. * f); }

void main() {
  vec3 rd = rayo(), ro = uEye;
  float rz = abs(rd.z) < 1e-4 ? 1e-4 : rd.z;
  float ta = (ALTO - ro.z) / rz, tb = (-ALTO - ro.z) / rz;
  float t0 = max(min(ta, tb), 0.), t1 = max(ta, tb);
  float a = dot(rd.xy, rd.xy), b = dot(ro.xy, rd.xy), c = dot(ro.xy, ro.xy) - 1.;
  float d = b * b - a * c;
  vec3 col = vec3(0);
  float trans = 1.;
  if (d > 0.) {
    float s = sqrt(d);
    t0 = max(t0, (-b - s) / a);
    t1 = min(t1, (-b + s) / a);
    if (t1 > t0) {
      float f0 = debajo(ro.z + rz * t0), f1 = debajo(ro.z + rz * t1);
      float az = .5 + (ign(gl_FragCoord.xy + uCuadro) - .5) * uAzar;
      float cada = 1. / float(uPasos);
      // Las de las puntas pesan menos (6u(1-u)): correr todas juntas casi no cambia
      // la suma, y eso es lo que evita el grano. Lo de abajo la deja exacta.
      float luz = abs(f1 - f0) / abs(rz) * 6. * cada / (1. - (6. * az * (az - 1.) + 1.) * cada * cada);
      float media = float(textureSize(uGalaxia, 0).x) * .5;   // píxeles de imagen por radio
      for (int i = 0; i < uPasos; i++) {
        float u = (float(i) + az) * cada;
        float peso = luz * u * (1. - u);
        float zs = altura(mix(f0, f1, u * u * (3. - 2. * u)));
        float z = abs(zs);
        float t = clamp((zs - ro.z) / rz, t0, t1);
        vec2 p = ro.xy + rd.xy * t;
        vec2 uv = vec2(p.x, -p.y) * .5 + .5;
        // Lejos del plano queda solo la luz de conjunto: se lee la imagen cada
        // vez más borrosa. Sin esto, cada estrella se estira como una cortina.
        float huella = t * uPx * media / sqrt(max(abs(rd.z), .12));
        float alza = z * media * 2.4;
        float lod = max(.5 * log2(1. + huella * huella + alza * alza) - .75, 0.);
        vec3 e = textureLod(uGalaxia, uv, lod).rgb;
        // Contraste de foto larga: los huecos entre brazos quedan oscuros.
        float lum = dot(e, LUM);
        e = mix(vec3(lum), e, .80) * (.10 + 1.75 * lum);
        col += trans * e * peso;
        // Polvo: donde la imagen es más oscura que su entorno, tapa lo de atrás.
        // Está pegado al plano: más arriba no hace falta ni mirar.
        if (z < .015) {
          float entorno = dot(textureLod(uGalaxia, uv, log2(media) - 4.5).rgb, LUM);
          float polvo = clamp((entorno - lum) * 5., 0., 1.) * exp(-z / .003);
          trans *= exp(-polvo * peso * 2. * H * exp(z / H) * 110.);
        }
      }
    }
  }
  // Bulbo central: una nube de estrellas viejas, achatada, sumada a lo largo del rayo.
  vec3 k = vec3(1., 1., 1.7);
  vec3 o2 = ro * k, d2 = rd * k;
  float dd = dot(d2, d2), tc = -dot(o2, d2) / dd;
  vec3 q = o2 + d2 * tc;
  float m = dot(q, q);
  float frente = smoothstep(-.12, .12, tc);
  col += vec3(1., .70, .38) * frente * (.20 * exp(-m / .0030) + .13 * exp(-m / .019)) * mix(1., trans, .6);
  o = salida(col * uExpo) * uOp;
}`;

// ── Puntos: estrellas, galaxias lejanas ─────────────────────────────────
export const VERT_PUNTOS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aCol;   // color + brillo
uniform mat3 uCam;
uniform vec3 uEye;
uniform vec2 uFov;
uniform float uLejos;   // 1 = están en el infinito (solo importa la dirección)
uniform float uFlujo;   // brillo de una estrella a distancia 1
uniform float uDpr;
uniform float uOp;
out vec4 vCol;
void main() {
  vec3 d = aPos - uEye * (1. - uLejos);
  vec3 c = d * uCam;   // = transpose(uCam) * d
  float dist = length(d);
  gl_Position = vec4(c.xy / uFov, 0., c.z);
  if (c.z <= 0.) { gl_Position = vec4(2., 2., 2., 1.); }
  // Como en una foto: la estrella más brillante no es más "grande", quema más.
  float flujo = aCol.a * (uLejos > .5 ? 1. : uFlujo / (dist * dist + 1e-9));
  float tam = clamp(1.3 + 1.05 * log(1. + flujo * 1.9), 1.3, 4.6);
  gl_PointSize = tam * uDpr;
  vCol = vec4(aCol.rgb, clamp(flujo, 0., 1.35) * uOp);
}`;

export const FRAG_PUNTOS = `#version 300 es
precision highp float;
in vec4 vCol;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2. - 1.;
  float r2 = dot(q, q);
  float f = exp(-r2 * 4.5) * smoothstep(1., .6, r2);
  o = vec4(vCol.rgb * f * vCol.a, 0.);
}`;

// ── Sistema Solar: cielo real, Sol, órbitas y planetas ──────────────────
export const FRAG_SISTEMA = `${COMUN}
uniform mat3 uCamCielo;
uniform vec3 uEye;
uniform float uOrbitas;
uniform float uCieloBrillo;
uniform sampler2D uCielo;
uniform vec4 uPlaneta[8];    // centro y radio
uniform vec2 uOrbita[8];     // distancia al Sol y ángulo
uniform vec3 uColor[8];

float hash(float n) { return fract(sin(n) * 43758.5453); }
float ruido1(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f)); }

void main() {
  vec3 rd = rayo();

  // La Vía Láctea fotografiada desde la Tierra, puesta donde corresponde. La foto
  // da la vuelta entera: se puede llegar mirando para cualquier lado.
  vec3 g = normalize(uCamCielo * vec3(vP * uFov, 1.));
  vec2 lb = vec2(atan(g.x, g.y), asin(clamp(g.z, -1., 1.))) * 180. / PI;
  vec3 col = textureLod(uCielo, vec2(.5 + lb.x / 360., .5 - lb.y / 100.), 0.).rgb * uCieloBrillo;

  // De lejos, todo lo que gira alrededor del Sol entra en un puñado de píxeles:
  // en el resto de la pantalla no hace falta ni buscar.
  vec3 aSol = -uEye;
  float dSol = length(aSol);
  float th = length(rd - aSol / dSol);
  bool cercaDelSol = th * (dSol - 7.) < 7.5;

  // Órbitas: líneas finas, más marcadas detrás de cada planeta.
  float t = -uEye.z / (abs(rd.z) < 1e-5 ? 1e-5 : rd.z);
  vec3 p = uEye + rd * t;
  float r = length(p.xy);
  float w = max(fwidth(r), 1e-5);
  if (uOrbitas > 0. && t > 0. && cercaDelSol) {
    float ang = atan(p.y, p.x);
    float linea = 0.;
    for (int i = 0; i < 8; i++) {
      float cerca = 1. - smoothstep(.35, 1.35, abs(r - uOrbita[i].x) / w);
      if (cerca <= 0.) continue;
      float atras = fract((uOrbita[i].y - ang) / (2. * PI));
      linea += cerca * (.16 + .84 * pow(1. - atras, 2.6));
    }
    float lejania = smoothstep(.55, .02, w);
    col += vec3(.60, .68, .84) * linea * uOrbitas * lejania * .34;
  }

  // Sol
  float al = max(.034 / dSol, uPx * 1.2);
  float disco = smoothstep(al * 1.25 + uPx, al * .55, th);
  float halo = .9 * exp(-th / (al * 1.15)) + .30 * exp(-th / (al * 3.6)) + .16 * al / (th + al * .7) * exp(-th * 2.1);
  vec3 cSol = vec3(1., .85, .63);
  float tapado = 0.;

  // Planetas
  for (int i = 0; i < 8 && cercaDelSol; i++) {
    if (i == 2) continue;   // la Tierra tiene su propio dibujo
    vec3 c = uPlaneta[i].xyz;
    vec3 oc = uEye - c;
    float D = length(oc);
    float R = max(uPlaneta[i].w, uPx * D * 1.15);
    float b = dot(oc, rd);
    if (b > 0.) continue;
    vec3 q = oc - rd * b;       // punto del rayo más cercano al centro
    float dm = length(q);
    float px = uPx * D;
    if (dm > R * (i == 5 ? 2.4 : 1.) + px) continue;
    float cob = clamp((R - dm) / px + .5, 0., 1.);
    vec3 luz = normalize(-c);

    vec4 anillo = vec4(0);
    float tb = -b - sqrt(max(R * R - dm * dm, 0.));
    bool anilloDelante = false;
    if (i == 5) {
      vec3 eje = normalize(vec3(-.18, -.42, .89));
      float den = dot(rd, eje);
      float ta = -dot(oc, eje) / (abs(den) < 1e-4 ? 1e-4 : den);
      vec3 s = oc + rd * ta;
      float k = length(s) / R;
      float suave = max(px / R / max(abs(den), .08), .004);
      float dentro = smoothstep(1.24 - suave, 1.24 + suave, k) * smoothstep(2.27 + suave, 2.27 - suave, k);
      float cassini = 1. - .85 * smoothstep(1.94 - suave, 1.95 + suave, k) * smoothstep(2.03 + suave, 2.02 - suave, k);
      float surcos = .45 + .55 * ruido1(k * 34.) * smoothstep(1.2, 1.55, k);
      float bs = dot(s, luz);
      float sombra = bs < 0. ? smoothstep(R * .97, R * 1.03, length(s - luz * bs)) : 1.;
      anillo.a = dentro * cassini * surcos * .92;
      anillo.rgb = vec3(.86, .74, .56) * (.30 + .85 * sombra);
      anilloDelante = ta < tb;
    }
    if (anillo.a > 0. && !anilloDelante) col = mix(col, anillo.rgb, anillo.a);
    if (cob > 0.) {
      vec3 n = normalize(oc + rd * tb);
      float l = max(dot(n, luz), 0.);
      vec3 base = uColor[i];
      if (i == 4) {
        float la = n.z + .012 * sin(atan(n.y, n.x) * 9.);
        base *= mix(vec3(1.06, 1.02, .95), vec3(.72, .56, .42), smoothstep(.35, .75, ruido1(la * 11. + 3.)));
      } else if (i == 5) {
        base *= .88 + .2 * ruido1(n.z * 9.);
      }
      float borde = pow(1. - max(dot(n, -rd), 0.), 3.);
      vec3 s = base * (l * 1.3 + .075) + base * borde * (l * .3 + .05);
      col = mix(col, s, cob);
    }
    if (anillo.a > 0. && anilloDelante) col = mix(col, anillo.rgb, anillo.a);
    if (D < dSol) tapado = max(tapado, cob);
  }
  col += (cSol * disco * 6. + cSol * halo * vec3(1., .80, .56) * 1.7) * (1. - tapado);
  o = salida(col) * uOp;
}`;

// ── La Tierra ───────────────────────────────────────────────────────────
export const FRAG_TIERRA = `${COMUN}
uniform vec3 uEye;     // en radios terrestres, marco terrestre (z = norte)
uniform vec3 uSol;
uniform sampler2D uTierra, uLuces, uNubes, uZona, uZonaLuces;
uniform sampler3D uRuido;

vec2 aUV(vec3 p) { return vec2(atan(p.y, p.x) / (2. * PI) + .5, .5 - asin(clamp(p.z, -1., 1.)) / PI); }

// Huella: cuánto cubre un píxel. Lo más fino que eso se promedia, para que no vibre.
float fbm(vec3 p, float huella) {
  float l = log2(huella * 64.);
  return textureLod(uRuido, p * 7.3, l + 2.87).g * .5 + textureLod(uRuido, p * 23.7 + .31, l + 4.57).g * .32
    + textureLod(uRuido, p * 61. + .7, l + 5.93).b * .18;
}

void main() {
  vec3 rd = rayo();
  float b = dot(uEye, rd);
  vec3 q = uEye - rd * b;            // punto del rayo más cercano al centro
  float dm = length(q);
  float D = length(uEye);
  float px = uPx * D;
  float cob = b < 0. ? clamp((1. - dm) / px + .5, 0., 1.) : 0.;

  // Punto de la superficie (se calcula siempre, para que las derivadas sean válidas).
  float tS = -b - sqrt(max(1. - dm * dm, 0.));
  vec3 n = normalize(uEye + rd * tS);
  vec2 uv = aUV(n);
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  dx.x -= round(dx.x); dy.x -= round(dy.x);

  // Halo del aire contra el espacio.
  vec3 nb = q / max(dm, 1e-4);
  float lb = dot(nb, uSol);
  float hh = max(.0125, px * .9);
  float aire = b < 0. ? exp(-max(dm - 1., 0.) / hh) : 0.;
  vec3 cAire = mix(vec3(1., .36, .12), vec3(.24, .52, 1.), smoothstep(-.12, .3, lb));
  vec3 halo = cAire * aire * smoothstep(-.22, .32, lb) * .8;

  vec3 col = vec3(0);
  if (cob > 0.) {
    float nl = dot(n, uSol);
    float dia = smoothstep(-.06, .22, nl);
    float luz = max(nl, 0.);
    vec3 tono = mix(vec3(1., .42, .18), vec3(1., .97, .93), smoothstep(.0, .34, nl));

    vec3 alb = textureGrad(uTierra, uv, dx, dy).rgb;
    float luces = textureGrad(uLuces, uv, dx, dy).r;
    vec2 uz = vec2((uv.x * 360. - 100.) / 40., (uv.y * 180. - 110.) / 30.);
    vec2 zx = dx * vec2(9., 6.), zy = dy * vec2(9., 6.);
    vec2 e = min(uz, 1. - uz);
    float enZona = smoothstep(0., .14, min(e.x, e.y)) * smoothstep(.012, .004, px);
    if (enZona > 0.) {
      alb = mix(alb, textureGrad(uZona, uz, zx, zy).rgb, enZona);
      luces = mix(luces, textureGrad(uZonaLuces, uz, zx, zy).r, enZona);
    }
    // El mar de la textura trae dibujado el fondo; desde el espacio casi no se ve.
    float mar = smoothstep(.0, .055, alb.b - alb.r) * smoothstep(-.02, .02, alb.b - alb.g);
    alb = mix(alb, vec3(.006, .021, .058) + alb * .20, mar);
    float gris = dot(alb, vec3(.3, .6, .1));
    alb = mix(vec3(gris), alb, .9) * 1.15;

    // Nubes: foto global + detalle propio al acercarse.
    vec3 haciaSol = normalize(uSol - n * nl + 1e-4);
    float cn = textureGrad(uNubes, uv, dx, dy).r;
    float cs = textureGrad(uNubes, aUV(normalize(n + haciaSol * .0085)), dx, dy).r;
    float det = smoothstep(.02, .003, px);
    if (det > 0.) {
      float f = fbm(n, px / max(dot(n, -rd), .08));
      cn = mix(cn, clamp(cn * 1.25 + (f - .52) * 1.5 * smoothstep(.02, .3, cn), 0., 1.), det);
    }

    vec3 sup = alb * luz * tono * 1.75 * (1. - .62 * cs * dia);
    // Reflejo del Sol en el agua.
    vec3 hv = normalize(uSol - rd);
    sup += mar * (1. - cn) * tono * pow(max(dot(n, hv), 0.), 70.) * .42 * smoothstep(0., .2, nl);
    // Noche: claridad apenas azulada y las ciudades prendidas.
    sup += alb * vec3(.020, .027, .045) * (1. - dia);
    float oscuro = 1. - smoothstep(-.16, .06, nl);
    float l2 = luces * luces;
    vec3 ciudad = mix(vec3(1., .50, .16), vec3(1., .80, .52), smoothstep(.35, 1., luces));
    sup += ciudad * (l2 * 1.5 + luces * .10) * oscuro * (1. - .8 * cn);

    float relieve = clamp(1. + (cn - cs) * 1.1, .55, 1.35);
    vec3 nub = tono * (luz * 1.05 + .02 * dia) * relieve + vec3(.021, .028, .044) * relieve * (1. - dia);
    nub += ciudad * l2 * .12 * oscuro;
    vec3 c = mix(sup, nub, clamp(cn * 1.05, 0., 1.) * .96);

    // Aire delante de la superficie: azul de día, y rojizo en el borde de la noche.
    float f = 1. - max(dot(n, -rd), 0.);
    float rim = f * f * f;
    vec3 aireD = mix(vec3(1., .38, .16), vec3(.22, .47, 1.), smoothstep(-.02, .36, nl));
    float litS = smoothstep(-.2, .3, nl);
    c = mix(c, aireD * .62 * litS, clamp(rim * .9 + .075 * litS, 0., 1.));
    col = c;
  }
  // El disco tapa lo de atrás; el halo se suma sin tapar.
  float al = cob;
  vec3 vis = revelar(mix(halo, col, cob));
  vis += (ign(gl_FragCoord.xy) - .5) / 255.;
  o = vec4(max(vis, 0.), max(al, 0.)) * uOp;
}`;

// ── Nubes ───────────────────────────────────────────────────────────────
// Volumen de verdad: el rayo avanza por un bloque de ruido 3D que va juntando
// luz. Se dibuja en baja resolución (son difusas) y se amplía después.
export const FRAG_NUBES = `${COMUN}
uniform sampler3D uRuido;
uniform float uTecho, uAbre, uAvance, uTapa;
uniform vec2 uDeriva;
uniform float uAnochecer;
uniform float uTranco;   // 1 = pasos normales; más largos en celulares
const int PASOS = 38;
const vec3 LUZ = normalize(vec3(-.66, .30, .46));

// Umbral más alto = menos nube. Al abrirse sube, y los huecos crecen solos.
float densidad(vec3 p, float umbral) {
  vec3 q = vec3(p.xy + uDeriva, p.z - uAvance) * .118;
  float base = textureLod(uRuido, q, 0.).r;
  float arriba = smoothstep(0., 1.5, uTecho + (base - .5) * 4. - p.z);
  float corte = mix(.92, umbral, arriba);
  if (arriba <= 0. || base * 1.25 <= corte) return 0.;   // acá no puede haber nube
  vec4 fino = textureLod(uRuido, q * 2.9 + vec3(.13, .57, .29), 0.);
  float f = base * 1.25 - (fino.g * .62 + fino.b * .38) * .42;
  return clamp((f - corte) * 3.6, 0., 1.) * arriba;
}

// Desfase por píxel en grilla de 4x4. Al ampliar se promedia esa misma grilla
// (FRAG_COMPONER), así el muestreo no deja ninguna trama a la vista.
float grilla(ivec2 p) {
  int x = p.x & 3, y = p.y & 3, v = x ^ y;
  return (float(((v & 1) << 3) | ((y & 1) << 2) | (v & 2) | ((y >> 1) & 1)) + .5) / 16.;
}

void main() {
  vec3 rd = normalize(vec3(vP * uFov, -1.));
  float az = grilla(ivec2(gl_FragCoord.xy));
  // Se despeja primero en el medio y después hacia los bordes.
  float radio = length(vP * uFov / max(uFov.x, uFov.y));
  float umbral = .30 + uAbre * .72 + smoothstep(0., .35, uAbre) * .16 * (1. - smoothstep(0., 1.25, radio));
  // Al salir del centro de la nube, lo de más cerca se vacía primero.
  float cerca = 2.4 * smoothstep(0., .4, uAbre);
  float fin = 10.;
  // Saltea el vacío que hay entre la cámara y la cara de arriba.
  float t = max(.1, (-uTecho - 2.) / -rd.z);
  float trans = 1.;
  vec3 col = vec3(0);
  vec3 cLuz = mix(vec3(.17, .215, .32), vec3(.52, .30, .20), uAnochecer);
  vec3 cSombra = vec3(.017, .023, .041);
  vec3 cCiudad = vec3(.95, .50, .18);

  for (int i = 0; i < PASOS; i++) {
    float dt = (.11 + t * .052) * uTranco;
    float tt = t + dt * az;
    if (tt > fin || trans < .015) break;
    vec3 p = rd * tt;
    float d = densidad(p, umbral) * smoothstep(cerca, cerca + .6 + cerca * .7, tt);
    if (d > .002) {
      float tau = densidad(p + LUZ * .35, umbral) * .55 + densidad(p + LUZ * 1.2, umbral) * 1.25;
      float sol = exp(-tau * 2.7);
      float polvo = 1. - exp(-d * 2.6);
      float alto = clamp((p.z - uTecho) * .17 + 1., 0., 1.);
      // Abajo hay ciudades: la base de la nube se tiñe de ámbar por zonas.
      float pueblo = smoothstep(.52, .74, textureLod(uRuido, vec3(p.xy + uDeriva, 3.) * .037, 0.).r);
      vec3 l = cLuz * sol * (.3 + .7 * polvo) + cSombra * (.5 + .9 * alto) + cCiudad * pueblo * .06 * (1. - alto);
      float a = 1. - exp(-d * dt * 4.2);
      col += trans * a * l;
      trans *= 1. - a;
    }
    t += dt;
  }
  float alfa = 1. - trans;
  // Adentro de la nube no se ve nada más: niebla pareja, con apenas de textura.
  vec3 q = vec3(vP * uFov * 2.2 + uDeriva, -uAvance) * .09;
  float v = textureLod(uRuido, q, 0.).r;
  vec3 niebla = mix(cSombra * 1.5, cLuz * .55, .2 + .5 * v);
  float tapa = clamp(uTapa * (1.25 + .5 * (v - .5)), 0., 1.);
  col += niebla * trans * tapa;
  alfa = mix(alfa, 1., tapa);
  vec3 vis = revelar(col / max(alfa, 1e-3) * 1.25);
  o = vec4(vis * alfa, alfa) * uOp;
}`;

/**
 * Amplía el buffer chico de las nubes (la parte que se usó: `uTam`). Cada píxel
 * promedia un bloque de 4x4 del buffer, todos con el mismo peso: justo la grilla
 * del desfase, que se cancela. Son 9 lecturas porque la placa interpola de a dos.
 *
 * Va sin listas armadas en el lugar, como `vec2[3](a, b, c)`: las placas Mali, que
 * están en muchísimos celulares, rechazan el efecto y se pierde el viaje entero.
 */
export const FRAG_COMPONER = `${CABECERA}
in vec2 vP;
out vec4 o;
uniform sampler2D uCapa;
uniform vec2 uTam;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

// En cada eje, dónde van las tres lecturas y cuánto pesa cada una.
vec3 lugares(float x) { float f = fract(x); return floor(x) + vec3(1. / (2. - f) - 1.5, .5, 1.5 + f / (1. + f)); }
vec3 pesos(float x) { float f = fract(x); return vec3(2. - f, 1., 1. + f) * .25; }

vec4 leer(float x, float y) { return texture(uCapa, min(vec2(x, y), uTam - .5) / vec2(textureSize(uCapa, 0))); }
vec4 fila(vec3 x, float y, vec3 peso) { return leer(x.x, y) * peso.x + leer(x.y, y) * peso.y + leer(x.z, y) * peso.z; }

void main() {
  vec2 p = (vP * .5 + .5) * uTam;
  vec3 x = lugares(p.x), y = lugares(p.y), px = pesos(p.x), py = pesos(p.y);
  vec4 c = fila(x, y.x, px) * py.x + fila(x, y.y, px) * py.y + fila(x, y.z, px) * py.z;
  o = c + vec4(vec3((ign(gl_FragCoord.xy) - .5) / 255.) * c.a, 0.);
}`;

/**
 * Ruido 3D que se repite sin costura. Se genera una sola vez al cargar:
 * R = masas grandes de nube, G y B = detalle cada vez más fino.
 */
export const FRAG_RUIDO = `${CABECERA}
in vec2 vP;
out vec4 o;
uniform float uCapaZ;

uint revolver(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
vec3 azar(vec3 celda, float periodo) {
  uvec3 c = uvec3(mod(celda, periodo));
  uint h = revolver(c.x + 1619u * c.y + 31337u * c.z + 6971u * uint(periodo));
  uint h2 = revolver(h + 0x9e3779b9u), h3 = revolver(h2 + 0x9e3779b9u);
  return vec3(h, h2, h3) / 4294967295.;
}
float gradiente(vec3 p, float per) {
  p *= per;
  vec3 i = floor(p), f = p - i;
  vec3 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  float s = 0.;
  for (int k = 0; k < 8; k++) {
    vec3 e = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    vec3 g = azar(i + e, per) * 2. - 1.;
    vec3 w = mix(1. - u, u, e);
    s += dot(g, f - e) * w.x * w.y * w.z;
  }
  return s;
}
// Distancia a la semilla más cercana, invertida: da bultos redondeados.
float celular(vec3 p, float per) {
  p *= per;
  vec3 i = floor(p), f = p - i;
  float m = 1.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 e = vec3(x, y, z);
    vec3 d = e + azar(i + e + per, per) - f;
    m = min(m, dot(d, d));
  }
  return 1. - sqrt(m);
}
float bultos(vec3 p, float per) { return celular(p, per) * .62 + celular(p, per * 2.) * .26 + celular(p, per * 4.) * .12; }

void main() {
  vec3 p = vec3(vP * .5 + .5, uCapaZ);
  float g = 0., a = .5;
  for (float per = 4.; per < 40.; per *= 2.) { g += gradiente(p, per) * a; a *= .55; }
  float masas = clamp(g * 1.15 + .5, 0., 1.);
  float b = bultos(p, 4.);
  o = vec4(clamp(mix(masas, b, .48) * 1.12 - .02, 0., 1.), bultos(p, 6.), bultos(p, 12.), 1.);
}`;
