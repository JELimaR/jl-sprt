import { halfWeekIndexOf, HALFWEEKS_PER_YEAR, type AnyMatch, type AnyTeam } from "jl-sprt-core";
import { scoreValue } from "jl-sprt-match";
import type { JDateTime } from "jl-calendar";

/**
 * Rivalidades entre clubes (entidades, no equipos: la comparten la primera y las
 * inferiores), 0–1. Tienen dos partes:
 *
 * - **una base fija** (geografía, historia con que se crea el mundo): `setBase`;
 * - **una parte dinámica** que crece con lo que pasa entre los dos y se apaga con los años
 *   sin cruzarse: D ← D·e^(−λΔt) + a·importancia·ajustado + b·eliminación.
 *
 * Cada cruce suma más si el partido importaba (final, eliminatoria, definición; la
 * importancia ya incluye lo que está en juego, así que dos equipos que pelean arriba
 * temporada tras temporada se vuelven rivales) y si fue ajustado. Eliminar al otro de una
 * copa suma aparte. Sin cruces, la parte dinámica decae (medio-vida en años) y la
 * rivalidad vuelve a su base.
 */
export const RIVALRY_PARAMS = {
  /** Por partido: a · importancia · ajustado. */
  perMatch: 0.08,
  /** Por eliminación en una serie: b · importancia de la ronda. */
  perElimination: 0.15,
  /** Medio-vida de la parte dinámica, en años. */
  halfLifeYears: 4,
  /**
   * Cuánto es "ajustado", por deporte: ajustado = 1 / (1 + (diferencia/escala)²), con la
   * diferencia en la unidad principal del marcador (goles, sets, puntos).
   */
  closeMargin: { 'football': 1.5, 'handball': 4, 'basketball3x3': 4, 'volleyball': 1, 'american-football': 8 } as Record<string, number>,
};

const R = RIVALRY_PARAMS;
const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export interface IRivalryRecord { base: number; dynamic: number; at: number; meetings: number }

export class RivalryRegistry {
  private readonly _pairs = new Map<string, IRivalryRecord>();

  private record(a: string, b: string): IRivalryRecord {
    const k = key(a, b);
    let r = this._pairs.get(k);
    if (!r) { r = { base: 0, dynamic: 0, at: 0, meetings: 0 }; this._pairs.set(k, r) }
    return r;
  }

  /** Base fija de la rivalidad entre dos entidades (0–1). */
  setBase(entityA: string, entityB: string, base: number): void {
    if (!(base >= 0 && base <= 1)) throw new Error(`rivalry base must be in [0, 1] (got ${base})`);
    this.record(entityA, entityB).base = base;
  }

  /** Parte dinámica decaída hasta la media semana `period`. */
  private decayed(r: IRivalryRecord, period: number): number {
    const years = Math.max(0, period - r.at) / HALFWEEKS_PER_YEAR;
    return r.dynamic * Math.exp(-years * Math.LN2 / R.halfLifeYears);
  }

  /** Rivalidad entre dos entidades en una fecha. */
  get(entityA: string, entityB: string, date: JDateTime): number {
    const r = this._pairs.get(key(entityA, entityB));
    if (!r) return 0;
    return Math.min(1, r.base + this.decayed(r, halfWeekIndexOf(date)));
  }

  /** Rivalidad entre los clubes de dos equipos. */
  between(a: AnyTeam, b: AnyTeam, date: JDateTime): number {
    return a.entity.id === b.entity.id ? 0 : this.get(a.entity.id, b.entity.id, date);
  }

  private add(a: AnyTeam, b: AnyTeam, date: JDateTime, amount: number): void {
    if (a.entity.id === b.entity.id) return;
    const r = this.record(a.entity.id, b.entity.id);
    const period = halfWeekIndexOf(date);
    r.dynamic = Math.min(1 - r.base, this.decayed(r, period) + amount);
    r.at = period;
  }

  /** Un partido terminado: suma según su importancia y cuán ajustado fue. */
  recordMatch(match: AnyMatch): void {
    const res = match.result;
    if (!res) return;
    const h = res.getScore(match.homeTeam.id), a = res.getScore(match.awayTeam.id);
    const diff = Math.abs(scoreValue(h) - scoreValue(a));
    const scale = R.closeMargin[h.type] ?? 2;
    const close = 1 / (1 + (diff / scale) ** 2);
    this.add(match.homeTeam, match.awayTeam, match.date, R.perMatch * match.importance * close);
    this.record(match.homeTeam.entity.id, match.awayTeam.entity.id).meetings++;
  }

  /** Una serie de copa definida: el eliminado le guarda rencor al que lo eliminó. */
  recordElimination(winner: AnyTeam, loser: AnyTeam, date: JDateTime, importance: number): void {
    this.add(winner, loser, date, R.perElimination * importance);
  }

  /** Las rivalidades conocidas en una fecha, de mayor a menor. */
  list(date: JDateTime): { a: string; b: string; rivalry: number; meetings: number }[] {
    const period = halfWeekIndexOf(date);
    return [...this._pairs.entries()]
      .map(([k, r]) => { const [a, b] = k.split('|'); return { a, b, rivalry: Math.min(1, r.base + this.decayed(r, period)), meetings: r.meetings } })
      .sort((x, y) => y.rivalry - x.rivalry);
  }
}
