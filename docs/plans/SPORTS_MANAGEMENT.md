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

## 2. Decisiones a tomar antes de empezar

| # | Decisión | Opciones | Recomendación |
|---|---|---|---|
| G1 | **¿Quién gestiona?** | (a) todas las instituciones las gestiona la simulación (un mundo que se mueve solo); (b) además, el usuario puede tomar una institución y decidir él (juego de gestión) | **(a) primero**, diseñado para que (b) sea reemplazar al que decide por la interfaz: toda decisión pasa por un "decisor" con la misma entrada y salida |
| G2 | **¿Quién decide dentro de la institución?** | (a) la institución como una caja; (b) una persona con capacidades: el **director deportivo**, como el cuerpo técnico | **(b)**: reusa el modelo de staff de core (capacidades, observación, estimación, sesgos). Un mal director contrata mal y promueve mal |
| G3 | **¿Con qué información decide?** | (a) valores reales; (b) lo que estiman sus observadores (cuerpo técnico de cada categoría, ojeadores) | **(b)**, como el cuerpo técnico en el partido. La simulación de club actual usa (a) y queda como referencia de "decisor perfecto" |
| G4 | **¿Economía?** | (a) desde el principio; (b) después, primero recursos en unidades propias | **(b)**: primero las decisiones deportivas con límites simples (cupos, cantidad de fichajes); el presupuesto entra en la etapa 4 y convierte esos límites en precios |
| G5 | **¿Dónde vive el código?** | core / match / jl-sprt | Lo genérico de la gestión (institución, director, contratos, presupuesto, decisiones de temporada) en **jl-sprt**, donde viven `Institution` y `SportWorld`. Lo que depende del deporte (valorar a un jugador para un puesto, la plantilla tipo) lo aporta cada perfil de match, como hoy `CLUB_SPORTS`. Core solo si hace falta un concepto del individuo (el director como miembro de staff) |
| G6 | **¿Cómo se valida?** | — | Con la simulación de club de 50 temporadas como banco de pruebas, contra referencias reales (edad media de los planteles, parte de la cantera en la primera, rotación por temporada, duración de los entrenadores) y comparando con el decisor perfecto (G3) |

---

## 3. Etapas

> Cada etapa termina con tests, la suite completa y una corrida de la simulación de club
> (al menos fútbol y handball) documentada.

**Etapa 0 — Diseño (este documento + un `GESTION.md` de modelo).** Cerrar G1–G6. Escribir
el modelo: entidad, proyecto deportivo, director deportivo, decisiones por temporada y
dentro de la temporada, qué lee cada decisión y qué cambia. Decidir qué parte de
`RespGPT_Gestion.md` pasa a la teoría (TEO) y cuál queda como diseño.

**Etapa 1 — Gestión de los planteles del club (gestión de equipos).** Llevar al dominio la
lógica que hoy vive en la herramienta de simulación, con un decisor:
- Al cerrar la temporada: quién sube de categoría (por edad y por nivel estimado), quién
  juega para arriba, quién queda libre, quiénes completan la reserva con el cupo de
  mayores, cuántos chicos entran a la escuela.
- Dentro de la temporada: la reserva como lugar para sumar minutos (los que no juegan en
  la primera, los que vuelven de una lesión, `LESIONES.md` §7) y convocar de la reserva
  cuando faltan en la primera.
- El director deportivo (G2) decide con lo que estima (G3).
- Resultado: la simulación de club usa el modelo en lugar de su lógica propia; medir
  cuánto pierde el decisor realista frente al perfecto.

**Etapa 2 — Personas del staff (recursos humanos).** Contratar y despedir entrenadores,
analistas y preparadores físicos por categoría; un mercado de staff (personas generadas
con perfiles); evaluación del entrenador por resultados contra lo esperado (el
director tiene una expectativa de la temporada); duración de los ciclos. Referencia:
permanencia media de los entrenadores en las ligas reales.

**Etapa 3 — Mercado de jugadores entre instituciones.** Pases entre instituciones del
mundo y jugadores libres: valoración estimada, interés de las dos partes, el jugador
elige (nivel del club, minutos que espera). Contratos con duración (sin salario todavía):
vencen, se renuevan o el jugador se va libre. El mercado deja de ser un generador.

**Etapa 4 — Economía.** Presupuesto por temporada: ingresos (resultados, premios,
asistencia según el tamaño de la institución, ventas de jugadores) y gastos (salarios de
jugadores y staff, instalaciones). Los contratos tienen salario; los pases, precio. La
restricción presupuestaria reemplaza los cupos de las etapas 1–3. Riesgo: el equilibrio
(que no todos quiebren ni acumulen sin límite) necesita calibración propia.

**Etapa 5 — Instalaciones y servicios (sistema de soporte).** `trainingFacilities` se
descompone (campo de entrenamiento, gimnasio, recuperación, servicio médico), cada una con
su efecto en lo que core ya modela (calidad del entrenamiento, recuperación, riesgo y
duración de las lesiones) y con inversión y mantenimiento que pagan con el presupuesto.

**Etapa 6 — Proyecto deportivo y evaluación.** Objetivos por temporada (estado deseado:
ascender, mantenerse, formar), estilo de la institución (`coordination`: la cantera juega
como la primera y el entrenador se elige por estilo), evaluación de la gestión y del
director (que también puede ser reemplazado).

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
