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
import { COACH_MARKET, coachCandidates, coachQuality, contractLengthOf, drawCoach, estimateCoach } from "../Coaches";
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
    expect(contractLengthOf({ ...d, personality: { ...d.personality, patience: 1 } })).toBe(3);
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
    for (const c of CATEGORIES) {
      const coach = world.coachOf("I1", c)!;
      expect(headCoachOf(inst.getTeam(c)).id).toBe(coach.id);
      // Con información perfecta, nunca empeora.
      expect(coach.quality).toBeGreaterThanOrEqual(before[CATEGORIES.indexOf(c)] - 1e-9);
    }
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
