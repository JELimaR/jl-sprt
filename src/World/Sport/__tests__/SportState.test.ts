import { describe, it, expect } from "vitest";
import { SportState, PRACTICES, defaultSportEraProfile } from "../SportState";
import { IPolityIndicators, Polity, DEFAULT_REGIME } from "../../Polity/Polity";
import { SportWorld } from "../../SportWorld";
import { formationEraOf } from "../formationEra";
import { formationIndex, initialTeam } from "jl-sprt-match";
import { createRandomSource } from "jl-sprt-core";

const indicators = (over: Partial<IPolityIndicators> = {}): IPolityIndicators => ({
  year: 2000, population: 1e6, urbanShare: 0.8, primacy: 0.2, incomePerCapita: 20, frontierIncome: 25, relativeIncome: 0.8, growth: 0.02,
  gini: 0.4, hdi: 0.8, stability: 0.7, birthRate: 0.015, deathRate: 0.008, netMigrationRate: 0,
  regime: { ...DEFAULT_REGIME },
  worldTechnology: { media: 1, transport: 1, data: 1 }, technology: { media: 1, transport: 1, data: 1 }, ...over,
});

describe("SportState", () => {
  it("la popularidad crece de forma logística hacia el techo y tarda décadas", () => {
    const st = new SportState({ polityId: "p", sport: "x", diffusion: false, popularity: 0.02, noise: false });
    const ind = indicators();
    const series: number[] = [];
    for (let y = 0; y < 80; y++) series.push(st.step({ ...ind, year: 2000 + y }).popularity);
    const ceiling = st.ceilingFor(ind);
    expect(series.every((p, i) => i === 0 || p >= series[i - 1])).toBe(true);
    expect(series[9]).toBeLessThan(ceiling / 2);
    expect(series[79]).toBeGreaterThan(ceiling * 0.95);
    expect(series[79]).toBeLessThanOrEqual(ceiling + 1e-12);
  });

  it("el techo sube con el ingreso y la ciudad, y con el atractivo del deporte", () => {
    const st = new SportState({ polityId: "p", sport: "x", diffusion: false });
    const rich = st.ceilingFor(indicators());
    expect(st.ceilingFor(indicators({ incomePerCapita: 3 }))).toBeLessThan(rich);
    expect(st.ceilingFor(indicators({ urbanShare: 0.3 }))).toBeLessThan(rich);
    const appealing = new SportState({ polityId: "p", sport: "y", diffusion: false, profile: { ...defaultSportEraProfile("y"), appeal: 0.6 } });
    expect(appealing.ceilingFor(indicators())).toBeCloseTo(2 * rich, 12);
  });

  it("si el techo baja, la popularidad baja", () => {
    const st = new SportState({ polityId: "p", sport: "x", diffusion: false, popularity: 0.25, noise: false });
    st.step(indicators({ incomePerCapita: 2.5, urbanShare: 0.3 }));
    expect(st.popularity).toBeLessThan(0.25);
  });

  it("con poca estabilidad crece más lento", () => {
    const a = new SportState({ polityId: "p", sport: "x", diffusion: false, popularity: 0.02, noise: false });
    const b = new SportState({ polityId: "p", sport: "x", diffusion: false, popularity: 0.02, noise: false });
    a.step(indicators({ stability: 0.8 }));
    b.step(indicators({ stability: 0.1 }));
    expect(b.popularity).toBeLessThan(a.popularity);
  });

  it("los otros deportes del país bajan el techo", () => {
    const st = new SportState({ polityId: "p", sport: "x", diffusion: false, noise: false });
    expect(st.ceilingFor(indicators(), 0.3)).toBeCloseTo(st.ceilingFor(indicators()) / 1.6, 12);
  });

  it("con moda y eventos, la popularidad sigue moviéndose después de madurar, y es reproducible", () => {
    const run = (seed: string) => {
      const st = new SportState({ polityId: "p", sport: "x", diffusion: false, popularity: 0.2, seed });
      const out: number[] = [];
      for (let y = 0; y < 300; y++) out.push(st.step(indicators({ year: 2000 + y })).popularity);
      return { out, events: st.eventLog.length };
    };
    const a = run("s");
    expect(run("s")).toEqual(a);
    const late = a.out.slice(100);
    const mean = late.reduce((x, y) => x + y, 0) / late.length;
    const sd = Math.sqrt(late.reduce((x, y) => x + (y - mean) ** 2, 0) / late.length);
    expect(sd / mean).toBeGreaterThan(0.05);
    expect(a.events).toBeGreaterThan(5);
    expect(run("t").out).not.toEqual(a.out);
  });

  it("prácticas: adopción, disponibilidad y madurez pesada por el deporte", () => {
    const weights = Object.fromEntries(PRACTICES.map((p) => [p, 0])) as Record<(typeof PRACTICES)[number], number>;
    weights["physical-preparation"] = 1;
    weights["scouting"] = 3;
    const st = new SportState({
      polityId: "p", sport: "x",
      profile: { sport: "x", appeal: 0.3, practiceWeights: weights },
      adoption: { "physical-preparation": 0.4 },
    });
    expect(st.isAvailable("physical-preparation")).toBe(true);
    expect(st.isAvailable("scouting")).toBe(false);
    expect(st.maturity()).toBeCloseTo(0.4 / 4, 12);
    st.setAdoption("scouting", 2);
    expect(st.adoption("scouting")).toBe(1);
    expect(st.maturity()).toBeCloseTo((0.4 + 3) / 4, 12);
  });
});

describe("SportWorld con países y deportes", () => {
  const records = [
    { name: "A", population: 50_000, areaKm2: 100, agglomeration: "A" },
    { name: "B", population: 5_000, areaKm2: 900 },
  ];

  it("el estado de un deporte necesita su país", () => {
    const world = SportWorld.createFromYear(1950, 1);
    expect(() => world.addSportState(new SportState({ polityId: "P", sport: "x" }))).toThrow(/no existe el país/);
  });

  it("al cerrar la temporada, el deporte avanza un año por cada año del país", () => {
    const world = SportWorld.createFromYear(1950, 1);
    world.addPolity(new Polity(records, { id: "P", name: "P", seed: 1, startYear: 1947 }));
    const st = new SportState({ polityId: "P", sport: "x", popularity: 0.01 });
    world.addSportState(st);
    const rival = new SportState({ polityId: "P", sport: "y", popularity: 0.2 });
    world.addSportState(rival);
    world.closeSeason();
    expect(st.history.map((r) => r.year)).toEqual([1948, 1949, 1950]);
    expect(world.getSportState("P", "x")).toBe(st);
    // El rival le baja el techo: compite por la atención.
    const alone = new SportState({ polityId: "P", sport: "x" });
    const ind = world.getPolity("P")!.history[2];
    expect(st.ceiling).toBeLessThan(alone.ceilingFor(ind) * st.fashion / alone.fashion);
    world.closeSeason();
    expect(st.history.map((r) => r.year)).toEqual([1948, 1949, 1950, 1951]);
  });
});

describe("época de formación desde el estado del deporte", () => {
  it("un deporte naciente forma peor que uno maduro, y el generador lo usa", () => {
    const early = new SportState({ polityId: "p", sport: "handball", popularity: 0.01 });
    const mature = new SportState({
      polityId: "p", sport: "handball", popularity: 0.3,
      adoption: { professionalism: 1, "physical-preparation": 1, "sports-medicine": 1, "opponent-analysis": 1 },
    });
    const e = formationEraOf(early), m = formationEraOf(mature);
    expect(formationIndex(m)).toBeCloseTo(1, 12);
    expect(formationIndex(e)).toBeLessThan(0.2);
    // El volumen crece con la popularidad aunque no haya profesionalismo.
    const popular = new SportState({ polityId: "p", sport: "handball", popularity: 0.25 });
    expect(formationEraOf(popular).volume).toBeCloseTo(0.15 + 0.85 * 0.5, 12);

    const total = (era: ReturnType<typeof formationEraOf>) => {
      const team = initialTeam("handball", createRandomSource("g").next, { era });
      return team.attributes.squad.members.reduce(
        (acc, p) => acc + Object.values(p.system.capacities as Record<string, number>).reduce((a, b) => a + b, 0), 0);
    };
    expect(total(e)).toBeLessThan(total(m));
  });
});
