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

**Copa:** por rondas desde el final. La final vale 1, la semifinal 0.8, los cuartos 0.65 y
el resto 0.5. En una ida y vuelta, la ida pesa el 80 % de la vuelta.

**Liga:** depende de la **fecha** y de **lo que está en juego**:

- **Una base que crece con el avance del torneo:** de 0.1 en la primera fecha a 0.3 en la
  última.
- **Lo que está en juego.** Cuánto pelea cada equipo por el primer puesto o por no ser
  último, según la diferencia de puntos y los puntos que quedan. Los puntos por victoria se
  infieren de la tabla. Si los dos pelean lo mismo (un duelo directo), suma más. La pelea
  por no ser último pesa el 70 % de la del primero.
- **Lo que está en juego pesa** \(0.85\cdot\text{avance}^{1.5}\): casi nada en las primeras
  fechas y mucho en las últimas. El primero contra el segundo en la fecha 2 vale ~0.15; en
  la fecha 25 de 28, con los dos a un punto, más de 0.75. Un partido de fin de temporada
  sin nada en juego, ~0.3.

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
- Usar las posiciones de clasificación, ascenso y descenso del sistema de ligas en lugar de
  solo el primer y el último puesto.
- La importancia de partidos fuera de liga y copa (amistosos: 0).
