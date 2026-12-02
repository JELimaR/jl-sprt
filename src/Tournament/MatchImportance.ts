import type { AnyTeamTableItem } from "jl-sprt-core";

/**
 * Importancia de un partido (0–1) para los motores de jl-sprt-match: la presión sobre la
 * forma del día de cada jugador y cuánto mueve la moral el resultado
 * (jl-sprt-match/docs/PERSONALIDAD.md). Se calcula al empezar el partido, con lo que se
 * sabe en ese momento.
 *
 * Tiene dos partes, que se combinan como probabilidades independientes,
 * 1 − (1 − fase)(1 − peso · rivalidad):
 *
 * - **la fase:** en una copa, la ronda (la final vale 1); en una liga, la fecha y lo que
 *   está en juego en la tabla: el título, la clasificación, el ascenso o el descenso
 *   (StakeCuts.ts). No es lo mismo que el primero y el segundo se crucen en la fecha 2 que
 *   en la 25;
 * - **la rivalidad** entre los dos clubes (Rivalry.ts).
 */
export const IMPORTANCE_PARAMS = {
  /** Copa: importancia por rondas desde el final (final, semifinal, cuartos, el resto). */
  knockout: [1, 0.8, 0.65, 0.5] as readonly number[],
  /** En una ida y vuelta, la ida pesa esta fracción de la vuelta. */
  firstLeg: 0.8,
  /** Liga: base al comienzo y al final del torneo (sin nada en juego). */
  leagueStart: 0.1,
  leagueEnd: 0.3,
  /**
   * Liga: lo que está en juego pesa stakes · avance^stakesExponent (casi nada en las
   * primeras fechas; mucho en las últimas).
   */
  stakes: 0.85,
  stakesExponent: 1.5,
  /** Sin cortes conocidos: peso de la pelea por evitar el último puesto respecto de la del primero. */
  bottomWeight: 0.7,
  /** Con cortes conocidos: peso de un corte que no es el título (clasificación, ascenso, descenso). */
  secondaryWeight: 0.8,
  /** Un duelo directo (los dos pelean lo mismo) suma esta fracción de la menor contienda. */
  directDuel: 0.5,
  /** Peso de la rivalidad en la importancia. */
  rivalry: 0.5,
};

const P = IMPORTANCE_PARAMS;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Combina importancias como probabilidades independientes. */
export function combineImportance(...xs: number[]): number {
  return 1 - xs.reduce((acc, x) => acc * (1 - clamp01(x)), 1);
}

/**
 * Copa: importancia de una ronda. `roundsFromEnd` = 0 en la final. En una ida y vuelta,
 * la ida vale `firstLeg` de la vuelta.
 */
export function knockoutImportance(roundsFromEnd: number, leg: 'single' | 'first' | 'second' = 'single'): number {
  const base = P.knockout[Math.min(roundsFromEnd, P.knockout.length - 1)];
  return leg === 'first' ? base * P.firstLeg : base;
}

/**
 * Liga: cuánto pelea un equipo por un corte de la tabla, 0–1: 1 si la diferencia con
 * quien está del otro lado del corte es nula; 0 si ya no la puede descontar (o perder)
 * con los partidos que quedan.
 */
function contention(gap: number, maxLeft: number, perWin: number): number {
  if (gap > maxLeft) return 0;
  return clamp01(1 - gap / (maxLeft + perWin));
}

/**
 * Liga: lo que está en juego en un partido según la tabla al empezar (`table` ordenada,
 * con los partidos ya terminados). `remaining` son los partidos que le quedan a cada
 * equipo, incluido este. `cuts` son los cortes de la tabla (StakeCuts.ts: campeón,
 * clasificación, ascenso, descenso); sin ellos, el primer y el último puesto. El corte del
 * título (1) pesa 1; los demás, `secondaryWeight`.
 */
export function leagueStakes(table: AnyTeamTableItem[], homeId: string, awayId: string, remaining: number, cuts?: number[]): number {
  const n = table.length;
  if (n < 2 || remaining <= 0) return 0;
  const played = table.filter((t) => t.P > 0);
  if (!played.length) return 0;
  // Puntos por victoria, inferidos de la tabla (el mejor promedio de puntos por partido).
  const perWin = Math.max(1, ...played.map((t) => t.ps / t.P));
  const maxLeft = perWin * remaining;
  const lines = (cuts ?? [1, n - 1]).filter((b) => b >= 1 && b < n);
  const weight = (b: number) => (b === 1 ? 1 : cuts ? P.secondaryWeight : P.bottomWeight);
  // Contienda de un equipo en cada corte: si está arriba, cuánto le pueden descontar quien
  // está justo abajo; si está abajo, cuánto le falta para quien está justo arriba.
  const stakeAt = (id: string, b: number) => {
    const pos = table.findIndex((x) => x.team.id === id);
    if (pos < 0) return 0;
    const above = table[b - 1], below = table[b];
    const gap = pos < b ? table[pos].ps - below.ps : above.ps - table[pos].ps;
    return weight(b) * contention(gap, maxLeft, perWin);
  };
  let best = 0;
  for (const b of lines) {
    const h = stakeAt(homeId, b), a = stakeAt(awayId, b);
    // Un duelo directo (los dos pelean el mismo corte) suma.
    best = Math.max(best, Math.max(h, a) + P.directDuel * Math.min(h, a));
  }
  return clamp01(best);
}

/**
 * Liga: importancia por la fecha (`progress` 0–1: 0 en la primera, 1 en la última) y lo que
 * está en juego.
 */
export function leagueImportance(progress: number, stakes: number): number {
  const base = P.leagueStart + (P.leagueEnd - P.leagueStart) * progress;
  return combineImportance(base, P.stakes * stakes * Math.pow(clamp01(progress), P.stakesExponent));
}

/** Importancia final: la fase y la rivalidad. */
export function matchImportance(phase: number, rivalry: number): number {
  return combineImportance(phase, P.rivalry * rivalry);
}
