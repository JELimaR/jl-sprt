import { describe, it, expect } from "vitest";
import { createRandomSource } from "jl-sprt-core";
import { JDate } from "jl-calendar";
import { Town } from "../../../JSportModule";
import { Institution } from "../../../JSportModule/data/Entities/Institution";
import { SportWorld } from "../../SportWorld";
import { Polity } from "../../Polity/Polity";
import { SportState } from "../../Sport/SportState";
import {
  DIRECTOR_CAPACITIES, IDirector, directorAge, drawDirector, estimateCapacity, evaluationNoise, judgmentBias,
  sportingDecisionMaker,
} from "../Directors";

const director = (id: string, level = 50, season = 2200): IDirector =>
  drawDirector(createRandomSource(id), { id, level, season });

describe("personas que dirigen", () => {
  it("se generan con capacidades, juicio y personalidad en rango, de forma reproducible", () => {
    const a = director("d1");
    expect(director("d1")).toEqual(a);
    expect(director("d2")).not.toEqual(a);
    const many = Array.from({ length: 400 }, (_, i) => director(`p${i}`, 50));
    for (const d of many) {
      for (const c of DIRECTOR_CAPACITIES) expect(d.capacities[c]).toBeGreaterThanOrEqual(1);
      for (const v of Object.values(d.personality)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
      expect(d.judgment.recency).toBeGreaterThanOrEqual(0.2);
      expect(d.judgment.recency).toBeLessThanOrEqual(0.8);
      const age = directorAge(d, 2200);
      expect(age).toBeGreaterThanOrEqual(35);
      expect(age).toBeLessThanOrEqual(71);
    }
    const mean = many.reduce((s, d) => s + d.capacities.planning, 0) / many.length;
    expect(mean).toBeGreaterThan(48);
    expect(mean).toBeLessThan(52);
  });

  it("estima con su sesgo y con un ruido que baja con su capacidad de evaluar", () => {
    const d = director("e");
    d.judgment = { familyBias: { physical: 4, technical: -2, cognitive: 0, psychological: 0 }, ageBias: 0.5, originBias: 3, recency: 0.5, mediaSusceptibility: 0.5 };
    const obs = { value: 50, family: "physical" as const, age: 20, homegrown: true };
    expect(judgmentBias(d, obs)).toBeCloseTo(4 + 0.5 * 6 + 3, 12);
    expect(judgmentBias(d, { ...obs, family: "technical", age: 30, homegrown: false })).toBeCloseTo(-2 - 2, 12);

    const sample = (evaluation: number) => {
      d.capacities.playerEvaluation = evaluation;
      const r = createRandomSource(`obs-${evaluation}`).next;
      const xs = Array.from({ length: 4000 }, () => estimateCapacity(d, obs, r));
      const m = xs.reduce((s, x) => s + x, 0) / xs.length;
      const sd = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
      return { m, sd };
    };
    const good = sample(90), bad = sample(20);
    expect(good.m).toBeCloseTo(60, 0);
    expect(good.sd).toBeCloseTo(12 - 9, 0);
    expect(bad.sd).toBeCloseTo(12 - 2, 0);
    expect(evaluationNoise(d)).toBeCloseTo(10, 12);
  });

  it("decide lo deportivo el director si lo hay; si no, el presidente", () => {
    const president = director("pr"), sd = director("sd");
    expect(sportingDecisionMaker({ president })).toBe(president);
    expect(sportingDecisionMaker({ president, sportingDirector: sd })).toBe(sd);
  });
});

describe("dirigencia en el mundo", () => {
  const build = (professional: boolean) => {
    const world = SportWorld.createFromYear(2200, 1);
    world.addPolity(new Polity([{ name: "A", population: 50_000, areaKm2: 100, agglomeration: "A" }],
      { id: "P", name: "P", seed: 1, startYear: 2199 }));
    world.addSportState(new SportState({ polityId: "P", sport: "dummy", adoption: professional ? { professionalism: 0.3 } : {} }));
    const inst = new Institution({
      id: "I1", name: "I1", shortName: "I1", abrevName: "I1",
      headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }),
      funtationDay: new JDate(13556), sport: "dummy",
    });
    world.addInstitution(inst);
    world.setupInstitutionManagement("I1", { polityId: "P", president: director("pres-1") });
    return world;
  };

  it("sin profesionalismo no hay director deportivo", () => {
    const world = build(false);
    expect(world.canHaveSportingDirector("I1")).toBe(false);
    expect(() => world.appointDirector("I1", "sporting-director", director("sd"))).toThrow(/no es profesional/);
    expect(sportingDecisionMaker(world.getInstitutionManagement("I1")!).id).toBe("pres-1");
  });

  it("con profesionalismo se nombra; los cargos quedan con sus temporadas", () => {
    const world = build(true);
    world.appointDirector("I1", "sporting-director", director("sd-1"));
    expect(world.getInstitutionManagement("I1")!.sportingDirector!.id).toBe("sd-1");
    // Entre temporadas: el nuevo empieza en la siguiente.
    world.endSeason();
    world.appointDirector("I1", "sporting-director", director("sd-2"));
    world.decideSeason();
    world.openNextSeason();
    expect(world.tenuresOf("I1")).toEqual([
      { personId: "pres-1", role: "president", institutionId: "I1", from: 2200 },
      { personId: "sd-1", role: "sporting-director", institutionId: "I1", from: 2200, to: 2200 },
      { personId: "sd-2", role: "sporting-director", institutionId: "I1", from: 2201 },
    ]);
    expect(world.getPerson("sd-1")).toBeDefined();
    expect(() => world.dismissDirector("I1", "president")).toThrow();
    world.dismissDirector("I1", "sporting-director");
    expect(world.getInstitutionManagement("I1")!.sportingDirector).toBeUndefined();
    expect(world.tenuresOf("I1")[2].to).toBe(2200);
  });

  it("un decisor nombra y despide con acciones; el contexto trae la dirigencia", () => {
    const world = build(true);
    const seen: string[] = [];
    world.setDefaultDecider({
      decide: ({ management, season }) => {
        seen.push(management!.president.id);
        return season === 2200
          ? [{ kind: "appoint-director", role: "sporting-director", director: director("sd-x") }]
          : [{ kind: "dismiss-director", role: "sporting-director" }];
      },
    });
    world.closeSeason();
    expect(world.getInstitutionManagement("I1")!.sportingDirector!.id).toBe("sd-x");
    world.closeSeason();
    expect(world.getInstitutionManagement("I1")!.sportingDirector).toBeUndefined();
    expect(seen).toEqual(["pres-1", "pres-1"]);
    const t = world.tenuresOf("I1").find((x) => x.personId === "sd-x")!;
    expect([t.from, t.to]).toEqual([2201, 2201]);
  });
});

describe("terquedad y lealtad", () => {
  it("el que no es terco corrige sus sesgos al estimar; el terco, no; el origen es preferencia y queda", async () => {
    const { drawDirector, learnFromSeason, ownEyeTrust } = await import("../Directors");
    const { createRandomSource } = await import("jl-sprt-core");
    const make = (commitment: number) => {
      const d = drawDirector(createRandomSource("t"), { id: "t", level: 50, season: 2200 });
      d.personality.commitment = commitment;
      d.judgment.familyBias.technical = 4; d.judgment.ageBias = 0.4; d.judgment.originBias = 3;
      for (let k = 0; k < 10; k++) learnFromSeason(d);
      return d;
    };
    const open = make(0), stubborn = make(1);
    expect(open.judgment.familyBias.technical).toBeLessThan(1);
    expect(stubborn.judgment.familyBias.technical).toBe(4);
    expect(stubborn.judgment.ageBias).toBe(0.4);
    expect(open.judgment.originBias).toBe(3);
    expect(ownEyeTrust(stubborn)).toBeCloseTo(4);
    expect(ownEyeTrust(open)).toBeCloseTo(0.25);
  });
});
