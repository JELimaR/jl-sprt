import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { Polity, backcastMunicipalities, parseMunicipalitiesCsv } from "../Polity";

const CSV = join(__dirname, "../../../../data/polities/polity-01/municipalities.csv");
const reference = () => parseMunicipalitiesCsv(readFileSync(CSV, "utf8"));
const start = () => backcastMunicipalities(reference(), { totalPopulation: 2.4e6, urbanShare: 0.4 });
const polity = (seed: string, events = true) =>
  new Polity(start(), { id: "p1", name: "P1", seed, startYear: 2180, events });

describe("Polity: datos", () => {
  it("lee el CSV del primer país", () => {
    const ref = reference();
    expect(ref).toHaveLength(326);
    expect(ref.reduce((s, m) => s + m.population, 0)).toBe(8_924_007);
    expect(new Set(ref.map(m => m.name)).size).toBe(326);
    expect(ref.filter(m => m.agglomeration)).toHaveLength(76);
  });

  it("la reconstrucción hacia atrás respeta el total y la parte urbana", () => {
    const s = start();
    const total = s.reduce((a, m) => a + m.population, 0);
    const urban = s.filter(m => m.agglomeration).reduce((a, m) => a + m.population, 0);
    expect(total).toBeCloseTo(2.4e6, 0);
    expect(urban / total).toBeCloseTo(0.4, 6);
  });
});

describe("Polity: historia", () => {
  it("es determinista con la misma semilla", () => {
    const a = polity("x"); a.runUntil(2240);
    const b = polity("x"); b.runUntil(2240);
    expect(a.history).toEqual(b.history);
    expect(a.eventLog).toEqual(b.eventLog);
  });

  it("los indicadores quedan en rango durante 120 años, en varias semillas", () => {
    for (const seed of ["a", "b", "c", "d"]) {
      const p = polity(seed);
      p.runUntil(2300);
      for (const h of p.history) {
        expect(h.gini).toBeGreaterThanOrEqual(0.2);
        expect(h.gini).toBeLessThanOrEqual(0.7);
        expect(h.hdi).toBeGreaterThan(0);
        expect(h.hdi).toBeLessThan(1);
        expect(h.stability).toBeGreaterThan(0);
        expect(h.stability).toBeLessThan(1);
        expect(h.urbanShare).toBeLessThanOrEqual(1);
        expect(Number.isFinite(h.population)).toBe(true);
      }
      const last = p.history[p.history.length - 1];
      // Transición demográfica y urbanización: crece, se urbaniza y la natalidad baja.
      expect(last.population).toBeGreaterThan(2.4e6 * 2);
      expect(last.population).toBeLessThan(2.4e6 * 8);
      expect(last.urbanShare).toBeGreaterThan(p.history[0].urbanShare);
      expect(last.birthRate).toBeLessThan(p.history[0].birthRate);
      expect(last.hdi).toBeGreaterThan(p.history[0].hdi);
      // El ingreso local está normalizado: la media ponderada es el nacional.
      const pop = p.population;
      const mean = p.municipalities.reduce((s, m) => s + m.population * m.incomeFactor, 0) / pop;
      expect(mean).toBeCloseTo(1, 9);
    }
  });

  it("a largo plazo (280 años más) no explota ni se vacía, y el ingreso relativo queda acotado", () => {
    for (const seed of ["p1", "a", "b", "i"]) {
      const p = polity(seed);
      p.runUntil(2580);
      const pops = p.history.map((h) => h.population);
      const peak = Math.max(...pops);
      expect(pops[pops.length - 1]).toBeGreaterThan(peak * 0.4);
      expect(peak).toBeLessThan(2.4e6 * 20);
      for (const h of p.history) {
        expect(h.relativeIncome).toBeGreaterThan(0.05);
        expect(h.relativeIncome).toBeLessThan(2);
        expect(h.frontierIncome).toBeGreaterThan(0);
      }
    }
  });

  it("la etiqueta del año no cambia la historia", () => {
    const a = new Polity(start(), { id: "p1", name: "P1", seed: "x", startYear: 1900 });
    const b = new Polity(start(), { id: "p1", name: "P1", seed: "x", startYear: 2180 });
    a.runUntil(1960); b.runUntil(2240);
    expect(a.history.map((h) => h.population)).toEqual(b.history.map((h) => h.population));
    expect(a.eventLog.map((e) => e.type)).toEqual(b.eventLog.map((e) => e.type));
  });

  it("la natalidad que bajó no vuelve a subir mucho aunque el IDH caiga", () => {
    const p = polity("i");
    p.runUntil(2580);
    let minBirth = Infinity;
    for (const h of p.history) {
      minBirth = Math.min(minBirth, h.birthRate);
      expect(h.birthRate).toBeLessThan(minBirth + 0.008);
    }
  });

  it("sin eventos no hay bisagras y el régimen queda en la base", () => {
    const p = polity("x", false);
    p.runUntil(2230);
    expect(p.eventLog).toHaveLength(0);
    expect(p.regime().trendGrowth).toBeCloseTo(0.008, 12);
  });

  it("los eventos corren las tendencias y el corrimiento se desvanece", () => {
    const p = polity("x");
    p.runUntil(2300);
    expect(p.eventLog.length).toBeGreaterThan(3);
    const moved = p.history.some(h => Math.abs(h.regime.centralization - Math.tanh(0.2)) > 0.1);
    expect(moved).toBe(true);
  });
});
