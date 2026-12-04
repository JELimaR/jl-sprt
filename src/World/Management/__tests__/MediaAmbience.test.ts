import { describe, expect, it } from "vitest";
import { createRandomSource } from "jl-sprt-core";
import { CLUB_SPORTS } from "jl-sprt-match";
import { drawDirector } from "../Directors";
import {
  initialAmbience, mediaBias, playerHype, pressureOf, signingBiasOf, updateAmbience,
} from "../mediaAmbience";
import { planSquads } from "../Squads";

const director = (susceptibility: number, patience = 0.5) => {
  const d = drawDirector(createRandomSource("m"), { id: "m", level: 50, season: 2200 });
  d.judgment.mediaSusceptibility = susceptibility;
  d.personality.patience = patience;
  return d;
};

describe("medios y ambiente", () => {
  it("la fama es la misma para todos, cambia algo cada temporada y tiene desvío ≈ 1", () => {
    expect(playerHype("w", "p1", 2200)).toBe(playerHype("w", "p1", 2200));
    expect(playerHype("w", "p1", 2200)).not.toBe(playerHype("w", "p1", 2201));
    const xs = Array.from({ length: 4000 }, (_, i) => playerHype("w", `p${i}`, 2200));
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
    expect(Math.abs(m)).toBeLessThan(0.05);
    expect(sd).toBeGreaterThan(0.95);
    expect(sd).toBeLessThan(1.05);
    // La parte de la carrera: de una temporada a la otra, correlación ≈ 0.36.
    const ys = Array.from({ length: 4000 }, (_, i) => playerHype("w", `p${i}`, 2201));
    const r = xs.reduce((a, x, i) => a + x * ys[i], 0) / xs.length;
    expect(r).toBeGreaterThan(0.3);
    expect(r).toBeLessThan(0.42);
  });

  it("el sesgo crece con los medios, la susceptibilidad, la presión y lo visible", () => {
    const o = { media: 1, pressure: 0, visibility: 1, hype: 1, family: "technical" as const };
    expect(mediaBias(director(1), o)).toBeCloseTo(4);
    expect(mediaBias(director(0), o)).toBe(0);
    expect(mediaBias(director(1), { ...o, media: 0.25 })).toBeCloseTo(1);
    expect(mediaBias(director(1), { ...o, pressure: 1 })).toBeCloseTo(8);
    expect(mediaBias(director(1), { ...o, visibility: 0.1 })).toBeCloseTo(0.4);
    expect(mediaBias(director(1), { ...o, family: "cognitive" })).toBeCloseTo(1);
    expect(mediaBias(director(1), { ...o, hype: -1 })).toBeCloseTo(-4);
  });

  it("la presión: la racha debajo de lo esperado, amplificada por los medios", () => {
    let a = initialAmbience();
    expect(pressureOf(a, 1)).toBe(0);
    for (let k = 0; k < 3; k++) a = updateAmbience(a, 0); // tres temporadas malas
    expect(a.recent).toBeLessThan(a.expectation);
    expect(pressureOf(a, 1)).toBeGreaterThan(0.6);
    expect(pressureOf(a, 0)).toBeLessThan(pressureOf(a, 1) * 0.35);
    // Ganar todo no da presión; la expectativa sube.
    let b = initialAmbience();
    for (let k = 0; k < 5; k++) b = updateAmbience(b, 1);
    expect(pressureOf(b, 1)).toBe(0);
    expect(b.expectation).toBeGreaterThan(0.7);
    // Después de una racha buena, una temporada mediocre ya presiona.
    expect(pressureOf(updateAmbience(b, 0.5), 1)).toBeGreaterThan(0.2);
  });

  it("con presión, el impaciente se inclina a fichar", () => {
    expect(signingBiasOf(director(1, 0), 1)).toBeCloseTo(3);
    expect(signingBiasOf(director(1, 1), 1)).toBe(0);
    expect(signingBiasOf(director(1, 0), 0)).toBe(0);
    const S = CLUB_SPORTS.handball!;
    const [own, cand] = S.generate("F", 50, createRandomSource("f").next, [S.template[0], S.template[0]], { season: 2200 });
    const same = { ...own.system.capacities };
    const view = (p: typeof own) => ({ player: p, age: 26, category: "S" as const, homegrown: false, wasSenior: true, estimate: same });
    const tmpl = { ...S, template: [S.template[0]] };
    const plan = (signingBias: number) => planSquads(tmpl, ["S"], [view(own)], [{ ...view(cand), wasSenior: false }], { signingBias });
    expect(plan(0).signed).toEqual([]);
    expect(plan(3).signed).toEqual([cand.id]);
  });
});
