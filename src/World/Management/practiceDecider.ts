import { PRACTICES, type PracticeId } from "../Sport/SportState";
import { sportingDecisionMaker } from "./Directors";
import { defaultBudgetTotal, spendingLimit } from "./Economy";
import { affordablePractices, budgetSharesOf, institutionAdoptionProbability } from "./practices";
import type { IInstitutionDecider, IManagementAction } from "./SeasonDecision";

const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/**
 * Decide, para la temporada siguiente, el reparto del presupuesto (según la persona que
 * decide y la plata que tiene) y qué prácticas adopta o deja (según su apertura, su
 * terquedad, su plata y lo que puede pagar). Ver `practices.ts`.
 */
export const PRACTICE_DECIDER: IInstitutionDecider = {
  decide: ({ world, institution, random, management, economy, round }) => {
    if (round === 'vacancies') return [];
    if (!management?.polityId) return [];
    const id = institution.id;
    const st = world.getSportState(management.polityId, institution.sport);
    const polity = world.getPolity(management.polityId)!;
    if (!st || !polity.history.length) return [];
    const d = sportingDecisionMaker(management);
    const actions: IManagementAction[] = [];

    // Plata: ingresos relativos a la mediana del deporte en el país.
    let wealth = 1;
    let operations = Infinity; // sin economía, no hay restricción
    if (economy?.lastRevenue !== undefined && economy.lastRevenue > 0) {
      const peers = world.getInstitutions()
        .filter((i) => i.sport === institution.sport && world.getInstitutionManagement(i.id)?.polityId === management.polityId)
        .map((i) => world.getEconomy(i.id)?.lastRevenue)
        .filter((x): x is number => x !== undefined && x > 0);
      wealth = economy.lastRevenue / (median(peers) ?? economy.lastRevenue);
      const shares = budgetSharesOf(d, wealth);
      const total = Math.min(economy.budget?.total ?? defaultBudgetTotal(economy.lastRevenue, economy.cash), spendingLimit(economy.lastRevenue, economy.cash));
      actions.push({ kind: 'set-budget', total, shares });
      operations = total * shares.operations / economy.lastRevenue;
    }

    // Prácticas: las que adopta este año, y las que puede pagar.
    const has = world.practicesOf(id);
    const openness = polity.regime().openness;
    const fresh: PracticeId[] = [];
    for (const p of PRACTICES) {
      if (has.has(p)) continue;
      const gate = world.practiceGateFor(id, p);
      const prob = gate > 0 ? institutionAdoptionProbability(d, gate, st.adoption(p), openness, wealth) : 0;
      if (random.next() < prob) fresh.push(p);
    }
    const weight = (p: PracticeId) => st.profile.practiceWeights[p];
    const desired = [...has, ...fresh].sort((a, b) => weight(b) - weight(a) || PRACTICES.indexOf(a) - PRACTICES.indexOf(b));
    const afford = affordablePractices(desired, operations);
    for (const p of fresh) if (afford.has(p)) actions.push({ kind: 'adopt-practice', practice: p });
    for (const p of has) if (!afford.has(p)) actions.push({ kind: 'drop-practice', practice: p });
    return actions;
  },
};
