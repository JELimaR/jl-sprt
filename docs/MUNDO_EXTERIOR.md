# El mundo exterior: países, economía y demografía

> Proceso externo al deporte. Las instituciones lo **leen** (gente, ingreso,
> estabilidad) pero no lo deciden. Código: `src/World/Polity/` (`Polity.ts`,
> `hingeEvents.ts`). Datos: `data/polities/`.

El mundo es ficticio. Los nombres de los lugares del primer país están en español solo
para simplificar: ni ese país ni ningún otro habla un idioma real, y los nombres se
reemplazarán.

---

## 1. Geografía

Jerarquía: **continente → país (polity) → niveles administrativos → municipio**.

- Cada país declara **sus** niveles y cómo se llaman (`adminLevels`: estado, provincia,
  región; departamento, partido, cantón...). Un país chico puede tener uno solo.
- El **municipio** es la unidad de base (lo que antes era `Town`): la sede de las
  instituciones. Tiene población, superficie y su ruta administrativa (`admin`).
- La **aglomeración** agrupa municipios de una misma ciudad funcional (Gran Valparaíso son
  cinco municipios). Es la escala de la economía local y, más adelante, de la zona de
  influencia de una institución.

Hoy el primer país (`data/polities/polity-01/municipalities.csv`) tiene solo municipios y
aglomeraciones; los niveles administrativos llegan con la generación más grande de
lugares (el CSV acepta columnas extra con la ruta administrativa). Las clases
`GeogEntity` viejas (`World`, `Continent`, `Country`, `S`, `P`, `M`, `Town`) siguen como
estaban.

**Primer país (país de referencia, "de hoy"):** 326 municipios, 8,92 M de habitantes,
517 mil km² (17 hab/km²), 66 aglomeraciones con el 86 % de la gente; la mayor (Gran
Valparaíso, 1,55 M) es 2,3 veces la segunda. Correcciones sobre la versión original: una
fila duplicada (`Colonia Cuesta` tenía los números de `Arenas Viejo`), seis superficies
con un tope de 5600 km², dos superficies repetidas, tres nombres casi iguales
(`El Arenas`, `Arenas Viejo`, `Los Isla del Norte`) y la concordancia de artículos y
adjetivos (`La Almendro` → `El Almendro`, `Colina Viejo` → `Colina Vieja`...).

---

## 2. El país, año a año

Un paso por año (`Polity.step`). Todo nacional salvo el ingreso relativo y la población
de cada municipio.

| Variable | Cómo se mueve |
|---|---|
| **Ingreso por habitante** | Potencial que crece con la tendencia del régimen más el alcance a la frontera mundial (0.02·ln(frontera/ingreso)·estabilidad; por encima de la frontera se frena). Ciclo AR(1) con ruido de 2 % y los golpes de los eventos |
| **Desigualdad (Gini)** | Va hacia la desigualdad estructural del régimen más una joroba del desarrollo (Kuznets: +0.07 en ingresos medios) |
| **IDH** | Va hacia una función del ingreso menos una penalización por desigualdad, a 6 % por año. El índice de ingreso es mitad absoluto (log, con 40 como techo) y mitad relativo a la frontera: un país que quedó atrás no llega al IDH de los ricos solo porque la frontera crezca |
| **Salud** | Sigue solo al ingreso absoluto: la medicina se difunde aunque el país quede atrás. Marca la mortalidad |
| **Estabilidad social** | Va hacia la base del régimen, más con crecimiento, menos con desigualdad, algo más con IDH; los eventos la golpean |
| **Mortalidad** | De 32 a 8 ‰ con la salud; sube hasta 11 ‰ con el envejecimiento de los países muy desarrollados; más la mortalidad de las epidemias y los conflictos |
| **Natalidad** | De 45 a 12 ‰ con el desarrollo (promedio de IDH y salud), hasta 8 ‰ (debajo del reemplazo) con desarrollo muy alto. Tiene memoria: sigue al desarrollo más alto alcanzado, que se olvida a 0.0005 por año, así que si el país se empobrece la natalidad casi no vuelve a subir. Las crisis la bajan hasta 10 %; al terminar una mortandad grande, repunta (+3 ‰ por 6 años). En lo rural se nace un 15 % más; en lo urbano, un 12 % menos. La mortalidad cae antes que la natalidad: de ahí la explosión de población |
| **Migración internacional** | Neta: llega gente con estabilidad, crecimiento y un ingreso cercano a la frontera (los países ricos con natalidad baja se sostienen así); se va con lo contrario y con los conflictos. Entre −8 y +8 ‰ |
| **Ingreso relativo** | Ingreso / frontera. El ingreso absoluto crece sin fin con la frontera (1,5 % por año): para comparar épocas, y para la economía de las instituciones, se usa el relativo |
| **Ingreso local** | Cada municipio, relativo al nacional: prima por tamaño de su aglomeración (más alta con centralización) y un componente propio persistente |
| **Migración interna** | Cada año se mueve una fracción (movilidad) de la diferencia de atracción: ingreso local, tamaño (con centralización > 0 atrae lo grande; con < 0, lo chico) y congestión (exp(−2·parte del país)) |

**Régimen (las tendencias):** crecimiento de tendencia, desigualdad estructural,
centralización, movilidad y estabilidad de base. Tiene una base propia del país y los
corrimientos que dejan los eventos, que se desvanecen con su vida media.

---

## 3. Eventos bisagra

Tasa anual de base corregida por la estabilidad (exp(k·(0.5 − estabilidad))) y más baja
si el mismo evento pasó hace menos de 8 años.

| Evento | Tasa | Desorden | Golpe | Cambio de tendencia (vida media) |
|---|---|---|---|---|
| Crisis económica | 3.5 % | k = 2 | −6 a −15 % del producto, −0.08 a −0.15 de estabilidad | Crecimiento −0.2 a −0.6 pp (12 años) |
| Auge (industrialización o recursos) | 2 % | k = −1 | — | Crecimiento +0.6 a +1.4 pp (20); centralización +0.15 a +0.35, desigualdad +0.01 a +0.04, movilidad (35) |
| Quiebre institucional | 2.5 % | k = 3 | −1 a −5 %, −0.15 a −0.3 de estabilidad | Crecimiento y estabilidad de base abajo (15); centralización arriba (30); apertura −0.1 a −0.2 (25) |
| Conflicto armado interno | 0.6 % | k = 4 | −8 a −20 %, −0.25 a −0.4; mortalidad y emigración extra 2–6 años | Crecimiento −0.4 a −1 pp (20); centralización arriba (20); apertura −0.15 a −0.3 (20) |
| Epidemia | 1.2 % | — | Mortalidad extra 3–12 ‰ por 1–2 años | — |
| Reforma descentralizadora | 1.2 % | k = −1 | +0.04 de estabilidad | Centralización −0.3 a −0.6 (45) |
| Reforma social | 1.5 % | k = −1 | +0.05 | Desigualdad −0.03 a −0.07, estabilidad de base +0.04 (45) |
| Apertura económica | 1.5 % | k = −0.5 | 0 a −3 % | Crecimiento +0.3 a +0.8 pp (20); desigualdad +0.02 a +0.04 (30); apertura +0.15 a +0.3 (30) |
| Revolución del transporte | 1 % | k = −0.5 | — | Movilidad +0.8 a +1.6 pp, crecimiento +0.2 pp, apertura +0.05 (40) |

La **apertura** (0–1, base 0.5) es parte del régimen: cuánto comercia, viaja y mira
afuera el país. Hoy no toca la economía; acelera la llegada de la tecnología y habilita
el mercado internacional (§6). Sus corrimientos se sortean después de los demás de cada
evento, así que agregarla no cambió ninguna corrida del país (verificado: población,
ingreso, Gini y eventos a 2400 idénticos en 6 semillas).

Las crisis se encadenan solas: una crisis baja la estabilidad y eso hace más probables
el quiebre institucional y el conflicto.

---

## 4. Empezar antes que el CSV

El CSV es el país "de hoy". Para empezar la historia antes, `backcastMunicipalities`
lleva a un total y a una parte urbana dados: lo rural conserva su estructura y lo urbano
se comprime (población^0.85, ciudades menos desiguales entre sí). Desde ahí la
simulación sigue su propio camino: no vuelve al CSV.

---

## 5. Lo medido

El escenario de referencia: "hoy" es **2300** (el CSV) y la historia empieza en **2180**
con 2,4 M de habitantes y 40 % urbano, ingreso 3 (frontera 10, que crece 1,5 % por año).
El modelo no depende de la etiqueta del año: el azar de cada año se deriva de los años
transcurridos desde el inicio, así que empezar en 1900 o en 2180 da la misma historia.
Los parámetros se fijaron a ojo para que el resultado se parezca en orden de magnitud a
la historia de países reales; no hay datos con que calibrarlos.

**De 2180 a 2300, 12 semillas:**

| Semilla | Población | Urbana | Primacía | Ingreso | Gini | IDH | Estabilidad | Eventos |
|---|---|---|---|---|---|---|---|---|
| p1 | 10,9 M | 0.90 | 0.07 | 20.0 | 0.44 | 0.48 | 0.48 | 18 |
| a | 16,1 M | 0.96 | 0.07 | 16.3 | 0.39 | 0.42 | 0.57 | 18 |
| b | 13,9 M | 0.92 | 0.10 | 33.2 | 0.42 | 0.55 | 0.63 | 15 |
| c | 17,3 M | 0.96 | 0.07 | 14.9 | 0.44 | 0.37 | 0.55 | 16 |
| d | 9,5 M | 0.85 | 0.09 | 52.5 | 0.44 | 0.84 | 0.36 | 24 |
| e | 13,0 M | 0.91 | 0.09 | 39.0 | 0.42 | 0.67 | 0.67 | 15 |
| f | 15,5 M | 0.95 | 0.07 | 26.9 | 0.39 | 0.53 | 0.63 | 12 |
| g | 20,1 M | 0.97 | 0.06 | 16.7 | 0.41 | 0.38 | 0.60 | 14 |
| h | 10,4 M | 0.87 | 0.07 | 38.7 | 0.37 | 0.70 | 0.70 | 10 |
| i | 12,4 M | 0.88 | 0.13 | 69.6 | 0.44 | 0.87 | 0.70 | 18 |
| j | 11,5 M | 0.88 | 0.12 | 30.8 | 0.42 | 0.59 | 0.61 | 14 |
| k | 12,2 M | 0.88 | 0.16 | 59.1 | 0.41 | 0.81 | 0.69 | 23 |

Referencia del CSV: 8,9 M, 86 % urbana, primacía 0.17. Los países que quedan más pobres
(ingreso 15–17) crecen más, porque su natalidad baja más tarde. La población final
depende del escenario: para que el país de 2300 se parezca al CSV, se empieza con menos
gente.

La semilla p1, década a década: la mortalidad baja de 26 a 8 ‰ entre 2190 y 2250; la
natalidad sigue en 42–45 ‰ hasta 2210 y baja a 16 ‰ en 2300. La población se multiplica
por 4,5. Es un país inestable: crisis y quiebres institucionales en 2218, 2248–2249 y
2263–2265, y un conflicto armado en 2270 (la estabilidad cae a 0.02, se va el 1,4 % de la
población en un año y la centralización sube a 0.61); después, dos reformas
descentralizadoras (2273, 2291) la bajan a −0.09.

**280 años más (hasta 2580, cuatro semillas):** el país no se estanca ni explota. Hay
entre 42 y 61 eventos en 400 años, que siguen moviendo la estabilidad, la desigualdad y
la centralización. La población de los países ricos queda estable o baja despacio
(natalidad 8 ‰, mortalidad 11 ‰, compensada en parte por la inmigración): en 2560, entre
9,2 y 15,4 M, con picos de 11,6 a 19,9 M. El ingreso relativo, después de 2300, se mueve
entre 0.27 y 1.23.

**Lo que se corrigió al medir:**
- Primera versión: la población se multiplicaba por 10 (el IDH subía muy lento y la
  natalidad quedaba alta) y la capital llegaba al 62 % del país en una semilla (auges que
  se sumaban sin techo). Se agregó un IDH que sigue más al ingreso, menos fecundidad
  urbana, freno por encima de la frontera, la centralización saturada (tanh) y la
  congestión por parte del país.
- Mirando 400 años: todo se estancaba unos 150 años después del inicio (IDH en 0.93, natalidad en el
  piso de 12 ‰) y un país que quedaba atrás tenía IDH de rico porque la frontera crecía.
  Se agregó la natalidad debajo del reemplazo, la inmigración hacia los ricos, el IDH
  mitad relativo, la salud separada del IDH (la mortalidad de los pobres cae con la
  medicina importada) y la memoria de la natalidad.

---

## 6. Tecnología, comunicación y globalización

Código: `src/World/Technology/technology.ts`; el acceso de cada país lo lleva `Polity`
(`technology`, y en los indicadores `technology` y `worldTechnology`).

En 2220 nadie veía los partidos anteriores de su rival ni tenía con qué analizarlos, ni
iba a buscar jugadores al otro lado del océano. Eso no es un guion con fechas: el mundo
**inventa** cuando el ingreso de la frontera mundial cruza un umbral, y cada país
**recibe** lo inventado con atraso.

**Tres ejes** (0–1, la parte de sus hitos que ya existe; cada hito se completa entre su
umbral y 1.25 veces el umbral, ≈ 15 años):

| Eje | Hitos (umbral de la frontera) | Con frontera 10 en 2180 y +1.5 %/año |
|---|---|---|
| Medios | radio (14.5), televisión (22.8), grabación de video (33), internet (48) | ~2205, ~2235, ~2260, ~2285 |
| Transporte | motor (12.5), aviación comercial (21), aviación masiva (28.5) | ~2195, ~2230, ~2250 |
| Datos | estadística básica (8), análisis de video (35.6), datos por computadora (41.5), seguimiento (56) | ya está, ~2265, ~2275, ~2295 |

**Llegada a cada país:** cada año el acceso se acerca a lo inventado una fracción
0.15 · (0.3 + 0.7·apertura) · (0.4 + 0.6·min(1, ingreso relativo / 0.6)): 0.15 para uno
rico y abierto (vida media ~4 años), 0.018 para uno pobre y cerrado (~38 años). Nunca
pasa lo inventado. Al empezar, el país tiene lo inventado × (0.5 + 0.5·min(1, ingreso
relativo / 0.6)).

**Lo que acota:**

- **Lo que se sabe del rival** (jl-sprt-core `IInformationAccess`, lo fija `SportWorld`
  en los cuerpos técnicos de la institución al registrar su dirigencia y al abrir cada
  temporada):
  - partidos anteriores del rival que se pueden estudiar: 1 + 19·suave(medios, 0.45,
    0.95), redondeado. Sin grabación, 1 (el que se vio); la televisión agrega poco; la
    grabación, casi todo; 20 con internet;
  - techo de la calidad de la información del rival: 0.25 + 0.45·medios + 0.3·datos.
- **Alcance del scouting** (hasta que haya coordenadas): la propia aglomeración sin
  transporte a motor (transporte < 0.2), el país, el continente (≥ 0.55, aviación
  comercial), el mundo (≥ 0.85, aviación masiva). `SportWorld.scoutingRangeFor`.
- **Prácticas:** el análisis del rival necesita medios ≥ 0.3 (algo de televisión); el
  scouting, transporte ≥ 0.2; el mercado internacional, transporte ≥ 0.4 y apertura
  ≥ 0.3. `SportWorld.isPracticeAllowed`; lo usan las decisiones de adopción (paso 7).

Umbrales, pesos y velocidades fijados al diseñar (los hitos caen cerca de las fechas del
mundo real corridas 280 años); no hay datos con que calibrarlos.

**Lo medido** (país del CSV hacia atrás a 2180, 12 semillas, 2180–2300; mediana y
rango del primer año):

| País | Televisión (medios ≥ 0.45) | Video (≥ 10 partidos) | Scouting continental | Scouting mundial | En 2300: partidos / techo / apertura |
|---|---|---|---|---|---|
| Por defecto (ingreso 0.3 de la frontera, apertura 0.5) | 2263 (2258–2271) | 2285 (2279–2293) | 2251 (2248–2259) | 2270 (2266–2283) | 15–19 / 0.79–0.87 / 0.27–0.80 |
| Rico y abierto (0.6, 0.8) | 2256 (2254–2262) | 2278 (2277–2285) | 2246 (2245–2250) | 2265 (2264–2270) | 19–20 / 0.86–0.89 / 0.57–1 |
| Pobre y cerrado (0.12, 0.2) | 2271 (2266–2279) | 2295 (2288–nunca) | 2260 (2255–2267) | 2285 (2273–nunca) | 9–18 / 0.70–0.83 / 0–0.47 |

Lo inventado en el mundo: 2210 medios 0.06, transporte 0.33; 2240 medios 0.31,
transporte 0.59; 2260 medios 0.5, transporte 0.91; 2280 medios 0.75, datos 0.56; 2300
medios 1, datos 0.81. El país pobre y cerrado llega a la grabación de video 10 a 20 años
después que el rico; en algunas semillas, no llega antes de 2300.


**En el partido** (handball, nivel 45, entrenador 70 y analista 80 en los dos equipos,
cancha neutral, 1000 partidos; el rival con acceso moderno; jl-sprt-match
`calibration/handball.ts`, opción `information`):

| Acceso del local (partidos, techo) | Gana | Empata |
|---|---|---|
| Época temprana (1, 0.33) | 43.1 % | 5.7 % |
| Televisión (2, 0.55) | 48.3 % | 4.3 % |
| Video (13, 0.71) | 49.9 % | 4.9 % |
| Moderna (sin límite) | 49.9 % | 4.9 % |
| No estudia al rival | 38.3 % | 4.8 % |

El error de cada porcentaje es ≈ 1.6 pp. Con lo que se sabía en la época temprana se
pierde más de la mitad de lo que vale estudiar al rival (−6.8 pp de −11.6). La
televisión ya recupera casi todo y desde la grabación de video el techo no muerde (este
cuerpo técnico no llega a 0.71). Lo que pesa es el techo de calidad: en esta medición
cada partido usa cuerpos técnicos nuevos, sin partidos anteriores, así que el límite de
partidos no se ve; y en el mundo, inferir el estilo del rival vale ≈ 0 (jl-sprt-match
`docs/ESTILO.md`), así que tampoco se espera mucho de él.

**Falta:** que la apertura toque la economía (alcance a la frontera, desigualdad); que
los medios muevan la popularidad (hoy la llegada a un medio masivo es un evento del
deporte sin relación con la tecnología); el mercado internacional de jugadores (etapa 3)
y la distancia real cuando haya coordenadas.

---

## 7. Lo que falta

- **Varios países y continentes**, con migración entre ellos (hoy la internacional es un
  número neto contra un exterior sin modelo) y una frontera mundial que no sea exógena.
- **Niveles administrativos** del primer país (con la generación grande de lugares).
- **Edad:** la base de talento necesita cuántos chicos hay de cada edad. Con natalidad y
  mortalidad alcanza una aproximación (nacidos de hace N años por supervivencia).
- **Conexión con el mundo deportivo:** que `SportWorld` avance el país al cerrar cada
  temporada y que la gestión lea población, ingreso local y estabilidad (masa social,
  base de talento, popularidad).
- **Economía regional:** hoy un shock es nacional; un auge de recursos podría ser de una
  región.
- **Edad de la población:** el envejecimiento hoy es un término fijo de la mortalidad;
  con estructura de edades saldría solo.
