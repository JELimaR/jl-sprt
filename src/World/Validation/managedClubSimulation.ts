import type { PracticeId } from "../Sport/SportState";
import { JDate, JDateTime, type TypeHalfWeekOfYear } from "jl-calendar";
import { createRandomSource, CATEGORIES, type TypeCategory } from "jl-sprt-core";
import { CLUB_SPORTS, ProfilesFactory, bestSlot, initialTeam, roundRobin, scoreValue, type IClubPlayer, type TSport } from "jl-sprt-match";
import { Town } from "../../JSportModule";
import { Institution } from "../../JSportModule/data/Entities/Institution";
import { SportWorld } from "../SportWorld";
import { Polity } from "../Polity/Polity";
import { SportState } from "../Sport/SportState";
import { drawDirector, type IDirector } from "../Management/Directors";
import { squadRenewalDecider } from "../Management/squadRenewal";
import { coachDecider } from "../Management/coachDecider";
import { combineDeciders } from "../Management/SeasonDecision";

/**
 * Simulación de club con el modelo de gestión (plan SPORTS_MANAGEMENT etapa 1, paso 8).
 *
 * Es la simulación de club de jl-sprt-match (`clubSimulation.ts`) con los planteles
 * decididos por el mundo: una institución con todas sus categorías juega una liga de
 * primeras rivales sin cantera (todos contra todos, ida y vuelta) y, entre temporadas,
 * su dirigencia renueva los planteles con lo que estima (`squadRenewal.ts`). Las rivales
 * se renuevan en el mercado con los valores reales, como en la de match, así lo único que
 * cambia entre variantes es quién decide en el club.
 *
 * El resultado de cada temporada llega al ambiente de cada institución (la presión que
 * sesga las decisiones; mediaAmbience.ts).
 *
 * El mundo es moderno (frontera y tecnología de 2280, deporte maduro): sin presupuesto ni
 * época que corran los niveles (cantera 44, mercado 45, como en la de match).
 */

export interface IManagedClubOptions {
  sport: TSport;
  seed: string;
  firstSeason: number;
  seasons: number;
  /** Equipos de la liga, con el club (par). */
  leagueSize: number;
  /**
   * Si las instituciones eligen a sus entrenadores (etapa 2): renuevan, despiden y
   * contratan en un mercado común (el club con su dirigencia; las rivales con la suya,
   * sorteada). Sin esto, todos los entrenadores son de nivel 50 para siempre.
   */
  coaches?: boolean;
  /**
   * Las prácticas de todas las instituciones (por defecto, las que el país tiene adoptadas: todas).
   * Sin preparación física ni análisis del rival, no hay preparadores físicos ni analistas.
   */
  practices?: PracticeId[];
  /** Las del club, si son otras (para medir lo que hace una práctica). */
  clubPractices?: PracticeId[];
  /** Quién decide en el club: con los valores reales, o una persona (con lo que se le fija). */
  decider: 'perfect' | {
    evaluation?: number;
    commitment?: number;
    loyalty?: number;
    ageBias?: number;
    riskAversion?: number;
    originBias?: number;
    /** Sesgo por familia (puntos a todas las familias). */
    familyBias?: number;
    /** Susceptibilidad a los medios y paciencia (mediaAmbience.ts). */
    mediaSusceptibility?: number;
    patience?: number;
  };
}

export const DEFAULT_MANAGED_CLUB_OPTIONS: Omit<IManagedClubOptions, 'sport'> = {
  seed: 'club', firstSeason: 2280, seasons: 25, leagueSize: 10, decider: {},
};

export interface IManagedSeasonRecord {
  season: number;
  position: number;
  wins: number; draws: number; losses: number;
  /** Valoración real media de la primera del club y de las rivales. */
  seniorRating: number;
  leagueRating: number;
  seniorMeanAge: number;
  homegrownInSenior: number;
  /** Presión del ambiente con que se armó el plantel de la temporada siguiente (al cierre). */
  pressure?: number;
  /** De la renovación que armó este plantel (sin valor la primera temporada). */
  debuts?: number; signings?: number; released?: number; retired?: number; playingUp?: number;
  /** Lo que valen de verdad los que fichó y los de la primera que dejó ir al armar esta temporada. */
  signedRating?: number; releasedSeniorRating?: number;
  ratingByCategory: Partial<Record<TypeCategory, number>>;
  /** Lo que vale el entrenador principal de cada categoría del club. */
  coachByCategory: Partial<Record<TypeCategory, number>>;
  /** Entrenadores principales que cambió el club en el cierre anterior. */
  coachChanges: number;
  /** Si el club despidió al entrenador de la primera a mitad de esta temporada. */
  midSeasonDismissal?: boolean;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const at = (season: number, hw: number) => JDateTime.createFromHalfWeekOfYearAndYear(hw as TypeHalfWeekOfYear, season, 'middle');

type MatchTeam = { id: string; squad: { members: IClubPlayer[] } };

function clubDirector(seed: string, season: number, d: IManagedClubOptions['decider']): IDirector {
  const dir = drawDirector(createRandomSource(`${seed}/director`), { id: 'club-dir', level: 50, season });
  if (d === 'perfect') return dir;
  if (d.evaluation !== undefined) dir.capacities.playerEvaluation = d.evaluation;
  if (d.commitment !== undefined) dir.personality.commitment = d.commitment;
  if (d.loyalty !== undefined) dir.personality.loyalty = d.loyalty;
  if (d.ageBias !== undefined) dir.judgment.ageBias = d.ageBias;
  if (d.riskAversion !== undefined) dir.personality.riskAversion = d.riskAversion;
  if (d.patience !== undefined) dir.personality.patience = d.patience;
  if (d.mediaSusceptibility !== undefined) dir.judgment.mediaSusceptibility = d.mediaSusceptibility;
  if (d.originBias !== undefined) dir.judgment.originBias = d.originBias;
  if (d.familyBias !== undefined) for (const f of Object.keys(dir.judgment.familyBias) as (keyof typeof dir.judgment.familyBias)[]) dir.judgment.familyBias[f] = d.familyBias;
  return dir;
}

export function simulateManagedClub(
  opts: Partial<IManagedClubOptions> & { sport: TSport },
  onSeason?: (r: IManagedSeasonRecord) => void,
  /** Al terminar, el mundo (para medir lo que no está en los registros, como los contratos). */
  onEnd?: (world: SportWorld) => void,
): IManagedSeasonRecord[] {
  const O: IManagedClubOptions = { ...DEFAULT_MANAGED_CLUB_OPTIONS, ...opts };
  const S = CLUB_SPORTS[O.sport];
  if (!S) throw new Error(`${O.sport}: no tiene jugadores`);
  if (O.leagueSize % 2) throw new Error('leagueSize debe ser par');
  const profile = ProfilesFactory.getProfile(O.sport);
  const world = SportWorld.createFromYear(O.firstSeason, `${O.sport}/${O.seed}`);
  // Un país moderno: frontera e ingreso de 2280 (la tecnología ya llegó).
  world.addPolity(new Polity([{ name: 'Ciudad', population: 1_000_000, areaKm2: 300, agglomeration: 'Ciudad' }],
    { id: 'P', name: 'P', seed: O.seed, startYear: O.firstSeason - 1, frontierIncome: 45, incomePerCapita: 30, events: false }));
  world.addSportState(new SportState({
    polityId: 'P', sport: O.sport, popularity: 0.25, noise: false,
    adoption: { professionalism: 1, 'physical-preparation': 1, 'sports-medicine': 1, 'opponent-analysis': 1, scouting: 1 },
  }));

  const rand = createRandomSource(`${O.sport}/${O.seed}/teams`);
  const newInstitution = (id: string, categories: readonly TypeCategory[]) => {
    const inst = new Institution({
      id, name: id, shortName: id, abrevName: id.slice(0, 3),
      headquarters: new Town({ i: 'T', n: 'T', c: 'C', p: 1, a: 1 }), funtationDay: new JDate(13556), sport: O.sport,
    });
    world.addInstitution(inst);
    for (const c of categories) {
      // Mismo entrenador (nivel 50, sin perfil) en todos: que la diferencia la haga la gestión.
      inst.createTeam(c, initialTeam(O.sport, rand.fork(`${id}-${c}`).next, { season: O.firstSeason, category: c, coachLevel: 50, coachProfile: false }));
    }
    return inst;
  };
  const club = newInstitution('club', CATEGORIES);
  world.setupInstitutionManagement('club', { polityId: 'P', practices: O.clubPractices ?? O.practices, president: clubDirector(O.seed, O.firstSeason, O.decider) });
  const squads = squadRenewalDecider({ perfectInformation: O.decider === 'perfect' });
  world.setInstitutionDecider('club', O.coaches ? combineDeciders(squads, coachDecider({ perfectInformation: O.decider === 'perfect' })) : squads);
  const rivals = Array.from({ length: O.leagueSize - 1 }, (_, k) => {
    const id = `r${String(k).padStart(2, '0')}`;
    const inst = newInstitution(id, ['S']);
    world.setupInstitutionManagement(id, { polityId: 'P', practices: O.practices, president: drawDirector(createRandomSource(`${O.seed}/${id}`), { id: `${id}-dir`, level: 50, season: O.firstSeason }) });
    const squads = squadRenewalDecider({ perfectInformation: true });
    world.setInstitutionDecider(id, O.coaches ? combineDeciders(squads, coachDecider()) : squads);
    return inst;
  });
  world.openSeasonTournaments();

  const out: IManagedSeasonRecord[] = [];
  const league = [club, ...rivals].map((i) => i.getTeam('S') as unknown as MatchTeam);
  const institutionOfTeam = new Map(league.map((t, k) => [t.id, [club, ...rivals][k].id]));
  const rounds = roundRobin(league.length);
  for (let n = 0; n < O.seasons; n++) {
    const season = world.currentSeason;
    const start = at(season, 1);
    const senior = league[0].squad.members;
    const renewal = world.squadLog.find((r) => r.institutionId === 'club' && r.season === season);
    const rec: IManagedSeasonRecord = {
      season, position: 0, wins: 0, draws: 0, losses: 0,
      seniorRating: mean(senior.map((p) => bestSlot(S, p).rating)),
      leagueRating: mean(league.slice(1).flatMap((t) => t.squad.members.map((p) => bestSlot(S, p).rating))),
      seniorMeanAge: mean(senior.map((p) => p.ageAt(start) ?? NaN)),
      homegrownInSenior: senior.filter((p) => world.homegrownOf(p.id) === 'club').length,
      signedRating: renewal?.signedRating, releasedSeniorRating: renewal?.releasedSeniorRating,
      debuts: renewal?.debuts, signings: renewal?.signings, released: renewal?.released, retired: renewal?.retired, playingUp: renewal?.playingUp,
      coachByCategory: Object.fromEntries(CATEGORIES.map((c) => [c, world.coachOf('club', c)?.quality ?? NaN])),
      coachChanges: world.coachTenures.filter((t) => t.institutionId === 'club' && t.from === season && season > O.firstSeason).length,
      ratingByCategory: Object.fromEntries(CATEGORIES.map((c) => [c, mean((club.getTeam(c) as unknown as MatchTeam).squad.members.map((p) => bestSlot(S, p).rating))])),
    };
    const table = new Map(league.map((t) => [t.id, { pts: 0, diff: 0 }]));
    rounds.forEach((pairs, r) => {
      const hw = 8 + Math.floor((r * 92) / rounds.length);
      pairs.forEach(([i, j], k) => {
        const home = league[i], away = league[j];
        const id = `${O.seed}-${season}-${r}-${k}`;
        const m = profile.createMatch({
          id, hw: hw as TypeHalfWeekOfYear, season, homeTeam: home as never, awayTeam: away as never,
          isNeutral: false, importance: 0.5, random: createRandomSource(`${O.sport}/${id}`),
        } as never) as unknown as {
          date: JDateTime; isFinished: boolean; schedule(d: JDateTime): void; start(): void; advance(): void;
          result: { getScore(id: string): unknown; getResultInfo(): { teamWinner: string } };
        };
        m.schedule(m.date);
        m.start();
        while (!m.isFinished) m.advance();
        const sh = scoreValue(m.result.getScore(home.id) as never), sa = scoreValue(m.result.getScore(away.id) as never);
        const winner = m.result.getResultInfo().teamWinner;
        const th = table.get(home.id)!, ta = table.get(away.id)!;
        th.diff += sh - sa; ta.diff += sa - sh;
        if (winner === home.id) th.pts += 2; else if (winner === away.id) ta.pts += 2; else { th.pts++; ta.pts++; }
        if (i === 0 || j === 0) {
          if (winner === league[0].id) rec.wins++; else if (winner === 'none') rec.draws++; else rec.losses++;
        }
      });
      // A mitad de temporada, con la tabla parcial: despidos anticipados (si eligen entrenadores).
      if (O.coaches && r === Math.floor(rounds.length / 2) - 1) {
        const partial = [...table.entries()].sort((a, b) => b[1].pts - a[1].pts || b[1].diff - a[1].diff).map(([id]) => id);
        const perf = new Map(partial.map((id, k) => [institutionOfTeam.get(id)!, 1 - k / (partial.length - 1)]));
        const changes = world.midSeasonReview(hw + 1, perf, (r + 1) / rounds.length);
        rec.midSeasonDismissal = changes.some((x) => x.institutionId === 'club');
      }
    });
    const ranking = [...table.entries()].sort((a, b) => b[1].pts - a[1].pts || b[1].diff - a[1].diff).map(([id]) => id);
    rec.position = ranking.indexOf(league[0].id) + 1;
    // El resultado de la liga (que el mundo no corre) llega al ambiente de cada institución.
    ranking.forEach((id, i) => world.reportSeasonResult(institutionOfTeam.get(id)!, 1 - i / (ranking.length - 1)));
    world.endSeason();
    rec.pressure = world.pressureFor('club');
    out.push(rec);
    onSeason?.(rec);
    world.decideSeason();
    world.openNextSeason();
  }
  onEnd?.(world);
  return out;
}
