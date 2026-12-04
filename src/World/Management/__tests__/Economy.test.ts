import { describe, it, expect } from "vitest";
import { createRandomSource } from "jl-sprt-core";
import { JDate } from "jl-calendar";
import { Town } from "../../../JSportModule";
import { Institution } from "../../../JSportModule/data/Entities/Institution";
import { SportWorld } from "../../SportWorld";
import { Polity } from "../../Polity/Polity";
import { SportState } from "../../Sport/SportState";
import { drawDirector } from "../Directors";
import {
  IEconomyEntry, IEconomyMarket, attraction, defaultBudgetTotal, followerTargets, runSeasonEconomy, spendShare,
  spendingLimit, updateReputation,
} from "../Economy";

const market = (over: Partial<IEconomyMarket> = {}): IEconomyMarket => ({
  population: 1_000_000, incomePerCapita: 10, popularity: 0.2, professionalism: 0,
  agglomeration: (n) => ({ Grande: { population: 500_000, incomeFactor: 1.2 }, Chica: { population: 50_000, incomeFactor: 0.8 } } as Record<string, { population: number; incomeFactor: number }>)[n],
  ...over,
});
const entry = (id: string, agglomeration: string, recent = 0.5, tradition = 0.5, performance?: number): IEconomyEntry =>
  ({ id, agglomeration, performance, state: { reputation: { recent, tradition }, cash: 0 } });

describe("economía mínima", () => {
  it("la reputación sigue a los resultados: rápido la reciente, despacio la tradición", () => {
    const r = updateReputation({ recent: 0.5, tradition: 0.5 }, 1);
    expect(r.recent).toBeCloseTo(0.65, 12);
    expect(r.tradition).toBeCloseTo(0.515, 12);
    expect(attraction({ recent: 1, tradition: 1 })).toBeGreaterThan(attraction({ recent: 1, tradition: 0 }));
  });

  it("las de una misma ciudad comparten el público; la de más reputación se lleva más; las grandes, lo nacional", () => {
    const t = followerTargets([entry("A", "Grande", 0.8, 0.8), entry("B", "Grande", 0.3, 0.3), entry("C", "Chica")], market());
    const fans = 1_000_000 * 0.2;
    const total = [...t.values()].reduce((s, x) => s + x, 0);
    expect(t.get("A")!).toBeGreaterThan(t.get("B")!);
    expect(t.get("A")!).toBeGreaterThan(t.get("C")!);
    // No se reparte más de lo que hay: lo nacional entero más lo local menos la opción de afuera.
    expect(total).toBeLessThan(fans * 0.2 + (550_000 * 0.2) * 0.8 + 1e-6);
    // Sola en su ciudad, una institución se lleva casi todo lo local.
    const alone = followerTargets([entry("C", "Chica")], market()).get("C")!;
    expect(alone).toBeGreaterThan(fans * 0.2 + 50_000 * 0.2 * 0.8 * 0.9);
    // Dos iguales en la misma ciudad se reparten mitad y mitad.
    const twins = followerTargets([entry("X", "Grande"), entry("Y", "Grande")], market());
    expect(twins.get("X")).toBeCloseTo(twins.get("Y")!, 9);
  });

  it("ingresos por seguidor según la época; caja, presupuesto por defecto y deuda limitada", () => {
    expect(spendShare(0)).toBeCloseTo(0.002, 12);
    expect(spendShare(1)).toBeCloseTo(0.012, 12);
    expect(defaultBudgetTotal(100, 40)).toBe(110);
    expect(defaultBudgetTotal(100, -40)).toBe(90);
    expect(spendingLimit(100, -20)).toBe(130);

    const e = entry("C", "Chica");
    const [r1] = runSeasonEconomy(2200, [e], market({ professionalism: 1 }));
    expect(r1.revenue).toBeCloseTo(e.state.followers! * 0.012 * 10 * 0.8, 9);
    expect(r1.expenses).toBeCloseTo(r1.revenue, 9); // sin caja: se gasta lo que entra
    expect(r1.cash).toBeCloseTo(0, 9);
    expect(r1.relative.revenue).toBeCloseTo(r1.revenue / 10, 12);
    // Un presupuesto imposible se recorta a la deuda permitida.
    e.state.budget = { total: 1e12, shares: { squad: 1, youth: 0, operations: 0 } };
    const [r2] = runSeasonEconomy(2201, [e], market({ professionalism: 1 }));
    expect(r2.cash).toBeCloseTo(-0.5 * r2.revenue, 6);
    // Con deuda, la regla por defecto devuelve un cuarto por temporada.
    const [r3] = runSeasonEconomy(2202, [e], market({ professionalism: 1 }));
    expect(r3.cash).toBeCloseTo(0.75 * r2.cash, 6);
  });
});

describe("economía en el mundo", () => {
  const build = () => {
    const world = SportWorld.createFromYear(2200, 1);
    world.addPolity(new Polity([
      { name: "Grande", population: 400_000, areaKm2: 100, agglomeration: "Grande" },
      { name: "Campo", population: 20_000, areaKm2: 500 },
    ], { id: "P", name: "P", seed: 1, startYear: 2199, events: false }));
    world.addSportState(new SportState({ polityId: "P", sport: "dummy", popularity: 0.2, noise: false }));
    for (const id of ["I1", "I2"]) {
      world.addInstitution(new Institution({
        id, name: id, shortName: id, abrevName: id,
        headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }), funtationDay: new JDate(13556), sport: "dummy",
      }));
    }
    const pres = (id: string) => drawDirector(createRandomSource(id), { id, level: 50, season: 2200 });
    world.setupInstitutionManagement("I1", { polityId: "P", agglomeration: "Grande", president: pres("p1"), reputation: { recent: 0.8, tradition: 0.8 }, cash: 100 });
    world.setupInstitutionManagement("I2", { polityId: "P", agglomeration: "Grande", president: pres("p2") });
    return world;
  };

  it("cada cierre deja su registro; la de más reputación tiene más público e ingresos", () => {
    const world = build();
    world.closeSeason();
    world.closeSeason();
    expect(world.economyLog).toHaveLength(4);
    const [a, b] = ["I1", "I2"].map((id) => world.economyOf(id).at(-1)!);
    expect(a.followers).toBeGreaterThan(b.followers);
    expect(a.revenue).toBeGreaterThan(b.revenue);
    expect(world.economyOf("I1")[0].season).toBe(2200);
    expect(() => world.setupInstitutionManagement("I3", { polityId: "P", agglomeration: "Nada", president: drawDirector(createRandomSource("x"), { id: "x", level: 50, season: 2200 }) })).toThrow();
  });

  it("la dirigencia fija el presupuesto con una acción, dentro de lo posible", () => {
    const world = build();
    world.endSeason();
    const e = world.getEconomy("I1")!;
    const total = e.lastRevenue! + e.cash; // gastar toda la caja
    world.setDefaultDecider({
      decide: ({ institution, economy }) => institution.id === "I1"
        ? [{ kind: "set-budget", total: economy!.lastRevenue! + economy!.cash, shares: { squad: 0.5, youth: 0.4, operations: 0.1 } }]
        : [],
    });
    world.decideSeason();
    expect(world.getEconomy("I1")!.budget).toEqual({ total, shares: { squad: 0.5, youth: 0.4, operations: 0.1 } });
    expect(() => world.setBudget("I1", 1e15)).toThrow(/fuera de lo posible/);
    expect(() => world.setBudget("I1", 1, { squad: 0.5, youth: 0.1, operations: 0.1 })).toThrow(/sumar 1/);
    world.openNextSeason();
    world.endSeason();
    expect(world.economyOf("I1").at(-1)!.expenses).toBeCloseTo(total, 6);
  });
});
