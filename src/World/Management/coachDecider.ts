import { CLUB_SPORTS, bestSlot, type IClubPlayer } from "jl-sprt-match";
import type { IRandomSource, TypeCategory } from "jl-sprt-core";
import type { SportWorld } from "../SportWorld";
import { evaluationNoise, sportingDecisionMaker, type IDirector } from "./Directors";
import {
  COACH_DISMISSAL, COACH_MARKET, coachAge, coachCandidates, contractLengthOf, dismissalThreshold, estimateCoach, type ICoach,
} from "./Coaches";
import { MEDIA_VISIBILITY, mediaBias } from "./mediaAmbience";
import type { IInstitutionDecider, IManagementAction } from "./SeasonDecision";
import { levelFromSpending } from "./Squads";

/**
 * Decisor de los entrenadores principales (plan SPORTS_MANAGEMENT etapa 2, pasos 1 y 2;
 * Coaches.ts; docs/GESTION.md §6.2).
 *
 * En el cierre, para cada categoría:
 * - si el entrenador se retira (70), se lo deja ir y se busca otro;
 * - si su contrato vence, quien decide lo compara (lo conoce mejor; más continuidad según su
 *   compromiso) con los candidatos y lo renueva o busca otro;
 * - en la primera, si la evaluación (resultado contra lo esperado, con memoria) cae debajo
 *   del umbral de despido, se lo despide (pagando lo que queda del contrato) y se busca otro.
 * Buscar es dar al mercado la lista de candidatos en el orden de quien decide: los de verdad
 * (libres, los del país cuyo contrato vence, los de sus otras categorías) y los generados.
 * El mercado (SportWorld) cubre los puestos del más atractivo al menos.
 *
 * También fija el proyecto de la institución (versión mínima): cuando no hay uno en curso,
 * con probabilidad capacidad de planificar / 100, uno de 3 a 5 temporadas.
 */

export interface ICoachShortlistEntry {
  coach: ICoach;
  /** Lo que estimó quien decide. */
  estimated: number;
}

export interface IRenewCoachAction extends IManagementAction {
  kind: 'renew-coach';
  category: TypeCategory;
  contractUntil: number;
  estimated: number;
}
export interface IReleaseCoachAction extends IManagementAction {
  kind: 'release-coach';
  category: TypeCategory;
  exit: 'replaced' | 'retired' | 'dismissed';
}
export interface ISearchCoachAction extends IManagementAction {
  kind: 'search-coach';
  category: TypeCategory;
  ranking: ICoachShortlistEntry[];
  contractUntil: number;
}
export interface ISetProjectAction extends IManagementAction {
  kind: 'set-project';
  project: { from: number; until: number };
}
export type CoachAction = IRenewCoachAction | IReleaseCoachAction | ISearchCoachAction | ISetProjectAction;

const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());
const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/**
 * La fuerza de la primera de una institución según una persona: la valoración media de su
 * plantel con el ruido de su capacidad de evaluar (un tercio del de un jugador: ve al equipo)
 * y con sus sesgos: la fama que los medios le dan a cada jugador (según su susceptibilidad)
 * y, en la propia (`ownInstitutionId`), su sesgo por los de la casa. Así, quien sobrevalora
 * lo suyo espera más de lo que el plantel da, y se lo cobra al entrenador.
 */
export function estimatedSeniorStrength(
  world: SportWorld, institutionId: string, d: IDirector, random: IRandomSource, ownInstitutionId?: string,
): number | undefined {
  const inst = world.getInstitution(institutionId);
  const S = inst ? CLUB_SPORTS[inst.sport as keyof typeof CLUB_SPORTS] : undefined;
  const team = inst?.getTeam('S') as unknown as { squad?: { members: IClubPlayer[] } } | undefined;
  if (!S || !team?.squad?.members.length) return undefined;
  const members = team.squad.members;
  const season = world.currentSeason;
  const media = ownInstitutionId ? world.mediaLevelFor(ownInstitutionId) : 0;
  const pressure = ownInstitutionId ? world.pressureFor(ownInstitutionId) : 0;
  let total = 0;
  for (const p of members) {
    const hype = mediaBias(d, { media, pressure, visibility: 1, hype: world.playerHype(p.id, season), family: 'physical' });
    const origin = institutionId === ownInstitutionId && world.homegrownOf(p.id) === institutionId ? d.judgment.originBias : 0;
    total += bestSlot(S, p).rating + hype + origin;
  }
  return total / members.length + (evaluationNoise(d) / 3) * gauss(random.next);
}

export function proposeCoachDecisions(
  world: SportWorld, institutionId: string, random: IRandomSource,
  /** Con `perfectInformation`, ve lo que vale cada uno, sin sesgos ni continuidad ni despidos. */
  opts: { perfectInformation?: boolean; round?: 'season' | 'vacancies' } = {},
): CoachAction[] {
  const inst = world.getInstitution(institutionId);
  const m = world.getInstitutionManagement(institutionId);
  if (!inst || !m) return [];
  const season = world.currentSeason, next = season + 1;
  const d = sportingDecisionMaker(m);
  const media = world.mediaLevelFor(institutionId), pressure = world.pressureFor(institutionId);
  const out: CoachAction[] = [];

  // El proyecto (versión mínima): lo fija quien preside, según su capacidad de planificar.
  let project = world.projectOf(institutionId);
  if (opts.round !== 'vacancies' && !project && random.fork('project').next() < m.president.capacities.planning / 100) {
    const D = COACH_DISMISSAL;
    const len = D.projectMin + Math.floor((D.projectMax - D.projectMin + 1) * random.fork('project-length').next());
    project = { from: next, until: season + len };
    out.push({ kind: 'set-project', project });
  }

  // Los mejores entrenadores van a donde hay plata: el gasto en plantel contra la mediana del país.
  const spend = (id: string) => { const b = world.getEconomy(id)?.budget; return b ? b.total * b.shares.squad : undefined; };
  const peers = world.getInstitutions().filter((i) => i.sport === inst.sport && world.getInstitutionManagement(i.id)?.polityId === m.polityId);
  const shift = levelFromSpending(0, spend(institutionId), median(peers.map((i) => spend(i.id)).filter((x): x is number => x !== undefined)),
    COACH_MARKET.perDoubling, COACH_MARKET.cap);
  const contractUntil = season + (opts.perfectInformation ? 2 : contractLengthOf(d));

  for (const c of inst.categories) {
    const r = random.fork(c);
    const visibility = MEDIA_VISIBILITY[c];
    const look = (coach: ICoach, known: boolean) => opts.perfectInformation ? coach.quality
      : estimateCoach(d, coach.quality, r.fork(`est-${coach.id}`).next, { known, media, pressure, hype: world.playerHype(coach.id, next), visibility });
    const shortlist = (): ICoachShortlistEntry[] => {
      const generated = coachCandidates(r.fork('market'), { prefix: `${institutionId}/${next}/${c}/hc`, category: c, season: next, levelShift: shift });
      const real = world.coachPool(institutionId, c).filter((x) => coachAge(x, next) < COACH_MARKET.retirementAge);
      const own = (x: ICoach) => world.coachTenures.some((t) => t.personId === x.id && t.institutionId === institutionId && t.to === undefined);
      return [...real.map((coach) => ({ coach, estimated: look(coach, own(coach)) })), ...generated.map((coach) => ({ coach, estimated: look(coach, false) }))]
        .sort((a, b) => b.estimated - a.estimated);
    };
    const tenure = world.currentCoachTenure(institutionId, c);
    if (!tenure) {
      // Sin entrenador (se lo llevaron, o nunca tuvo uno registrado en esta categoría).
      if (world.coachTenures.some((t) => t.institutionId === institutionId && t.category === c)) {
        out.push({ kind: 'search-coach', category: c, ranking: shortlist(), contractUntil });
      }
      continue;
    }
    if (opts.round === 'vacancies') continue;
    const current = world.getCoach(tenure.personId)!;
    if (coachAge(current, next) >= COACH_MARKET.retirementAge) {
      out.push({ kind: 'release-coach', category: c, exit: 'retired' }, { kind: 'search-coach', category: c, ranking: shortlist(), contractUntil });
      continue;
    }
    if (tenure.contractUntil <= season) {
      const ranking = shortlist();
      let value = look(current, true);
      if (!opts.perfectInformation) {
        // Si cumplió, se lo renueva salvo que alguien parezca claramente mejor; en las demás
        // categorías (sin resultados que evaluar), el que está tiene una ventaja fija.
        value += COACH_MARKET.continuity * d.personality.commitment;
        const satisfied = c === 'S' && tenure.evaluation > -0.5 * dismissalThreshold(d, { project: project !== undefined, pressure, remainingSeasons: 0 });
        value += c === 'S' ? (satisfied ? COACH_MARKET.upgradeMargin : 0) : COACH_MARKET.statusQuo;
      }
      if (!ranking.length || ranking[0].estimated <= value) out.push({ kind: 'renew-coach', category: c, contractUntil, estimated: value });
      else out.push({ kind: 'release-coach', category: c, exit: 'replaced' }, { kind: 'search-coach', category: c, ranking, contractUntil });
      continue;
    }
    if (c === 'S' && !opts.perfectInformation && tenure.from <= season) {
      const threshold = dismissalThreshold(d, { project: project !== undefined, pressure, remainingSeasons: tenure.contractUntil - season });
      if (tenure.evaluation < -threshold) {
        out.push({ kind: 'release-coach', category: c, exit: 'dismissed' }, { kind: 'search-coach', category: c, ranking: shortlist(), contractUntil });
      }
    }
  }
  return out;
}

export const COACH_DECIDER: IInstitutionDecider = coachDecider();

export function coachDecider(opts: { perfectInformation?: boolean } = {}): IInstitutionDecider {
  return { decide: ({ world, institution, random, round }) => proposeCoachDecisions(world, institution.id, random, { ...opts, round }) };
}
