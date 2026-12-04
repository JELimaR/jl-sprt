import { describe, expect, it } from "vitest";
import { JDate } from "jl-calendar";
import { createRandomSource } from "jl-sprt-core";
import { initialTeam } from "jl-sprt-match";
import { Town } from "../../../JSportModule";
import { Institution } from "../../../JSportModule/data/Entities/Institution";
import { chemistryValue } from "../Chemistry";

type Squad = { memberIds: string[]; graph: { setJointExperience(i: string, j: string, h: number, c?: string): void }; evolveRelations(dt: number): void };
const squadOf = () => {
  const inst = new Institution({
    id: "I", name: "I", shortName: "I", abrevName: "I",
    headquarters: new Town({ i: "T", n: "T", c: "C", p: 1, a: 1 }), funtationDay: new JDate(13556), sport: "handball",
  });
  inst.createTeam("S", initialTeam("handball", createRandomSource("q").next, { season: 2280, category: "S" }) as never);
  return (inst.getTeam("S") as unknown as { squad: Squad }).squad;
};

describe("química", () => {
  it("sin tiempo juntos no hay nada que perder; con tiempo juntos, lo que se realizó", () => {
    const s = squadOf();
    const id = s.memberIds[0];
    expect(chemistryValue("handball", s, id)).toBeCloseTo(0, 5);
    for (const j of s.memberIds.slice(1)) for (const c of ["training", "competition"]) s.graph.setJointExperience(id, j, 1e7, c);
    s.evolveRelations(0);
    const v = chemistryValue("handball", s, id);
    expect(Math.abs(v)).toBeGreaterThan(0.1);
    expect(chemistryValue("dummy", s, id)).toBe(0);
  });
});
