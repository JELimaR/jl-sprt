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
| Quiebre institucional | 2.5 % | k = 3 | −1 a −5 %, −0.15 a −0.3 de estabilidad | Crecimiento y estabilidad de base abajo (15); centralización arriba (30) |
| Conflicto armado interno | 0.6 % | k = 4 | −8 a −20 %, −0.25 a −0.4; mortalidad y emigración extra 2–6 años | Crecimiento −0.4 a −1 pp (20); centralización arriba (20) |
| Epidemia | 1.2 % | — | Mortalidad extra 3–12 ‰ por 1–2 años | — |
| Reforma descentralizadora | 1.2 % | k = −1 | +0.04 de estabilidad | Centralización −0.3 a −0.6 (45) |
| Reforma social | 1.5 % | k = −1 | +0.05 | Desigualdad −0.03 a −0.07, estabilidad de base +0.04 (45) |
| Apertura económica | 1.5 % | k = −0.5 | 0 a −3 % | Crecimiento +0.3 a +0.8 pp (20); desigualdad +0.02 a +0.04 (30) |
| Revolución del transporte | 1 % | k = −0.5 | — | Movilidad +0.8 a +1.6 pp, crecimiento +0.2 pp (40) |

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

El primer país desde 1900 con 2,4 M de habitantes y 40 % urbano, ingreso 3 (frontera
10, que crece 1,5 % por año). Los parámetros se fijaron a ojo para que el resultado se
parezca en orden de magnitud a la historia de países reales; no hay datos con que
calibrarlos.

**Hasta 2020, 12 semillas:**

| Semilla | Población | Urbana | Primacía | Ingreso | Gini | IDH | Estabilidad | Eventos |
|---|---|---|---|---|---|---|---|---|
| p1 | 14,3 M | 0.94 | 0.07 | 27.4 | 0.42 | 0.54 | 0.50 | 18 |
| a | 10,6 M | 0.85 | 0.11 | 20.4 | 0.45 | 0.50 | 0.29 | 16 |
| b | 11,2 M | 0.86 | 0.17 | 69.2 | 0.41 | 0.87 | 0.78 | 14 |
| c | 15,7 M | 0.95 | 0.07 | 18.4 | 0.37 | 0.43 | 0.76 | 20 |
| d | 16,0 M | 0.95 | 0.09 | 29.5 | 0.41 | 0.54 | 0.65 | 12 |
| e | 14,7 M | 0.92 | 0.11 | 40.8 | 0.38 | 0.67 | 0.73 | 13 |
| f | 10,3 M | 0.85 | 0.12 | 50.2 | 0.42 | 0.81 | 0.69 | 11 |
| g | 9,7 M | 0.83 | 0.11 | 53.5 | 0.37 | 0.87 | 0.66 | 12 |
| h | 9,5 M | 0.87 | 0.07 | 38.0 | 0.38 | 0.72 | 0.60 | 17 |
| i | 7,6 M | 0.78 | 0.16 | 26.7 | 0.42 | 0.63 | 0.19 | 18 |
| j | 10,6 M | 0.87 | 0.15 | 59.2 | 0.31 | 0.91 | 0.77 | 18 |
| k | 11,4 M | 0.87 | 0.13 | 33.2 | 0.40 | 0.63 | 0.69 | 8 |

Referencia del CSV: 8,9 M, 86 % urbana, primacía 0.17. La población final depende del
escenario: para que el país "de hoy" se parezca al CSV, se empieza con menos gente.

La semilla p1, década a década: la mortalidad baja de 25 a 8 ‰ entre 1910 y 1980; la
natalidad sigue en 38–44 ‰ hasta 1960 y baja a 13 ‰ en 2020. Por eso la población se
multiplica por seis. En los años 20 se encadenan crisis económica, quiebre institucional,
conflicto armado y epidemia (la estabilidad cae a 0.19 en 1930 y la centralización sube
a 0.69); en los 50 y 60, dos reformas descentralizadoras y una social bajan la
centralización a −0.19.

**Hasta 2300 (cuatro semillas):** el país no se estanca ni explota. Los eventos siguen
(42 a 55 en 400 años) y mueven la estabilidad, la desigualdad y la centralización. La
población de los países ricos queda estable o baja despacio (natalidad 8 ‰, mortalidad
11 ‰, compensada en parte por la inmigración): en 2280, entre 5,6 y 14 M. El ingreso
relativo queda entre 0.7 y 1.2.

**Lo que se corrigió al medir:**
- Primera versión: la población se multiplicaba por 10 (el IDH subía muy lento y la
  natalidad quedaba alta) y la capital llegaba al 62 % del país en una semilla (auges que
  se sumaban sin techo). Se agregó un IDH que sigue más al ingreso, menos fecundidad
  urbana, freno por encima de la frontera, la centralización saturada (tanh) y la
  congestión por parte del país.
- Mirando hasta 2300: todo se estancaba después de 2050 (IDH en 0.93, natalidad en el
  piso de 12 ‰) y un país que quedaba atrás tenía IDH de rico porque la frontera crecía.
  Se agregó la natalidad debajo del reemplazo, la inmigración hacia los ricos, el IDH
  mitad relativo, la salud separada del IDH (la mortalidad de los pobres cae con la
  medicina importada) y la memoria de la natalidad.

---

## 6. Lo que falta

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
