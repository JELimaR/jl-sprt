import { JCalendar, JDateTime, type TypeHalfWeekOfYear } from "jl-calendar";
import { AnySportProfile, createRandomSource, FULL_INFORMATION_ACCESS, type IInformationAccess, type IRandomSource, type TypeCategory } from "jl-sprt-core";
import { RankingStore } from "../JSportModule/Ranking/RankingStore";
import { Confederation } from "../JSportModule/data/Entities/Confederation";
import { Federation } from "../JSportModule/data/Entities/Federation";
import { Institution } from "../JSportModule/data/Entities/Institution";
import { Continent, Country, Town } from "../JSportModule/data/Entities/GeogEntity";
import { SimulationContext } from "../Tournament/SimulationContext";
import { Tournament } from "../Tournament/Tournament";
import { teamsAssign } from "../Tournament/teamsAssign";
import { AdvanceAll } from "../Tournament/Advance";
import { ProfilesFactory, COACHED_SPORTS, createCoachingStaff, type TCoachedSport } from "jl-sprt-match";
import { Polity } from "./Polity/Polity";
import { SportState, type PracticeId } from "./Sport/SportState";
import { ITechnologyLevels, ScoutingRange, informationAccessOf, practiceAllowed, scoutingRangeOf } from "./Technology/technology";
import {
  IInstitutionDecider, IInstitutionManagement, IManagementAction, IManagementRecord, ManagementActionHandler,
  PASSIVE_DECIDER, SeasonPhase,
} from "./Management/SeasonDecision";
import { DirectorRole, IDirector, IDirectorTenure, learnFromSeason, sportingDecisionMaker } from "./Management/Directors";
import {
  BUDGET_ITEMS, BudgetItem, DEFAULT_BUDGET_SHARES, IEconomyEntry, IEconomyRecord, IInstitutionEconomyState, IReputation,
  attraction, runSeasonEconomy, spendingLimit,
} from "./Management/Economy";
import { applySquadRenewal, matchMinutesOf, observeInstitutionPlayers, observePressPlayers, type ISquadRenewalRecord } from "./Management/squadRenewal";
import { DevelopmentTable, type IPlayerBelief } from "./Management/PlayerBeliefs";
import { Press, hypeOf, pressHearsay, pressProfile } from "./Evaluation/Press";
import type { IClubPlayer, IClubSport } from "jl-sprt-match";
import { HELPERS, assistantLevel, drawHelperLevel, helperCapacities, institutionHelperKinds, type HelperKind, type IHelper } from "./Management/Helpers";
import { levelFromSpending } from "./Management/Squads";
import { standardStaffMember } from "jl-sprt-core";
import { facilitiesOf } from "./Management/practices";
import { COACH_MARKET, coachAge, coachCandidates, coachSalary, drawCoach, attributedSurprise, expectedPerformance, positionValue, projectExpectation, updateCoachEvaluation, type ICoach, type ICoachTenure, type IInstitutionProject } from "./Management/Coaches";
import { estimatedSeniorStrength, type ICoachShortlistEntry } from "./Management/coachDecider";
import { releaseCost, type IPlayerContract } from "./Management/PlayerContracts";

/** Los términos de un proyecto que se arma con un entrenador. */
type ProjectTerms = { goal: 'develop' | 'compete'; until: number };
import { initialAmbience, playerHype, pressureOf, updateAmbience, type IAmbience } from "./Management/mediaAmbience";
import { practiceGate } from "./Sport/practiceDiffusion";
import { PRACTICES } from "./Sport/SportState";

/**
 * SportWorld — agregado dueño del ESTADO DEL MUNDO de simulación.
 *
 * Ver docs/plans/SPORT_WORLD.md. Reemplaza el andamiaje de la Fase A del
 * ElementController (sesión con `tournaments: Map` + `teamNames: Map`), que mezclaba
 * estado del mundo con parches de conveniencia.
 *
 * Un `SportWorld` agrupa:
 *  - ENTIDADES: geografía (continentes/países/ciudades) y deportivas
 *    (confederaciones/federaciones/instituciones, con sus teams por categoría).
 *  - CALENDARIO: un único `JCalendar` (tiempo lineal; temporada = año). Ver §1.3.
 *  - RANKINGS: un único `RankingStore` que ya provee estado VIGENTE (`_current`) e
 *    HISTÓRICO por temporada (`getBySeason`, con `metadata.season`). Ver §1.4.
 *  - `currentSeason`: el año en curso.
 *
 * Principios del modelo (SPORT_WORLD.md §1):
 *  - Temporada = año; el tiempo avanza en un solo sentido y es secuencial estricto
 *    (el año N+1 depende del cierre del año N). No hay temporadas en paralelo.
 *  - El calendario mueve el tiempo INTRA-temporada; la transición INTER-temporada
 *    (cerrar N → decidir → abrir N+1) es un paso EXPLÍCITO (`endSeason`,
 *    `decideSeason`, `openNextSeason`; `closeSeason` hace los tres), no un evento del
 *    calendario.
 *
 * NOTA Paso 1 (esqueleto): esta clase define estructura y accesores. El LOD (Paso 5) y
 * la transición de temporada (Paso 4) se agregan después. El nombre de un team NO
 * necesita un mapa paralelo: `A_Team` ya expone `name`/`entity` (derivado de su
 * Institution).
 */
export class SportWorld {
  /** Año en curso (temporada vigente). */
  private _currentSeason: number;

  /** Calendario único del mundo (tiempo lineal). */
  private readonly _calendar: JCalendar;

  /** Rankings del mundo: vigente (`_current`) + histórico por temporada (`getBySeason`). */
  private readonly _rankings: RankingStore;

  /**
   * Semilla del mundo y su fuente de azar raíz. Toda la historia (sorteos,
   * partidos, valores iniciales) se deriva de ella: misma semilla ⇒ mismo mundo.
   */
  private readonly _seed: number | string;
  private readonly _random: IRandomSource;

  // --- Entidades geográficas ---
  private _continents: Map<string, Continent> = new Map();
  private _countries: Map<string, Country> = new Map();
  private _towns: Map<string, Town> = new Map();

  // --- Entidades deportivas ---
  private _confederations: Map<string, Confederation> = new Map();
  private _federations: Map<string, Federation> = new Map();
  private _institutions: Map<string, Institution> = new Map();

  /**
   * Vista del mundo hacia el motor de torneos: comparte el calendario y el store de
   * rankings del mundo, con su propio registro de configs de torneo. Es el contexto
   * que se pasa a `Tournament.create` / `teamsAssign`.
   */
  private readonly _ctx: SimulationContext;

  /** Torneos de la temporada en curso, por `idConfig`. */
  private _tournaments: Map<string, Tournament> = new Map();

  // Mundo exterior (países) y gestión entre temporadas.
  private _polities: Map<string, Polity> = new Map();
  private _sportStates: Map<string, SportState> = new Map();
  private _phase: SeasonPhase = 'in-season';
  private _defaultDecider: IInstitutionDecider = PASSIVE_DECIDER;
  private _deciders: Map<string, IInstitutionDecider> = new Map();
  private _actionHandlers: Map<string, ManagementActionHandler> = new Map();
  private _managementLog: IManagementRecord[] = [];
  private _people: Map<string, IDirector> = new Map();
  private _management: Map<string, IInstitutionManagement> = new Map();
  private _tenures: IDirectorTenure[] = [];
  private _economy: Map<string, IInstitutionEconomyState> = new Map();
  private _economyLog: IEconomyRecord[] = [];
  private _homegrown: Map<string, string> = new Map();
  private _practices: Map<string, Set<PracticeId>> = new Map();
  private _squadLog: ISquadRenewalRecord[] = [];
  private _ambience: Map<string, IAmbience> = new Map();
  private _coaches: Map<string, ICoach> = new Map();
  private _coachTenures: ICoachTenure[] = [];
  private _freeCoaches: Map<string, { since: number; polityId?: string }> = new Map();
  private _openPositions: Map<string, { institutionId: string; category: TypeCategory; ranking: ICoachShortlistEntry[]; contractUntil: number; project?: ProjectTerms }> = new Map();
  private _projects: Map<string, IInstitutionProject> = new Map();
  private _expectations: Map<string, number> = new Map();
  private _playerContracts: Map<string, IPlayerContract> = new Map();
  private _reportedResults: Map<string, number> = new Map();
  private _beliefs: Map<string, Map<string, IPlayerBelief>> = new Map();
  private _minutesAtOpen: Map<string, number> = new Map();
  private _capacitiesAtOpen: Map<string, { age: number; caps: Record<string, number> }> = new Map();
  private _development: Map<string, DevelopmentTable> = new Map();
  private _helpers: Map<string, IHelper> = new Map();
  private _press: Map<string, { press: Press; beliefs: Map<string, IPlayerBelief> }> = new Map();
  private _helperLog: IHelper[] = [];
  private _squadLevels = { academy: 44, market: 45 };

  constructor(season: number, seed: number | string, calendar?: JCalendar, rankings?: RankingStore) {
    this._currentSeason = season;
    this._seed = seed;
    this._random = createRandomSource(seed);
    this._calendar = calendar ?? JCalendar.createFromYear(season);
    this._rankings = rankings ?? new RankingStore();
    this._ctx = new SimulationContext(this._calendar, this._random.fork('tournaments'), this._rankings);
    // Acciones de gestión propias del mundo: nombrar y despedir a quienes dirigen.
    this.registerManagementAction('appoint-director', (w, inst, a) =>
      w.appointDirector(inst.id, a.role as DirectorRole, a.director as IDirector));
    this.registerManagementAction('dismiss-director', (w, inst, a) =>
      w.dismissDirector(inst.id, a.role as DirectorRole));
    // Renovar los planteles de todas las categorías (squadRenewal.ts).
    this.registerManagementAction('renew-squads', (w, inst, a) => applySquadRenewal(w, inst, a));
    // Adoptar y dejar prácticas (practices.ts).
    this.registerManagementAction('hire-coach', (w, inst, a) =>
      w.hireCoach(inst.id, a.category as TypeCategory, a.coach as ICoach, a.contractUntil as number, a.exit as ICoachTenure['exit']));
    this.registerManagementAction('renew-coach', (w, inst, a) =>
      w.renewCoach(inst.id, a.category as TypeCategory, a.contractUntil as number, a.project as ProjectTerms | undefined));
    this.registerManagementAction('release-coach', (w, inst, a) => {
      w.releaseCoach(inst.id, a.category as TypeCategory, a.exit as 'replaced' | 'retired' | 'dismissed', a.played as number | undefined);
    });
    this.registerManagementAction('search-coach', (w, inst, a) =>
      w.openCoachSearch(inst.id, a.category as TypeCategory, a.ranking as ICoachShortlistEntry[], a.contractUntil as number, a.project as ProjectTerms | undefined));
    this.registerManagementAction('set-project', (w, inst, a) => w.setProject(inst.id, a.project as IInstitutionProject));
    this.registerManagementAction('adopt-practice', (w, inst, a) => w.adoptPractice(inst.id, a.practice as PracticeId));
    this.registerManagementAction('drop-practice', (w, inst, a) => w.dropPractice(inst.id, a.practice as PracticeId));
    // Y fijar el presupuesto de la temporada siguiente.
    this.registerManagementAction('set-budget', (w, inst, a) =>
      w.setBudget(inst.id, a.total as number, a.shares as Record<BudgetItem, number> | undefined));
  }

  /** Crea un mundo nuevo cuyo calendario arranca en el año `season`. */
  static createFromYear(season: number, seed: number | string): SportWorld {
    return new SportWorld(season, seed);
  }

  // ==========================================================================
  // Tiempo / temporada
  // ==========================================================================

  get currentSeason(): number { return this._currentSeason; }
  get calendar(): JCalendar { return this._calendar; }
  get rankings(): RankingStore { return this._rankings; }
  /** Semilla con la que se creó el mundo. */
  get seed(): number | string { return this._seed; }
  /** Fuente de azar raíz del mundo (derivar con `fork(clave)`; no consumir directo). */
  get random(): IRandomSource { return this._random; }
  /** Contexto del mundo para el motor de torneos (vista: calendar + rankings + configs). */
  get ctx(): SimulationContext { return this._ctx; }
  /** Torneos de la temporada en curso. */
  get tournaments(): Tournament[] { return [...this._tournaments.values()]; }
  /** Fase del ciclo de la temporada en curso. */
  get seasonPhase(): SeasonPhase { return this._phase; }

  // ==========================================================================
  // Mundo exterior: países
  // ==========================================================================

  /** Agrega un país. Avanza un año por temporada al cerrarla (hasta el año que cerró). */
  addPolity(p: Polity): boolean { return this.addUnique(this._polities, p.id, p); }
  getPolities(): Polity[] { return [...this._polities.values()]; }
  getPolity(id: string): Polity | undefined { return this._polities.get(id); }

  /** Estado de un deporte en un país (su época). El país tiene que estar en el mundo. */
  addSportState(st: SportState): boolean {
    if (!this._polities.has(st.polityId)) throw new Error(`SportWorld.addSportState: no existe el país '${st.polityId}'`);
    return this.addUnique(this._sportStates, st.key, st);
  }
  getSportState(polityId: string, sport: string): SportState | undefined {
    return this._sportStates.get(SportState.key(polityId, sport));
  }
  getSportStates(): SportState[] { return [...this._sportStates.values()]; }

  // ==========================================================================
  // Gestión: decisores y acciones
  // ==========================================================================

  /** Decisor de las instituciones que no tienen uno propio (por defecto, el pasivo). */
  setDefaultDecider(d: IInstitutionDecider): void { this._defaultDecider = d; }
  /** Decisor de una institución (por ejemplo, el de una persona desde la app). */
  setInstitutionDecider(institutionId: string, d: IInstitutionDecider): void { this._deciders.set(institutionId, d); }
  getInstitutionDecider(institutionId: string): IInstitutionDecider {
    return this._deciders.get(institutionId) ?? this._defaultDecider;
  }
  /** Registra cómo se aplica un tipo de acción de gestión. */
  registerManagementAction(kind: string, handler: ManagementActionHandler): void {
    this._actionHandlers.set(kind, handler);
  }
  /** Todo lo decidido, temporada por temporada. */
  get managementLog(): readonly IManagementRecord[] { return this._managementLog; }

  // ==========================================================================
  // Dirigencia de las instituciones
  // ==========================================================================

  /**
   * Registra la dirigencia de una institución: su país (de ahí sale la época de su
   * deporte) y su presidente. El director deportivo se nombra aparte (`appointDirector`).
   */
  setupInstitutionManagement(institutionId: string, opts: {
    polityId?: string;
    president: IDirector;
    /** Su ciudad (aglomeración, o municipio rural, del país). Con ella tiene economía. */
    agglomeration?: string;
    /** Reputación inicial (por defecto, 0.5 y 0.5). */
    reputation?: IReputation;
    /** Caja inicial en ingresos por habitante del país (por defecto, 0). */
    cash?: number;
    /** Prácticas que ya tiene (por defecto, las que tiene la mayoría del deporte en su país). */
    practices?: PracticeId[];
  }): IInstitutionManagement {
    if (this._management.has(institutionId)) throw new Error(`SportWorld: la institución '${institutionId}' ya tiene dirigencia`);
    const polity = opts.polityId ? this._polities.get(opts.polityId) : undefined;
    if (opts.polityId && !polity) throw new Error(`SportWorld: no existe el país '${opts.polityId}'`);
    if (opts.agglomeration !== undefined) {
      if (!polity) throw new Error(`SportWorld: la ciudad de '${institutionId}' necesita su país`);
      if (!polity.agglomeration(opts.agglomeration)) throw new Error(`SportWorld: '${opts.agglomeration}' no es una ciudad de '${polity.id}'`);
      this._economy.set(institutionId, {
        reputation: { ...(opts.reputation ?? { recent: 0.5, tradition: 0.5 }) },
        cash: (opts.cash ?? 0) * polity.incomePerCapita,
      });
    }
    const m: IInstitutionManagement = {
      institutionId, polityId: opts.polityId, agglomeration: opts.agglomeration, president: opts.president,
    };
    this._management.set(institutionId, m);
    this._ambience.set(institutionId, initialAmbience());
    this.startTenure(institutionId, 'president', opts.president);
    const inst = this._institutions.get(institutionId);
    const state = opts.polityId && inst ? this.getSportState(opts.polityId, inst.sport) : undefined;
    this._practices.set(institutionId, new Set(opts.practices ?? (state ? PRACTICES.filter((p) => state.adoption(p) >= 0.5) : [])));
    this.applyFacilities(institutionId);
    this.applyInformationAccess(institutionId);
    this.registerCurrentCoaches(institutionId);
    this.registerCurrentPlayerContracts(institutionId);
    return m;
  }

  getInstitutionManagement(institutionId: string): IInstitutionManagement | undefined {
    return this._management.get(institutionId);
  }

  // ==========================================================================
  // Tecnología: lo que una institución puede saber y alcanzar (la de su país)
  // ==========================================================================

  /** La tecnología que llegó al país de la institución (sin país, no se sabe). */
  technologyOf(institutionId: string): ITechnologyLevels | undefined {
    const polityId = this._management.get(institutionId)?.polityId;
    return polityId ? this._polities.get(polityId)!.technology : undefined;
  }

  /** Lo que su cuerpo técnico puede saber del rival. Sin país: sin límites de época. */
  informationAccessFor(institutionId: string): IInformationAccess {
    const t = this.technologyOf(institutionId);
    return t ? informationAccessOf(t) : FULL_INFORMATION_ACCESS;
  }

  /** Hasta dónde puede buscar jugadores. Sin país: el mundo. */
  scoutingRangeFor(institutionId: string): ScoutingRange {
    const t = this.technologyOf(institutionId);
    return t ? scoutingRangeOf(t) : 'world';
  }

  /** ¿La tecnología y la apertura de su país le permiten adoptar la práctica? */
  isPracticeAllowed(institutionId: string, practice: PracticeId): boolean {
    const polityId = this._management.get(institutionId)?.polityId;
    if (!polityId) return true;
    const p = this._polities.get(polityId)!;
    return practiceAllowed(practice, p.technology, p.regime().openness);
  }

  /**
   * Fija en los cuerpos técnicos de la institución (todas sus categorías) lo que su
   * época les deja saber del rival. Se aplica al registrar su dirigencia y al abrir
   * cada temporada.
   */
  private applyInformationAccess(institutionId: string): void {
    const inst = this._institutions.get(institutionId);
    if (!inst || !this._management.get(institutionId)?.polityId) return;
    const access = this.informationAccessFor(institutionId);
    for (const team of inst.teams) {
      const coaching = (team as { coaching?: { setInformationAccess?: (a: IInformationAccess) => void } }).coaching;
      coaching?.setInformationAccess?.(access);
    }
  }

  // ==========================================================================
  // Economía de las instituciones (docs/GESTION.md §7)
  // ==========================================================================

  /** Estado económico de una institución (solo las que tienen ciudad). */
  getEconomy(institutionId: string): Readonly<IInstitutionEconomyState> | undefined {
    return this._economy.get(institutionId);
  }
  /** Lo cerrado, temporada por temporada. */
  get economyLog(): readonly IEconomyRecord[] { return this._economyLog; }
  economyOf(institutionId: string): IEconomyRecord[] {
    return this._economyLog.filter((r) => r.institutionId === institutionId);
  }

  /**
   * Fija el presupuesto de la temporada siguiente. No puede pasar lo que entró la última
   * temporada, más la caja, más la deuda permitida.
   */
  setBudget(institutionId: string, total: number, shares?: Record<BudgetItem, number>): void {
    const e = this._economy.get(institutionId);
    if (!e) throw new Error(`SportWorld.setBudget: '${institutionId}' no tiene economía`);
    const limit = spendingLimit(e.lastRevenue ?? 0, e.cash);
    if (!(total >= 0) || total > limit + 1e-9) throw new Error(`SportWorld.setBudget: ${total} fuera de lo posible (0–${limit})`);
    const sh = shares ?? e.budget?.shares ?? { ...DEFAULT_BUDGET_SHARES };
    const sum = BUDGET_ITEMS.reduce((acc, k) => acc + (sh[k] ?? 0), 0);
    if (BUDGET_ITEMS.some((k) => !((sh[k] ?? 0) >= 0)) || Math.abs(sum - 1) > 1e-9) throw new Error('SportWorld.setBudget: los rubros deben sumar 1');
    e.budget = { total, shares: { ...sh } };
  }

  /** Resultado de cada institución en su federación (primera categoría): 1 la mejor, 0 la última. */
  private seasonPerformance(): Map<string, number> {
    const out = new Map<string, number>();
    this.getFederations().forEach((fed) => {
      let table;
      try { table = fed.getRanking('S').getRankTable(); } catch { return; }
      const n = table.length;
      table.forEach((item, i) => {
        const id = (item.team as unknown as { entity?: { id: string } }).entity?.id;
        if (id) out.set(id, n > 1 ? 1 - i / (n - 1) : 0.5);
      });
    });
    return out;
  }

  /**
   * Pone al día (entrenamiento, maduración, lesiones) a todos los equipos de las
   * instituciones con dirigencia hasta la media semana `hw` de la temporada en curso. Sin
   * esto, un equipo solo avanza cuando juega, y las formativas sin torneo no entrenarían.
   */
  private syncManagedTeams(hw: number): void {
    const at = JDateTime.createFromHalfWeekOfYearAndYear(hw as TypeHalfWeekOfYear, this._currentSeason, 'middle');
    for (const id of [...this._management.keys()].sort()) {
      for (const t of this._institutions.get(id)?.teams ?? []) (t as unknown as { syncTo(d: JDateTime): void }).syncTo(at);
    }
  }

  // ==========================================================================
  // Entrenadores (Coaches.ts, coachDecider.ts)
  // ==========================================================================

  /** Las personas que entrenan o entrenaron en el mundo. */
  getCoach(personId: string): ICoach | undefined { return this._coaches.get(personId); }
  /** Todos los contratos, en el orden en que empezaron. */
  get coachTenures(): readonly ICoachTenure[] { return this._coachTenures; }
  /** El contrato vigente del entrenador principal de una categoría. */
  currentCoachTenure(institutionId: string, category: TypeCategory): ICoachTenure | undefined {
    return this._coachTenures.find((t) => t.institutionId === institutionId && t.category === category && t.to === undefined);
  }
  coachOf(institutionId: string, category: TypeCategory): ICoach | undefined {
    const t = this.currentCoachTenure(institutionId, category);
    return t ? this._coaches.get(t.personId) : undefined;
  }
  /** Entrenadores sin trabajo (y desde qué temporada). */
  get freeCoaches(): ReadonlyMap<string, { since: number; polityId?: string }> { return this._freeCoaches; }
  /** El proyecto en curso de la institución (si lo hay). */
  projectOf(institutionId: string): IInstitutionProject | undefined {
    const p = this._projects.get(institutionId);
    return p && p.until >= this._currentSeason ? p : undefined;
  }
  setProject(institutionId: string, project: IInstitutionProject): void { this._projects.set(institutionId, { ...project }); }
  /** Lo que quien decide esperaba de la temporada en curso (parte de la tabla, 0–1). */
  expectationOf(institutionId: string): number | undefined { return this._expectations.get(institutionId); }

  /** Lo atractiva que es la institución para un entrenador: su reputación (economía) o su ambiente. */
  institutionAttraction(institutionId: string): number {
    const rep = this._economy.get(institutionId)?.reputation;
    if (rep) return attraction(rep);
    const a = this._ambience.get(institutionId);
    return a ? attraction({ recent: a.recent, tradition: a.expectation }) : 1;
  }

  /**
   * Los entrenadores de verdad que pueden ocupar ese puesto (sin los generados): los libres
   * del país, los de otras instituciones del país y del deporte cuyo contrato vence (o a
   * quienes les acaban de renovar: pueden irse igual a un lugar mejor) y los de las otras
   * categorías de la propia institución.
   */
  coachPool(institutionId: string, category: TypeCategory): ICoach[] {
    const inst = this._institutions.get(institutionId);
    const polityId = this._management.get(institutionId)?.polityId;
    if (!inst) return [];
    const season = this._currentSeason;
    const out = new Map<string, ICoach>();
    for (const [id, f] of this._freeCoaches) {
      const c = this._coaches.get(id)!;
      if (c.sport === inst.sport && f.polityId === polityId) out.set(id, c);
    }
    for (const t of this._coachTenures) {
      if (t.to !== undefined || t.from > season) continue;
      const c = this._coaches.get(t.personId)!;
      if (c.sport !== inst.sport) continue;
      if (t.institutionId === institutionId) { if (t.category !== category) out.set(c.id, c); continue; }
      if (this._management.get(t.institutionId)?.polityId !== polityId) continue;
      if (t.contractUntil <= season || t.renewedAt === season) out.set(c.id, c);
    }
    return [...out.values()];
  }

  /**
   * Registra como personas a los entrenadores principales que ya tienen sus categorías (al
   * crear la dirigencia), con contratos escalonados de 1 a 3 temporadas.
   */
  private registerCurrentCoaches(institutionId: string): void {
    const inst = this._institutions.get(institutionId);
    if (!inst || !(COACHED_SPORTS as readonly string[]).includes(inst.sport)) return;
    const season = this._currentSeason;
    for (const c of inst.categories) {
      if (this.currentCoachTenure(institutionId, c)) continue;
      const hc = (inst.getTeam(c) as unknown as { coaching?: { staff?: { headCoach?: { id: string; system: { capacities: Record<string, number> } } } } })
        .coaching?.staff?.headCoach;
      if (!hc) continue;
      const caps = Object.values(hc.system.capacities);
      const quality = caps.reduce((a, b) => a + b, 0) / caps.length;
      const r = this._random.fork(`coach-${hc.id}`);
      const coach = { ...drawCoach(r, { id: hc.id, level: quality, season }), quality, profile: false, sport: inst.sport };
      this._coaches.set(coach.id, coach);
      this._coachTenures.push({
        personId: coach.id, institutionId, category: c, from: season, contractUntil: season + Math.floor(3 * r.next()),
        salary: coachSalary(c, this._economy.get(institutionId)?.lastRevenue), evaluation: 0,
      });
    }
  }

  /** Termina el contrato vigente de una categoría; el entrenador queda libre (salvo que se retire). */
  private endCoachTenure(t: ICoachTenure, exit: NonNullable<ICoachTenure['exit']>): void {
    t.to = this._currentSeason;
    t.exit = exit;
    if (exit === 'retired') { this._freeCoaches.delete(t.personId); return; }
    if (exit !== 'left' && exit !== 'promoted') {
      this._freeCoaches.set(t.personId, { since: this._currentSeason, polityId: this._management.get(t.institutionId)?.polityId });
    }
  }

  /**
   * Contrata un entrenador principal para una categoría desde la temporada siguiente: el
   * anterior se va (`exit`) y el team pasa a tener el cuerpo técnico del nuevo.
   */
  hireCoach(
    institutionId: string, category: TypeCategory, coach: ICoach, contractUntil: number, exit: ICoachTenure['exit'] = 'replaced',
    /** A mitad de temporada: asume en esa media semana de la temporada en curso. */
    midSeasonHw?: number,
  ): void {
    const inst = this._institutions.get(institutionId);
    const team = inst?.getTeam(category) as unknown as { replaceStaff(s: unknown, at: JDateTime): void } | undefined;
    if (!inst || !team) throw new Error(`SportWorld.hireCoach: '${institutionId}' no tiene la categoría ${category}`);
    if (!(COACHED_SPORTS as readonly string[]).includes(inst.sport)) throw new Error(`SportWorld.hireCoach: ${inst.sport} no tiene entrenadores`);
    const next = midSeasonHw === undefined ? this._currentSeason + 1 : this._currentSeason;
    if (!(contractUntil >= next)) throw new Error(`SportWorld.hireCoach: contrato hasta ${contractUntil}, antes de ${next}`);
    const current = this.currentCoachTenure(institutionId, category);
    if (current) this.endCoachTenure(current, exit ?? 'replaced');
    const c = { ...coach, sport: coach.sport ?? inst.sport };
    this._coaches.set(c.id, c);
    this._freeCoaches.delete(c.id);
    this._coachTenures.push({
      personId: c.id, institutionId, category, from: next, contractUntil, fromHw: midSeasonHw,
      salary: coachSalary(category, this._economy.get(institutionId)?.lastRevenue), evaluation: 0,
    });
    const at = JDateTime.createFromHalfWeekOfYearAndYear((midSeasonHw ?? 108) as TypeHalfWeekOfYear, this._currentSeason, 'middle');
    team.replaceStaff(createCoachingStaff(inst.sport as TCoachedSport, { id: c.id, name: c.name, level: c.level }, { coachProfile: c.profile, coachStyle: c.profile }), at);
    this.applyInformationAccess(institutionId);
    // Los ayudantes de la institución siguen; el asistente viene con el entrenador.
    if (this._management.has(institutionId)) this.syncHelpers(institutionId, next);
  }

  /** Renueva el contrato del entrenador principal de una categoría (con un proyecto nuevo, si se arma). */
  renewCoach(institutionId: string, category: TypeCategory, contractUntil: number, project?: ProjectTerms): void {
    const t = this.currentCoachTenure(institutionId, category);
    if (!t) throw new Error(`SportWorld.renewCoach: '${institutionId}' no tiene entrenador en ${category}`);
    if (!(contractUntil > this._currentSeason)) throw new Error(`SportWorld.renewCoach: contrato hasta ${contractUntil}`);
    t.contractUntil = contractUntil;
    t.renewedAt = this._currentSeason;
    if (project) this.setProject(institutionId, { ...project, from: this._currentSeason + 1, coachId: t.personId });
  }

  /**
   * Deja ir al entrenador de una categoría: no se le renueva, se retira o se lo despide. El
   * despido paga lo que queda del contrato con la caja (si hay economía).
   */
  releaseCoach(institutionId: string, category: TypeCategory, exit: 'replaced' | 'retired' | 'dismissed', played?: number): number {
    const t = this.currentCoachTenure(institutionId, category);
    if (!t) throw new Error(`SportWorld.releaseCoach: '${institutionId}' no tiene entrenador en ${category}`);
    // Lo que queda del contrato: las temporadas que faltan y, a mitad de temporada, lo que falta de esta.
    const remaining = Math.max(0, t.contractUntil - this._currentSeason) + (played === undefined ? 0 : 1 - played);
    const cost = exit === 'dismissed' ? t.salary * remaining : 0;
    const e = this._economy.get(institutionId);
    if (e && cost > 0) e.cash -= cost;
    this.endCoachTenure(t, exit);
    return cost;
  }

  /** Abre la búsqueda de un entrenador para un puesto, con los candidatos en el orden de quien decide. */
  openCoachSearch(institutionId: string, category: TypeCategory, ranking: ICoachShortlistEntry[], contractUntil: number, project?: ProjectTerms): void {
    if (this.currentCoachTenure(institutionId, category)) throw new Error(`SportWorld.openCoachSearch: ${institutionId} ${category} tiene entrenador`);
    this._openPositions.set(`${institutionId}|${category}`, { institutionId, category, ranking, contractUntil, project });
  }

  /**
   * El mercado de entrenadores del cierre (después de las decisiones de cada institución):
   * los puestos se cubren del más atractivo al menos; para cada uno, el primero de la lista
   * de quien decide que esté disponible y acepte. Un entrenador con trabajo acepta si el
   * puesto nuevo vale claramente más que el suyo (reputación × categoría); el que se va abre
   * una vacante, que su institución cubre en la ronda siguiente. Lo que quede sin cubrir
   * después de cinco rondas, con uno del mercado generado.
   */
  private runCoachMarket(random: IRandomSource, records: IManagementRecord[]): void {
    const season = this._currentSeason;
    const hired = new Set<string>();
    for (let round = 1; round <= 5 && this._openPositions.size; round++) {
      const positions = [...this._openPositions.values()].sort((a, b) =>
        positionValue(this.institutionAttraction(b.institutionId), b.category) - positionValue(this.institutionAttraction(a.institutionId), a.category)
        || (a.institutionId < b.institutionId ? -1 : a.institutionId > b.institutionId ? 1 : 0));
      this._openPositions.clear();
      const vacated = new Set<string>();
      for (const pos of positions) {
        if (this.currentCoachTenure(pos.institutionId, pos.category)) continue;
        const value = positionValue(this.institutionAttraction(pos.institutionId), pos.category);
        for (const { coach } of pos.ranking) {
          if (hired.has(coach.id)) continue;
          const t = this._coachTenures.find((x) => x.personId === coach.id && x.to === undefined);
          if (t) {
            if (t.from > season) continue;
            const own = t.institutionId === pos.institutionId;
            const cur = positionValue(this.institutionAttraction(t.institutionId), t.category);
            if (!(value > COACH_MARKET.moveMargin * cur)) continue;
            if (!own && !(t.contractUntil <= season || t.renewedAt === season)) continue;
            this.endCoachTenure(t, own ? 'promoted' : 'left');
            vacated.add(t.institutionId);
          } else if (this._coaches.has(coach.id) && !this._freeCoaches.has(coach.id)) continue;
          hired.add(coach.id);
          this.hireCoach(pos.institutionId, pos.category, coach, pos.contractUntil);
          if (pos.project) this.setProject(pos.institutionId, { ...pos.project, from: season + 1, coachId: coach.id });
          break;
        }
      }
      // Las vacantes que abrieron los que se fueron: su institución decide en esta misma ronda.
      for (const id of [...vacated].sort()) {
        const institution = this._institutions.get(id)!;
        const actions = this.getInstitutionDecider(id).decide({
          season, institution, world: this, random: random.fork(`${id}/vacancies-${round}`), round: 'vacancies',
          management: this._management.get(id), economy: this._economy.get(id),
        });
        this.applyActions(institution, actions);
        records.push({ season, institutionId: id, actions });
      }
    }
    // Lo que nadie cubrió: uno del mercado generado.
    for (const [id] of this._management) {
      const inst = this._institutions.get(id)!;
      if (!(COACHED_SPORTS as readonly string[]).includes(inst.sport)) continue;
      for (const c of inst.categories) {
        if (this.currentCoachTenure(id, c) || !this._coachTenures.some((t) => t.institutionId === id && t.category === c)) continue;
        const [coach] = coachCandidates(random.fork(`${id}/${c}/fallback`), { prefix: `${id}/${season + 1}/${c}/fb`, category: c, season: season + 1, levelShift: 0 });
        this.hireCoach(id, c, coach, season + 2);
      }
    }
    this._openPositions.clear();
    for (const [id, f] of [...this._freeCoaches]) {
      const c = this._coaches.get(id)!;
      if (season - f.since >= COACH_MARKET.freeSeasons || coachAge(c, season + 1) >= COACH_MARKET.retirementAge) this._freeCoaches.delete(id);
    }
  }

  /**
   * Lo que quien decide espera de la temporada que empieza: estima la fuerza de su primera y
   * la de las demás del país en su deporte, con su ruido, y espera el puesto que eso da.
   */
  private setSeasonExpectations(): void {
    this._expectations.clear();
    for (const [id, m] of [...this._management].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const inst = this._institutions.get(id);
      if (!inst || !inst.categories.includes('S') || !m.polityId) continue;
      const peers = [...this._management.values()]
        .filter((x) => x.institutionId !== id && x.polityId === m.polityId && this._institutions.get(x.institutionId)?.sport === inst.sport
          && this._institutions.get(x.institutionId)!.categories.includes('S'));
      if (!peers.length) continue;
      const r = this._random.fork(`expectation-${this._currentSeason}-${id}`);
      const d = sportingDecisionMaker(m);
      const own = estimatedSeniorStrength(this, id, d, r.fork(id), id);
      if (own === undefined) continue;
      const others = peers.map((p) => estimatedSeniorStrength(this, p.institutionId, d, r.fork(p.institutionId), id)).filter((x): x is number => x !== undefined);
      this._expectations.set(id, expectedPerformance(own, others));
    }
  }

  /**
   * Revisión de mitad de temporada (despidos anticipados): cada institución con dirigencia, con
   * su resultado parcial, decide (`decideMidSeason`). Los puestos que quedan vacantes se cubren
   * en el momento, de la institución más atractiva a la menos, con entrenadores libres o del
   * mercado generado (a mitad de temporada nadie deja su club). Quien llega asume en `hw`.
   *
   * La corre quien corre la temporada (la simulación de club; el calendario del mundo, todavía no).
   * @param partial resultado parcial de cada institución (0–1; 1 = la mejor).
   * @param played parte de la temporada jugada (0–1).
   */
  midSeasonReview(hw: number, partial: ReadonlyMap<string, number>, played: number): IManagementRecord[] {
    this.requirePhase('in-season', 'midSeasonReview');
    if (!(played > 0 && played < 1)) throw new Error(`SportWorld.midSeasonReview: played ${played} fuera de (0, 1)`);
    const season = this._currentSeason;
    const random = this._random.fork(`midseason-${season}-${hw}`);
    const records: IManagementRecord[] = [];
    for (const id of [...this._management.keys()].sort()) {
      const p = partial.get(id);
      const decider = this.getInstitutionDecider(id);
      if (p === undefined || !decider.decideMidSeason) continue;
      const institution = this._institutions.get(id)!;
      const actions = decider.decideMidSeason({
        season, institution, world: this, random: random.fork(id), hw, partial: p, played,
        management: this._management.get(id), economy: this._economy.get(id),
      });
      this.applyActions(institution, actions);
      if (actions.length) records.push({ season, institutionId: id, actions });
    }
    const positions = [...this._openPositions.values()].sort((a, b) =>
      positionValue(this.institutionAttraction(b.institutionId), b.category) - positionValue(this.institutionAttraction(a.institutionId), a.category)
      || (a.institutionId < b.institutionId ? -1 : 1));
    this._openPositions.clear();
    const hired = new Set<string>();
    for (const pos of positions) {
      const pick = pos.ranking.find(({ coach }) => !hired.has(coach.id) && (this._freeCoaches.has(coach.id) || !this._coaches.has(coach.id)));
      const coach = pick?.coach ?? coachCandidates(random.fork(`${pos.institutionId}/${pos.category}/fb`),
        { prefix: `${pos.institutionId}/${season}-${hw}/${pos.category}/fb`, category: pos.category, season, levelShift: 0 })[0];
      hired.add(coach.id);
      this.hireCoach(pos.institutionId, pos.category, coach, pos.contractUntil, 'replaced', hw);
      if (pos.project) this.setProject(pos.institutionId, { ...pos.project, from: season, coachId: coach.id });
    }
    this._managementLog.push(...records);
    return records;
  }

  /** Al cerrar: el resultado contra lo esperado entra en la evaluación del entrenador de la primera. */
  private evaluateCoaches(results: Map<string, number>): void {
    for (const [id, expected] of this._expectations) {
      const perf = results.get(id);
      const t = this.currentCoachTenure(id, 'S');
      const m = this._management.get(id);
      if (perf === undefined || !t || !m || t.from > this._currentSeason || (t.from === this._currentSeason && t.fromHw !== undefined)) continue;
      const d = sportingDecisionMaker(m);
      const project = this.projectOf(id);
      const target = projectExpectation(expected, project?.coachId === t.personId ? project : undefined, this._currentSeason);
      t.evaluation = updateCoachEvaluation(t.evaluation, attributedSurprise(d, perf - target), d.judgment.recency);
    }
  }

  // ==========================================================================
  // Ayudantes del cuerpo técnico (Helpers.ts)
  // ==========================================================================

  /** Los ayudantes vigentes de una institución. */
  helpersOf(institutionId: string): IHelper[] {
    return [...this._helpers.values()].filter((h) => h.institutionId === institutionId);
  }
  /** Todos los ayudantes que hubo (cada contratación). */
  get helperLog(): readonly IHelper[] { return this._helperLog; }

  /** Nivel de los ayudantes que puede contratar: el gasto en funcionamiento contra la mediana del deporte en el país. */
  private helperMarketLevel(institutionId: string): number {
    const m = this._management.get(institutionId), inst = this._institutions.get(institutionId);
    const spend = (id: string) => { const b = this._economy.get(id)?.budget; return b ? b.total * b.shares.operations : undefined; };
    const peers = [...this._management.values()].filter((x) => x.polityId === m?.polityId && this._institutions.get(x.institutionId)?.sport === inst?.sport)
      .map((x) => spend(x.institutionId)).filter((x): x is number => x !== undefined).sort((a, b) => a - b);
    const ref = peers.length ? (peers.length % 2 ? peers[(peers.length - 1) / 2] : (peers[peers.length / 2 - 1] + peers[peers.length / 2]) / 2) : undefined;
    return levelFromSpending(HELPERS.baseLevel, spend(institutionId), ref, HELPERS.perDoubling, HELPERS.cap);
  }

  /**
   * Pone al día los ayudantes de cada categoría de una institución (al abrir la temporada y
   * cuando cambia un entrenador): los que corresponden según sus prácticas, los contratos
   * que vencen (se lo reemplaza si aparece uno mejor) y el asistente del entrenador de la
   * primera; y los suma al cuerpo técnico de cada team.
   * @param season temporada desde la que rigen (por defecto, la en curso).
   */
  private syncHelpers(institutionId: string, season = this._currentSeason): void {
    const inst = this._institutions.get(institutionId);
    if (!inst || !(COACHED_SPORTS as readonly string[]).includes(inst.sport)) return;
    const has = (p: PracticeId) => this.hasPractice(institutionId, p);
    const market = this.helperMarketLevel(institutionId);
    for (const c of inst.categories) {
      const want = new Set<HelperKind>(institutionHelperKinds(c, has));
      const coach = this.coachOf(institutionId, c);
      if (c === 'S' && has('professionalism') && coach) want.add('assistant-coach');
      for (const kind of ['assistant-coach', 'fitness-coach', 'analyst'] as HelperKind[]) {
        const key = `${institutionId}|${c}|${kind}`;
        const current = this._helpers.get(key);
        if (!want.has(kind)) { this._helpers.delete(key); continue; }
        let next = current;
        if (kind === 'assistant-coach') {
          const id = `${coach!.id}/asistente`;
          if (current?.id !== id) {
            const r = createRandomSource(id).next;
            const level = assistantLevel(coach!.level, r);
            next = { id, kind, institutionId, category: c, level, capacities: helperCapacities(kind, level, r), from: season, until: this.currentCoachTenure(institutionId, c)?.contractUntil ?? season };
          }
        } else if (!current || current.until < season) {
          const id = `${institutionId}/${c}/${kind}/${season}`;
          const r = this._random.fork(`helper-${id}`).next;
          const level = drawHelperLevel(market, r);
          if (!current || level > current.level) {
            next = { id, kind, institutionId, category: c, level, capacities: helperCapacities(kind, level, r), from: season, until: season + HELPERS.contractSeasons - 1 };
          } else next = { ...current, until: season + HELPERS.contractSeasons - 1 };
        }
        if (next !== current) {
          this._helpers.set(key, next!);
          if (!current || next!.id !== current.id) this._helperLog.push(next!);
        }
      }
      this.attachHelpers(institutionId, c);
    }
  }

  /** Deja en el cuerpo técnico del team de la categoría exactamente a sus ayudantes vigentes. */
  private attachHelpers(institutionId: string, c: TypeCategory): void {
    const team = this._institutions.get(institutionId)?.getTeam(c) as unknown as
      { staff?: { coaching?: { staff: { members: { id: string; kind: string }[]; add(m: unknown): void; remove(id: string): void } } } } | undefined;
    const staff = team?.staff?.coaching?.staff;
    if (!staff) return;
    const helpers = [...this._helpers.values()].filter((h) => h.institutionId === institutionId && h.category === c);
    const ids = new Set(helpers.map((h) => h.id));
    for (const m of staff.members) if (m.kind !== 'head-coach' && !ids.has(m.id)) staff.remove(m.id);
    const present = new Set(staff.members.map((m) => m.id));
    for (const h of helpers) {
      if (!present.has(h.id)) staff.add(standardStaffMember(h.kind, { id: h.id, name: h.kind }, h.capacities as never));
    }
  }

  // ==========================================================================
  // Lo que cada institución cree de sus jugadores (PlayerBeliefs.ts)
  // ==========================================================================

  /** Lo que la institución cree de un jugador suyo (sin creencia: todavía no lo vio una temporada). */
  playerBelief(institutionId: string, playerId: string): Readonly<IPlayerBelief> | undefined {
    return this._beliefs.get(institutionId)?.get(playerId);
  }
  setPlayerBelief(institutionId: string, playerId: string, belief: IPlayerBelief): void {
    let m = this._beliefs.get(institutionId);
    if (!m) this._beliefs.set(institutionId, (m = new Map()));
    m.set(playerId, belief);
  }
  /** Lo que se sabe de cómo cambian los jugadores de un deporte por edad (se aprende de los del mundo). */
  developmentOf(sport: string): DevelopmentTable | undefined { return this._development.get(sport); }
  forgetPlayerBelief(institutionId: string, playerId: string): void { this._beliefs.get(institutionId)?.delete(playerId); }

  /** Minutos de partido de cada jugador de las instituciones con dirigencia al abrir la temporada. */
  private markMinutesAtOpen(): void {
    this._minutesAtOpen.clear();
    this._capacitiesAtOpen.clear();
    for (const id of this._management.keys()) {
      const inst = this._institutions.get(id);
      for (const c of inst?.categories ?? []) {
        const team = inst!.getTeam(c) as unknown as { squad?: { members: Parameters<typeof matchMinutesOf>[0][] } };
        for (const p of team.squad?.members ?? []) {
          this._minutesAtOpen.set(p.id, matchMinutesOf(p));
          const age = p.ageAt(JDateTime.createFromHalfWeekOfYearAndYear(1 as TypeHalfWeekOfYear, this._currentSeason, 'middle'));
          if (age !== undefined) this._capacitiesAtOpen.set(p.id, { age, caps: { ...p.system.capacities } });
        }
      }
    }
  }

  /** Al cerrar: cada institución con dirigencia actualiza lo que cree de los suyos con lo que vio. */
  private observePlayers(results: Map<string, number>): void {
    for (const { beliefs } of this._press.values()) {
      for (const [id, b] of beliefs) if (b.season < this._currentSeason - 3) beliefs.delete(id);
    }
    const random = this._random.fork(`observe-${this._currentSeason}`);
    // Lo que se sabe del deporte: cuánto cambiaron en la temporada los jugadores de cada edad.
    for (const id of this._management.keys()) {
      const inst = this._institutions.get(id);
      if (!inst) continue;
      let table = this._development.get(inst.sport);
      if (!table) this._development.set(inst.sport, (table = new DevelopmentTable()));
      for (const c of inst.categories) {
        const team = inst.getTeam(c) as unknown as { squad?: { members: Parameters<typeof matchMinutesOf>[0][] } };
        for (const p of team.squad?.members ?? []) {
          const before = this._capacitiesAtOpen.get(p.id);
          if (!before) continue;
          const now = p.system.capacities as Record<string, number>;
          table.record(before.age, Object.fromEntries(Object.keys(before.caps).map((k) => [k, now[k] - before.caps[k]])));
        }
      }
    }
    for (const id of [...this._management.keys()].sort()) {
      const expected = this._expectations.get(id), perf = results.get(id);
      const surprise = expected !== undefined && perf !== undefined ? perf - expected : undefined;
      observeInstitutionPlayers(this, id, random.fork(id), this._minutesAtOpen, surprise, this._development.get(this._institutions.get(id)?.sport ?? ''));
      // La prensa del país también los ve jugar (y olvida a los que no ve hace tres temporadas).
      const polityId = this._management.get(id)?.polityId;
      if (polityId) {
        this.pressOf(polityId);
        observePressPlayers(this, id, this._press.get(polityId)!.press, this._press.get(polityId)!.beliefs, random.fork(`press-${id}`), this._minutesAtOpen, surprise);
      }
    }
  }

  // ==========================================================================
  // Contratos de los jugadores (PlayerContracts.ts)
  // ==========================================================================

  /** El contrato de un jugador (si tiene). */
  playerContract(playerId: string): Readonly<IPlayerContract> | undefined { return this._playerContracts.get(playerId); }
  /** Firma (o renueva) el contrato de un jugador. */
  signPlayer(playerId: string, contract: IPlayerContract): void {
    if (!(contract.until >= contract.from) || !(contract.salary >= 0)) throw new Error(`SportWorld.signPlayer: contrato inválido para ${playerId}`);
    this._playerContracts.set(playerId, { ...contract });
  }
  /**
   * El jugador deja la institución: si le queda contrato, se paga lo que queda con la caja
   * (sin costo si se retira). Devuelve lo pagado.
   */
  endPlayerContract(playerId: string, institutionId: string, retired = false): number {
    const c = this._playerContracts.get(playerId);
    if (!c || c.institutionId !== institutionId) return 0;
    this._playerContracts.delete(playerId);
    const cost = retired ? 0 : releaseCost(c, this._currentSeason);
    const e = this._economy.get(institutionId);
    if (e && cost > 0) e.cash -= cost;
    return cost;
  }

  /** Los de la primera al crear la dirigencia (con profesionalismo): contratos escalonados de 1 a 3 temporadas, sin salario conocido. */
  private registerCurrentPlayerContracts(institutionId: string): void {
    if (!this.hasPractice(institutionId, 'professionalism')) return; // amateurs: sin contratos
    const team = this._institutions.get(institutionId)?.getTeam('S') as unknown as { squad?: { memberIds: string[] } } | undefined;
    for (const id of team?.squad?.memberIds ?? []) {
      if (this._playerContracts.has(id)) continue;
      const r = this._random.fork(`contract-${id}`);
      this._playerContracts.set(id, { institutionId, from: this._currentSeason, until: this._currentSeason + Math.floor(3 * r.next()), salary: 0 });
    }
  }

  // ==========================================================================
  // Medios y ambiente (mediaAmbience.ts)
  // ==========================================================================

  /**
   * Informa el resultado (0–1; 1 = la mejor) de una institución en una competencia que el
   * mundo no corre (p. ej. una liga simulada afuera). Pesa en el cierre de la temporada como
   * los de las federaciones, y lo reemplaza si los dos existen.
   */
  reportSeasonResult(institutionId: string, performance: number): void {
    if (!(performance >= 0 && performance <= 1)) throw new Error(`SportWorld.reportSeasonResult: ${performance} fuera de 0–1`);
    this._reportedResults.set(institutionId, performance);
  }
  /** Lo que espera la gente de la institución y su racha (solo las que tienen dirigencia). */
  ambienceOf(institutionId: string): Readonly<IAmbience> | undefined { return this._ambience.get(institutionId); }
  /** La tecnología de medios del país de la institución (sin país: 0, sin medios). */
  mediaLevelFor(institutionId: string): number { return this.technologyOf(institutionId)?.media ?? 0; }
  /** La presión del ambiente sobre quien decide (0–1). */
  pressureFor(institutionId: string): number {
    const a = this._ambience.get(institutionId);
    return a ? pressureOf(a, this.mediaLevelFor(institutionId)) : 0;
  }
  /** La fama de un jugador en la prensa esa temporada (en desvíos; la misma para todos). */
  playerHype(playerId: string, season: number): number { return playerHype(this._seed, playerId, season); }

  /** La prensa de un país (un evaluador con su memoria; Evaluation/Press.ts). */
  pressOf(polityId: string): { press: Press; beliefs: ReadonlyMap<string, IPlayerBelief> } {
    let x = this._press.get(polityId);
    if (!x) this._press.set(polityId, (x = { press: new Press(pressProfile(this._seed, polityId)), beliefs: new Map() }));
    return x;
  }

  /**
   * La fama de un jugador en la prensa de un país (en unidades de fama): lo que la prensa
   * dice de más. Al que no vio jugar, lo conoce de oídas. Sin país, un sorteo (como antes).
   */
  pressHype(polityId: string | undefined, S: IClubSport, p: IClubPlayer, season: number): number {
    if (!polityId) return this.playerHype(p.id, season);
    const { press, beliefs } = this.pressOf(polityId);
    const b = beliefs.get(p.id);
    if (b) return hypeOf(b.mean.overall, S, p);
    const age = p.ageAt(JDateTime.createFromHalfWeekOfYearAndYear(1 as TypeHalfWeekOfYear, season, 'middle')) ?? 26;
    return hypeOf(pressHearsay(press, S, p, age, createRandomSource(`${this._seed}/hearsay/${polityId}/${p.id}/${season}`).next), S, p);
  }

  /** Resultado de la temporada: el de las federaciones, o el informado. */
  private seasonResults(): Map<string, number> {
    const perf = this.seasonPerformance();
    for (const [id, p] of this._reportedResults) perf.set(id, p);
    this._reportedResults.clear();
    return perf;
  }

  private closeAmbience(perf: Map<string, number>): void {
    for (const [id, a] of this._ambience) {
      const p = perf.get(id);
      if (p !== undefined) this._ambience.set(id, updateAmbience(a, p));
    }
  }

  /** Cierra la economía de la temporada: por país y deporte (comparten el público). */
  private closeEconomy(perf: Map<string, number>): void {
    if (this._economy.size === 0) return;
    const groups = new Map<string, IEconomyEntry[]>();
    for (const [id, state] of [...this._economy].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      const m = this._management.get(id)!;
      const inst = this._institutions.get(id);
      if (!inst) continue;
      const key = `${m.polityId}|${inst.sport}`;
      groups.set(key, [...(groups.get(key) ?? []), { id, agglomeration: m.agglomeration!, performance: perf.get(id), state }]);
    }
    for (const [key, entries] of groups) {
      const [polityId, sport] = key.split('|');
      const polity = this._polities.get(polityId)!;
      const st = this.getSportState(polityId, sport);
      this._economyLog.push(...runSeasonEconomy(this._currentSeason, entries, {
        population: polity.population,
        incomePerCapita: polity.incomePerCapita,
        popularity: st?.popularity ?? 0,
        professionalism: st?.adoption('professionalism') ?? 0,
        agglomeration: (name) => polity.agglomeration(name),
      }));
    }
  }

  // ==========================================================================
  // Planteles (squadRenewal.ts)
  // ==========================================================================

  /**
   * Niveles base con que se generan los chicos de la cantera y los candidatos del mercado
   * (escala de capacidad). El gasto de cada institución los corre (squadRenewal.ts).
   */
  get squadLevels(): Readonly<{ academy: number; market: number }> { return this._squadLevels; }
  setSquadLevels(levels: Partial<{ academy: number; market: number }>): void { Object.assign(this._squadLevels, levels); }
  /** Institución que formó al jugador (si se sabe). */
  homegrownOf(playerId: string): string | undefined { return this._homegrown.get(playerId); }
  markHomegrown(playerId: string, institutionId: string): void {
    if (!this._homegrown.has(playerId)) this._homegrown.set(playerId, institutionId);
  }
  /** Lo que dejó cada renovación de planteles. */
  get squadLog(): readonly ISquadRenewalRecord[] { return this._squadLog; }
  recordSquadRenewal(r: ISquadRenewalRecord): void { this._squadLog.push(r); }

  // ==========================================================================
  // Prácticas de las instituciones (practices.ts)
  // ==========================================================================

  /** Las prácticas de una institución con dirigencia. */
  practicesOf(institutionId: string): ReadonlySet<PracticeId> {
    return this._practices.get(institutionId) ?? new Set();
  }
  hasPractice(institutionId: string, p: PracticeId): boolean { return this.practicesOf(institutionId).has(p); }

  /**
   * La compuerta de la época para que la institución adopte la práctica (0–1): la del
   * país, con el profesionalismo propio (si lo tiene) en lugar del del país.
   */
  practiceGateFor(institutionId: string, p: PracticeId): number {
    const m = this._management.get(institutionId);
    const inst = this._institutions.get(institutionId);
    if (!m?.polityId || !inst) return 1;
    const polity = this._polities.get(m.polityId)!;
    const st = this.getSportState(m.polityId, inst.sport);
    const ind = polity.history.at(-1);
    if (!st || !ind) return 1;
    const adoption = Object.fromEntries(PRACTICES.map((x) => [x, st.adoption(x)])) as Record<PracticeId, number>;
    if (this.hasPractice(institutionId, 'professionalism')) adoption.professionalism = 1;
    return this.isPracticeAllowed(institutionId, p) ? practiceGate(p, ind, st.popularity, adoption) : 0;
  }

  adoptPractice(institutionId: string, p: PracticeId): void {
    const set = this._practices.get(institutionId);
    if (!set) throw new Error(`SportWorld.adoptPractice: '${institutionId}' no tiene dirigencia`);
    if (!(this.practiceGateFor(institutionId, p) > 0)) throw new Error(`SportWorld.adoptPractice: la época no permite '${p}' en '${institutionId}'`);
    set.add(p);
    this.applyFacilities(institutionId);
  }

  dropPractice(institutionId: string, p: PracticeId): void {
    this._practices.get(institutionId)?.delete(p);
    this.applyFacilities(institutionId);
  }

  /** Las instalaciones de la institución salen de sus prácticas. */
  private applyFacilities(institutionId: string): void {
    const inst = this._institutions.get(institutionId);
    const set = this._practices.get(institutionId);
    if (inst && set) inst.setTrainingFacilities(facilitiesOf((p) => set.has(p)));
  }

  /** ¿La institución puede tener director deportivo? Solo si su deporte ya es profesional en su país. */
  canHaveSportingDirector(institutionId: string): boolean {
    const m = this._management.get(institutionId);
    const inst = this._institutions.get(institutionId);
    if (!m?.polityId || !inst) return false;
    return this.getSportState(m.polityId, inst.sport)?.isAvailable('professionalism') ?? false;
  }

  /**
   * Nombra a una persona en un cargo; el anterior termina. Entre temporadas (después de
   * `endSeason`), el cargo empieza en la temporada siguiente; durante la temporada, en la
   * en curso.
   */
  appointDirector(institutionId: string, role: DirectorRole, director: IDirector): void {
    const m = this._management.get(institutionId);
    if (!m) throw new Error(`SportWorld.appointDirector: la institución '${institutionId}' no tiene dirigencia`);
    if (role === 'sporting-director' && !this.canHaveSportingDirector(institutionId)) {
      throw new Error(`SportWorld.appointDirector: el deporte de '${institutionId}' todavía no es profesional en su país`);
    }
    this.endTenure(institutionId, role);
    if (role === 'president') m.president = director; else m.sportingDirector = director;
    this.startTenure(institutionId, role, director);
  }

  /** Despide al director deportivo (el presidente no se despide: se reemplaza). */
  dismissDirector(institutionId: string, role: DirectorRole): void {
    const m = this._management.get(institutionId);
    if (!m) throw new Error(`SportWorld.dismissDirector: la institución '${institutionId}' no tiene dirigencia`);
    if (role === 'president') throw new Error('SportWorld.dismissDirector: al presidente se lo reemplaza (appointDirector)');
    this.endTenure(institutionId, role);
    m.sportingDirector = undefined;
  }

  /** Personas que dirigen o dirigieron en el mundo. */
  getPerson(id: string): IDirector | undefined { return this._people.get(id); }
  getPeople(): IDirector[] { return [...this._people.values()]; }
  /** Todos los cargos, en orden. */
  get tenures(): readonly IDirectorTenure[] { return this._tenures; }
  tenuresOf(institutionId: string): IDirectorTenure[] { return this._tenures.filter((t) => t.institutionId === institutionId); }

  /** Temporada desde la que rige un cambio hecho ahora. */
  private effectiveSeason(): number {
    return this._phase === 'in-season' ? this._currentSeason : this._currentSeason + 1;
  }

  private startTenure(institutionId: string, role: DirectorRole, d: IDirector): void {
    this._people.set(d.id, d);
    this._tenures.push({ personId: d.id, role, institutionId, from: this.effectiveSeason() });
  }

  private endTenure(institutionId: string, role: DirectorRole): void {
    const open = this._tenures.find((t) => t.institutionId === institutionId && t.role === role && t.to === undefined);
    if (open) open.to = this.effectiveSeason() - 1;
  }

  // ==========================================================================
  // Entidades geográficas
  // ==========================================================================

  addContinent(c: Continent): boolean { return this.addUnique(this._continents, c.id, c); }
  addCountry(c: Country): boolean { return this.addUnique(this._countries, c.id, c); }
  addTown(t: Town): boolean { return this.addUnique(this._towns, t.id, t); }

  getContinents(): Continent[] { return [...this._continents.values()]; }
  getCountries(): Country[] { return [...this._countries.values()]; }
  getTowns(): Town[] { return [...this._towns.values()]; }

  getContinent(id: string): Continent | undefined { return this._continents.get(id); }
  getCountry(id: string): Country | undefined { return this._countries.get(id); }
  getTown(id: string): Town | undefined { return this._towns.get(id); }

  // ==========================================================================
  // Entidades deportivas
  // ==========================================================================

  addConfederation(c: Confederation): boolean { return this.addUnique(this._confederations, c.id, c); }
  addFederation(f: Federation): boolean { return this.addUnique(this._federations, f.id, f); }
  addInstitution(i: Institution): boolean { return this.addUnique(this._institutions, i.id, i); }

  getConfederations(): Confederation[] { return [...this._confederations.values()]; }
  getFederations(): Federation[] { return [...this._federations.values()]; }
  getInstitutions(): Institution[] { return [...this._institutions.values()]; }

  getConfederation(id: string): Confederation | undefined { return this._confederations.get(id); }
  getFederation(id: string): Federation | undefined { return this._federations.get(id); }
  getInstitution(id: string): Institution | undefined { return this._institutions.get(id); }

  removeConfederation(id: string): boolean { return this._confederations.delete(id); }
  removeFederation(id: string): boolean { return this._federations.delete(id); }
  removeInstitution(id: string): boolean { return this._institutions.delete(id); }

  // ==========================================================================
  // Torneos de la temporada en curso
  // ==========================================================================

  /** Registra un torneo ya creado en la temporada en curso. */
  addTournament(t: Tournament): void {
    this._tournaments.set(t.config.idConfig, t);
  }

  getTournament(idConfig: string): Tournament | undefined {
    return this._tournaments.get(idConfig);
  }

  // ==========================================================================
  // Ciclo de temporada
  // ==========================================================================

  /**
   * Avance INTRA-temporada: corre el calendario del mundo hasta vaciarlo (todos los
   * eventos de la temporada en curso: draws, schedules, partidos). Ver SPORT_WORLD §1.
   */
  runSeason(): void {
    AdvanceAll(this._calendar);
  }

  /**
   * Transición INTER-temporada completa: `endSeason` → `decideSeason` →
   * `openNextSeason`. Ver cada paso. Se mantiene para quien no necesita intervenir
   * entre medio.
   */
  closeSeason(profileFor?: (federation: Federation) => AnySportProfile): void {
    this.endSeason();
    this.decideSeason();
    this.openNextSeason(profileFor);
  }

  /**
   * Cierra el año N (paso EXPLÍCITO, no evento del calendario; SPORT_WORLD.md §1.6).
   *
   *  1. Consolida los rankings finales (`tr_`) de los torneos corridos en el store
   *     (Tournament.getRelativeRank no persiste por sí solo).
   *  2. Por cada federación: `updateRankings` (ascensos/descensos). El historial por
   *     temporada ya lo mantiene el RankingStore (metadata.season).
   *  3. Cada país avanza hasta el año N, y con él el estado de sus deportes.
   *
   * Alcance: nivel FEDERACIÓN con clubes. Precondición: la temporada N ya se corrió.
   */
  endSeason(): void {
    this.requirePhase('in-season', 'endSeason');
    this._tournaments.forEach((t) => {
      const relative = t.getRelativeRank();
      this._rankings.set(relative.context, relative);
    });
    this.getFederations().forEach((fed) => {
      fed.updateRankings(this._rankings);
    });
    this._polities.forEach((p) => {
      if (p.year >= this._currentSeason) return;
      const years = p.runUntil(this._currentSeason);
      const states = this.getSportStates().filter((st) => st.polityId === p.id);
      for (const ind of years) {
        // Competencia: cada deporte ve la popularidad de los demás al empezar el año.
        const total = states.reduce((acc, st) => acc + st.popularity, 0);
        const before = states.map((st) => st.popularity);
        states.forEach((st, i) => st.step(ind, total - before[i]));
      }
    });
    this.syncManagedTeams(108);
    const results = this.seasonResults();
    this.evaluateCoaches(results);
    this.observePlayers(results);
    // Lo que ven corrige sus sesgos al estimar (menos al terco).
    for (const m of this._management.values()) for (const d of new Set([m.president, m.sportingDirector].filter((x): x is IDirector => !!x))) learnFromSeason(d);
    this.closeAmbience(results);
    this.closeEconomy(results);
    this._phase = 'closed';
  }

  /**
   * Decisiones de gestión del cierre del año N: cada institución, en orden de id,
   * le pide a su decisor las acciones y el mundo las aplica en el orden devuelto. Lo
   * decidido queda en `managementLog`.
   */
  decideSeason(): IManagementRecord[] {
    this.requirePhase('closed', 'decideSeason');
    const season = this._currentSeason;
    const random = this._random.fork(`management-${season}`);
    const records: IManagementRecord[] = [];
    const institutions = this.getInstitutions().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const institution of institutions) {
      const decider = this.getInstitutionDecider(institution.id);
      const actions: IManagementAction[] = decider.decide({
        season, institution, world: this, random: random.fork(institution.id), round: 'season',
        management: this._management.get(institution.id),
        economy: this._economy.get(institution.id),
      });
      this.applyActions(institution, actions);
      records.push({ season, institutionId: institution.id, actions });
    }
    this.runCoachMarket(random.fork('coach-market'), records);
    this._managementLog.push(...records);
    this._phase = 'decided';
    return records;
  }

  private applyActions(institution: Institution, actions: IManagementAction[]): void {
    for (const action of actions) {
      const handler = this._actionHandlers.get(action.kind);
      if (!handler) throw new Error(`SportWorld.decideSeason: acción de gestión sin aplicador: '${action.kind}'`);
      handler(this, institution, action);
    }
  }

  /** Abre el año N+1: avanza la temporada y crea sus torneos desde las federaciones. */
  openNextSeason(profileFor?: (federation: Federation) => AnySportProfile): void {
    this.requirePhase('decided', 'openNextSeason');
    this._currentSeason += 1;
    this.openSeasonTournaments(profileFor);
    this._phase = 'in-season';
  }

  private requirePhase(expected: SeasonPhase, op: string): void {
    if (this._phase !== expected) {
      throw new Error(`SportWorld.${op}: la temporada está en la fase '${this._phase}', se esperaba '${expected}'`);
    }
  }

  /**
   * Crea y registra los torneos de la temporada EN CURSO a partir de las federaciones
   * del mundo (nivel clubes). Publica el ranking vigente de cada federación como fuente
   * y agenda los eventos de los torneos en el calendario del mundo.
   *
   * Se usa para sembrar la PRIMERA temporada y lo reutiliza `openNextSeason` para el
   * año N+1. Reinicia el registro de torneos de la temporada.
   */
  openSeasonTournaments(profileFor?: (federation: Federation) => AnySportProfile): void {
    this._tournaments = new Map();
    for (const id of this._management.keys()) this.applyInformationAccess(id);
    for (const id of [...this._management.keys()].sort()) this.syncHelpers(id);
    this.syncManagedTeams(1);
    this.markMinutesAtOpen();
    this.setSeasonExpectations();
    this.getFederations().forEach((fed) => {
      const creators = fed.createTournamentList();
      if (creators.length === 0) return;
      // Publicar el ranking vigente de la federación como fuente de los torneos.
      const franking = fed.getRanking('S');
      this._rankings.set(franking.context, franking);

      const profile = profileFor ? profileFor(fed) : this.defaultProfileFor(fed);
      creators.forEach((data) => {
        const t = Tournament.create({ id: data.name, season: this._currentSeason }, data, this._ctx, profile);
        teamsAssign(t, this._ctx);
        this.addTournament(t);
      });
    });
  }

  /** Profile por defecto de una federación: el sport de su primera institución miembro. */
  private defaultProfileFor(fed: Federation): AnySportProfile {
    const first = [...fed.members.values()][0];
    const sport = first ? first.sport : 'football';
    return ProfilesFactory.getProfile(sport);
  }

  // ==========================================================================
  // Helpers internos
  // ==========================================================================

  /** Inserta en el mapa solo si la clave no existe. Devuelve false si ya existía. */
  private addUnique<T>(map: Map<string, T>, id: string, value: T): boolean {
    if (map.has(id)) return false;
    map.set(id, value);
    return true;
  }
}
