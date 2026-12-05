# Plan — Gestión deportiva de las instituciones

> Objetivo: que una institución **administre** sus equipos (todas las categorías), sus
> personas y sus recursos temporada tras temporada, con decisiones tomadas por quien la
> dirige y con lo que esa persona estima (no con los valores reales), y que esas decisiones
> se noten en el rendimiento.
>
> Marco conceptual: `docs/managment.md` (sistemas de gestión de cada tipo de organización)
> y `jl-sprt-core/docs/TEO/RespGPT_Gestion.md` (sistema institucional y de soporte del
> rendimiento). Este plan baja esos marcos a piezas implementables, empezando por lo que
> más pesa en lo deportivo.

---

## 0. La separación que guía todo

Del marco (`RespGPT_Gestion.md` §9–10):

- **Sistema institucional** (la entidad: `Institution`): objetivos, decisiones, personas,
  contratos, presupuesto.
- **Sistema de soporte**: instalaciones, servicios (médico, preparación física,
  análisis), equipamiento. Convierte recursos en condiciones para entrenar y competir.
- **Sistema deportivo competitivo** (cada `Team`): lo que ya modelan core y match
  (jugadores, colectivo, organización, cuerpo técnico, partido).

La gestión **no entra** en el modelo competitivo: actúa sobre él desde afuera, cambiando
sus entradas (quiénes están en cada plantel, quién los dirige, con qué instalaciones y
servicios entrenan). Y lee sus salidas (resultados, evolución de los jugadores, lesiones)
para decidir.

Solo instituciones y federaciones gestionan equipos (`managment.md` §1). Este plan es
para las **instituciones**; las selecciones de las federaciones van al final.

---

## 1. Lo que ya existe

| Pieza | Dónde | Qué hace hoy |
|---|---|---|
| Institución con un team por categoría, sede, colores y kits | `jl-sprt` `Institution` | Agrupa los teams; `trainingFacilities` (0–1) y `coordination` (0–1) como datos |
| Instalaciones | core `A_Team.trainingFacilities` (del dueño) | Un número que entra en el entrenamiento |
| Cuerpo técnico por team | core `TechnicalStaff` (entrenador principal, analista, preparador físico), match por deporte | Convoca, decide, planifica, observa y estima, gestiona el riesgo de lesión. Sus capacidades y perfiles (atención, sesgos, estilo) ya existen |
| Categorías y reglas de edad (S13 a la mayor, reserva S23 con cupo de mayores) | core (`CATEGORIES`, `overAgeQuota`, `isValidCategorySquad`), `EDADES.md` | Reglas; nadie las administra |
| Ciclo de vida del jugador (edad, curva, lesiones, formación) | core y match | Completo |
| Simulación de club de 50 temporadas | match `simulation/clubSimulation.ts` | **Herramienta**, no modelo: el club elige con capacidades reales, no hay presupuesto ni contratos, el mercado es un generador. Pero ya contiene la lógica de pasar de categoría, jugar para arriba, completar con la cantera o el mercado, dejar libres, retirarse |
| Mundo y temporadas | `jl-sprt` `SportWorld` (`closeSeason`) | Paso explícito entre temporadas: el lugar natural para las decisiones de gestión de fin de año |

---

## 2. Decisiones (tomadas)

El detalle está en `docs/GESTION.md` §1.

| # | Decisión |
|---|---|
| G1 | Las **instituciones** las gestiona la simulación primero. Toda decisión pasa por un decisor con entrada y salida fijas, para que después una persona pueda tomar una institución desde la app |
| G2 | Deciden **personas** (presidente, director deportivo, entrenador), no la institución en abstracto |
| G3 | Deciden con lo que **estiman**, con **sesgos** y con **personalidad** (compromiso con su libreto, paciencia, aversión al riesgo, apertura a lo nuevo), como el cuerpo técnico |
| G4 | **Economía desde el principio**, y el modelo tiene **época**: se simula una historia en la que cada deporte evoluciona (profesionalismo, preparación física, medicina, análisis, captación); el estándar de formación, y con él los generados, cambia con ella |
| G5 | La gestión es **independiente del deporte** y vive en **jl-sprt**; lo que depende del deporte lo aporta cada perfil de match como datos |
| G7 | El mundo es **ficticio**: la historia de cada deporte emerge de la simulación, no sigue la real |
| G6 | Se valida con **tendencias** reales por deporte, sin reglas estrictas: un plantel joven puede ganarle a uno experimentado |

---

## 3. Etapas

> Cada etapa termina con tests, la suite completa y una corrida de la simulación de club
> (al menos fútbol y handball) documentada.

**Etapa 0 — Diseño. Hecha.** Decisiones G1–G6 y el modelo en `docs/GESTION.md`: las tres
capas, la época (frontera por deporte y adopción por institución), las personas que
deciden, la información, las decisiones de cada momento, la economía y la validación.
Quedan preguntas abiertas en su §9 (ritmo de la época, estado inicial, registro de
personas, qué ve la app).

**Etapa 0.5 — Mundo exterior (`docs/MUNDO_EXTERIOR.md`). Base hecha.** País (polity)
con economía, desigualdad, IDH, estabilidad social, demografía por municipio (transición,
migración interna con centralización o descentralización, migración internacional) y
eventos bisagra que cambian las tendencias. El primer país, desde un CSV de municipios.
Falta: varios países, niveles administrativos, estructura de edades y conectarlo a
`SportWorld` (paso anual al cerrar la temporada) para que la gestión lo lea.

**Etapa 1 — Personas que deciden, época y planteles de la institución.**
- **Paso 1, hecho: cerrar → decidir → abrir.** `SportWorld.closeSeason` se separó en
  `endSeason` (rankings, ascensos y descensos, los países avanzan hasta el año que
  cerró), `decideSeason` (cada institución, en orden de id, le pide acciones a su
  decisor y el mundo las aplica con el aplicador registrado de cada tipo; todo queda en
  `managementLog`) y `openNextSeason`. Las fases se validan. Por defecto el decisor es
  pasivo, así que nada cambia para quien usa `closeSeason`. Código:
  `src/World/Management/SeasonDecision.ts`.
- **Paso 2, hecho: estado del deporte por país** (`src/World/Sport/SportState.ts`).
  Popularidad logística hacia un techo = atractivo del deporte × ocio (ingreso) ×
  ciudad, más lenta con poca estabilidad; baja si el techo baja. Seis prácticas
  genéricas con la parte de las instituciones del país que adoptó cada una y una
  madurez pesada por deporte. Avanza con el país al cerrar la temporada. Con el primer
  país desde 2180 (atractivo 0.3, popularidad inicial 0.02, sin moda ni eventos), llega a
  la mitad del techo hacia 2220–2230 y a casi todo hacia 2270–2280 en las cuatro semillas
  medidas. El perfil
  por deporte hoy es uno por defecto en jl-sprt; los de cada deporte van en match.
  Después, mirando 400 años: competencia entre los deportes del país, moda y eventos del
  deporte (la popularidad ya no se congela); en el país, natalidad debajo del reemplazo,
  inmigración hacia los ricos, IDH mitad relativo a la frontera, salud separada (marca la
  mortalidad) y memoria de la natalidad (`MUNDO_EXTERIOR.md` §5).
- **Paso 3, hecho: formación según la época** (jl-sprt-match `docs/EPOCA.md`;
  jl-sprt `src/World/Sport/formationEra.ts`). Los generadores aceptan una época
  (volumen y método, 0–1): un jugador formado en un deporte poco desarrollado pierde
  hasta 10 puntos en lo físico entrenable, 8 en lo técnico, 6 en lo cognitivo, 4 en lo
  madurativo y 3 en lo psicológico (no en lo constitutivo), y su formación tiene menos
  horas. `formationEraOf` la saca del estado del deporte: volumen con la popularidad y el
  profesionalismo; método con la preparación física, la medicina y el análisis. Con el
  mismo nivel nominal, un plantel de handball de la época temprana le gana el 12 % de
  los partidos a uno moderno (uno moderno con 5 puntos menos, el 17 %).
- **Paso 4, hecho: personas que deciden** (`src/World/Management/Directors.ts`).
  Presidente y director deportivo con capacidades, juicio (sesgos por familia, edad y
  origen; peso de la última temporada) y personalidad (compromiso con su libreto,
  paciencia, aversión al riesgo, apertura), generados con su propio azar; estiman una
  capacidad con su sesgo y un ruido que baja con su capacidad de evaluar. El mundo
  registra la dirigencia de cada institución, las personas y los cargos (con sus
  temporadas); `appoint-director` y `dismiss-director` son acciones de gestión. Sin
  profesionalismo en el deporte del país no hay director deportivo. Falta: el retiro y
  el mercado de dirigentes (personas que pasan de una institución a otra).
- **Paso 4b, hecho: tecnología, comunicación y globalización**
  (`src/World/Technology/technology.ts`; `MUNDO_EXTERIOR.md` §6). El mundo inventa por
  umbrales de la frontera mundial (medios, transporte, datos); cada país lo recibe más
  rápido cuanto más rico y abierto (la apertura es parte nueva del régimen del país, la
  mueven la apertura económica, los quiebres y los conflictos). El cuerpo técnico estudia
  solo los últimos partidos del rival que sus medios le dejan ver, con un techo de
  calidad (jl-sprt-core `IInformationAccess`; lo usan los motores de fútbol, handball y
  3x3); el scouting llega a la ciudad, al país, al continente o al mundo según el
  transporte; el análisis del rival, el scouting y el mercado internacional necesitan su
  tecnología. Falta: que la apertura toque la economía y que los medios muevan la
  popularidad.
- **Paso 5, hecho: economía mínima** (`src/World/Management/Economy.ts`; `GESTION.md`
  §7.1). Reputación reciente y tradición desde los resultados; masa social desde la
  población de la ciudad × la popularidad del deporte, compartida entre las
  instituciones de la ciudad, más una parte nacional que se concentra en las grandes;
  ingresos por seguidor según el profesionalismo y el ingreso local; presupuesto
  (plantel, cantera, funcionamiento) con la acción `set-budget`, deuda limitada a la
  mitad de los ingresos; montos también en ingresos por habitante del país. Medido de
  2180 a 2300: nadie quiebra ni acumula sin límite; la concentración de títulos depende
  de cuánto pese el presupuesto en la cancha (pasos 6 y 7).
- **Paso 6, hecho: planteles de todas las categorías** (`src/World/Management/Squads.ts`,
  `squadRenewal.ts`; `GESTION.md` §6.1). La lógica de la simulación de club en el
  dominio, decidiendo con lo que estiman el cuerpo técnico de cada categoría y quien
  decide lo deportivo (con su ruido y sus sesgos). El mercado (generado hasta la etapa 3)
  mejora con el gasto en plantel y tiene más candidatos con más alcance de scouting; la
  cantera mejora con el gasto en cantera y sigue la época de formación. El mundo pone al
  día a los equipos de las instituciones con dirigencia al abrir y cerrar cada temporada.
  Medido en handball: la primera queda 0.7–1 punto debajo de la armada con los valores
  reales; con estimaciones se ficha tres veces más (maldición del ganador). Falta: la
  reserva dentro de la temporada.
- **Paso 7, hecho: aparición y difusión de prácticas** (`src/World/Sport/practiceDiffusion.ts`,
  `src/World/Management/practices.ts`, `practiceDecider.ts`; `GESTION.md` §3.1). En
  cada país, cada práctica se difunde como una innovación (Bass), con una compuerta de la
  época: el dinero del deporte para el profesionalismo; el profesionalismo, la salud, los
  medios, el transporte y la apertura para las demás. Cada institución con dirigencia
  adopta por su cuenta según la apertura y el compromiso de quien decide y su plata,
  paga sus prácticas con el rubro funcionamiento y reparte el presupuesto según la
  persona: los tercos ponen más en el plantel (más todavía si son ricos) y no invierten
  en infraestructura. Las prácticas dan las instalaciones de entrenamiento, el método de
  formación de su cantera y cuántos candidatos ve del mercado. Medido: un deporte se
  profesionaliza en unos 20 años (2235–2254 en el país por defecto; medio siglo antes o
  después según riqueza y apertura); las abiertas adoptan 3–7 años antes que la mitad del
  país, las tercas llegan tarde o nunca (2 prácticas e instalaciones 0.5 contra ≈ 6 y
  0.75). Falta: que el reparto distinga a la terca rica de la pobre (hoy topan los pisos).
- **Paso 8, hecho (primera validación)** (`src/World/Validation/managedClubSimulation.ts`;
  `GESTION.md` §8.1). La simulación de club con los planteles del modelo, en handball y
  fútbol, con cuatro dirigencias. Decidir con estimaciones cuesta ≈ 0.7 puntos de nivel
  en la primera en todas las semillas; entre una dirigencia hábil y una terca no hay
  diferencia que se repita (la terquedad evita la maldición del ganador y pierde el
  mercado). La rotación con estimaciones se parece a la real; hay demasiada cantera en la
  primera y planteles algo viejos porque el mercado generado es débil. Para esto, la
  personalidad entra en los planteles: el compromiso escala la ventaja de los que ya
  estaban y la aversión al riesgo prefiere a los veteranos.
- **Época:** el estado de cada deporte (popularidad y prácticas), con aparición y
  difusión endógenas, sin guion; las prácticas de cada deporte las declara su perfil.
  Las horas de formación de los generados pasan a depender de la época.
- **Personas:** presidente y director deportivo con capacidades, juicio y personalidad
  (G2, G3), generados como los entrenadores; su paso por la institución queda en la
  historia.
- **Economía mínima** (G4): masa social, ingresos y gastos por temporada en una unidad
  propia escalada por la época; lo que se gasta en cantera y en planteles sale de ahí.
- **Planteles de todas las categorías:** llevar al dominio la lógica que hoy vive en la
  herramienta de simulación (quién sube por edad y por nivel estimado, quién juega para
  arriba, quién queda libre, quiénes completan la reserva con el cupo de mayores, cuántos
  chicos entran a la escuela) y, dentro de la temporada, la reserva como lugar para
  sumar minutos y la fuente cuando faltan en la primera.
- Resultado: la simulación de club usa el modelo en lugar de su lógica propia; medir
  cuánto pierde el decisor realista frente al perfecto y cuánto vale una dirigencia hábil
  contra una terca.

**Pedidos de diseño posteriores a la etapa 1:**
- **Hecho: los medios y el "ambiente" sesgan las decisiones** (`src/World/Management/mediaAmbience.ts`;
  `GESTION.md` §5.1). Cada jugador tiene una fama en la prensa (no sigue a lo que vale)
  que quien decide suma a lo que estima según su susceptibilidad, los medios del país, la
  visibilidad de la categoría y lo vistoso de cada capacidad; cada institución tiene una
  expectativa y una racha, y la presión (racha bajo lo esperado, amplificada por los
  medios) hace pesar más la fama y empuja al impaciente a fichar. Medido en handball con
  medios 0.75: un susceptible al extremo pierde 1.1 puntos de nivel y 12 de puntos contra
  uno inmune, ficha 5.7 por temporada contra 3.5 y usa menos la cantera.
- **La dirección tiene que pesar mucho**, en la gestión y en los cuerpos técnicos. La
  primera validación (paso 8) muestra que hoy casi no pesa: es un objetivo explícito
  para las etapas 2 y siguientes (decidir el staff, paciencia con el entrenador, el
  presupuesto en el bucle), y se mide igual que en el paso 8.
- **Los tercos con plata compran de más y no invierten en infraestructura:** hecho en el
  paso 7 (reparto del presupuesto según la persona).

**Etapa 2 — Personas del staff (recursos humanos).** Contratar y despedir entrenadores,
analistas y preparadores físicos por categoría; un mercado de staff (personas generadas
con perfiles); evaluación del entrenador por resultados contra lo esperado (el
director tiene una expectativa de la temporada); duración de los ciclos. Referencia:
permanencia media de los entrenadores en las ligas reales.

Pasos (el objetivo de fondo: que la dirección pese, en la gestión y en los cuerpos técnicos):
- **Paso 1, hecho: entrenadores como personas y su contratación** (`src/World/Management/Coaches.ts`,
  `coachDecider.ts`; jl-sprt-match `createCoachingStaff`; `GESTION.md` §6.2). Cada
  entrenador principal es una persona del mundo (su perfil y su estilo salen de su id) con
  un contrato por categoría. Al vencer el contrato o al retirarse el entrenador, quien
  decide lo deportivo compara al que está (lo conoce mejor; más continuidad según su
  compromiso) con los candidatos de un mercado generado (más y mejores para la primera y
  para quien más gasta) y renueva o contrata; el contrato dura según su paciencia. Estima a
  los entrenadores con el ruido de su capacidad de evaluar y, al de la primera, con la fama
  que le dan los medios. Un cuerpo técnico nuevo no sabe nada del plantel ni de los rivales.
  Medido en handball (el club elige y las rivales tienen entrenadores fijos de nivel 50):
  la dirigencia hábil saca 59 % de los puntos y la terca 55 %, la hábil queda arriba en las
  tres semillas (con valores reales, 67 %; con entrenadores fijos, 49 %). El principal casi
  no pesa en la formación. Falta: que los buenos entrenadores se vayan a instituciones más
  grandes (hoy, en las formativas, se acumula el mejor que pasó).
- **Paso 2, hecho: evaluación, despido, proyectos, contratos y mercado de entrenadores**
  (`GESTION.md` §6.1 contratos de jugadores, §6.2). Lo pedido después: los contratos no son
  por temporada (el de la primera dura lo que el proyecto que se arma con el entrenador; los
  jugadores tienen contratos negociados, de 1 a 5 temporadas) y puede haber despidos
  anticipados (revisión a mitad de temporada). Medido: de la dirigencia impaciente a la
  hábil, 44 % a 59 % de los puntos; las rivales duran 2.5 temporadas en la primera; los
  despidos son pocos (10 % de las salidas): falta calibrar el umbral. Falta: la revisión de
  mitad de temporada en el calendario del mundo (hoy la llama la simulación de club) y que
  el jugador elija su contrato (etapa 3). Lo que se diseñó:
  - *Expectativa:* al empezar la temporada, quien decide estima la fuerza de su primera y
    la de las demás del país (con su ruido) y espera el puesto que eso da. Al cerrar, el
    resultado contra lo esperado se acumula en una evaluación del entrenador con la
    memoria de quien decide (`recency`).
  - *Despido:* si la evaluación cae debajo de un umbral. El umbral sube con la paciencia de
    la persona (un presidente la tiene más que otro), con un proyecto (un plan de
    desarrollo hace que los malos resultados de corto plazo pesen menos) y con el **costo
    del despido** (lo que queda del contrato, pagado de la caja); baja con la presión del
    ambiente. Versión mínima del proyecto: quien decide lo fija según su capacidad de
    planificar, con un horizonte; la etapa 6 lo completa. Despidos dentro de la temporada:
    después.
  - *Salario del entrenador* (para el costo): una parte de los ingresos al firmar, mayor en
    la primera. Hasta la etapa 4 no se descuenta del presupuesto; solo el despido toca la caja.
  - *Mercado entre instituciones:* los candidatos de una vacante incluyen a los
    entrenadores libres (despedidos, sin renovar), a los de otras instituciones del país
    cuyo contrato vence, y a los de las otras categorías de la propia institución (ascenso
    interno), además de los generados (los que recién empiezan). Las vacantes se cubren de
    la institución más atractiva a la menos (reputación × categoría); el entrenador acepta
    si el lugar nuevo es claramente mejor que el que tiene. El que se va abre una vacante,
    que su institución cubre en la misma ronda de decisiones. Así los buenos suben solos.
  - Referencia: permanencia media de los entrenadores en las ligas reales.
- **Paso 2b, hecho: observar el rendimiento (con sesgos)** (`GESTION.md` §6.3). Lo que se cree
  sigue la mejora típica de la edad (aprendida de los jugadores del mundo). Medido: la
  realista gana 3 puntos y la impaciente 5; la hábil, nada. Falta: la visibilidad por puesto,
  y que las formativas jueguen partidos en la simulación de club (sin minutos se las ve poco).
  Los minutos salieron de lo que ya registran los motores (sin cambios en jl-sprt-match).
  Lo que se diseñó: Hoy los jugadores se estiman desde sus
  capacidades con un ruido nuevo cada temporada, sin memoria ni relación con lo que se ve
  en los partidos. Pasa a ser: cada temporada, quien observa ve el rendimiento de cada
  jugador con un ruido que baja con los minutos jugados y con lo visible de su puesto, y
  actualiza una creencia persistente (por jugador y por institución, bayesiana): el que
  juega mucho y hace años se conoce bien; el suplente, el juvenil y el de otro club, poco.
  Sesgos al leer el rendimiento: halo (al equipo le fue bien, todos parecen mejores),
  visibilidad por puesto (el goleador se ve, el defensor no), recencia (`recency`),
  confirmación (el terco actualiza lento) y autoservicio (sus fichajes le parecen buenos).
  Necesita de jl-sprt-match los minutos por temporada de cada jugador.
- **Paso 3, hecho: ayudantes** (`GESTION.md` §6.4). Asistente con el entrenador de la
  primera; preparador físico y analista de la institución, según sus prácticas. Medido: sin
  preparador ni analista (con rivales que los tienen), el club pierde 9 puntos con los
  valores reales y 18 como la realista. Con ayudantes, la terca queda arriba de la hábil:
  la dirección pesa todavía menos (pendiente). Lo que se diseñó: Preparador físico, analista y asistente por categoría, según las
  prácticas de la institución (preparación física, análisis del rival) y el rubro
  funcionamiento.
- **Paso 4, hecho en handball: validación** (`GESTION.md` §8.2). La primera medición mostró
  que la "terca" ganaba por no fichar (maldición del ganador): se agregó la cautela con lo
  que no se conoce y se separaron terquedad y lealtad. Después, evaluar bien suma 4.6
  puntos, no ser terco 3.1, la paciencia 7.3 y la lealtad resta 5.0 (todavía sin química);
  la hábil queda a 0.6 de quien ve todo. Falta: más semillas y los otros deportes.
  Lo que se diseñó: Con entrenadores, despidos y ayudantes: cuánto separa a una
  dirigencia hábil de una terca, y la permanencia media contra la real.

**Etapa 3 — Mercado de jugadores entre instituciones.** Pases entre instituciones del
mundo y jugadores libres: valoración estimada, interés de las dos partes, el jugador
elige (nivel del club, minutos que espera). Contratos con duración (el salario llega en la etapa 4):
vencen, se renuevan o el jugador se va libre. El mercado deja de ser un generador.
Diseño en `GESTION.md` §6.5. Pasos: (1) libres y transferibles sin precio, el jugador elige
entre ofertas; (2) renovación con elección del jugador; (3) pases con precio, de caja a
caja; (4) validación con rivales que se equivocan.

**Etapa 4 — Economía completa.** Sobre la mínima de la etapa 1: salarios en los contratos
(cero en la época amateur), precio de los pases, ventas de jugadores, premios, derechos y
patrocinio en la época moderna, deuda limitada. Riesgo: el equilibrio (que no todos
quiebren ni uno acumule sin límite) necesita calibración propia, contra la concentración
de los títulos de cada época.

**Etapa 5 — Instalaciones y servicios (sistema de soporte).** `trainingFacilities` se
descompone (campo de entrenamiento, gimnasio, recuperación, servicio médico), cada una con
su efecto en lo que core ya modela (calidad del entrenamiento, recuperación, riesgo y
duración de las lesiones) y con inversión y mantenimiento que pagan con el presupuesto.

**Etapa 6 — Proyecto deportivo y evaluación.** Objetivos por temporada (estado deseado:
ascender, mantenerse, formar), estilo de la institución (`coordination`: la cantera juega
como la primera y el entrenador se elige por estilo), evaluación de la gestión y del
director (que también puede ser reemplazado).

**Pendiente: gobierno de las instituciones (dirigencias más o menos permanentes).** Hoy la
dirigencia no cambia nunca. Las instituciones tienen distintos modelos:
- **Club de socios:** elecciones cada pocos años; los socios votan con los resultados, el
  ambiente y la economía; una lista nueva trae otra gente (otra personalidad, otro
  proyecto), y el miedo a perder la elección acorta la paciencia antes de votar.
- **Empresa / dueño:** la dirigencia dura lo que quiera el dueño; cambia con una venta o una
  sucesión; más paciencia con el proyecto, menos con las pérdidas.
- **Otros** (estatales, de una comunidad o una empresa madre) según la época y el país.
El modelo depende del país y de la época (el profesionalismo empuja a las empresas). Con
esto llegan el retiro y el mercado de dirigentes (pendientes del paso 4 de la etapa 1).
Va después de la etapa 2 (usa la evaluación del paso 2) y antes o junto con la etapa 6.

**Pendientes sueltos (lista única; se agregan a medida que aparecen).**
- *Validación:* con la cautela y la terquedad separada de la lealtad, la dirección pesa
  (§8.2); con la prensa y la química (val7), la lealtad cuesta −1.2 ± 0.9 (antes −3.0):
  la química le devuelve parte. Falta medir con más semillas, en los otros deportes, y las
  variantes terca, abierta e impaciente con la química.
- *Química (medida):* un grupo afiatado vale como +1.9 puntos de valoración en handball,
  +1.6 en vóley, +2.6 en fútbol y +0.8 en básquet 3x3 (con 1500 partidos: el 3x3 es muy
  azaroso partido a partido y con 300 no se veía). Hecho en jl-sprt: quien decide valora la
  química de la primera (`Chemistry.ts`). Falta en jl-sprt-match: los entrenadores de
  handball, fútbol y vóley eligen la formación sin las relaciones (el de 3x3 sí las usa; el
  de vóley, solo la conexión del armador).
- *Entrenadores:* calibrar el umbral de despido (en las rivales, los despidos son el 10 %
  de las salidas; en las ligas reales, la mayoría); los entrenadores de las formativas
  siguen altos (61–65); el entrenador casi no pesa en la formación de los jugadores; la
  revisión de mitad de temporada la llama la simulación de club, no el calendario del
  mundo.
- *Jugadores:* que el jugador elija su contrato (aceptar, pedir más, irse), con el mercado
  de la etapa 3; los salarios solo tocan la caja al rescindir (etapa 4).
- *Observación:* la visibilidad por puesto (el goleador se ve más que el defensor; necesita
  del deporte qué capacidades se lucen en cada puesto); en la simulación de club las
  formativas no juegan partidos (sin minutos se las ve poco y debutan menos).
- *Ayudantes:* pesan mucho (hasta 18 puntos) y en la simulación de club no cuestan: medir
  con economía si conviene pagarlos; hasta que haya un mercado de ayudantes, se generan; quien decide los elige
  por su nivel real (sin estimar); el asistente no cambia con el estilo del entrenador.
- *Química:* quien decide arma la primera con lo que vale cada uno por separado; no ve la
  experiencia conjunta ni la compatibilidad de los pares (el core sí: el tiempo juntos
  realiza la compatibilidad, buena o mala, con techo y olvido). Hecho: se percibe con error
  y el leal la infla; el impaciente todavía no la ignora; las juveniles no la valoran.
- *Errores de valoración en los dos sentidos:* el que se ficha suele estar sobrevalorado y
  el que se deja ir, subvalorado (se elige al que mejor pareció y se suelta al que peor
  pareció). Hoy el mercado se genera y nadie más valora a los candidatos; con el mercado
  entre instituciones (etapa 3), evaluar bien tiene que servir para aprovechar los errores
  de los demás (comprar al que otros subvaloran, vender al que sobrevaloran). Medirlo ahí.
- *Evaluación centralizada* (`GESTION.md` §5.2): hechos el directivo y la prensa; falta el
  entrenador como evaluador (hoy, el del core es una fuente), los niveles de detalle
  (encaje con el entrenador, potencial, rivales; la química está hecha), la fama de los entrenadores
  (todavía un sorteo) y llevar la clase al core cuando esté probada.
- *Gobierno:* las dirigencias no cambian nunca (sección siguiente); el liderazgo de quien
  decide todavía no pesa en nada.

**Etapa 7 — Federación: selecciones.** La federación convoca jugadores de los clubes para
sus selecciones por categoría (`managment.md` §3.6, gestión federativa de equipos), con su
propio cuerpo técnico y sus ventanas en el calendario.

**En cada etapa: API y app.** DTOs del `ElementController` para lo nuevo (plantel de cada
categoría, movimientos de fin de temporada, staff, mercado, presupuesto) y, cuando se
estabilice, páginas en la app (institución con sus categorías, historia de movimientos).

---

## 4. Qué queda fuera

Gobierno interno de la institución (elecciones, socios como personas), lo normativo y
disciplinario, árbitros, logística, confederaciones y organismos internacionales
(`managment.md` §3.7–3.12, salvo lo que una etapa necesite).

## 5. Relación con otros planes

- `FEDERATION_GROWTH.md` (federación con un sistema de ligas que crece): independiente;
  las dos usan el cierre de temporada de `SportWorld`, así que la que vaya segunda debe
  respetar el orden cerrar → decidir → abrir.
- `SPORT_WORLD.md` §6 dejaba "personas / evolución de jugadores" fuera; core y match ya
  lo tienen, y este plan es lo que lo conecta con las instituciones del mundo.
