import { describe, expect, it } from "vitest";
import { JDate } from "jl-calendar";
import { CATEGORIES, createRandomSource } from "jl-sprt-core";
import { createCoachingStaff, initialTeam } from "jl-sprt-match";
import { SportWorld } from "../../SportWorld";
import { Polity } from "../../Polity/Polity";
import { SportState } from "../../Sport/SportState";
import { Institution } from "../../../JSportModule/data/Entities/Institution";
import { Town } from "../../../JSportModule";
import { drawDirector } from "../Directors";
import {
  COACH_MARKET, coachCandidates, coachQuality, contractLengthOf, dismissalThreshold, drawCoach, estimateCoach, expectedPerformance,
  positionValue, updateCoachEvaluation, attributedSurprise, projectExpectation, projectPlanOf,
} from "../Coaches";
import { coachDecider } from "../coachDecider";

const director = (evaluation: number) => {
  const d = drawDirector(createRandomSource("d"), { id: "d", level: 50, season: 2200 });
  d.capacities.playerEvaluation = evaluation;
  d.judgment.mediaSusceptibility = 0;
  return d;
};
const headCoachOf = (team: unknown) =>
  (team as { coaching: { staff: { headCoach: { id: string; system: { capacities: Record<string, number> } } } } }).coaching.staff.headCoach;

describe("entrenadores como personas", () => {
  it("lo que vale es la media de las capacidades de su perfil, el mismo en cualquier institución", () => {
    const c = drawCoach(createRandomSource("c"), { id: "hc-x", level: 55, season: 2200 });
    const caps = Object.values(headCoachOf(createCoachingStaff("handball", c)).system.capacities);
    expect(c.quality).toBeCloseTo(caps.reduce((a, b) => a + b, 0) / caps.length);
    expect(coachQuality(c)).toBe(c.quality);
  });

  it("el mercado: más candidatos y mejores para la primera; la plata los corre", () => {
    const r = createRandomSource("m");
    const S = coachCandidates(r.fork("s"), { prefix: "s", category: "S", season: 2200, levelShift: 0 });
    const Y = coachCandidates(r.fork("y"), { prefix: "y", category: "S15", season: 2200, levelShift: 0 });
    expect(S).toHaveLength(COACH_MARKET.candidates.S);
    expect(Y).toHaveLength(COACH_MARKET.candidates.youth);
    const mean = (cat: "S" | "S15", shift: number) => {
      const xs = Array.from({ length: 300 }, (_, k) => coachCandidates(r.fork(`${cat}${shift}${k}`), { prefix: `p${k}`, category: cat, season: 2200, levelShift: shift })).flat();
      return xs.reduce((a, c) => a + c.quality, 0) / xs.length;
    };
    expect(mean("S", 0)).toBeGreaterThan(48);
    expect(mean("S", 0)).toBeLessThan(52);
    expect(mean("S15", 0)).toBeLessThan(mean("S", 0) - 6);
    expect(mean("S", 6) - mean("S", 0)).toBeGreaterThan(5);
  });

  it("estimar a un entrenador: menos ruido con más capacidad de evaluar y con el que ya está", () => {
    const sd = (ev: number, known: boolean) => {
      const d = director(ev);
      const xs = Array.from({ length: 2000 }, (_, k) => estimateCoach(d, 50, createRandomSource(`e${k}`).next, { known, media: 0, pressure: 0, hype: 0, visibility: 1 }));
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
    };
    expect(sd(20, false)).toBeGreaterThan(9);
    expect(sd(90, false)).toBeLessThan(3.5);
    expect(sd(20, true)).toBeLessThan(sd(20, false) * 0.7);
    const d = director(50);
    expect(contractLengthOf({ ...d, personality: { ...d.personality, patience: 0 } })).toBe(1);
    expect(contractLengthOf({ ...d, personality: { ...d.personality, patience: 1 } })).toBe(2);
  });

  const build = (perfectInformation: boolean, seed = 1) => {
    const world = SportWorld.createFromYear(2200, seed);
    world.addPolity(new Polity([{ name: "A", population: 300_000, areaKm2: 100, agglomeration: "A" }],
      { id: "P", name: "P", seed: 1, startYear: 2199, events: false }));
    world.addSportState(new SportState({ polityId: "P", sport: "handball", popularity: 0.2, adoption: { professionalism: 0.5 }, noise: false }));
    const inst = new Institution({
      id: "I1", name: "I1", shortName: "I1", abrevName: "I1",
      headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }), funtationDay: new JDate(13556), sport: "handball",
    });
    world.addInstitution(inst);
    const r = createRandomSource(`teams-${seed}`);
    for (const c of CATEGORIES) inst.createTeam(c, initialTeam("handball", r.fork(c).next, { season: 2200, category: c }));
    world.setupInstitutionManagement("I1", { polityId: "P", president: drawDirector(createRandomSource("p"), { id: "p", level: 50, season: 2200 }) });
    world.setDefaultDecider(coachDecider({ perfectInformation }));
    return { world, inst };
  };

  it("el mundo registra a los entrenadores que ya están, con contratos escalonados", () => {
    const { world, inst } = build(false);
    for (const c of CATEGORIES) {
      const t = world.currentCoachTenure("I1", c)!;
      expect(t.personId).toBe(headCoachOf(inst.getTeam(c)).id);
      expect(t.contractUntil).toBeGreaterThanOrEqual(2200);
      expect(t.contractUntil).toBeLessThanOrEqual(2202);
    }
  });

  it("al vencer los contratos se renueva o se contrata, y el equipo pasa a tener al nuevo", () => {
    const { world, inst } = build(true);
    const before = CATEGORIES.map((c) => world.coachOf("I1", c)!.quality);
    for (let k = 0; k < 6; k++) world.closeSeason();
    const hires = world.coachTenures.filter((t) => t.from > 2200);
    expect(hires.length).toBeGreaterThan(0);
    for (const c of CATEGORIES) expect(headCoachOf(inst.getTeam(c)).id).toBe(world.coachOf("I1", c)!.id);
    // Con información perfecta, la primera nunca empeora (las demás pueden perder al suyo por un ascenso).
    expect(world.coachOf("I1", "S")!.quality).toBeGreaterThanOrEqual(before[0] - 1e-9);
    for (const t of world.coachTenures.filter((t) => t.to !== undefined)) expect(t.exit).toBeDefined();
  }, 60_000);

  it("quien evalúa mal elige peor entrenador que quien ve todo", () => {
    let perfect = 0, blind = 0;
    for (const seed of [1, 2, 3]) {
      const a = build(true, seed), b = build(false, seed);
      b.world.getInstitutionManagement("I1")!.president.capacities.playerEvaluation = 5;
      for (let k = 0; k < 8; k++) { a.world.closeSeason(); b.world.closeSeason(); }
      perfect += CATEGORIES.reduce((s, c) => s + a.world.coachOf("I1", c)!.quality, 0);
      blind += CATEGORIES.reduce((s, c) => s + b.world.coachOf("I1", c)!.quality, 0);
    }
    expect(perfect).toBeGreaterThan(blind);
  }, 60_000);
});

describe("evaluación, despido y mercado de entrenadores", () => {
  it("el umbral de despido sube con la paciencia, el proyecto y el costo; baja con la presión", () => {
    const d = drawDirector(createRandomSource("u"), { id: "u", level: 50, season: 2200 });
    const at = (patience: number, o: Partial<{ project: boolean; pressure: number; remainingSeasons: number }> = {}) =>
      dismissalThreshold({ ...d, personality: { ...d.personality, patience } }, { project: false, pressure: 0, remainingSeasons: 0, ...o });
    expect(at(0.9)).toBeGreaterThan(at(0.1));
    expect(at(0.5, { project: true })).toBeGreaterThan(at(0.5));
    expect(at(0.5, { remainingSeasons: 2 })).toBeGreaterThan(at(0.5));
    expect(at(0.5, { pressure: 1 })).toBeLessThan(at(0.5));
    expect(updateCoachEvaluation(0, -0.5, 0.8)).toBeCloseTo(-0.4);
    expect(updateCoachEvaluation(-0.4, 0.5, 0.2)).toBeCloseTo(-0.22);
    expect(expectedPerformance(50, [40, 45, 55, 60])).toBe(0.5);
    expect(positionValue(2, "S")).toBeGreaterThan(positionValue(2, "S23"));
    // Quien sabe evaluar descuenta la suerte; quien no, lee el resultado solo.
    const ev = (x: number) => ({ ...d, capacities: { ...d.capacities, playerEvaluation: x } });
    expect(attributedSurprise(ev(0), -0.4)).toBeCloseTo(-0.4);
    expect(attributedSurprise(ev(100), -0.4)).toBeCloseTo(-0.2);
  });

  const world2 = () => {
    const world = SportWorld.createFromYear(2200, 7);
    world.addPolity(new Polity([{ name: "A", population: 300_000, areaKm2: 100, agglomeration: "A" }],
      { id: "P", name: "P", seed: 1, startYear: 2199, events: false }));
    world.addSportState(new SportState({ polityId: "P", sport: "handball", popularity: 0.2, adoption: { professionalism: 0.5 }, noise: false }));
    const mk = (id: string, cats: readonly (typeof CATEGORIES)[number][], reputation: { recent: number; tradition: number }) => {
      const inst = new Institution({
        id, name: id, shortName: id, abrevName: id,
        headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }), funtationDay: new JDate(13556), sport: "handball",
      });
      world.addInstitution(inst);
      const r = createRandomSource(`t-${id}`);
      for (const c of cats) inst.createTeam(c, initialTeam("handball", r.fork(c).next, { season: 2200, category: c, coachLevel: 45, coachProfile: false }));
      const president = drawDirector(createRandomSource(`p-${id}`), { id: `p-${id}`, level: 50, season: 2200 });
      president.capacities.planning = 0;
      world.setupInstitutionManagement(id, { polityId: "P", agglomeration: "A", president, reputation, cash: 10 });
      return inst;
    };
    const big = mk("BIG", ["S", "S23"], { recent: 0.9, tradition: 0.9 });
    const small = mk("SMALL", ["S"], { recent: 0.1, tradition: 0.1 });
    world.setDefaultDecider(coachDecider({ perfectInformation: true }));
    return { world, big, small };
  };
  const star = (id: string) => ({ ...drawCoach(createRandomSource(id), { id, level: 80, season: 2200 }), sport: "handball" });

  it("los buenos se van a donde es más atractivo; el que pierde a su entrenador lo cubre en la misma ronda", () => {
    const { world } = world2();
    // La chica tiene una estrella cuyo contrato vence; a la grande también le vence el suyo.
    world.hireCoach("SMALL", "S", star("estrella"), 2201);
    Object.assign(world.currentCoachTenure("SMALL", "S")!, { from: 2200, contractUntil: 2200 });
    world.currentCoachTenure("BIG", "S")!.contractUntil = 2200;
    world.currentCoachTenure("BIG", "S23")!.contractUntil = 2205;
    world.closeSeason();
    expect(world.coachOf("BIG", "S")!.id).toBe("estrella");
    const left = world.coachTenures.find((t) => t.personId === "estrella" && t.institutionId === "SMALL")!;
    expect(left.exit).toBe("left");
    expect(world.coachOf("SMALL", "S")).toBeDefined();
    expect(world.coachOf("SMALL", "S")!.id).not.toBe("estrella");
  }, 60_000);

  it("ascenso interno: el de la reserva sube a la primera si es mejor", () => {
    const { world } = world2();
    world.hireCoach("BIG", "S23", star("de-la-casa"), 2205);
    world.currentCoachTenure("BIG", "S23")!.from = 2200;
    world.currentCoachTenure("BIG", "S")!.contractUntil = 2200;
    world.closeSeason();
    expect(world.coachOf("BIG", "S")!.id).toBe("de-la-casa");
    expect(world.coachTenures.find((t) => t.personId === "de-la-casa" && t.category === "S23")!.exit).toBe("promoted");
    expect(world.coachOf("BIG", "S23")).toBeDefined();
  }, 60_000);

  it("despido: con la evaluación muy abajo se lo despide y se paga lo que queda del contrato", () => {
    const { world } = world2();
    world.setDefaultDecider(coachDecider());
    world.closeSeason(); // primera temporada: ingresos y salarios
    const t = world.currentCoachTenure("SMALL", "S")!;
    t.contractUntil = 2204;
    t.salary = 5;
    t.evaluation = -2;
    const cash = world.getEconomy("SMALL")!.cash;
    // El mercado de entrenadores corre en el cierre de 2201.
    world.endSeason();
    t.evaluation = -2;
    world.decideSeason();
    world.openNextSeason();
    expect(t.exit).toBe("dismissed");
    expect(t.to).toBe(2201);
    expect(world.freeCoaches.has(t.personId)).toBe(true);
    expect(world.coachOf("SMALL", "S")!.id).not.toBe(t.personId);
    // 3 temporadas por pagar × 5 (la economía también corrió en el cierre).
    const log = world.economyOf("SMALL").at(-1)!;
    expect(world.getEconomy("SMALL")!.cash).toBeCloseTo(cash + log.revenue - log.expenses - 15, 6);
  }, 60_000);
});

describe("proyectos y despidos anticipados", () => {
  it("en un proyecto de desarrollo se espera menos al principio y lo mismo al final", () => {
    const p = { from: 2201, until: 2204, goal: "develop" as const };
    expect(projectExpectation(0.6, p, 2201)).toBeCloseTo(0.6 - 0.25 * 0.75);
    expect(projectExpectation(0.6, p, 2204)).toBeCloseTo(0.6);
    expect(projectExpectation(0.6, { ...p, goal: "compete" }, 2201)).toBe(0.6);
    expect(projectExpectation(0.6, undefined, 2201)).toBe(0.6);
  });

  it("arma proyectos quien sabe planificar; de desarrollo, el paciente", () => {
    const d = drawDirector(createRandomSource("q"), { id: "q", level: 50, season: 2200 });
    const plan = (planning: number, patience: number, k: number) =>
      projectPlanOf({ ...d, capacities: { ...d.capacities, planning }, personality: { ...d.personality, patience }, judgment: { ...d.judgment, originBias: 0 } },
        createRandomSource(`r${k}`).next);
    const share = (planning: number) => Array.from({ length: 400 }, (_, k) => plan(planning, 0.5, k)).filter(Boolean).length / 400;
    expect(share(90)).toBeGreaterThan(0.8);
    expect(share(10)).toBeLessThan(0.2);
    const p = Array.from({ length: 50 }, (_, k) => plan(100, 0.9, k)!);
    expect(p.every((x) => x.goal === "develop" && x.length >= 3 && x.length <= 5)).toBe(true);
    expect(plan(100, 0.1, 1)!.goal).toBe("compete");
  });

  it("a mitad de temporada, con un resultado muy malo, despide y el nuevo asume en el momento", () => {
    const world = SportWorld.createFromYear(2200, 3);
    world.addPolity(new Polity([{ name: "A", population: 300_000, areaKm2: 100, agglomeration: "A" }],
      { id: "P", name: "P", seed: 1, startYear: 2199, events: false }));
    world.addSportState(new SportState({ polityId: "P", sport: "handball", popularity: 0.2, adoption: { professionalism: 0.5 }, noise: false }));
    for (const id of ["A1", "A2", "A3"]) {
      const inst = new Institution({
        id, name: id, shortName: id, abrevName: id,
        headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }), funtationDay: new JDate(13556), sport: "handball",
      });
      world.addInstitution(inst);
      inst.createTeam("S", initialTeam("handball", createRandomSource(`t-${id}`).next, { season: 2200, category: "S", coachLevel: 45, coachProfile: false }));
      const president = drawDirector(createRandomSource(`p-${id}`), { id: `p-${id}`, level: 50, season: 2200 });
      president.personality.patience = 0;
      world.setupInstitutionManagement(id, { polityId: "P", president });
    }
    world.setDefaultDecider(coachDecider());
    world.openSeasonTournaments();
    const expected = world.expectationOf("A1")!;
    expect(expected).toBeDefined();
    const before = world.coachOf("A1", "S")!.id;
    // Venía mal de antes y le queda un contrato corto (poco costo).
    Object.assign(world.currentCoachTenure("A1", "S")!, { contractUntil: 2200, evaluation: -1 });
    const rec = world.midSeasonReview(50, new Map([["A1", 0], ["A2", 1], ["A3", 0.5]]), 0.5);
    expect(rec.some((r) => r.institutionId === "A1")).toBe(true);
    const old = world.coachTenures.find((t) => t.personId === before)!;
    expect(old.exit).toBe("dismissed");
    expect(old.to).toBe(2200);
    const now = world.currentCoachTenure("A1", "S")!;
    expect(now.from).toBe(2200);
    expect(now.fromHw).toBe(50);
    expect(world.coachOf("A2", "S")!.id).not.toBe(now.personId);
  });
});
