import { describe, expect, it } from "vitest";
import { createRandomSource } from "jl-sprt-core";
import { CLUB_SPORTS } from "jl-sprt-match";
import { Press, hypeOf, pressHearsay, pressOverall, pressProfile, pressUpdate } from "../Press";

const S = CLUB_SPORTS.handball!;
const players = S.generate("P", 50, createRandomSource("p").next, Array(40).fill(S.template[0]), { season: 2200 });
const press = new Press({ ...pressProfile(1, "P"), skill: 45 });
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** Fama media después de `n` temporadas con esos minutos y esa sorpresa del equipo. */
const hype = (o: { age: number; minutesShare: number; teamSurprise?: number }, n = 3) => mean(players.map((p, k) => {
  let b;
  for (let s = 0; s < n; s++) b = pressUpdate(press, b, S, p, { ...o, category: "S" }, 2200 + s, createRandomSource(`h${k}-${s}`).next);
  return hypeOf(b!.mean.overall, S, p);
}));

describe("la prensa", () => {
  it("la nota es lo que se ve: lo técnico pesa más que lo cognitivo", () => {
    const p = players[0];
    const caps = { ...p.system.capacities };
    const tech = Object.keys(caps).find((k) => (S.space as Record<string, { family?: string }>)[k]?.family === "technical")!;
    const cog = Object.keys(caps).find((k) => (S.space as Record<string, { family?: string }>)[k]?.family === "cognitive")!;
    const base = pressOverall(S, caps);
    expect(pressOverall(S, { ...caps, [tech]: caps[tech] + 10 }) - base).toBeGreaterThan(pressOverall(S, { ...caps, [cog]: caps[cog] + 10 }) - base);
  });

  it("la fama sale de lo que ve: infla al joven y al del equipo al que le va bien", () => {
    expect(Math.abs(hype({ age: 26, minutesShare: 1 }))).toBeLessThan(0.4);
    expect(hype({ age: 20, minutesShare: 1 })).toBeGreaterThan(hype({ age: 30, minutesShare: 1 }) + 0.5);
    expect(hype({ age: 26, minutesShare: 1, teamSurprise: 0.5 })).toBeGreaterThan(hype({ age: 26, minutesShare: 1, teamSurprise: -0.5 }) + 0.5);
  });

  it("del que no vio jugar dice poco", () => {
    const xs = players.map((p, k) => hypeOf(pressHearsay(press, S, p, 26, createRandomSource(`o${k}`).next), S, p));
    const sd = Math.sqrt(mean(xs.map((x) => x * x)));
    expect(sd).toBeLessThan(1.3);
  });
});
