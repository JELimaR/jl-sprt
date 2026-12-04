import type { IFormationEra } from "jl-sprt-match";
import type { SportState } from "./SportState";

/**
 * La época de formación de los jugadores generados en un país, desde el estado de su
 * deporte (docs/GESTION.md §3; jl-sprt-match: profiles/formationEra.ts).
 *
 * - **Volumen** (horas, competencias organizadas, edad de inicio): crece con la
 *   popularidad (más chicos jugando, más ligas juveniles; satura en 0.25) y con el
 *   profesionalismo (academias, dedicación). 0.15 en los comienzos.
 * - **Método:** preparación física (40 %), medicina deportiva (30 %) y análisis (30 %),
 *   según la parte de las instituciones que los adoptó. 0.1 sin ninguno.
 *
 * Pesos y saturaciones fijados al diseñar; no hay datos con que calibrarlos.
 */
export function formationEraOf(state: SportState): IFormationEra {
  const popularity = Math.min(1, state.popularity / 0.25);
  const volume = 0.15 + 0.85 * (0.5 * popularity + 0.5 * state.adoption("professionalism"));
  const methods = 0.4 * state.adoption("physical-preparation")
    + 0.3 * state.adoption("sports-medicine")
    + 0.3 * state.adoption("opponent-analysis");
  return { volume, method: 0.1 + 0.9 * methods };
}
