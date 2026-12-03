# Plan — Federación con un sistema de ligas que crece (caso de uso 3 de la app)

> Objetivo: que una federación se simule temporada tras temporada, sin límite de años,
> mientras suma instituciones y cambia su sistema de ligas, y que la app lo muestre
> consumiendo DTOs del `ElementController` (no armando el dominio a mano).
>
> Caso de uso: `jl-sprt-app/docs/UseCases.md` §3. Documentos hermanos: `SPORT_WORLD.md`
> (el mundo, el calendario único, la transición de temporada) y `API_CONTROLLERS.md`
> (el contrato de los controllers y sus DTOs).

---

## 0. El caso, en una tabla

| Año | Instituciones | Sistema de ligas |
|---|---|---|
| 1 | 8 | Primera de 8 |
| 2 | 13 (+5) | Primera de 8; los nuevos no juegan |
| 3 | 18 (+5) | Primera de 8; los nuevos no juegan |
| 4 (transición) | 18 | Primera de 8 sin descensos; Segunda temporal con los 10 nuevos, ascienden 2 |
| 5 en adelante | 18 | Primera de 10, Segunda de 8; descienden 2 y ascienden 2 |

Todas a ida y vuelta. Todos entran al ranking de la federación al sumarse; los que no
juegan quedan detrás de los que ya estaban. Se muestra: tablas y partidos de cada división
(de la temporada actual y de las anteriores), calendario, ranking de la federación,
ascensos y descensos de cada temporada, historial (sistema vigente, campeones, posiciones
finales), páginas de equipo e institución.

---

## 1. Lo que ya existe

| Pieza | Dónde | Estado |
|---|---|---|
| Mundo con calendario único, rankings y temporada en curso | `src/World/SportWorld.ts` | Hecho (SPORT_WORLD pasos 1–4) |
| Ciclo de temporada: `openSeasonTournaments` → `runSeason` → `closeSeason` (consolida rankings, ascensos/descensos, abre N+1) | `SportWorld` | Hecho, con tests de dos temporadas encadenadas y determinismo |
| Sistema de ligas por categoría con divisiones, ascensos y descensos (`IDivisionCondition { N, r, p }`) y bandera `isTransition` | `data/Entities/LeagueSystem.ts`, `verifyLeagueSystem.ts` | Hecho |
| Federación: ranking por categoría, sumar institución al ranking (al final), cambiar el sistema de ligas validando que alcancen los equipos, crear los torneos de la temporada, actualizar el ranking con ascensos/descensos | `data/Entities/Federation.ts` | Hecho; `updateLeagueSystem` imprime con `console.log` (limpiar) |
| Historia de rankings por temporada | `RankingStore` (metadata.season) | Hecho, solo rankings |
| API de entidades y de simulación sobre el mundo | `EntityController`, `ElementController` | La simulación expone liga simple y copa (una sesión = un torneo); no hay federación ni temporadas |
| App | `jl-sprt-app` | Liga simple, copa y kits; migración a DTOs a medias (`APP_MIGRATION.md`); depende de `jl-sprt ^4.2.3` (el local es 5.0.0, sin publicar) |

---

## 2. Lo que falta

1. **El guion de crecimiento**: nada aplica "en el año 2 se suman 5 instituciones" ni "en
   el año 4 el sistema pasa a transición". Hoy `closeSeason` cierra y abre en un solo paso,
   sin un momento para cambiar el mundo entre temporadas.
2. **La transición** (verificado con una prueba, `dummy`, 18 equipos):
   - Una Primera de 8 con `r = 0` y una Segunda temporal de 10 con `p = 2` no se puede
     construir: `LeagueSystem` arma la regla de descenso `{min: 9, max: 8}` y falla. La
     validación la rechaza antes de jugar.
   - El camino de la librería es `LeagueSystem.getLeagueSystemTransitionCondition(prev,
     next)` (lo usa `fede_inst_Example`): de 8 a 10 + 8 da una transición de una sola
     división de 8 sin descensos, y los 2 lugares nuevos de la Primera se llenan por el
     orden del ranking de la federación, no con una Segunda temporal. El caso de uso de la
     app pide otra cosa: hay que decidir cuál vale.
   - Una transición que la validación acepta con ascensos y descensos distintos entre
     divisiones (Primera `r = 1`, Segunda `p = 2`) se juega, pero `closeSeason` falla en
     `setTeamInRanking` ("Hay elementos que se repiten"): `updateRankingsPerCategory`
     ubica a los que suben en `pos − p` y a los que bajan en `pos + r`, y eso solo cierra
     si `p` de cada división es igual a `r` de la de arriba. El ranking no se corrompe
     (la validación lo frena), pero la temporada no se puede cerrar.
3. **Historia por temporada más allá del ranking**: tablas finales de cada división,
   campeones, ascensos y descensos y el sistema de ligas vigente (SPORT_WORLD, punto abierto
   5).
4. **API**: crear una simulación de federación, avanzar cruzando temporadas con un solo
   botón y consultar por división y por temporada.
5. **La app**: la página del caso 3 (y terminar de migrar a DTOs los componentes que
   reusa: tabla, partidos, calendario).

---

## 3. Decisiones (con recomendación)

| # | Decisión | Opciones | Recomendación |
|---|---|---|---|
| D1 | Dónde vive el guion de crecimiento | (a) datos del escenario: cambios programados por año; (b) una regla de la federación ("con 18 instituciones, pasar a dos divisiones") | **(a) primero**: el caso es un guion fijo y así se prueba; la regla automática se agrega después sobre el mismo mecanismo |
| D2 | Cómo se cruza la temporada desde la app | (a) botón aparte "cerrar temporada"; (b) `advance` detecta el fin y cierra y abre solo | **(b)**: el caso pide "sin cortes". El cierre sigue siendo un paso explícito del dominio (SPORT_WORLD §1.6); lo dispara el controller, no un evento del calendario |
| D3 | Qué guarda la historia de cada temporada | (a) solo rankings; (b) un registro por temporada: sistema de ligas, tablas finales, campeones, ascensos y descensos, ranking final | **(b)**, en memoria y como DTO plano (serializable para una futura persistencia). Los partidos de temporadas pasadas: sus DTOs, guardados al cerrar |
| D4 | Deporte | (a) cualquiera de la app; (b) solo `dummy` | Elegible al entrar (como la liga simple). Con el fútbol nuevo (≈ 0.13 s por partido) una temporada de 18 equipos son 146 partidos, ≈ 20 s más el entrenamiento: hay que avanzar de a evento o por intervalos, no todo de una. Los tests usan `dummy` |
| D5 | Publicación | La app usa `jl-sprt 4.2.3`; el fútbol por individuos cambia la API del perfil | Publicar en orden core 4.6.0 → match 5.0.0 → jl-sprt 5.x (lo hacés vos) antes del paso de la app |

---

## 4. Pasos

> Cada paso compila y corre la suite completa antes del siguiente.

**Paso 1 — El caso 3 en el dominio, como test (jl-sprt).** Un test de integración con
`SportWorld` y el deporte `dummy` que corre los años 1 a 6 del guion armando los cambios a
mano entre temporadas. Verifica: los nuevos entran al ranking detrás; los años 2 y 3 juega
solo la Primera de 8; en el 4 la Primera no desciende y suben 2 de la Segunda temporal; en
el 5 la Primera tiene 10 (los 8 más los 2) y la Segunda 8; en el 6 descienden 2 y ascienden
2; nunca se pierde ni se duplica un equipo. Arreglar lo que falle (probable: la transición
en `updateRankingsPerCategory`). Quitar los `console.log` de `updateLeagueSystem`.

**Paso 2 — Cambios entre temporadas (jl-sprt).** Separar `closeSeason` en cerrar → aplicar
cambios → abrir, y agregar al mundo cambios programados por año (D1): sumar instituciones a
una federación y reemplazar su sistema de ligas. Un escenario declarativo (`IFederationScenario`:
federación, deporte, semilla y la lista de cambios por año) arma el mundo del caso 3. El
test del paso 1 pasa a usarlo.

**Paso 3 — Historia por temporada (jl-sprt).** Al cerrar cada temporada, un
`ISeasonRecordDTO`: año, sistema de ligas vigente (divisiones con N, ascensos y
descensos), tabla final y campeón de cada división, quiénes ascendieron y descendieron, el
ranking de la federación al cerrar y los partidos de la temporada como DTOs. El mundo
guarda la lista.

**Paso 4 — API de federación (jl-sprt, `ElementController`).** Una sesión de federación
sobre el mundo:

- `createFederationSimulation({ sport, seed, scenario })` → `ISimulationRef`.
- `advance` / `advanceToNextEvent` / `advanceIntervals`: al vaciarse la temporada cierran y
  abren la siguiente (D2); el resultado dice si cambió la temporada.
- Consultas con temporada opcional (por defecto, la en curso): `getSeasons`,
  `getDivisions(season?)`, `getStandings(divisionId, season?)`,
  `getMatches(divisionId, season?)`, `getFederationRanking(season?)`,
  `getPromotions(season)`, `getSeasonRecord(season)`; equipo e institución como hoy.
- Tests del controller con `dummy`.

**Paso 5 — Publicación.** Bump y publicación en el orden de D5 (lo hacés vos); instalar en
la app.

**Paso 6 — La app (`jl-sprt-app`).** Página `/tests/federation`: elegir deporte, botón de
avance, selector de temporada y de división, tablas, partidos, calendario, ranking,
ascensos y descensos, historial. Reusa `StandingsTable`, `MatchList` y `CalendarMini` ya
migrados a DTOs (los pasos pendientes de `APP_MIGRATION.md` que tocan esos componentes van
antes). Leer la guía de la versión de Next del repo antes de escribir código (`AGENTS.md`).

---

## 5. Riesgos

- **La transición** (paso 1) puede pedir cambiar cómo `LeagueSystem` describe los ascensos
  y descensos cuando no coinciden entre divisiones.
- **El tiempo de simulación** con el fútbol real: la página tiene que avanzar de a poco y
  el server no debe bloquearse en una temporada entera.
- **La memoria de la historia**: guardar todos los partidos de todas las temporadas crece
  sin límite; si molesta, la historia guarda tablas y campeones y los partidos solo de las
  últimas temporadas.

## 6. Fuera de alcance (por ahora)

Copas de la federación, las categorías juveniles en el sistema de ligas, la regla
automática de crecimiento (D1 b), confederaciones y torneos internacionales, LOD y
persistencia.
