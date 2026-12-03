# Importancia de los partidos y rivalidades

jl-sprt calcula la **importancia** de cada partido (0–1) y la pasa a jl-sprt-match, donde
mueve dos cosas:

- **la presión** sobre la forma del día de cada jugador, según su respuesta a la presión;
- **cuánto cambia la moral** con el resultado.

Ver `jl-sprt-match/docs/PERSONALIDAD.md`.

Código: `src/Tournament/MatchImportance.ts` y `src/Tournament/Rivalry.ts`. Se conectan en
`League` y `SingleElimination`; el registro de rivalidades vive en el
`SimulationContext`.

## Cómo llega al partido

Core acepta la importancia como un número o como una función que **se evalúa al empezar el
partido** (`IMatchCreationInfo.importance`, también en la serie). Así jl-sprt mira la tabla
y las rivalidades de ese momento, no las del sorteo. Llega a los motores en
`MatchConditions.importance`.

## Fase

Se combina con la rivalidad como probabilidades independientes:
\(1-(1-\text{fase})(1-0.5\cdot\text{rivalidad})\).

**Copa:** por rondas desde el final de la etapa. La final vale 1, la semifinal 0.8, los
cuartos 0.65 y el resto 0.5. En una ida y vuelta, la ida pesa el 80 % de la vuelta.

Eso se multiplica por **lo que decide la etapa** (`playoffStakeWeight`), porque una fase
final puede tener varias etapas: la final y el partido por el tercer puesto.

| La etapa define | Peso | Ejemplo |
|---|---|---|
| Al campeón del torneo | 1 | La final |
| Un corte (algo cambia entre el 1.º y el 2.º de la etapa) | 0.8 | Tercer puesto, si el tercero clasifica a otro torneo |
| Solo posiciones | 0.5 | Tercer puesto sin consecuencias |

**Liga:** depende de la **fecha** y de **lo que está en juego**:

- **Una base que crece con el avance del torneo:** de 0.1 en la primera fecha a 0.3 en la
  última.
- **Lo que está en juego:** cuánto pelea cada equipo por cada **corte** de la tabla (ver
  abajo), según la diferencia de puntos con quien está del otro lado y los puntos que
  quedan. Los puntos por victoria se infieren de la tabla. Si los dos pelean el mismo corte
  (un duelo directo), suma más. El título pesa 1; los otros cortes (clasificación, ascenso,
  descenso), 0.8.
- **Lo que está en juego pesa** \(0.85\cdot\text{avance}^{1.5}\): casi nada en las primeras
  fechas y mucho en las últimas. El primero contra el segundo en la fecha 2 vale ~0.15; en
  la fecha 25 de 28, con los dos a un punto, más de 0.75. Un partido de fin de temporada
  sin nada en juego, ~0.3.

## Cortes de la tabla: qué está en juego

Un corte es una posición donde cambia el destino: el campeón, los que pasan a la fase
siguiente o a otro torneo, los que ascienden o descienden. No hace falta saber qué
significa cada corte (si estar arriba es bueno o malo), solo dónde está. Se deducen de
quienes **consumen** los rankings (`src/Tournament/StakeCuts.ts`):

- **Las etapas que toman posiciones** del ranking de esta etapa (`rs_<etapa>`) o del final
  del torneo (`tr_<torneo>`), en cualquier torneo registrado (`qualifyConditions`).
- **Las reglas del ranking final del torneo** (`qualyRules`, que el almacén de
  configuraciones ahora guarda). El sistema de ligas les agrega el campeón, los ascensos y
  los descensos. Todo torneo tiene, además, un campeón.

Las posiciones del ranking final se traducen a la etapa con la lista de procedencia de la
última fase. En una etapa de grupos, la tabla de la etapa ordena primero por posición
dentro del grupo, así que el corte \(b\) de la etapa es el corte \(\lceil b/\text{grupos}\rceil\)
del grupo. Si \(b\) no es múltiplo (pasan "los mejores terceros"), los de esa posición
también tienen algo en juego.

Ejemplo: una división de 8 con campeón, dos ascensos y dos descensos tiene los cortes 1, 2
y 6. Sin información (una liga suelta, sin contexto), se usan el primer y el último puesto.

## Rivalidades

Son entre **clubes** (entidades), no entre equipos: la comparten la primera y las
inferiores. Tienen dos partes:

- **Una base fija** (`setBase`): geografía, historia con que se crea el mundo.
- **Una parte dinámica**, que se apaga con los años sin cruzarse (medio-vida de 4 años):
  \[D \leftarrow D\cdot e^{-\lambda\Delta t} + 0.08\cdot\text{importancia}\cdot\text{ajustado}
  \ (\text{por partido}) + 0.15\cdot\text{importancia de la ronda}\ (\text{por eliminación})\]

"Ajustado" es \(1/(1+(\text{diferencia}/\text{escala})^2)\), con la escala de cada deporte:
1.5 goles en el fútbol, 4 en el handball y el 3x3, 1 set en el vóley, 8 puntos en el
fútbol americano.

Consecuencias:

- **Se forman solas.** Como la importancia ya incluye lo que está en juego, dos equipos que
  pelean arriba temporada tras temporada se vuelven rivales. Las eliminaciones en copa
  pesan aparte.
- **Se enfrían.** Si uno desciende y dejan de cruzarse, la rivalidad vuelve a su base.
- **Se consultan:** `rivalries.list(fecha)` las da de mayor a menor, con la cantidad de
  cruces.

Los parámetros (`IMPORTANCE_PARAMS`, `RIVALRY_PARAMS`) son de diseño. Conviene revisarlos
con una simulación de varias décadas: ¿aparecen clásicos nuevos cuando dos equipos dominan
juntos, y se enfrían los que se separan?

## Pendiente

- Bases geográficas automáticas (misma ciudad o región) cuando el mundo tenga ubicación.
- Cortes que dependen de otros resultados (por ejemplo, un cupo que pasa al siguiente si
  el clasificado ya entró por la copa): hoy cada corte es fijo.
- La importancia de partidos fuera de liga y copa (amistosos: 0).
