/**
 * La química de un plantel (docs/GESTION.md §5.2, paso 3 de la evaluación centralizada).
 *
 * En el core, cada par de jugadores tiene una relación por tipo (en handball: la circulación
 * de la primera línea, la conexión con el pivote, la coordinación defensiva...) cuyo peso es
 * su compatibilidad realizada: sin tiempo juntos se realiza una parte (`baseRealization`);
 * con tiempo juntos (entrenando y jugando), el resto, con techo y olvido. Una compatibilidad
 * mala, con tiempo juntos, estorba más.
 *
 * **Lo que vale conservar a un jugador** frente a uno nuevo igual: la parte de sus
 * relaciones que se realizó por el tiempo juntos, que se pierde si se va. Con c_i la media
 * (por tipo de relación y por compañero) de w_ij · (1 − base / realización_ij), el
 * plantel perdería ≈ (2/n)·c_i de sinergia estructural; pasado a puntos de valoración de
 * un jugador (el plantel es la media de n), **2 · k · c_i**, con k los puntos de valoración
 * por unidad de sinergia, medidos jugando partidos entre dos equipos iguales, uno con el
 * grupo afiatado (experiencia conjunta plena) y otro recién armado, contra el efecto de
 * subir las capacidades de todos (300 partidos por condición; 1500 en 3x3):
 *
 * | Deporte | Afiatado vale (puntos) | Sinergia ganada | k |
 * |---|---|---|---|
 * | Handball | 1.9 | 0.156 | 12.2 |
 * | Vóley | 1.6 | 0.176 | 9.1 |
 * | Fútbol | 2.6 | 0.170 | 15.3 |
 * | Básquet 3x3 | 0.8 | 0.198 | 4.0 |
 */

export const CHEMISTRY_POINTS: Record<string, number> = {
  handball: 1.9 / 0.156,
  volleyball: 1.6 / 0.176,
  football: 2.6 / 0.170,
  basketball3x3: 0.8 / 0.198,
};

/** Lo que el core expone del plantel para esto. */
interface IChemistrySquad {
  memberIds: string[];
  graph: { types: string[]; weight(type: string, i: string, j: string): number };
  realization(i: string, j: string): number;
}

/**
 * Lo que vale conservar a un jugador del plantel por la química (puntos de valoración):
 * 2 · k · c_i. Sin relaciones en el plantel o sin medición del deporte, 0.
 */
export function chemistryValue(sport: string, squad: unknown, id: string): number {
  const k = CHEMISTRY_POINTS[sport];
  const s = squad as Partial<IChemistrySquad> & { params?: { baseRealization?: number } };
  if (!k || !s.graph || !s.realization || !s.memberIds?.includes(id)) return 0;
  const base = s.params?.baseRealization ?? 0;
  const others = s.memberIds.filter((j) => j !== id);
  if (!others.length || !s.graph.types.length) return 0;
  let total = 0;
  for (const t of s.graph.types) {
    let sum = 0;
    for (const j of others) {
      const r = s.realization(id, j);
      sum += r > 0 ? s.graph.weight(t, id, j) * (1 - base / r) : 0;
    }
    total += sum / others.length;
  }
  return 2 * k * (total / s.graph.types.length);
}
