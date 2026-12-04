import { createRandomSource } from "jl-sprt-core";
import { describe, it, expect } from "vitest";
import { JDate } from "jl-calendar";
import { SportWorld } from "../SportWorld";
import { Federation, IFederationCreator, Country, Town } from "../../JSportModule";
import { IInstitutionCreator, Institution } from "../../JSportModule/data/Entities/Institution";
import { LeagueSystem, ILeagueSystemCreator } from "../../JSportModule/data/Entities/LeagueSystem";
import { TInitialCreator, TPhaseCreator } from "../../JSportModule/GeneralStageGraph/GSGCreators";
import { ITournamentFromGSGData } from "../../JSportModule/GeneralStageGraph/tournamentFromGSG";
import { initialTeam } from "jl-sprt-match";
import { Polity } from "../Polity/Polity";
import { IInstitutionDecider, IManagementAction } from "../Management/SeasonDecision";

// -----------------------------------------------------------------------------
// SportWorld — Paso 4: ciclo de temporada (runSeason + closeSeason) a nivel
// FEDERACIÓN (clubes). Replica el setup de multiSeason.test.ts pero orquestado por
// el SportWorld: dos divisiones de 8 equipos, corre la temporada, cierra (ascensos/
// descensos) y verifica que la transición N->N+1 conserva los equipos y siembra los
// torneos del año siguiente.
// -----------------------------------------------------------------------------

const SEED = 13;
const SEASON = 1156;
const FED_ID = 'WFED';
const DIV_SIZE = 8;
const TOTAL = DIV_SIZE * 2;

function divisionConfig(tournamentId: string, posOffset: number): ITournamentFromGSGData {
  const iniCreator: TInitialCreator = {
    tournamentId,
    qualyrankList: Array.from({ length: DIV_SIZE }, (_, i) => ({ origin: `fr_S_${FED_ID}`, pos: posOffset + i + 1 })),
    rankGroupNumbers: [DIV_SIZE],
  };
  const phaseCreatorArr: TPhaseCreator[] = [
    { id: 1, stages: [{ count: 1, stage: { type: 'group', opt: 'h&a', value: 1 } }] },
  ];
  return {
    name: 'Lig',
    gsgData: { initialCreator: iniCreator, phaseArr: phaseCreatorArr },
    matchList: [28, 32, 36, 40, 44, 48, 52, 70, 74, 78, 82, 86, 90, 94],
    schedList: [16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16],
    qualyRules: [],
  };
}

function twoDivisionLeagueSystem(): LeagueSystem {
  const lsc: ILeagueSystemCreator = {
    category: 'S',
    isTransition: false,
    divisions: [
      { level: 1, fromGSGData: divisionConfig('S_' + FED_ID + '_D01', 0), condition: { N: DIV_SIZE, p: 0, r: 1 } },
      { level: 2, fromGSGData: divisionConfig('S_' + FED_ID + '_D02', DIV_SIZE), condition: { N: DIV_SIZE, p: 1, r: 0 } },
    ],
  };
  return new LeagueSystem(lsc);
}

function buildFederationWithTeams(): Federation {
  const fedCreator: IFederationCreator = {
    id: FED_ID,
    areaAsosiated: new Country({ i: 'C_W', n: 'Country_W', r: '1', a: 1, p: 1 }),
    name: 'Federation World', shortName: FED_ID,
    fundationDay: new JDate(378 * 1888),
    members: new Map<string, Institution>(),
    founderMembers: [],
    headquarters: new Town({ i: 'T_W', n: 'Town_W', c: 'C_W', a: 1, p: 1 }),
    cupSystem: {}, leagueSystem: {}, rankings: {},
  };
  const federation = new Federation(fedCreator);
  for (let i = 1; i <= TOTAL; i++) {
    const iid = `C_W_I${String(i).padStart(3, '0')}`;
    const iic: IInstitutionCreator = {
      id: iid, name: iid, shortName: iid, abrevName: iid,
      headquarters: new Town({ i: `T_${iid}`, n: iid, c: 'C_W', p: 1, a: 1 }),
      funtationDay: new JDate(13556), sport: "dummy",
    };
    const institution = new Institution(iic);
    federation.addMember(institution);
    institution.createTeam('S', initialTeam(institution.sport, () => 0.5));
    federation.addInstitutionToCategory(institution, 'S');
  }
  return federation;
}

/** Mundo con una federación de 2 divisiones, LeagueSystem configurado. */
function buildWorld(seed: number | string = SEED): { world: SportWorld; federation: Federation } {
  const world = SportWorld.createFromYear(SEASON, seed);
  const federation = buildFederationWithTeams();
  federation.updateLeagueSystem(twoDivisionLeagueSystem());
  world.addFederation(federation);
  return { world, federation };
}

describe("SportWorld - ciclo de temporada (federación, clubes)", () => {

  it("openSeasonTournaments siembra los torneos de la federación en la temporada actual", () => {
    const { world } = buildWorld();
    world.openSeasonTournaments();
    // Dos divisiones -> dos torneos.
    expect(world.tournaments.length).toBe(2);
    // Antes de correr, el calendario tiene eventos por procesar (stage-start de cada div).
    expect(world.calendar.hasEventsToProcess()).toBe(true);
  });

  it("runSeason corre la temporada completa: los torneos quedan finalizados", () => {
    const { world } = buildWorld();
    world.openSeasonTournaments();
    world.runSeason();
    world.tournaments.forEach((t) => {
      t.stagesMap.forEach((stage) => expect(stage.isFinished).toBe(true));
    });
  });

  it("closeSeason aplica ascensos/descensos y conserva el conjunto de equipos", () => {
    const { world, federation } = buildWorld();
    const before = federation.getRanking('S').getRankTable().map((r) => r.team.entity.id);
    expect(before.length).toBe(TOTAL);

    world.openSeasonTournaments();
    world.runSeason();
    world.closeSeason();

    // La temporada avanzó.
    expect(world.currentSeason).toBe(SEASON + 1);

    // El ranking de la federación se actualizó sin perder ni duplicar equipos.
    const after = federation.getRanking('S').getRankTable().map((r) => r.team.entity.id);
    expect(after.length).toBe(TOTAL);
    expect(new Set(after).size).toBe(TOTAL);
    expect([...after].sort()).toEqual([...before].sort());
  });

  it("closeSeason siembra los torneos del nuevo año (listos para correr)", () => {
    const { world } = buildWorld();
    world.openSeasonTournaments();
    world.runSeason();
    world.closeSeason();

    // Tras cerrar, hay torneos del año nuevo registrados y eventos por procesar.
    expect(world.tournaments.length).toBe(2);
    expect(world.calendar.hasEventsToProcess()).toBe(true);
  });

  it("dos temporadas consecutivas corren end-to-end (encadenamiento N -> N+1)", () => {
    const { world, federation } = buildWorld();

    // Temporada 1
    world.openSeasonTournaments();
    world.runSeason();
    world.closeSeason();
    expect(world.currentSeason).toBe(SEASON + 1);

    // Temporada 2 (torneos ya sembrados por closeSeason)
    world.runSeason();
    world.closeSeason();
    expect(world.currentSeason).toBe(SEASON + 2);

    // El conjunto de equipos sigue intacto tras dos temporadas.
    const ids = federation.getRanking('S').getRankTable().map((r) => r.team.entity.id);
    expect(ids.length).toBe(TOTAL);
    expect(new Set(ids).size).toBe(TOTAL);
  });

  it("closeSeason sin federaciones con LeagueSystem no crea torneos (mundo vacío)", () => {
    const world = SportWorld.createFromYear(SEASON, SEED);
    world.closeSeason();
    expect(world.currentSeason).toBe(SEASON + 1);
    expect(world.tournaments.length).toBe(0);
  });

  it("misma semilla => misma historia (ranking tras una temporada)", () => {
    const rankingAfterSeason = (seed: number) => {
      const { world, federation } = buildWorld(seed);
      world.openSeasonTournaments();
      world.runSeason();
      world.closeSeason();
      return federation.getRanking('S').getRankTable().map((r) => r.team.entity.id);
    };
    expect(rankingAfterSeason(SEED)).toEqual(rankingAfterSeason(SEED));
  });

  it("semillas distintas => historias distintas", () => {
    const resultsOfSeason = (seed: number) => {
      const { world } = buildWorld(seed);
      world.openSeasonTournaments();
      world.runSeason();
      return world.tournaments
        .flatMap((t) => [...t.stagesMap.values()])
        .flatMap((stage: any) => stage.groups ?? (stage.playoff ? [stage.playoff] : []))
        .flatMap((bs: any) => bs.matches)
        .map((m: any) => m.describeScore())
        .join('|');
    };
    const base = resultsOfSeason(1);
    expect(base.length).toBeGreaterThan(0);
    const others = [2, 3, 4].map(resultsOfSeason);
    expect(others.some((r) => r !== base)).toBe(true);
  });
});

describe("SportWorld - cerrar, decidir, abrir", () => {
  const playSeason = (world: SportWorld) => { world.openSeasonTournaments(); world.runSeason(); };

  it("las fases van en orden y fuera de orden fallan", () => {
    const { world } = buildWorld();
    playSeason(world);
    expect(world.seasonPhase).toBe('in-season');
    expect(() => world.decideSeason()).toThrow(/fase 'in-season'/);
    expect(() => world.openNextSeason()).toThrow();
    world.endSeason();
    expect(world.seasonPhase).toBe('closed');
    expect(world.currentSeason).toBe(SEASON);
    expect(() => world.endSeason()).toThrow();
    world.decideSeason();
    expect(world.seasonPhase).toBe('decided');
    world.openNextSeason();
    expect(world.seasonPhase).toBe('in-season');
    expect(world.currentSeason).toBe(SEASON + 1);
    expect(world.tournaments.length).toBe(2);
  });

  it("en tres pasos da lo mismo que closeSeason", () => {
    const run = (split: boolean) => {
      const { world, federation } = buildWorld();
      playSeason(world);
      if (split) { world.endSeason(); world.decideSeason(); world.openNextSeason(); } else world.closeSeason();
      world.runSeason();
      world.closeSeason();
      return federation.getRanking('S').getRankTable().map((r) => r.team.entity.id);
    };
    expect(run(true)).toEqual(run(false));
  });

  it("con el decisor pasivo cada institución deja un registro vacío", () => {
    const { world, federation } = buildWorld();
    federation.members.forEach((i) => world.addInstitution(i));
    playSeason(world);
    world.closeSeason();
    expect(world.managementLog).toHaveLength(TOTAL);
    expect(world.managementLog.every((r) => r.season === SEASON && r.actions.length === 0)).toBe(true);
  });

  it("las acciones de un decisor se aplican con su aplicador; sin aplicador, error", () => {
    const { world, federation } = buildWorld();
    federation.members.forEach((i) => world.addInstitution(i));
    const seen: string[] = [];
    const decider: IInstitutionDecider = {
      decide: ({ institution, season }) => [{ kind: 'note', text: `${institution.id}@${season}` }],
    };
    world.setInstitutionDecider('C_W_I001', decider);
    world.registerManagementAction('note', (_w, inst, action: IManagementAction) => { seen.push(`${inst.id}:${action.text}`); });
    playSeason(world);
    world.closeSeason();
    expect(seen).toEqual([`C_W_I001:C_W_I001@${SEASON}`]);
    expect(world.managementLog.find((r) => r.institutionId === 'C_W_I001')!.actions).toHaveLength(1);

    world.setDefaultDecider({ decide: () => [{ kind: 'sin-aplicador' }] });
    world.runSeason();
    world.endSeason();
    expect(() => world.decideSeason()).toThrow(/sin aplicador/);
  });

  it("el azar de cada decisor es propio y reproducible", () => {
    const draws = () => {
      const { world, federation } = buildWorld();
      federation.members.forEach((i) => world.addInstitution(i));
      const out: Record<string, number> = {};
      world.setDefaultDecider({ decide: ({ institution, random }) => { out[institution.id] = random.next(); return []; } });
      playSeason(world);
      world.closeSeason();
      return out;
    };
    const a = draws();
    expect(a).toEqual(draws());
    expect(new Set(Object.values(a)).size).toBe(TOTAL);
  });

  it("al cerrar, los países avanzan hasta el año que cerró", () => {
    const { world } = buildWorld();
    const records = [
      { name: 'A', population: 50_000, areaKm2: 100, agglomeration: 'A' },
      { name: 'B', population: 5_000, areaKm2: 900 },
    ];
    const p = new Polity(records, { id: 'P', name: 'P', seed: 1, startYear: SEASON - 3 });
    world.addPolity(p);
    playSeason(world);
    world.closeSeason();
    expect(p.year).toBe(SEASON);
    expect(p.history).toHaveLength(3);
    world.runSeason();
    world.closeSeason();
    expect(p.year).toBe(SEASON + 1);
  });
});
