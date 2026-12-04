import { JDateTime, type TypeHalfWeekOfYear } from "jl-calendar";
import { CLUB_SPORTS, bestSlot, type IClubPlayer, type IClubSport } from "jl-sprt-match";
import type { IRandomSource, TypeCategory } from "jl-sprt-core";
import type { SportWorld } from "../SportWorld";
import type { Institution } from "../../JSportModule/data/Entities/Institution";
import { formationEraOf } from "../Sport/formationEra";
import { institutionFormationEra } from "./practices";
import type { ScoutingRange } from "../Technology/technology";
import { sportingDecisionMaker, type PlayerFamily } from "./Directors";
import { directorEvaluator, type Evaluator } from "../Evaluation/Evaluator";
import { MEDIA_VISIBILITY, signingBiasOf } from "./mediaAmbience";
import { contractWeightOf, offeredContractLength, playerSalary } from "./PlayerContracts";
import { beliefFromSigning, type DevelopmentTable, type IPlayerBelief } from "./PlayerBeliefs";
import { pressUpdate, type Press } from "../Evaluation/Press";
import { chemistryValue } from "../Evaluation/Chemistry";
import type { IInstitutionDecider, IManagementAction } from "./SeasonDecision";
import { estimatedView, levelFromSpending, planSquads, squadPlanParamsOf, type ISquadPlan, type ISquadPlayerView } from "./Squads";

/**
 * La renovación de planteles en el mundo (paso 6): arma la propuesta con lo que la
 * institución estima de sus jugadores y de los candidatos del mercado, y la aplica.
 *
 * - **Mercado:** hasta que haya mercado de jugadores (etapa 3), los candidatos se generan
 *   cada temporada. Su nivel sube con el gasto en plantel (+4 por cada vez que se duplica
 *   respecto de la mediana de las instituciones del deporte en el país, ±8); cuántos hay
 *   por puesto depende del alcance del scouting (la ciudad: uno cada dos puestos; el país:
 *   uno; el continente: dos; el mundo: tres).
 * - **Cantera:** los chicos nuevos se generan con la época de formación del país y un nivel
 *   que sube con el gasto en cantera (+3 por duplicación, ±6).
 * - **Estimación:** el cuerpo técnico de cada categoría observa a los suyos; el de la primera,
 *   a los candidatos (con su calidad de scouting); quien decide lo deportivo suma su mirada.
 * - **Medios y ambiente** (mediaAmbience.ts): a lo estimado, quien decide le suma la fama de
 *   cada jugador (más con más medios y más presión); con presión, si es impaciente, se
 *   inclina a fichar.
 */

export interface ISquadRenewalAction extends IManagementAction {
  kind: 'renew-squads';
  /** Temporada en que rigen los planteles. */
  season: number;
  plan: ISquadPlan;
  /** Los jugadores de la propuesta: los de la institución y los candidatos del mercado. */
  players: Map<string, IClubPlayer>;
  /** Chicos nuevos por categoría. */
  intake: Partial<Record<TypeCategory, IClubPlayer[]>>;
  /**
   * Los contratos que ofrece a los de la primera que firman (los nuevos, los que suben, a los
   * que se les venció): temporadas y lo que se los valora sobre la media de la primera.
   * Vacío sin profesionalismo (amateurs).
   */
  contracts: Map<string, { length: number; relativeValue: number }>;
  /** Lo que estimó de los que ficha y su duda (sin la prensa): la creencia con que llegan. */
  signingEstimates?: Map<string, { estimate: Record<string, number>; sd: number }>;
  /** Quien decidió (para el autoservicio). */
  decidedBy?: string;
  /** Niveles con que se generaron los candidatos y los chicos. */
  marketLevel: number;
  academyLevel: number;
}

/** Lo que queda de cada renovación. */
export interface ISquadRenewalRecord {
  season: number;
  institutionId: string;
  debuts: number;
  signings: number;
  released: number;
  retired: number;
  intake: number;
  playingUp: number;
  reserveOverAge: number;
  seniorMeanAge: number;
  /** Jugadores de la primera formados en la institución. */
  homegrownInSenior: number;
  marketLevel: number;
  academyLevel: number;
  /** Jugadores que se fueron con contrato vigente, y lo que se pagó por eso. */
  releasedUnderContract: number;
  contractCost: number;
  /** Lo que valen de verdad (media) los que ficha y los de la primera que deja ir (para medir). */
  signedRating?: number;
  releasedSeniorRating?: number;
}

/**
 * Desvío de la valoración de un jugador por punto de desvío en cada capacidad: la valoración
 * combina varias capacidades y sus errores, independientes, se compensan en parte (≈ 1/√6).
 */
const RATING_NOISE = 0.4;

const CANDIDATES_PER_SLOT: Record<ScoutingRange, number> = { agglomeration: 0.5, country: 1, continent: 2, world: 3 };

const seasonStart = (season: number) => JDateTime.createFromHalfWeekOfYearAndYear(1 as TypeHalfWeekOfYear, season, 'middle');

type SquadTeam = {
  squad: { members: IClubPlayer[]; memberIds: string[]; member(id: string): IClubPlayer; addMember(p: unknown): void; removeMember(id: string): void };
  coaching?: {
    observe?(squad: unknown, random: IRandomSource): Record<string, Record<string, number>>;
    observeOpponent?(squad: unknown, random: IRandomSource): Record<string, Record<string, number>>;
    observationSpread?(): number;
    scoutingSpread?(): number;
  };
};
const teamOf = (inst: Institution, c: TypeCategory) => inst.getTeam(c) as unknown as SquadTeam | undefined;

function familyResolver(S: IClubSport): (k: string) => PlayerFamily | undefined {
  return (k) => {
    const d = (S.space as Record<string, { family?: string; modifiability?: string }>)[k];
    if (!d || d.modifiability === 'constitutive') return undefined;
    return d.family as PlayerFamily;
  };
}

/** Suma a cada capacidad estimada (con familia) lo que la prensa agrega por la fama del jugador. */
function addMediaBias(
  ev: Evaluator, estimate: Record<string, number>, familyOf: (k: string) => PlayerFamily | undefined,
  o: { media: number; pressure: number; visibility: number; hype: number },
): Record<string, number> {
  if (o.media <= 0 || ev.profile.mediaSusceptibility <= 0) return estimate;
  for (const k of Object.keys(estimate)) {
    const family = familyOf(k);
    if (family) estimate[k] = Math.max(0, estimate[k] + ev.mediaBias({ ...o, family }));
  }
  return estimate;
}

/** Mediana de una lista (sin valores: indefinida). */
const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/**
 * Propone los planteles de la temporada siguiente de una institución (con dirigencia y un
 * deporte con jugadores). Sin eso, nada.
 */
export function proposeSquadRenewal(
  world: SportWorld, institutionId: string, random: IRandomSource,
  /** Con `perfectInformation`, decide con los valores reales (para medir cuánto cuesta estimar). */
  opts: { perfectInformation?: boolean } = {},
): ISquadRenewalAction | undefined {
  const inst = world.getInstitution(institutionId);
  const m = world.getInstitutionManagement(institutionId);
  const S = inst ? CLUB_SPORTS[inst.sport as keyof typeof CLUB_SPORTS] : undefined;
  if (!inst || !m || !S || inst.categories.length === 0) return undefined;
  const season = world.currentSeason + 1;
  const start = seasonStart(season);
  const decider = sportingDecisionMaker(m);
  const ev = directorEvaluator(decider);
  const familyOf = familyResolver(S);
  const state = m.polityId ? world.getSportState(m.polityId, inst.sport) : undefined;
  const has = (p: Parameters<typeof world.hasPractice>[1]) => world.hasPractice(institutionId, p);
  // La formación de sus chicos: el volumen del país, el método de sus propias prácticas.
  const era = state ? institutionFormationEra(formationEraOf(state), has) : undefined;
  const levels = world.squadLevels;

  // Gasto relativo: contra la mediana de las instituciones del deporte en el país.
  const spend = (id: string, item: 'squad' | 'youth') => {
    const b = world.getEconomy(id)?.budget;
    return b ? b.total * b.shares[item] : undefined;
  };
  const peers = world.getInstitutions().filter((i) => i.sport === inst.sport && world.getInstitutionManagement(i.id)?.polityId === m.polityId);
  const ref = (item: 'squad' | 'youth') => median(peers.map((i) => spend(i.id, item)).filter((x): x is number => x !== undefined));
  const marketLevel = levelFromSpending(levels.market, spend(institutionId, 'squad'), ref('squad'), 4, 8);
  const academyLevel = levelFromSpending(levels.academy, spend(institutionId, 'youth'), ref('youth'), 3, 6);

  // Los medios y el ambiente: lo que la prensa agrega a lo estimado.
  const media = world.mediaLevelFor(institutionId);
  const pressure = world.pressureFor(institutionId);
  const withMedia = (estimate: Record<string, number>, p: IClubPlayer, visibility: number) =>
    addMediaBias(ev, estimate, familyOf, { media, pressure, visibility, hype: world.pressHype(m.polityId, S, p, season) });

  // Lo que cree de los suyos (lo que vio, temporada a temporada: PlayerBeliefs.ts); sin
  // creencia (todavía no los vio jugar una temporada), una estimación de una vez.
  const believed = (p: IClubPlayer) => {
    const b = world.playerBelief(institutionId, p.id);
    return b ? { ...p.system.capacities, ...b.mean } : undefined;
  };
  /** Desvío de lo que estima combinando su mirada con la del cuerpo técnico. */
  const combinedSd = (coachSpread: number, withCoach: boolean) => ev.combinedSpread(withCoach ? { spread: coachSpread } : undefined);
  const beliefSd = (p: IClubPlayer) => {
    const b = world.playerBelief(institutionId, p.id);
    return b ? (b.sd.physical + b.sd.technical + b.sd.cognitive + b.sd.psychological) / 4 : undefined;
  };
  const est = random.fork('estimates');
  const players = new Map<string, IClubPlayer>();
  const views: ISquadPlayerView[] = [];
  for (const c of inst.categories) {
    const team = teamOf(inst, c)!;
    const coachEst = team.coaching?.observe?.(team.squad, est.fork(`coach-${c}`));
    const spread = team.coaching?.observationSpread?.() ?? 0;
    for (const p of team.squad.members) {
      const age = p.ageAt(start) ?? (c === 'S' ? 26 : 16);
      const homegrown = world.homegrownOf(p.id) === institutionId || (world.homegrownOf(p.id) === undefined && c !== 'S');
      players.set(p.id, p);
      const contract = world.playerContract(p.id);
      views.push({
        player: p, age, category: c, homegrown, wasSenior: c === 'S',
        contractRemaining: contract && contract.institutionId === institutionId ? contract.until - world.currentSeason : undefined,
        uncertainty: RATING_NOISE * (beliefSd(p) ?? combinedSd(spread, coachEst?.[p.id] !== undefined)),
        // La química con los de la primera (los que juegan con ellos): la real o como la percibe.
        chemistry: c === 'S' ? (opts.perfectInformation ? chemistryValue(inst.sport, team.squad, p.id)
          : ev.perceiveChemistry(chemistryValue(inst.sport, team.squad, p.id), est.fork(`chem-${p.id}`).next)) : undefined,
        estimate: opts.perfectInformation ? { ...p.system.capacities }
          : withMedia(believed(p) ?? ev.estimate(p.system.capacities, { age, homegrown }, familyOf, est.fork(`dir-${p.id}`).next,
            coachEst?.[p.id] ? { estimate: coachEst[p.id], spread } : undefined), p, MEDIA_VISIBILITY[c]),
      });
    }
  }

  // Candidatos del mercado.
  const gen = random.fork('market');
  const range = world.scoutingRangeFor(institutionId);
  let perSlot = CANDIDATES_PER_SLOT[range];
  // Sin red de scouting, a lo sumo uno por puesto; con mercado internacional, uno más lejos.
  if (!has('scouting')) perSlot = Math.min(perSlot, 1);
  if (has('international-market') && (range === 'continent' || range === 'world')) perSlot += 1;
  const slots: string[] = [];
  for (let k = 0; k < Math.ceil(perSlot); k++) {
    S.template.forEach((s, i) => { if (perSlot - k >= 1 || i % 2 === 0) slots.push(s); });
  }
  const candidates = slots.length
    ? S.generate(`${institutionId}/${season}/M`, marketLevel, gen.next, slots, { season, category: 'S', formation: true, era })
    : [];
  const senior = inst.categories.includes('S') ? teamOf(inst, 'S') : undefined;
  const pool = { memberIds: candidates.map((p) => p.id), member: (id: string) => candidates.find((p) => p.id === id)! };
  const scoutEst = senior?.coaching?.observeOpponent?.(pool, est.fork('scouting'));
  const scoutSpread = senior?.coaching?.scoutingSpread?.() ?? 0;
  const scoutSpreadKnown = () => scoutEst !== undefined;
  const rawEstimates = new Map<string, Record<string, number>>();
  const sdMarket = combinedSd(scoutSpread, scoutSpreadKnown());
  const market: ISquadPlayerView[] = candidates.map((p) => {
    players.set(p.id, p);
    const age = p.ageAt(start) ?? 26;
    if (opts.perfectInformation) return { player: p, age, category: 'S', homegrown: false, wasSenior: false, estimate: { ...p.system.capacities } };
    const raw = ev.estimate(p.system.capacities, { age, homegrown: false }, familyOf, est.fork(`dir-${p.id}`).next,
      scoutEst?.[p.id] ? { estimate: scoutEst[p.id], spread: scoutSpread } : undefined);
    rawEstimates.set(p.id, { ...raw });
    return { player: p, age, category: 'S', homegrown: false, wasSenior: false, estimate: withMedia(raw, p, MEDIA_VISIBILITY.S), uncertainty: RATING_NOISE * sdMarket };
  });

  // Con los valores reales, tampoco hay sesgos ni personalidad: el plan de la simulación de club.
  // Los contratos pesan siempre (dejar ir a uno con contrato cuesta, se vea lo que se vea).
  const professional = has('professionalism');
  const contractWeight = professional ? contractWeightOf(decider) : 0;
  const plan = planSquads(S, inst.categories, views, market,
    opts.perfectInformation ? { contractWeight } : { ...squadPlanParamsOf(decider), signingBias: signingBiasOf(decider, pressure), contractWeight });

  const intakeGen = random.fork('intake');
  const intake: Partial<Record<TypeCategory, IClubPlayer[]>> = {};
  for (const [c, need] of Object.entries(plan.intake) as [TypeCategory, string[]][]) {
    intake[c] = S.generate(`${institutionId}/${season}/${c}/C`, academyLevel, intakeGen.fork(c).next, need, { season, category: c, formation: true, era });
  }
  // Los contratos que ofrece: según lo que valora a cada uno (contra la media de la primera),
  // su edad y el proyecto en curso.
  const contracts = new Map<string, { length: number; relativeValue: number }>();
  if (professional) {
    const byId = new Map([...views, ...market].map((v) => [v.player.id, v]));
    const senior = [...plan.assignment].filter(([, a]) => a.category === 'S').map(([id]) => byId.get(id)!);
    const value = new Map(senior.map((v) => [v.player.id, bestSlot(S, estimatedView(v)).rating]));
    const meanValue = senior.length ? [...value.values()].reduce((x, y) => x + y, 0) / senior.length : 0;
    const goal = world.projectOf(institutionId)?.goal;
    const neg = random.fork('contracts');
    for (const v of senior) {
      const c = world.playerContract(v.player.id);
      if (c && c.institutionId === institutionId && c.until >= season) continue;
      const relativeValue = value.get(v.player.id)! - meanValue;
      const firstContract = v.category !== 'S';
      contracts.set(v.player.id, { relativeValue, length: offeredContractLength({ age: v.age, relativeValue, firstContract, goal }, neg.fork(v.player.id).next) });
    }
  }
  // Lo que estimó de los que ficha (sin la prensa): con eso empieza a creer de ellos.
  const signingEstimates = new Map<string, { estimate: Record<string, number>; sd: number }>();
  const marketById = new Map(market.map((v) => [v.player.id, v]));
  for (const id of plan.signed) {
    const v = marketById.get(id)!;
    signingEstimates.set(id, { estimate: opts.perfectInformation ? v.estimate : rawEstimates.get(id) ?? v.estimate, sd: sdMarket });
  }
  return { kind: 'renew-squads', season, plan, players, intake, marketLevel, academyLevel, contracts, signingEstimates, decidedBy: decider.id };
}

/** Aplica la renovación: cada categoría queda con lo decidido, más los chicos nuevos. */
export function applySquadRenewal(world: SportWorld, inst: Institution, action: IManagementAction): void {
  const a = action as ISquadRenewalAction;
  const start = seasonStart(a.season);
  const wasSenior = new Set(teamOf(inst, 'S')?.squad.memberIds ?? []);
  // Los de las formativas sin registro son de la casa (estaban antes de la gestión).
  for (const c of inst.categories) {
    if (c === 'S') continue;
    for (const id of teamOf(inst, c)!.squad.memberIds) if (world.homegrownOf(id) === undefined) world.markHomegrown(id, inst.id);
  }
  // Los que se van: se paga lo que les queda de contrato (los que se retiran, no).
  let contractCost = 0, releasedUnderContract = 0;
  for (const id of a.plan.released) {
    const c = world.playerContract(id);
    if (c && c.institutionId === inst.id && c.until > world.currentSeason) releasedUnderContract++;
    contractCost += world.endPlayerContract(id, inst.id);
  }
  for (const id of a.plan.retired) world.endPlayerContract(id, inst.id, true);
  for (const id of [...a.plan.released, ...a.plan.retired]) world.forgetPlayerBelief(inst.id, id);
  for (const [id, e] of a.signingEstimates ?? []) {
    world.setPlayerBelief(inst.id, id, beliefFromSigning(e.estimate, e.sd, world.currentSeason, a.decidedBy ?? ''));
  }
  for (const c of inst.categories) {
    const team = teamOf(inst, c)!;
    for (const id of [...team.squad.memberIds]) team.squad.removeMember(id);
  }
  for (const [id, { category }] of a.plan.assignment) teamOf(inst, category)!.squad.addMember(a.players.get(id)!);
  // Los de la primera sin contrato vigente firman uno (los nuevos, los que suben, a los que se les venció).
  const b = world.getEconomy(inst.id);
  const squadSpend = b?.budget ? b.budget.total * b.budget.shares.squad : b?.lastRevenue !== undefined ? 0.6 * b.lastRevenue : undefined;
  const seniorSlots = teamOf(inst, 'S')?.squad.memberIds.length ?? 0;
  for (const [id, offer] of (a.contracts as ISquadRenewalAction['contracts'] | undefined) ?? []) {
    world.signPlayer(id, {
      institutionId: inst.id, from: a.season, until: a.season - 1 + offer.length,
      salary: playerSalary(squadSpend, seniorSlots, offer.relativeValue),
    });
  }
  let intake = 0;
  for (const [c, kids] of Object.entries(a.intake) as [TypeCategory, IClubPlayer[]][]) {
    for (const p of kids) { teamOf(inst, c)!.squad.addMember(p); world.markHomegrown(p.id, inst.id); intake++; }
  }
  const senior = teamOf(inst, 'S')?.squad.members ?? [];
  const debuts = senior.filter((p) => !wasSenior.has(p.id) && world.homegrownOf(p.id) === inst.id).length;
  const S_ = CLUB_SPORTS[inst.sport as keyof typeof CLUB_SPORTS];
  const trueRating = (ids: string[]) => {
    const xs = ids.map((id) => a.players.get(id)).filter((p): p is IClubPlayer => !!p).map((p) => bestSlot(S_!, p).rating);
    return xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : undefined;
  };
  world.recordSquadRenewal({
    signedRating: S_ ? trueRating(a.plan.signed) : undefined,
    releasedSeniorRating: S_ ? trueRating(a.plan.released.filter((id) => wasSenior.has(id))) : undefined,
    season: a.season, institutionId: inst.id, debuts, signings: a.plan.signed.length,
    released: a.plan.released.length, retired: a.plan.retired.length, intake,
    playingUp: a.plan.playingUp, reserveOverAge: a.plan.reserveOverAge,
    seniorMeanAge: senior.length ? senior.reduce((s, p) => s + (p.ageAt(start) ?? 0), 0) / senior.length : NaN,
    homegrownInSenior: senior.filter((p) => world.homegrownOf(p.id) === inst.id).length,
    marketLevel: a.marketLevel as number, academyLevel: a.academyLevel as number,
    releasedUnderContract, contractCost,
  });
}

/**
 * Al cerrar la temporada, lo que la institución ve de cada uno de sus jugadores: el cuerpo
 * técnico de su categoría lo observa y quien decide lo ve jugar (según sus minutos); con
 * eso actualiza lo que cree (PlayerBeliefs.ts).
 * @param minutesAtOpen minutos de partido acumulados de cada jugador al abrir la temporada.
 * @param teamSurprise resultado de la primera menos lo esperado (sin expectativa: sin halo).
 */
export function observeInstitutionPlayers(
  world: SportWorld, institutionId: string, random: IRandomSource,
  minutesAtOpen: ReadonlyMap<string, number>, teamSurprise?: number,
  development?: DevelopmentTable,
): void {
  const inst = world.getInstitution(institutionId);
  const m = world.getInstitutionManagement(institutionId);
  const S = inst ? CLUB_SPORTS[inst.sport as keyof typeof CLUB_SPORTS] : undefined;
  if (!inst || !m || !S) return;
  const d = sportingDecisionMaker(m);
  const ev = directorEvaluator(d);
  const familyOf = familyResolver(S);
  const season = world.currentSeason;
  const end = seasonStart(season + 1);
  for (const c of inst.categories) {
    const team = teamOf(inst, c);
    if (!team) continue;
    const members = team.squad.members;
    const played = new Map(members.map((p) => [p.id, Math.max(0, matchMinutesOf(p) - (minutesAtOpen.get(p.id) ?? matchMinutesOf(p)))]));
    const most = Math.max(0, ...played.values());
    const coachEst = team.coaching?.observe?.(team.squad, random.fork(`coach-${c}`));
    const spread = team.coaching?.observationSpread?.() ?? 0;
    for (const p of members) {
      const prior = world.playerBelief(institutionId, p.id);
      const homegrown = world.homegrownOf(p.id) === institutionId || (world.homegrownOf(p.id) === undefined && c !== 'S');
      const age = p.ageAt(end) ?? (c === 'S' ? 26 : 16);
      const gap = prior ? Math.max(1, season - prior.season) : 0;
      world.setPlayerBelief(institutionId, p.id, ev.update(prior, {
        real: p.system.capacities, age, homegrown, category: c,
        expectedChange: prior && development ? development.expected(age - gap, gap, Object.keys(prior.mean)) : undefined,
        minutesShare: most > 0 ? played.get(p.id)! / most : 0,
        coach: coachEst?.[p.id] ? { estimate: coachEst[p.id], spread } : undefined,
        teamSurprise, signedByDecider: prior?.signedBy === d.id,
      }, season, familyOf, random.fork(`see-${p.id}`).next));
    }
  }
}

/**
 * Al cerrar la temporada, lo que la prensa del país ve de los jugadores de la primera y la
 * reserva de una institución (Press.ts): una nota global, con su memoria.
 */
export function observePressPlayers(
  world: SportWorld, institutionId: string, press: Press, beliefs: Map<string, IPlayerBelief>, random: IRandomSource,
  minutesAtOpen: ReadonlyMap<string, number>, teamSurprise?: number,
): void {
  const inst = world.getInstitution(institutionId);
  const S = inst ? CLUB_SPORTS[inst.sport as keyof typeof CLUB_SPORTS] : undefined;
  if (!inst || !S) return;
  const season = world.currentSeason;
  const end = seasonStart(season + 1);
  for (const c of inst.categories) {
    if (c !== 'S' && c !== 'S23') continue;
    const team = teamOf(inst, c);
    if (!team) continue;
    const members = team.squad.members;
    const played = new Map(members.map((p) => [p.id, Math.max(0, matchMinutesOf(p) - (minutesAtOpen.get(p.id) ?? matchMinutesOf(p)))]));
    const most = Math.max(0, ...played.values());
    for (const p of members) {
      beliefs.set(p.id, pressUpdate(press, beliefs.get(p.id), S, p, {
        age: p.ageAt(end) ?? (c === 'S' ? 26 : 21), category: c, minutesShare: most > 0 ? played.get(p.id)! / most : 0, teamSurprise,
      }, season, random.fork(`press-${p.id}`).next));
    }
  }
}

/** Minutos de partido acumulados de un jugador (los registra el motor de cada deporte). */
export function matchMinutesOf(p: IClubPlayer): number {
  return (p.system as unknown as { injuryExposureMinutes?: { match: number } }).injuryExposureMinutes?.match ?? 0;
}

/** Decisor que renueva los planteles de cada institución entre temporadas. */
export const SQUAD_RENEWAL_DECIDER: IInstitutionDecider = squadRenewalDecider();

/** El mismo decisor, con opciones (p. ej. decidir con los valores reales, para medir). */
export function squadRenewalDecider(opts: { perfectInformation?: boolean } = {}): IInstitutionDecider {
  return {
    decide: ({ world, institution, random, round }) => {
      if (round === 'vacancies') return [];
      const a = proposeSquadRenewal(world, institution.id, random, opts);
      return a ? [a] : [];
    },
  };
}
