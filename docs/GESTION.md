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
| G4 | La **economía está desde el principio**. Pero se simula una **historia**: cada deporte evoluciona, y la economía, el conocimiento y los medios de 1940 no son los de hoy (no existía el análisis detallado). El modelo tiene **época**. |
| G5 | El código de la gestión vive en **jl-sprt**. Lo que depende del deporte (valorar a un jugador para un puesto, el plantel tipo) lo aporta cada perfil de jl-sprt-match. |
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

Cada deporte tiene una **frontera** que avanza con los años: lo que existe y se sabe en ese
momento. Cada institución **adopta** lo que está disponible según sus personas y sus
recursos.

**Frontera (exógena, por deporte y año):** una lista de prácticas con el año en que
aparecen y cómo se difunden:

| Práctica (ejemplos) | Qué habilita en el modelo |
|---|---|
| Profesionalismo | Salarios y pases con precio; antes, jugadores amateurs (sin salario, arraigo a la institución) |
| Preparación física científica | El rol de preparador físico y la gestión de cargas (core: `physicalCoachingSkill`, `injuryManagementSkill`) |
| Medicina deportiva | Duración y recaída de las lesiones, readaptación |
| Análisis del rival (video, datos) | El rol de analista y el estudio del rival (`scoutingQuality`) |
| Red de captación | Ver jugadores de otras instituciones y de otras regiones (el mercado) |
| Mercado internacional | Pases entre federaciones |

Antes de su año, la práctica no existe: nadie la tiene. Después, se difunde: las primeras
instituciones la adoptan antes.

**Adopción (endógena, por institución):** la decide una persona (§4) según su apertura a
lo nuevo y si hay recursos para pagarla. Una dirigencia conservadora con plata llega
tarde; una innovadora sin plata, también.

**Las reglas del juego** (cambios, tarjetas, duración, puntos por victoria) también
cambian con la época, pero son de la competencia, no de la gestión: quedan fuera de este
modelo.

Los años de la frontera de cada deporte salen de su historia y se documentan con fuentes,
como las referencias de los partidos. Se arranca con el fútbol.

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
- Los **resultados** se comparan con una **expectativa** de la temporada: perder con un
  plantel que se estimaba campeón pesa distinto que perder con uno que se estimaba de
  mitad de tabla.

---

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
- **Unidad:** un dinero propio del mundo con el nivel de cada época, no monedas reales.

El riesgo conocido es el equilibrio (que no quiebren todas ni una acumule sin límite y
concentre a los mejores). Se calibra con tendencias: la concentración de los títulos en
las ligas reales de cada época.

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

---

## 9. Preguntas abiertas

1. **Frontera del fútbol:** los años y la difusión de cada práctica (se proponen con
   fuentes en la etapa 1).
2. **Inicio de la historia:** ¿desde qué año se simula cada deporte, y con qué estado
   inicial (instituciones nuevas o ya formadas)?
3. **Registro de personas:** mover jugadores y staff al mundo afecta a core (el plantel
   tiene a sus jugadores) y a la API. Diseñarlo antes del mercado.
4. **Qué ve la app:** qué de todo esto se muestra (decisiones, personas, economía) y desde
   cuándo.
