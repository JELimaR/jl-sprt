# Gestión de las instituciones (modelo)

> Etapa 0 del plan `plans/SPORTS_MANAGEMENT.md`. Baja a un modelo implementable el marco de
> `managment.md` y el borrador `jl-sprt-core/docs/TEO/RespGPT_Gestion.md`, con las
> decisiones tomadas con el usuario (§1). Es diseño: nada de esto está implementado.

---

## 1. Decisiones tomadas

| # | Decisión |
|---|---|
| G1 | Las **instituciones** las gestiona la simulación. Más adelante una persona podrá tomar una desde la app: toda decisión pasa por un decisor con entrada y salida fijas. |
| G2 | Deciden **personas**, no la institución en abstracto. |
| G3 | Esas personas deciden como el cuerpo técnico: con lo que **estiman**, con **sesgos** (intentan ser objetivas y lo son más o menos) y con su **personalidad** (el terco que no sale de su libreto existe también en una dirigencia). |
| G4 | La **economía está desde el principio**. Pero se simula una **historia**: cada deporte evoluciona, y la economía, el conocimiento y los medios de los comienzos no son los de un deporte maduro. El modelo tiene **época**. |
| G5 | La gestión es **independiente del deporte** y su código vive en **jl-sprt**. Lo que depende del deporte (valorar a un jugador para un puesto, el plantel tipo, qué prácticas tiene) lo aporta cada perfil de jl-sprt-match como datos. |
| G7 | El mundo es **ficticio** (worldbuilding): no sigue la historia real ni un guion. La historia de cada deporte **emerge** de la simulación; la real sirve solo como referencia de órdenes de magnitud. |
| G6 | Se **calibra con tendencias** reales (edades, cantera, rotación, permanencia de los entrenadores), **sin reglas estrictas**: un plantel de 23 años puede ganarle a uno de edad óptima y experimentado. Cada deporte tiene sus propias referencias. |

---

## 2. Las tres capas

| Capa | Qué es | Dónde está |
|---|---|---|
| **Institución** | Identidad, personas que la dirigen, recursos (dinero, instalaciones), proyecto deportivo, historia | `Institution` (jl-sprt): hoy solo identidad, teams por categoría y dos números (`trainingFacilities`, `coordination`) |
| **Soporte** | Instalaciones, servicios (médico, preparación física, análisis, captación), equipamiento | Hoy, `trainingFacilities` y los roles del cuerpo técnico (analista, preparador físico) |
| **Sistema competitivo** | Cada team: jugadores, colectivo, organización, cuerpo técnico, partido | core + match (completo) |

La gestión actúa sobre el sistema competitivo **desde afuera**: decide quién está en cada
plantel, quién lo dirige y con qué recursos entrena. Y **lee** sus salidas (resultados,
evolución de los jugadores, lesiones). No cambia nada del partido.

---

## 3. Época

La época no es un año del calendario real: es el **estado de desarrollo de cada deporte**
en el mundo. Cada deporte tiene el suyo y avanza a su ritmo; en el mismo año uno puede
estar maduro y otro recién nacido.

**Estado del deporte (por deporte y por país; `SportState`):**
- **Popularidad:** cuánta gente lo sigue y lo juega. Mueve la masa social, el dinero y la
  cantidad de chicos que llegan a las escuelas.
- **Prácticas disponibles:** lo que se conoce y existe. La lista es genérica y cada
  perfil de deporte dice cuáles tiene y cuánto pesan:

| Práctica (genérica) | Qué habilita en el modelo |
|---|---|
| Profesionalismo | Salarios y pases con precio; antes, jugadores amateurs (sin salario, arraigo a la institución) |
| Preparación física | El rol de preparador físico y la gestión de cargas (core: `physicalCoachingSkill`, `injuryManagementSkill`) |
| Medicina deportiva | Duración y recaída de las lesiones, readaptación |
| Análisis del rival | El rol de analista y el estudio del rival (`scoutingQuality`) |
| Captación | Ver jugadores de otras instituciones y de otras regiones (el mercado) |
| Mercado entre federaciones | Pases entre federaciones |

**La popularidad se mueve sola** (`SportState`), además de crecer con el país:
- los deportes de un mismo país **compiten** por la atención: el techo de cada uno se
  divide por (1 + 2·popularidad de los demás);
- una **moda** persistente con ruido (factor del techo, log AR(1) 0.95, desvío ≈ 0.16);
- **eventos del deporte**: edad de oro (2 % por año), escándalo (1,5 %, más probable si el
  deporte es grande), llegada a un medio masivo (1 %, idem) y pérdida del interés de los
  jóvenes (1,2 %). Golpean la moda y se desvanecen con ella (vida media ≈ 14 años).

Con tres deportes en el primer país de 2180 a 2580 (atractivos 0.45, 0.3 y 0.25),
ninguno se congela: desde 2280, la popularidad de cada uno se mueve entre ±23 y ±57 %
alrededor de su media, y el deporte más seguido cambia en tres de cuatro semillas (en
una, cuatro veces).

**Cómo avanza (endógeno, sin guion):** una práctica **aparece** en alguna institución
(por una persona innovadora y con recursos, con una probabilidad que crece con la
popularidad y el dinero del deporte) y se **difunde**: las demás la ven funcionar y la
adoptan según la apertura de quienes las dirigen y su plata. Una dirigencia conservadora
con plata llega tarde; una innovadora sin plata, también. Un mundo puede arrancar con
prácticas ya disponibles si el escenario lo dice.

**El estándar de formación cambia con la época.** Con mejores prácticas y más
popularidad, los chicos empiezan antes, entrenan más horas y mejor, y hay más de dónde
elegir. Eso pesa en dos lugares:
- **La cantera simulada:** sale sola del modelo (las escuelas entrenan con lo que la
  institución tiene).
- **Los generados:** los planteles iniciales, los chicos que entran a las escuelas y los
  jugadores del mercado generado se generan con la época de su deporte en su país
  (`formationEraOf`; jl-sprt-match `docs/EPOCA.md`): menos de lo entrenable y menos horas
  de formación cuando el deporte está poco desarrollado.

Como las capacidades son absolutas (0–100), los niveles medios suben con los años. Eso
es parte de la historia que se cuenta, no un error a corregir.

**Las reglas del juego** también cambian con la época, pero son de la competencia, no de
la gestión: quedan fuera de este modelo.

### 3.1 Aparición y difusión de las prácticas (hecho, paso 7)

**En el país** (`src/World/Sport/practiceDiffusion.ts`; corre dentro de `SportState`).
Cada práctica se difunde entre las instituciones del país como una innovación (modelo
de Bass): cada año la adopta una fracción `(p + q · parte que ya la tiene) · compuerta`
de las que no la tienen, con p = 0.01·(0.5 + apertura del país) y q = 0.25. La
**compuerta** (0–1) dice si la época la permite:

| Práctica | Compuerta |
|---|---|
| Profesionalismo | el dinero del deporte: popularidad × ocio (el ingreso por habitante, de 2 a 20) |
| Preparación física | el profesionalismo del país |
| Medicina deportiva | el profesionalismo y la salud del país (IDH) |
| Análisis del rival | el profesionalismo y los medios (tecnología) |
| Captación | el profesionalismo y el transporte |
| Mercado entre federaciones | el profesionalismo, el transporte y la apertura del país |

Si la compuerta se cierra (el deporte pierde su dinero, el país se cierra), la práctica
retrocede un 5 % por año de lo que queda afuera. Además, con la difusión el techo de la
popularidad sigue a la madurez del deporte (× 0.6 + 0.4·madurez) y a los medios
(× 0.85 + 0.15·medios): un deporte amateur y sin televisión convoca menos.

**En cada institución con dirigencia** (`src/World/Management/practices.ts`,
`practiceDecider.ts`, decisor `PRACTICE_DECIDER`). La misma lógica, con su gente:
- **Adoptar:** cada temporada, con probabilidad (innovación + imitación) × compuerta.
  La innovación crece con la apertura de quien decide y con la plata de la institución
  (ingresos relativos a la mediana del país); la imitación crece con lo que ya adoptó el
  país y con la apertura, y cae con el compromiso (el terco copia tarde).
- **Pagar:** cada práctica cuesta una parte de los ingresos por temporada (preparación
  física 3 %, medicina 4 %, análisis 3 %, captación 4 %, mercado internacional 2 %; el
  profesionalismo se paga con el plantel). Sale del rubro funcionamiento, que tiene
  además un 10 % fijo. Si no alcanza, no se adopta, y se dejan las que no se pueden
  pagar (primero las que menos pesan en el deporte).
- **Repartir el presupuesto según la persona** (`budgetSharesOf`): el plantel apunta a
  0.6 + 0.25·(compromiso − apertura), y el terco apunta más alto si su institución es
  más rica que las demás (**los tercos con plata compran de más y no invierten en
  infraestructura**); la cantera, a 0.2 + 0.1·(paciencia − 0.5); el resto es
  funcionamiento. Lo que el plantel pide de más sale de la inversión hasta su piso (13 %:
  el fijo y una práctica barata) y después de la cantera (hasta 10 %).
- **Efectos:** las instalaciones de entrenamiento del core (0.25 + 0.25 preparación
  física + 0.15 medicina + 0.1 análisis: 0.75 con las tres); el método de formación de
  sus chicos (`institutionFormationEra`: el volumen es el del país, el método es el
  propio); y cuántos candidatos del mercado ve (sin captación, a lo sumo uno por puesto;
  con mercado internacional, uno más si su alcance es continental o mundial).

El país es el entorno; la institución, una muestra con su gente. Sin dirigencia, la
institución no tiene prácticas propias (sus instalaciones quedan en el valor del core). Al crear la dirigencia,
arranca con las prácticas que ya tiene más de la mitad del país.

**Medido** (12 semillas, un país desde 2180, sin escenario):

| País | Profesionalismo en 10 % → 90 % del país | Madurez en 2260 | Popularidad 2220 / 2260 / 2300 |
|---|---|---|---|
| Por defecto | 2235 → 2254 | 0.55 | 0.05 / 0.12 / 0.31 |
| Rico y abierto | 2210 → 2226 | 0.86 | |
| Pobre y cerrado | 2264 → 2280 | 0.02 | |

Un deporte tarda unos veinte años en profesionalizarse y dos o tres décadas en madurar;
el país pobre y cerrado llega medio siglo después.

En el país por defecto (8 semillas, 20 instituciones, dirigencias abiertas contra tercas):
- Las **abiertas** adoptan cada práctica 3–7 años antes de que la tenga la mitad del país.
- Las **tercas** adoptan el profesionalismo unos 6 años después y la preparación física
  unos 8; medicina, análisis y captación no las adoptan nunca (el funcionamiento solo
  les paga una práctica barata).

| En 2300 | Plantel | Cantera | Prácticas | Instalaciones |
|---|---|---|---|---|
| Abierta | 0.44 | 0.20 | ≈ 6 | 0.75 |
| Terca | 0.77 | 0.10 | 2 | 0.50 |

**Lo que no sale todavía:** entre una terca rica y una terca pobre no hay diferencia en
el reparto, porque las dos tocan los pisos (13 % de funcionamiento, 10 % de cantera). La
terca rica igual gasta más en plantel en valor absoluto (tiene más ingresos), y eso es
lo que mueve el mercado (§6.1). Los números de costos, compuertas y repartos son de
diseño: no hay datos con que calibrarlos; se fijaron para que un deporte tarde décadas en
madurar y para que la personalidad deje una huella visible.

---

## 4. Las personas que deciden

Son personas del mundo, con identidad, capacidades, juicio y personalidad, como el cuerpo
técnico (core: capacidades por tarea, `CoachAttention`, `ICoachJudgment`, estilo con
compromiso; match: `ATENCION.md`, `ESTILO.md`).

**Roles** (que también dependen de la época):

| Rol | Decide | Época |
|---|---|---|
| **Presidente / dirigencia** | Objetivos de la temporada, presupuesto, quién dirige lo deportivo, inversiones | Siempre |
| **Director deportivo** | Planteles de todas las categorías, mercado, contratar y despedir entrenadores | Aparece con la profesionalización. Antes, lo hacen el presidente y el entrenador principal |
| **Entrenador principal** (ya existe) | Convoca, juega, entrena; pide jugadores | Siempre |

**Capacidades** (0–100, como el staff): evaluación de jugadores, planificación (horizonte),
negociación, gestión económica, conducción.

**Juicio (sesgos):**
- Por familia de capacidades (ya existe para el entrenador: sobrevalorar lo físico, etc.).
- Por edad: preferir jóvenes o veteranos.
- Por origen: preferir a los de la cantera o a los de afuera.
- Por resultados recientes: sobrerreaccionar a la última temporada.

**Personalidad:**
- **Compromiso con su libreto** (terquedad): cuánto le cuesta apartarse de su idea (estilo
  de juego, jugadores preferidos, entrenador elegido). Es el mismo concepto que el
  compromiso del estilo del entrenador.
- **Paciencia:** cuánto espera antes de despedir al entrenador o de soltar a un juvenil.
- **Aversión al riesgo:** apostar por lo seguro (el veterano conocido) o por lo incierto (el
  juvenil, el fichaje caro).
- **Apertura a lo nuevo:** cuándo adopta las prácticas de la época (§3).

**Implementado** (`src/World/Management/Directors.ts`, plan etapa 1 paso 4):

| Qué | Cómo se genera |
|---|---|
| Edad | 35–70 |
| Capacidades (evaluar jugadores, planificar, negociar, manejar la plata, conducir) | nivel + N(0, 6²) |
| Sesgo por familia | N(0, 3²) puntos |
| Sesgo por edad | N(0, 0.4²) puntos por año de diferencia con los 26 (> 0 prefiere al joven) |
| Sesgo por origen | N(0, 2²) puntos a los de la casa |
| Peso de la última temporada al juzgar | 0.2–0.8 |
| Compromiso con su libreto, paciencia, aversión al riesgo, apertura | cada uno triangular en [0, 1], moda 0.5 |

Al estimar una capacidad de un jugador ve el valor real más su sesgo más un ruido de
desvío 12 − 0.1·evaluación (7 puntos con evaluación 50, 3 con 90). El mundo guarda la
dirigencia de cada institución (su país, presidente y director deportivo), las personas
y el historial de cargos; nombrar y despedir son acciones de gestión que un decisor
puede devolver. Sin profesionalismo en el deporte del país no se puede nombrar director
deportivo y lo deportivo lo decide el presidente. Valores fijados al diseñar; no hay
datos con que calibrarlos.

Las personas **persisten**: tienen carrera, pueden pasar de una institución a otra y
envejecen. Eso pide un registro de personas en el mundo (`SportWorld` §1.1 lo dejaba para
después); hoy los jugadores viven dentro del plantel de cada team.

---

## 5. Información

Nadie ve el valor real:
- El **entrenador** de cada categoría estima a sus jugadores (ya existe: observación con
  ruido y sesgos) y le informa al director.
- El **director** suma su propia observación (su capacidad de evaluación y sus sesgos) y,
  con una red de captación (si la época la tiene), estima jugadores de otras instituciones.
- Lo que se puede saber depende de la **tecnología del país** (`MUNDO_EXTERIOR.md` §6):
  cuántos partidos anteriores del rival estudia el cuerpo técnico y con qué techo de
  calidad, hasta dónde llega el scouting (la ciudad, el país, el continente, el mundo) y
  qué prácticas se pueden adoptar (análisis del rival, scouting, mercado internacional).
- Los **resultados** se comparan con una **expectativa** de la temporada: perder con un
  plantel que se estimaba campeón pesa distinto que perder con uno que se estimaba de
  mitad de tabla.

### 5.1 Los medios y el ambiente (hecho)

`src/World/Management/mediaAmbience.ts`. Lo que se estima no es solo lo que se ve: la
prensa destaca jugadores y el clima alrededor de la institución empuja las decisiones.

- **La fama de cada jugador** es un relato de la prensa, el mismo para todo el mundo: una
  parte lo acompaña toda la carrera (60 %) y otra cambia cada temporada. **No sigue a lo
  que el jugador vale**: lo que se sabe de verdad ya está en la estimación; la fama es lo
  que los medios agregan. Quien decide la suma a lo que estima:

      puntos = susceptibilidad × 4 × medios × (1 + presión) × visibilidad × vistosidad × fama

  - **susceptibilidad** (juicio nuevo `mediaSusceptibility`, 0–1, triangular con moda 0.5);
  - **medios**: la tecnología de medios del país (radio 0.25, televisión 0.5, video 0.75,
    internet 1): en la época de la radio casi no pesa;
  - **visibilidad** de la categoría: la primera y los candidatos del mercado 1, la reserva
    0.4, las formativas 0.1;
  - **vistosidad** de la familia de capacidades: técnica 1, física 0.75, cognitiva y
    psicológica 0.25 (se sobrevalora lo que luce).

  El sesgo entra después de combinar lo del cuerpo técnico y lo del director: es de la
  decisión, no de la observación.
- **El ambiente:** cada institución tiene una **expectativa** (memoria lenta de sus
  resultados, 15 % por temporada) y una **racha** (memoria rápida, 70 %). Si la racha queda
  debajo de lo esperado hay **presión**: 3 × (expectativa − racha), entre 0 y 1, por
  (0.3 + 0.7 × medios). Tres temporadas malas seguidas dan presión plena con internet; a un
  campeón le alcanza una temporada mediocre para sentirla. Con presión, la fama pesa más y
  quien decide, si es impaciente, se inclina a fichar: 3 × presión × (1 − paciencia) puntos
  a los candidatos del mercado al armar la primera.
- El resultado de cada temporada sale del ranking de la federación o, para competencias
  que el mundo no corre, de `reportSeasonResult` (la simulación de club lo usa). Ese
  resultado también mueve la reputación de la economía.

**Medido** (handball, simulación de club del §8.1 con medios 0.75, 3 semillas, temporadas
11–30; quien decide tiene evaluación 50, compromiso y aversión al riesgo 0.5):

| Quien decide | Nivel de la primera | Puntos | Fichajes por temporada | De la cantera en la primera | Presión media |
|---|---|---|---|---|---|
| Inmune a los medios (0) | 53.9 ± 0.2 | 56 % | 3.5 | 9.7 | 0.31 |
| Susceptible (1) | 52.8 ± 0.2 | 44 % | 5.7 | 6.2 | 0.39 |
| Susceptible e impaciente (paciencia 0) | 52.8 ± 0.2 | 41 % | 6.1 | 5.8 | 0.34 |

La diferencia se repite en las tres semillas (1.0–1.6 puntos de nivel). La fama empeora la
maldición del ganador: entre muchos candidatos, el que más luce suele ser el que tiene más
fama, no el que más vale; se ficha más y la cantera (que la prensa no ve) juega menos.
Con un susceptible al extremo, el efecto es comparable al de decidir con estimaciones en
lugar de con los valores reales (§8.1). Con susceptibilidad intermedia (la mayoría de
las personas, cerca de 0.5) el sesgo es la mitad; cuánto cuesta en la tabla no se midió. La impaciencia bajo presión suma poco encima. Los números
son de diseño: no hay datos con que calibrarlos.

---

### 5.2 La evaluación, centralizada (en curso)

`src/World/Evaluation/Evaluator.ts`. Quien evalúa jugadores (un directivo, un periodista, un
entrenador) es un **evaluador** con un perfil: qué tan bien ve (su ruido), con qué detalle
(por capacidad, por familia o una nota global), qué sesgos tiene (familia, edad, origen),
cuánto le pesan los medios, su terquedad (mantiene sus sesgos y lo que creía; confía en su
ojo) y su recencia. Lo que cree de un jugador es siempre lo real, al detalle que ve, más
sus sesgos, más un ruido según lo que sabe y lo que vio; se acumula en una memoria (§6.3) y
se combina con lo que le dicen otros (el cuerpo técnico, la prensa) según cuánto les confía.

- **Hecho (paso 1):** el directivo es un evaluador (`directorEvaluator`, una vista sobre la
  persona: lo que aprende queda en ella); la mirada suelta, la combinación con el cuerpo
  técnico, la memoria, los medios y el aprendizaje de los sesgos pasan por la clase. Se
  comprobó que la simulación da exactamente lo mismo que antes.
- **Hecho (paso 2): la prensa** (`src/World/Evaluation/Press.ts`). Cada país tiene su
  prensa: un evaluador que solo ve los partidos de la primera y la reserva y le pone a cada
  jugador una nota global (lo técnico pesa más; lo cognitivo y lo psicológico, poco). Sus
  sesgos: sobrevalora al joven (0.3 puntos por año debajo de los 26), el doble de halo que
  quien decide (al equipo al que le va bien, todos parecen mejores), recencia alta (0.8) y
  un relato que cuesta cambiar (terquedad 0.6). Al que no vio jugar lo conoce de oídas y
  dice poco de él. **La fama** de un jugador es su nota menos lo que vale (4 puntos por
  unidad): ya no es un sorteo, y quien decide la suma según su susceptibilidad como antes
  (§5.1). Los entrenadores siguen con el sorteo.
- **Hecho (paso 3): la química** (`src/World/Evaluation/Chemistry.ts`). Quien decide valora
  la primera como el entrenador: además de lo que vale cada uno, lo que vale que juegue con
  los demás. Del modelo colectivo del core sale, por jugador, la parte de la compatibilidad
  con cada compañero que ya se realizó por el tiempo juntos (lo que se pierde si se va: buena
  o mala); se pasa a puntos de valoración con lo medido (un grupo afiatado contra el mismo
  recién armado: handball 1.9, vóley 1.6, fútbol 2.6, 3x3 0.8 puntos). Quien decide la ve
  con error (según su capacidad de evaluar) y el leal la infla (×0.75 a ×1.25); con
  información perfecta, la real. Entra en la elección de la primera junto a la continuidad.
- **Sigue:** los otros niveles de detalle (encaje con el entrenador, potencial, rivales) y
  el entrenador como evaluador (hoy, el del core es una fuente).

## 6. Decisiones y cuándo se toman

Entre temporadas, en el paso explícito de `SportWorld` (cerrar → **decidir** → abrir):

1. **Evaluar:** resultado contra expectativa; el entrenador sigue o no (paciencia,
   compromiso con el elegido).
2. **Presupuesto** del año: cuánto va a salarios, staff, instalaciones y cantera.
3. **Planteles de todas las categorías:** quién sube, quién juega para arriba, quién completa
   la reserva con el cupo de mayores, quién queda libre, cuántos chicos entran a la escuela.
4. **Contratos:** renovar o dejar ir a los que vencen.
5. **Mercado:** altas y bajas entre instituciones y jugadores libres.
6. **Staff:** contratar entrenadores, analistas, preparadores físicos (según la época y el
   presupuesto).
7. **Adopción** de prácticas nuevas e inversiones en instalaciones.

Dentro de la temporada (menos y más chicas): despedir al entrenador en una crisis, mover
jugadores entre la primera y la reserva (minutos, vuelta de una lesión), el mercado de
mitad de temporada si la época y el deporte lo tienen.

### 6.1 Planteles de todas las categorías (hecho, paso 6)

Código: `src/World/Management/Squads.ts` (el plan, genérico) y `squadRenewal.ts` (en el
mundo); lo propio de cada deporte (puestos, valoración por puesto, generación) lo aporta
jl-sprt-match (`CLUB_SPORTS`). Es la lógica de la simulación de club de match llevada al
dominio, con una diferencia de fondo: **se decide con lo que se estima**.

- **Quién y cómo estima:** el cuerpo técnico de cada categoría observa a los suyos (core
  `observe`, con su calidad de información y sus sesgos); el de la primera, a los
  candidatos del mercado (con su calidad de scouting, acotada por la época). Quien decide
  lo deportivo (el director deportivo o, sin él, el presidente) suma su propia mirada con
  su ruido (12 − 0.1·evaluación) y sus sesgos por familia y edad; las dos se combinan
  por la inversa de las varianzas. Lo constitutivo (la altura) se ve sin error.
- **El orden** (como en la simulación de club): retiros a los 37 y cada juvenil a la
  categoría de su edad; la primera por puestos entre los que estaban, toda la cantera y el
  mercado, con ventaja de 1 punto para los que estaban y los de la casa más el sesgo de
  origen de quien decide; cada categoría, de la reserva a la menor, con los de su edad y
  los más chicos que la superen por 2 puntos, y la reserva con su cupo de mayores; las
  vacantes, con chicos nuevos; los que no tienen lugar, libres (o retirados desde los 33).
- **Mercado** (hasta la etapa 3, se genera cada temporada): nivel base 45, +4 por cada vez
  que se duplica el gasto en plantel respecto de la mediana del deporte en el país (±8).
  Candidatos por puesto según el alcance del scouting: la ciudad, uno cada dos puestos;
  el país, uno; el continente, dos; el mundo, tres.
- **Cantera:** nivel base 44, +3 por duplicación del gasto en cantera (±6), con la época
  de formación del país.
- **En el mundo:** la acción `renew-squads` la aplica; `SQUAD_RENEWAL_DECIDER` la propone
  para cada institución (`combineDeciders` lo junta con otros). Lo que deja cada
  renovación queda en `squadLog`. El mundo pone al día (entrenamiento, maduración) a los
  equipos de las instituciones con dirigencia al abrir y al cerrar cada temporada: si no,
  un equipo solo avanzaba al jugar y las formativas sin torneo no entrenaban.

**Lo medido** (handball, una institución con todas sus categorías, época moderna, sin
liga: solo entrenan; temporadas 11 a 30, 3 semillas; el presidente decide y se le fija
la capacidad de evaluar):

| Quien decide | Nivel real de la primera | De la cantera en la primera | Debuts | Fichajes | Libres | Edad media |
|---|---|---|---|---|---|---|
| Evaluación 20 | 54.0 | 8.6 de 16 | 2.8 | 2.4 | 13.6 | 27.9 |
| Evaluación 50 | 54.1 | 7.8 | 2.2 | 2.3 | 13.7 | 27.9 |
| Evaluación 85 | 54.3 | 7.1 | 1.3 | 2.2 | 13.6 | 27.9 |
| Con los valores reales | 55.0 | 13.3 | 1.3 | 0.7 | 11.6 | 29.2 |

- Contra la simulación de club de match (handball, con liga): primera 53.5, 7–8 de la
  cantera, 1.1–1.8 debuts y 1.1–1.7 fichajes por temporada, edad 28. Los órdenes coinciden.
- Estimar cuesta: la primera queda 0.7 a 1 punto por debajo de la que se arma con los
  valores reales, y el que evalúa mejor recupera poco (+0.3 de 20 a 85).
- **La maldición del ganador:** con estimaciones, se ficha unas tres veces más. De muchos
  candidatos se elige a los que se estima mejor, y esos son, en promedio, los
  sobrestimados. Con los valores reales se ve que el mercado (45) rinde menos que la
  cantera formada y se ficha poco.
- El que evalúa peor rota más: más debuts (un juvenil sobrestimado sube y después baja).
- Los primeros años no cuentan: los planteles iniciales sesgan la primera década.

Falta: dentro de la temporada, la reserva como lugar para sumar minutos y la fuente
cuando faltan jugadores en la primera; y la medición con liga (paso 8).


**Contratos de los jugadores** (`src/World/Management/PlayerContracts.ts`; etapa 2). Solo con
profesionalismo: antes, los jugadores son amateurs (sin contrato ni salario). Los de la
primera tienen contrato; los de las formativas firman el primero al llegar a la primera. La
duración la ofrece el club (1 a 5 temporadas, ≈ 2.5): más larga a quien más valora (contra
la media de su primera), algo más el primer contrato de un juvenil, más corta desde los 30
(33+: 2 como mucho), más larga para los jóvenes en un proyecto de desarrollo, con el ruido
de la negociación. El salario es el gasto en plantel repartido entre los puestos, corrido
por lo que se lo valora. Al vencer, si no se lo elige, se va libre; dejarlo ir antes cuesta
lo que queda del contrato, de la caja, y por eso pesa a su favor al armar la primera (1.5
puntos por temporada que queda, más para quien cuida la plata). Falta: que el jugador elija
(aceptar, pedir más, irse), con el mercado de la etapa 3.

### 6.2 Entrenadores (hecho, etapa 2 pasos 1 y 2)

`src/World/Management/Coaches.ts`, `coachDecider.ts` (decisor `COACH_DECIDER`); jl-sprt-match
`createCoachingStaff`.

- **Personas:** cada entrenador principal es una persona del mundo con un nivel; su perfil
  (capacidades, atención, juicio) y su estilo salen de su id, así es el mismo en cualquier
  institución. Lo que vale es la media de sus capacidades. Cambiar de entrenador es cambiar
  de cuerpo técnico (`replaceStaff` del core): el nuevo no sabe nada del plantel ni de los
  rivales y trae su estilo.
- **Proyecto y contrato:** quien decide arma un proyecto con el entrenador que contrata para
  la primera con probabilidad capacidad de planificar / 100: de **desarrollo** si es paciente
  o prefiere a los de la casa, de **competencia** si no; de 3 a 5 temporadas. El contrato
  dura lo que el proyecto. Sin proyecto (y en las demás categorías), contratos de 1 o 2
  temporadas según la paciencia.
- **Expectativa:** al empezar la temporada, quien decide estima la fuerza de su primera y la
  de las demás del país, con su ruido y con sus sesgos (la fama de los jugadores; en la
  propia, su preferencia por los de la casa), y espera el puesto que eso da. En un proyecto
  de desarrollo espera menos al principio (−0.25 de la tabla) y lo mismo al final.
- **Evaluación:** al cerrar, el resultado contra lo esperado, del que quien sabe evaluar
  descuenta la suerte (con evaluación 100, la mitad; con 0, nada), se acumula con su memoria
  (`recency`).
- **Despido**, al cierre o **a mitad de temporada** (`midSeasonReview`, con la tabla
  parcial): si la evaluación cae debajo del umbral. El umbral sube con la paciencia, con un
  proyecto en curso con ese entrenador y con el **costo** (lo que queda del contrato, que se
  paga de la caja: el salario es una parte de los ingresos al firmar, 4 % en la primera);
  baja con la presión del ambiente; a mitad de temporada, un poco más alto. El que llega a
  mitad de temporada asume en el momento (libres o generados).
- **Renovación:** al vencer el contrato, al de la primera que cumplió se lo renueva salvo que
  alguien parezca 5 puntos mejor; en las demás categorías, el que está tiene 3 puntos de
  ventaja.
- **Mercado entre instituciones:** los candidatos de una vacante son los entrenadores libres
  del país, los de otras instituciones del país cuyo contrato vence (o recién renovado), los
  de las otras categorías de la propia (ascenso interno) y los generados (los que empiezan:
  4 para la primera, 3 para la reserva, 2 para cada formativa, nivel N(50, 46 o 42, 8²),
  más con más gasto en plantel). Los puestos se cubren del más atractivo al menos
  (reputación × categoría); un entrenador con trabajo acepta si el lugar nuevo vale 10 % más.
  El que se va abre una vacante que su institución cubre en la misma ronda. Un libre sigue
  en el mercado tres temporadas.

**Medido** (handball, simulación de club del §8.1; el club y las nueve rivales eligen
entrenadores en un mercado común, las rivales con su dirigencia sorteada; 3 semillas,
temporadas 11–30):

| Quien decide en el club | Puntos | Entrenador de la primera | Duración en la primera | Salidas de la primera (sin renovar / despidos / se fue) |
|---|---|---|---|---|
| Valores reales | 65 % | 72 | 3.7 | 14 / 0 / 3 |
| Hábil (evaluación 85, paciencia 0.7) | 59 % | 70 | 4.1 | 13 / 3 / 3 |
| Terca (evaluación 30, compromiso 0.95) | 57 % | 65 | 2.5 | 15 / 14 / 1 |
| Realista (50, paciencia 0.5) | 53 % | 70 | 2.8 | 15 / 11 / 1 |
| Impaciente (paciencia 0) | 44 % | 64 | 1.6 | 30 / 28 / 2 (13 a mitad de temporada) |

- **La dirección pesa:** de la impaciente a la hábil hay 15 puntos porcentuales. La hábil
  supera a la terca en dos de tres semillas (65–61, 67–62; en la tercera, 46–47).
- **La paciencia es lo que más pesa:** cambiar seguido cuesta (cada cuerpo técnico nuevo
  empieza sin saber nada) y los despidos a mitad de temporada no arreglan la temporada.
- **Las rivales** (dirigencias sorteadas): 2.5 temporadas de media en la primera, del orden
  de la permanencia en las ligas grandes (1.5–2.5 años). Pero los despidos son pocos (10 %
  de las salidas; en las ligas reales, la mayoría): casi todos se van al vencer el contrato
  sin renovar, que es un despido al cierre con otro nombre. Falta calibrar el umbral.
- Antes de los proyectos y de la renovación por cumplimiento, la media de las rivales era
  1.8 y el 78 % de las salidas eran no renovaciones por la maldición del ganador (siempre
  algún candidato parece mejor).
- **Casi no pesa en la formación** (paso 1): con mejores entrenadores en las formativas,
  los niveles de cada categoría son casi los mismos. En el core forma sobre todo el
  entrenamiento; queda para el paso 3 (ayudantes).


### 6.3 Lo que se cree de los jugadores (hecho, etapa 2 paso 2b)

`src/World/Management/PlayerBeliefs.ts`; la observación, en `squadRenewal.ts`
(`observeInstitutionPlayers`), al cerrar cada temporada (`SportWorld.endSeason`).

Antes, cada temporada se estimaba a cada jugador desde cero con un ruido nuevo, sin
memoria ni relación con lo que se vio jugar: un jugador podía parecer bueno un año y malo
el siguiente sin haber cambiado, y eso hacía rotar el plantel artificialmente. Ahora cada
institución guarda una **creencia** por jugador (lo que cree de cada capacidad y cuánto
duda) y la actualiza al cerrar la temporada, como un filtro bayesiano:

- **Lo que se ve:** el cuerpo técnico de la categoría lo observa entrenando (como antes) y
  quien decide lo ve jugar. Su mirada es más precisa cuanto más jugó (minutos contra los
  del que más jugó de su equipo, que registran los motores), en la primera (las
  formativas se miran poco: 0.5 la reserva, 0.25 las demás) y en lo técnico (lo físico
  0.75; lo cognitivo y lo psicológico 0.35). Un titular de la primera se ve con el doble de
  precisión que una estimación suelta; sin minutos, con 0.3.
- **Entre temporadas** el jugador cambia: lo que se creía se corre por lo que cambia en
  promedio uno de su edad (lo que se sabe del deporte: `DevelopmentTable`, que se aprende de
  lo que cambiaron de verdad los jugadores de las instituciones con dirigencia, por edad y
  capacidad, con media móvil), y la duda crece (desvío 5 hasta los 21 años, 3 hasta los 25,
  2 después: el que crece se aparta más del promedio).
- **Sesgos al leer:** halo (si a la primera le fue mejor que lo esperado, los que jugaron
  parecen mejores: 4 puntos por unidad de sorpresa, la mitad con evaluación 100);
  autoservicio (los que fichó quien decide: hasta 3 puntos, con su compromiso);
  confirmación y recencia en cuánto pesa lo que creía (bayesiano con compromiso 0.5 y
  recencia 0.5; el terco que mira la historia larga, más de tres veces).
- **El fichaje** llega con lo que se estimó al ficharlo (con el sesgo del ganador) y su duda.
- La expectativa de la temporada usa lo que se cree de los propios.

**Medido** (como en §6.2: handball, 3 semillas, temporadas 11–30). Sin creencias; con
creencias que no esperan la mejora por edad; con la mejora esperada (la versión actual):

| Quien decide | Puntos | Fichajes por temporada | Debuts de la casa | Edad media de la primera |
|---|---|---|---|---|
| Valores reales | 65 / 65 / 65 % | 0.7 / 0.7 / 0.7 | 1.1 / 1.2 / 1.1 | 28.9 / 28.9 / 28.9 |
| Hábil | 59 / 60 / 59 % | 2.2 / 2.2 / 2.2 | 1.3 / 1.0 / 1.2 | 29.6 / 30.1 / 29.4 |
| Terca | 57 / 59 / 57 % | 0.5 / 0.8 / 0.4 | 3.0 / 1.9 / 2.0 | 28.5 / 30.2 / 29.4 |
| Realista | 53 / 56 / 56 % | 3.5 / 3.0 / 3.0 | 2.0 / 1.4 / 1.1 | 28.9 / 29.5 / 29.2 |
| Impaciente | 44 / 45 / 49 % | 5.2 / 4.8 / 4.5 | 1.6 / 1.1 / 0.9 | 28.5 / 29.0 / 28.9 |

- Recordar ayuda a quien estima con ruido: la realista gana 3 puntos y la impaciente 5, y
  rotan menos. La hábil no cambia (ya estimaba bien).
- Sin esperar la mejora por edad, la primera envejecía (hasta 1.7 años) y debutaban menos
  juveniles: al que crece se lo subestimaba. Con la mejora esperada, la edad vuelve casi a
  la de antes (+0.3 a +0.9). Los debuts se recuperan poco: en la simulación de club las
  formativas no juegan partidos, así que a los juveniles se los ve poco (solo el cuerpo
  técnico y una mirada sin minutos); en el mundo completo jugarán sus ligas.
- La hábil supera a la terca en una semilla de tres y empata en dos (65–59, 68–68, 45–45):
  la diferencia entre las dos sigue siendo chica, y la variación entre semillas es mayor
  que la diferencia entre dirigencias.
- Falta la visibilidad por puesto (el goleador se ve más que el defensor), que necesita
  del deporte qué capacidades se lucen en cada puesto.


### 6.4 Ayudantes del cuerpo técnico (hecho, etapa 2 paso 3)

`src/World/Management/Helpers.ts`; en el mundo, `SportWorld.syncHelpers` (al abrir la
temporada y cuando cambia un entrenador). Los tipos y lo que hace cada uno son los del
cuerpo técnico estándar del core: el asistente enseña técnica, evalúa y sabe de táctica;
el preparador físico dosifica cargas, desarrolla lo físico y maneja la recuperación y las
lesiones; el analista observa y procesa (lo propio y el rival).

- **Asistente:** viene con el entrenador principal de la primera, con profesionalismo, y se
  va con él. Su nivel, cerca del de su entrenador (4 puntos menos, desvío 4), sale del id
  del entrenador: es el mismo en cualquier institución.
- **Preparador físico** (en cada categoría, con la práctica preparación física) y
  **analista** (en la primera y la reserva, con análisis del rival): son de la institución
  y siguen cuando cambia el entrenador. Se contratan por 3 temporadas con un nivel de 45 (más
  con más gasto en funcionamiento: +3 por duplicación respecto de la mediana, ±6), desvío 6;
  al vencer, se lo reemplaza si aparece uno mejor. La práctica ya se paga con el rubro
  funcionamiento (§3.1).
- Los ayudantes se suman al cuerpo técnico del team sin reemplazarlo: el entrenador no
  pierde lo que sabe del plantel ni de los rivales.

**Medido** (handball, simulación de club, 3 semillas, temporadas 11–30; todas las rivales
con las prácticas, y el club con ellas o sin preparación física ni análisis del rival):

| Quien decide en el club | Puntos con ayudantes | Sin preparador ni analista | Nivel de la primera | Nivel de la reserva / S17 |
|---|---|---|---|---|
| Valores reales | 64 % | 54 % | 54.7 / 53.9 | 52.2 / 48.2 → 50.6 / 46.4 |
| Realista | 60 % | 42 % | 54.0 / 52.8 | 52.1 / 47.8 → 50.5 / 45.8 |

- **Pesan mucho:** sin preparador físico ni analista, cuando los rivales los tienen, el club
  pierde 9 puntos porcentuales decidiendo con los valores reales y 18 decidiendo como la
  realista. La diferencia entre las dos es el analista: mejora lo que el cuerpo técnico sabe
  de los propios (y de los rivales), y con eso decide mejor quien estima con ruido. El
  preparador físico forma: las formativas quedan 1.5–2 puntos más abajo sin él.
- En esta simulación no hay economía: las prácticas no cuestan, así que la medición dice
  cuánto valen, no si conviene pagarlas.
- Con ayudantes, las dirigencias quedan (todas con ayudantes; antes de este paso entre
  paréntesis): hábil 60 % (59), terca 62 % (57), realista 60 % (56), impaciente 51 % (49).
  La terca queda arriba de la hábil (67–63, 65–68, 55–48): con un buen cuerpo técnico que
  informa, el juicio de quien decide pesa menos, y la variación entre semillas sigue siendo
  mayor que la diferencia entre dirigencias.

### 6.5 Mercado de jugadores entre instituciones (diseño, etapa 3)

Hoy cada institución arma su primera con candidatos que se generan para ella (§6.1) y los
que suelta desaparecen. Nadie más valora a un jugador, así que evaluar bien solo sirve para
no equivocarse uno. Con el mercado, los jugadores pasan de una institución a otra y evaluar
bien sirve también para **aprovechar los errores de los demás**: fichar al que otro
subvalora (y suelta o vende barato) y dejar ir al que otro sobrevalora. Sigue la forma del
mercado de entrenadores (§6.2): rondas entre temporadas, en el paso de decidir.

**Quiénes están en el mercado.**
- **Los libres:** los que una institución suelta (ya no desaparecen) y aquellos a los que
  se les venció el contrato y no renovaron. Siguen libres hasta 2 temporadas; después se
  retiran (antes, si llegan a la edad de retiro).
- **Los transferibles:** los de otra institución que esta no tiene en su plan (los
  ofrece) y, con precio, cualquiera con contrato (paso 3).
- **El resto del mundo:** el mercado generado sigue, para lo que el mundo no simula (otras
  ligas, otros países). Su tamaño baja con lo que el alcance del scouting ya cubre con
  instituciones del mundo: si el mundo tiene todo el país, en alcance país no se genera nada.

**Qué ve cada uno.** Lo que ve una institución depende del alcance de su scouting (§5,
tecnología): la ciudad, el país, el continente, el mundo.
- A los suyos, con lo que cree de ellos (§6.3).
- A los de otras instituciones que alcanza: los vio jugar contra la suya y la prensa
  habla de ellos. Lo estima su cuerpo técnico (el scouting, con su desvío, más el analista
  si lo hay), con la nota de la prensa (§5.2) según su susceptibilidad, y quien decide lo
  combina con su mirada como hoy al mercado. Lo que estima no se guarda (solo se guarda lo de
  los suyos y lo de los que ficha); queda para después una memoria de los seguidos.
- A los libres, igual que a los de otras instituciones (con lo que vio cuando tenían club).

**Las rondas** (entre `decideSeason` y la apertura, después del mercado de entrenadores,
para que cada uno decida con su entrenador nuevo):
1. **Plan:** cada institución arma la primera como hoy (`planSquads`), con los candidatos
   que ve: libres, transferibles y generados. De ahí salen a quién quiere (en orden, con lo
   que vale para ella: la diferencia con el que reemplaza en su puesto) y a quién deja ir.
2. **Ofertas:** en orden de atracción de la institución (como los entrenadores), cada una
   le ofrece contrato al primero de su lista que siga disponible.
3. **El jugador elige** entre las ofertas que tiene y lo que tiene (su club, si lo quiere;
   seguir libre). Lo que le importa:
   - el nivel del club (la atracción: §6.2) y si juega en primera división;
   - los minutos que espera (si entra de titular en el plan del que lo ofrece);
   - el contrato (temporadas; desde la etapa 4, el salario);
   - el arraigo: quedarse en su club (más si es de la casa) y en su país (menos con la
     globalización);
   - su ambición y su apego (rasgos del jugador, ver abajo), con ruido.
4. Las que no consiguieron a quien querían pasan al siguiente de su lista; las que
   perdieron a uno (se fue a otro club) rehacen su plan en esa misma ronda. Hasta 5 rondas;
   lo que queda sin cubrir se cubre con el mercado generado (como hoy).

**Contratos.** Al vencer, el club ofrece renovar a quien quiere y el jugador decide entre esa
oferta y las de afuera (pasa a ser libre si no renueva). Quien tiene contrato solo se va
si su club lo suelta o (paso 3) si alguien paga su precio y el jugador quiere irse.

**Los rasgos del jugador.** Los jugadores del core no tienen motivos (lo psicológico es su
juego: concentración, temple, determinación). El mundo les agrega, como a las personas que
deciden, una **ambición** (cuánto pesa el nivel del club y jugar) y un **apego** (cuánto
pesa quedarse en su club y en su país), sorteados de su id, sin tocar el core.

**El precio (paso 3).** Para vender al sobrevalorado hace falta precio. Con la economía
mínima (§7.1) ya hay caja: el pase se paga de caja a caja. El precio lo acuerdan las dos
partes entre lo que vale el jugador para el que vende (lo que perdería, más lo que le queda
de contrato) y lo que vale para el que compra (lo que gana), según lo que estima cada uno; si
lo que estima el que compra no alcanza lo que pide el que vende, no hay pase. El reparto
entre esos dos límites depende de la necesidad de cada uno (y del manejo de la plata de
quien negocia). Puntos a dinero: con el salario de un jugador de ese valor (§6.1) por las
temporadas que quedan.

**Los pasos.**
1. Libres y transferibles sin precio: lo que se suelta queda en el mercado y lo ficha otra
   institución del mundo; el jugador elige entre ofertas.
2. Renovación con elección del jugador (al vencer, el jugador decide).
3. Pases con precio, de caja a caja.
4. Validación (§8): las rivales deciden como quien decide en el club, con error (hoy, con
   los valores reales: en un mercado, el que no se equivoca no deja errores para
   aprovechar). Se mide cuánto paga evaluar bien con mercado y sin él; si los jugadores
   que cambian de club estaban subvalorados por quien los dejó ir; la concentración del
   talento en las instituciones con más atracción (contra la de los títulos de cada época).

**Para decidir.**
- El precio: si va en esta etapa (con la caja mínima) o en la etapa 4. Sin precio, el
  mercado es solo de libres: aprovecha al que otros sueltan, pero nadie vende caro al que
  otros sobrevaloran.
- Las formativas: los juveniles de otras instituciones (captación) quedan fuera de esta
  etapa; el mercado es de la primera.

---

## 7. Economía

Desde el principio, escalada por la época:

- **Ingresos:** masa social de la institución (crece y decrece con los éxitos y con el
  tiempo), resultados y premios, ventas de jugadores; en la época moderna, derechos y
  patrocinio.
- **Gastos:** salarios de jugadores y staff (cero o simbólicos en la época amateur),
  mantenimiento de instalaciones, cantera, inversiones.
- **Restricción:** se gasta lo que se tiene más una deuda limitada; con deuda, la
  dirigencia vende o recorta.
- **Unidad:** un dinero propio del mundo, medido **relativo al ingreso del país** de ese
  año (`relativeIncome` y el ingreso por habitante de `Polity`). El ingreso absoluto crece
  sin fin con la frontera mundial; los montos de las instituciones no deben explotar con
  los siglos.

El riesgo conocido es el equilibrio (que no quiebren todas ni una acumule sin límite y
concentre a los mejores). Se calibra con tendencias: la concentración de los títulos en
las ligas reales, como orden de magnitud.

### 7.1 La economía mínima (hecha, paso 5)

Código: `src/World/Management/Economy.ts`; `SportWorld` la cierra en `endSeason` (después
de que el país y sus deportes avanzan) para las instituciones con ciudad
(`setupInstitutionManagement({ agglomeration })`), agrupadas por país y deporte.

- **Reputación** (0–1): la reciente se mueve un 30 % por temporada hacia el resultado
  (la posición en el ranking de su federación, primera categoría: 1 la mejor, 0 la
  última); la tradición, un 3 %. Atractivo = exp(1.5·reciente + 2.5·tradición).
- **Masa social:** de los que siguen el deporte en el país (población × popularidad), el
  80 % sigue a una institución de su ciudad: se reparte entre las de esa ciudad por
  atractivo, con una opción de afuera de peso 0.5 (las de una misma ciudad comparten el
  público); el 20 % sigue a una del país, por atractivo al cuadrado (se concentra en las
  grandes). Se mueve un 30 % por temporada hacia ese objetivo.
- **Ingresos:** cada seguidor gasta 0.2 % de su ingreso local en la época amateur y hasta
  1.2 % con el deporte profesional (con la adopción del profesionalismo en el país).
- **Gastos:** el presupuesto, con rubros plantel, cantera y funcionamiento (por defecto
  60/20/20). La acción `set-budget` lo fija para la temporada siguiente; sin ella se
  gasta lo que entró más un cuarto de la caja (con deuda, devuelve un cuarto por
  temporada). La deuda no pasa la mitad de los ingresos: un presupuesto mayor se recorta.
- **Unidad:** dinero del mundo; cada registro trae también los montos en ingresos por
  habitante del país.

Todavía nada sale del presupuesto hacia la cancha: en qué se convierte el gasto en
plantel y en cantera es de los pasos 6 y 7.

**Lo medido** (país del CSV desde 2180, 8 semillas; 20 instituciones en las 13 ciudades
más grandes: 3 en la primera, 2 en las tres siguientes, 1 en las demás; resultados
sintéticos: fuerza persistente AR(1) 0.9 más suerte; profesionalismo impuesto subiendo
de 0 en 2210 a 1 en 2270; mediana y rango):

| | Sin retroalimentación | Con retroalimentación* |
|---|---|---|
| Ingresos del 1º / la mediana, 2300 | 3.9 (2.2–5.5) | 10.3 (3.7–16.0) |
| Parte del 1º en los ingresos, 2300 | 17 % (11–24 %) | 29 % (16–42 %) |
| Ingreso mediano, 2220 → 2300 (en ingresos por habitante) | 17 → 607 | 11 → 398 |
| Parte de la ciudad más grande en los ingresos, 2300 | 25 % | 32 % |
| Títulos del más ganador, 2251–2300 (de 50) | 9 (7–15) | 23 (15–30) |
| Títulos de los 3 más ganadores | 22 (18–30) | 37 (31–43) |
| Campeones distintos | 15 (13–17) | 9 (6–12) |
| Caja / ingresos en 2300 (mín, máx) | −0.34, 0.33 | −0.27, 0.28 |

\* El presupuesto suma a la fuerza de la temporada: un desvío de log(presupuesto) vale un
desvío de fuerza. Es un supuesto de la medición, no del modelo (ese efecto lo darán los
pasos 6 y 7).

- Los seguidores llegan al 11 % de la población con el deporte en 33 % de popularidad:
  la mayoría de las ciudades no tiene institución y de esos solo cuenta la parte
  nacional.
- El ingreso relativo crece unas 35 veces de 2220 a 2300: la popularidad sube de 0.09 a
  0.33 y el gasto por seguidor, de 0.2 % a 1.2 %.
- Nadie quiebra ni acumula sin límite: la regla por defecto lleva la caja hacia 0.
- Sin retroalimentación los títulos se reparten demasiado; con ella, la concentración
  queda en el orden de las ligas reales (el más ganador con un cuarto a la mitad de los
  títulos) sin desbocarse. Es un aviso para los pasos 6 y 7: el tamaño de ese efecto
  decide el equilibrio.

---

## 8. Cómo se valida

La simulación de club de 50 temporadas (jl-sprt-match) pasa a usar este modelo y se mira:
- **tendencias reales por deporte:** edad media de los planteles, parte de la cantera en la
  primera, altas y bajas por temporada, permanencia de los entrenadores, concentración de
  los títulos;
- **el valor de la gestión:** una dirigencia hábil y abierta contra una torpe o terca, con
  los mismos recursos; y contra el decisor que ve los valores reales (la simulación
  actual), como referencia de cuánto cuesta decidir con información imperfecta.

Sin reglas estrictas: las tendencias son rangos, no límites.

### 8.1 Primera validación (paso 8)

Código: `src/World/Validation/managedClubSimulation.ts` (`simulateManagedClub`). Es la
simulación de club de match con los planteles decididos por el mundo: una institución
con todas sus categorías juega una liga de 10 (primeras rivales sin cantera, ida y
vuelta) y entre temporadas su dirigencia renueva los planteles con lo que estima. Las
rivales se renuevan en el mercado con los valores reales, así lo único que cambia entre
variantes es quién decide en el club. Mundo moderno (tecnología llegada: scouting
mundial, tres candidatos por puesto), sin presupuesto (cantera 44, mercado 45) y el mismo
entrenador (nivel 50) en todos los equipos. 30 temporadas, se miden la 11 a la 30, 3
semillas (las mismas en cada variante: misma liga y mismos planteles iniciales).

Dirigencias:
- **valores reales:** decide con las capacidades reales, sin sesgos ni personalidad
  (la simulación de club de match);
- **realista:** evaluación 50, compromiso y aversión al riesgo 0.5, sin sesgo de origen;
- **hábil:** evaluación 85, compromiso 0.2, aversión al riesgo 0.4;
- **terca:** evaluación 30, compromiso 0.95, aversión al riesgo 0.9, +4 a los de la casa.

| | Handball: nivel de la primera | % de puntos | De la cantera | Debuts | Fichajes | Edad | Fútbol: nivel | % de puntos | De la cantera | Debuts | Fichajes | Edad |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Valores reales | 54.7 | 65 % | 12.1 de 16 | 1.3 | 0.7 | 28.7 | 54.1 | 59 % | 19.2 de 23 | 1.5 | 1.0 | 29.1 |
| Realista | 53.9 | 52 % | 10.3 | 3.3 | 2.7 | 28.7 | 53.4 | 59 % | 16.4 | 4.1 | 2.7 | 29.4 |
| Hábil | 54.1 | 56 % | 9.7 | 2.2 | 2.3 | 29.7 | 53.5 | 58 % | 15.6 | 3.2 | 3.0 | 29.8 |
| Terca | 54.0 | 56 % | 15.8 | 3.4 | 0.1 | 28.9 | 53.6 | 56 % | 23.0 | 4.9 | 0.0 | 28.8 |

Las rivales rinden 53.3 (handball) y 52.7 (fútbol). El error del nivel medio es ≈ 0.2,
pero las temporadas de una semilla están correlacionadas: lo que se puede afirmar es lo
que se repite en las tres semillas.

- **Decidir con lo que se estima cuesta ≈ 0.7 puntos de nivel** en la primera, en las
  tres semillas y en los dos deportes (handball +0.9, +0.6, +0.9; fútbol +0.6, +0.6,
  +1.0 para los valores reales sobre la realista). En handball eso vale 13 puntos
  porcentuales de los puntos de la liga; en fútbol, casi nada (el partido es más azaroso).
- **La dirigencia importa poco, por ahora.** Hábil, realista y terca quedan a menos de
  0.3 puntos entre sí, sin un orden que se repita en las semillas. Dos razones:
  - quien decide suma su mirada a la del cuerpo técnico, que pesa más; su capacidad de
    evaluar cambia poco el resultado (como en §6.1);
  - la terquedad tiene un costo y un beneficio que se compensan: se queda con la cantera
    y no ficha (0–0.1 fichajes por temporada), así que no mejora con el mercado, pero
    tampoco cae en la maldición del ganador (fichar a los sobrestimados). La hábil ficha
    2–3 por temporada.
- **Rotación:** con estimaciones entran 6–7 jugadores por temporada a la primera de fútbol
  (debuts y fichajes), contra 2.5 con los valores reales. Lo real en las ligas, del orden
  de 5–8 altas por temporada en un plantel de 25: la rotación sale del error de estimar.
- **Lo que no se parece a lo real:** demasiada cantera en la primera (16 de 23 en fútbol;
  en las ligas grandes, del orden de un quinto formado en el club) y planteles algo
  viejos (29–30 años; lo real, 26–27). Las dos cosas vienen del mercado: se genera a nivel
  45 y la cantera formada llega a 51–54; las rivales no tienen cantera. Lo corrige el
  mercado de jugadores entre instituciones (etapa 3) y el presupuesto en el bucle.
- **Comparado con la simulación de club de match** (handball, liga de 16, un candidato
  por puesto): primera 53.5, 7–8 de la cantera, 1.4 debuts y 1.1–1.7 fichajes. Con el
  modelo y los valores reales, la cantera pesa más (12) porque las rivales también
  eligen entre tres candidatos por puesto y el mercado se vuelve más exigente para todos.

Estas mediciones son de antes de los medios (§5.1): desde entonces, la persona sorteada
también tiene su susceptibilidad, y las variantes realistas cambian algo.

**La dirección tiene que pesar mucho** (objetivo explícito): en la gestión y en los
cuerpos técnicos, una dirigencia hábil tiene que notarse en la tabla, y hoy casi no se
nota. Para que la dirigencia pese, hace falta que decida más cosas (staff, presupuesto,
paciencia con el entrenador: etapa 2) y que lo que decide tenga consecuencias más
largas (mercado real, contratos: etapa 3). Falta medir con economía (el presupuesto en
el mercado y la cantera) y con la época (un deporte que madura).

---

### 8.2 Validación de la etapa 2 (paso 4)

Handball, simulación de club, temporadas 11–30. Primero con 11 semillas y las dirigencias
de antes; después, con las correcciones, con 6 semillas y variantes que cambian un rasgo a
la vez (diferencias pareadas por semilla, ± error estándar).

**Lo que mostró la primera medición** (11 semillas): la "terca" de antes (63 %) le ganaba a
la hábil (61 %; −2.1 ± 1.4 pareado). No por terca sino por leal: casi no fichaba (0.3 por
temporada), y fichar es perder cuando se estima con ruido, porque se elige al candidato que
más se sobreestimó (la maldición del ganador; con los valores reales se ficha 0.5 por
temporada). Dos correcciones:
- **Cautela con lo que no se conoce** (`uncertaintyAversion`, §6.1): al armar la primera,
  cada jugador se descuenta por cuánto se duda de lo que vale; quien sabe evaluar descuenta
  más (sabe que se equivoca).
- **Terquedad y lealtad separadas** (§4): la terquedad es tener un sesgo y mantenerlo a
  toda costa (no corrige sus sesgos al estimar, confía en su ojo más que en el cuerpo
  técnico, actualiza lento, defiende sus fichajes); la lealtad es el apego a lo que tiene.

**Después** (6 semillas; valor real de los fichados y de los soltados contra la media de la
liga, en puntos de valoración):

| Quien decide | Puntos | Fichajes por temporada | Fichados | Soltados |
|---|---|---|---|---|
| Valores reales | 67 % | 0.5 | +0.4 | −0.9 |
| Hábil (evaluación 85) | 66 % | 0.8 | +0.2 | −1.0 |
| Realista | 64 % | 1.7 | −0.8 | −1.0 |
| Hábil ciega (la hábil con evaluación 30) | 61 % | 0.6 | −0.6 | −0.9 |
| Abierta (sobrevalora a los veteranos, pero corrige) | 61 % | 1.7 | −1.0 | −0.7 |
| Leal (la realista con lealtad 0.95) | 59 % | 1.3 | −0.9 | −0.6 |
| Terca (el mismo sesgo, mantenido) | 58 % | 2.4 | −1.1 | −1.3 |
| Impaciente | 57 % | 3.1 | −1.3 | −1.1 |

Diferencias pareadas: evaluar bien (hábil − hábil ciega) +4.6 ± 2.1 (5 de 6 semillas);
la terquedad (abierta − terca) +3.1 ± 1.8 (5 de 6); la lealtad (leal − realista) −5.0 ± 1.3
(0 de 6); la paciencia (realista − impaciente) +7.3 ± 1.4 (6 de 6); la hábil queda a 0.6 ±
1.6 de decidir con los valores reales.

- **Ahora la dirección pesa y en el sentido esperado:** evaluar bien, no ser terco y ser
  paciente suman, cada uno, de 3 a 7 puntos porcentuales; la hábil casi iguala a quien ve
  todo.
- **La lealtad resta 5 puntos:** se queda con jugadores peores. Pero todavía nadie ve la
  química (lo que vale un grupo que juega junto), que en handball vale ~2 puntos de
  valoración (medido: un grupo afiatado contra el mismo recién armado). Con la química, la
  lealtad debería costar menos o pagar en parte: queda para la valoración colectiva.
- Esta medición es anterior a la prensa (§5.2): la fama todavía era un sorteo.
- **Con la prensa y la química** (mismas 6 semillas, handball, 30 temporadas; % de puntos):
  con información perfecta 67.7, hábil 66.1, realista 65.1, leal 63.9. Todas suben (la
  química también la usa quien ve todo: +2.2 ± 1.4 la perfecta), y la leal es la que más
  (+4.2 ± 1.4). **La lealtad ahora cuesta −1.2 ± 0.9** (leal − realista; antes −3.0 con la
  misma cuenta): ver la química le devuelve gran parte de lo que perdía, pero todavía no
  paga. Evaluar bien sigue sumando (hábil − realista +1.0 ± 0.7, 5 de 6).
- Pendiente: más semillas (las diferencias de 3 puntos tienen error de ~2) y los otros
  deportes.

## 9. Preguntas abiertas

1. **Ritmo de la época:** con qué probabilidad aparece y a qué velocidad se difunde cada
   práctica, y cómo crece la popularidad. Se calibra para que un deporte tarde décadas,
   no años, en madurar.
2. **Estado inicial:** en qué época arranca cada deporte del escenario y si las
   instituciones son nuevas o ya formadas.
3. **Registro de personas:** mover jugadores y staff al mundo afecta a core (el plantel
   tiene a sus jugadores) y a la API. Diseñarlo antes del mercado.
4. **Qué ve la app:** qué de todo esto se muestra (decisiones, personas, economía) y desde
   cuándo.
