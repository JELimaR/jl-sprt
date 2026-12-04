import type { IRandomSource, TypeCategory } from "jl-sprt-core";
import type { SportWorld } from "../SportWorld";
import { sportingDecisionMaker } from "./Directors";
import { COACH_MARKET, coachAge, coachCandidates, contractLengthOf, estimateCoach, type ICoach, type ICoachTenure } from "./Coaches";
import { MEDIA_VISIBILITY } from "./mediaAmbience";
import type { IInstitutionDecider, IManagementAction } from "./SeasonDecision";
import { levelFromSpending } from "./Squads";

/**
 * Decisor de los entrenadores principales (plan SPORTS_MANAGEMENT etapa 2, paso 1;
 * Coaches.ts): en cada categoría cuyo contrato vence o cuyo entrenador se retira, quien
 * decide lo deportivo compara al que está con los candidatos del mercado y renueva o
 * contrata.
 */

export interface IHireCoachAction extends IManagementAction {
  kind: 'hire-coach';
  category: TypeCategory;
  coach: ICoach;
  contractUntil: number;
  exit: ICoachTenure['exit'];
  /** Lo que estimó de cada uno (para medir). */
  estimated: number;
}
export interface IRenewCoachAction extends IManagementAction {
  kind: 'renew-coach';
  category: TypeCategory;
  contractUntil: number;
  estimated: number;
}

const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

export function proposeCoachDecisions(
  world: SportWorld, institutionId: string, random: IRandomSource,
  /** Con `perfectInformation`, ve lo que vale cada uno, sin sesgos ni continuidad. */
  opts: { perfectInformation?: boolean } = {},
): (IHireCoachAction | IRenewCoachAction)[] {
  const inst = world.getInstitution(institutionId);
  const m = world.getInstitutionManagement(institutionId);
  if (!inst || !m) return [];
  const season = world.currentSeason, next = season + 1;
  const d = sportingDecisionMaker(m);
  const media = world.mediaLevelFor(institutionId), pressure = world.pressureFor(institutionId);

  // Los mejores entrenadores van a donde hay plata: el gasto en plantel contra la mediana del país.
  const spend = (id: string) => { const b = world.getEconomy(id)?.budget; return b ? b.total * b.shares.squad : undefined; };
  const peers = world.getInstitutions().filter((i) => i.sport === inst.sport && world.getInstitutionManagement(i.id)?.polityId === m.polityId);
  const shift = levelFromSpending(0, spend(institutionId), median(peers.map((i) => spend(i.id)).filter((x): x is number => x !== undefined)),
    COACH_MARKET.perDoubling, COACH_MARKET.cap);

  const out: (IHireCoachAction | IRenewCoachAction)[] = [];
  for (const c of inst.categories) {
    const tenure = world.currentCoachTenure(institutionId, c);
    if (!tenure) continue;
    const current = world.getCoach(tenure.personId)!;
    const retires = coachAge(current, next) >= COACH_MARKET.retirementAge;
    if (!retires && tenure.contractUntil > season) continue;
    const r = random.fork(c);
    const visibility = MEDIA_VISIBILITY[c];
    const look = (coach: ICoach, known: boolean, key: string) => opts.perfectInformation ? coach.quality
      : estimateCoach(d, coach.quality, r.fork(`est-${key}`).next, { known, media, pressure, hype: world.playerHype(coach.id, next), visibility });
    const candidates = coachCandidates(r.fork('market'), { prefix: `${institutionId}/${next}/${c}/hc`, category: c, season: next, levelShift: shift });
    const options = candidates.map((coach, k) => ({ coach, value: look(coach, false, `c${k}`) }));
    const contractUntil = season + (opts.perfectInformation ? 2 : contractLengthOf(d));
    if (!retires) {
      const value = look(current, true, 'current') + (opts.perfectInformation ? 0 : COACH_MARKET.continuity * d.personality.commitment);
      if (options.every((o) => o.value <= value)) { out.push({ kind: 'renew-coach', category: c, contractUntil, estimated: value }); continue; }
    }
    const best = options.reduce((a, b) => (b.value > a.value ? b : a));
    out.push({ kind: 'hire-coach', category: c, coach: best.coach, contractUntil, exit: retires ? 'retired' : 'replaced', estimated: best.value });
  }
  return out;
}

export const COACH_DECIDER: IInstitutionDecider = coachDecider();

export function coachDecider(opts: { perfectInformation?: boolean } = {}): IInstitutionDecider {
  return { decide: ({ world, institution, random }) => proposeCoachDecisions(world, institution.id, random, opts) };
}
