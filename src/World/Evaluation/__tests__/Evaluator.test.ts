import { describe, expect, it } from "vitest";
import { createRandomSource } from "jl-sprt-core";
import { drawDirector } from "../../Management/Directors";
import { Evaluator, directorEvaluator, type IEvaluatorProfile } from "../Evaluator";

const profile = (over: Partial<IEvaluatorProfile> = {}): IEvaluatorProfile => ({
  id: "e", role: "journalist", detail: "overall", skill: 50,
  familyBias: { physical: 0, technical: 2, cognitive: 0, psychological: 0 }, ageBias: 0, originBias: 0,
  mediaSusceptibility: 0, stubbornness: 0.5, recency: 0.5, loyalty: 0.5, ...over,
});

describe("evaluador", () => {
  it("lo real más sus sesgos y un ruido que baja con su capacidad", () => {
    const e = new Evaluator(profile({ ageBias: 0.5, originBias: 3 }));
    expect(e.noise).toBe(7);
    expect(e.bias({ family: "technical", age: 20, homegrown: true })).toBeCloseTo(2 + 3 + 3);
    const xs = Array.from({ length: 2000 }, (_, k) => e.glance({ value: 50, family: "technical", age: 26, homegrown: false }, createRandomSource(`g${k}`).next));
    expect(xs.reduce((a, b) => a + b, 0) / xs.length).toBeCloseTo(52, 0);
  });

  it("el directivo es una vista sobre la persona: lo que aprende queda en ella", () => {
    const d = drawDirector(createRandomSource("d"), { id: "d", level: 50, season: 2200 });
    d.personality.commitment = 0; d.judgment.ageBias = 1;
    const e = directorEvaluator(d);
    expect(e.profile.skill).toBe(d.capacities.playerEvaluation);
    e.learn();
    expect(d.judgment.ageBias).toBeCloseTo(0.85);
  });
});
