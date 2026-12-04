import { describe, expect, it } from "vitest";
import { JDate } from "jl-calendar";
import { CATEGORIES, createRandomSource } from "jl-sprt-core";
import { initialTeam } from "jl-sprt-match";
import { Town } from "../../../JSportModule";
import { Institution } from "../../../JSportModule/data/Entities/Institution";
import { SportWorld } from "../../SportWorld";
import { Polity } from "../../Polity/Polity";
import { SportState } from "../../Sport/SportState";
import { drawDirector } from "../Directors";
import { assistantLevel, helperCapacities, institutionHelperKinds } from "../Helpers";
import { drawCoach } from "../Coaches";

const build = (adoption: Record<string, number>) => {
  const world = SportWorld.createFromYear(2200, 5);
  world.addPolity(new Polity([{ name: "A", population: 300_000, areaKm2: 100, agglomeration: "A" }],
    { id: "P", name: "P", seed: 1, startYear: 2199, events: false }));
  world.addSportState(new SportState({ polityId: "P", sport: "handball", popularity: 0.2, adoption, noise: false }));
  const inst = new Institution({
    id: "I1", name: "I1", shortName: "I1", abrevName: "I1",
    headquarters: new Town({ i: "T1", n: "T1", c: "C", p: 1, a: 1 }), funtationDay: new JDate(13556), sport: "handball",
  });
  world.addInstitution(inst);
  const r = createRandomSource("teams");
  for (const c of CATEGORIES) inst.createTeam(c, initialTeam("handball", r.fork(c).next, { season: 2200, category: c }));
  world.setupInstitutionManagement("I1", { polityId: "P", agglomeration: "A",
    president: drawDirector(createRandomSource("p"), { id: "p", level: 50, season: 2200 }) });
  world.openSeasonTournaments();
  return { world, inst };
};
const staffOf = (inst: Institution, c: string) =>
  (inst.getTeam(c as never) as unknown as { staff: { coaching: { staff: { members: { id: string; kind: string }[] }; physicalCoachingSkill(): number; observationSpread(): number } } }).staff.coaching;

describe("ayudantes del cuerpo técnico", () => {
  it("cuáles corresponden según las prácticas; el asistente, cerca de su entrenador", () => {
    const all = () => true;
    expect(institutionHelperKinds("S", all)).toEqual(["fitness-coach", "analyst"]);
    expect(institutionHelperKinds("S15", all)).toEqual(["fitness-coach"]);
    expect(institutionHelperKinds("S", () => false)).toEqual([]);
    const levels = Array.from({ length: 400 }, (_, k) => assistantLevel(60, createRandomSource(`a${k}`).next));
    expect(levels.reduce((a, b) => a + b, 0) / 400).toBeCloseTo(56, 0);
    expect(Object.keys(helperCapacities("analyst", 50, Math.random))).toEqual(["observation", "processing"]);
  });

  it("en el mundo: sin prácticas, solo el entrenador; con ellas, ayudantes que mejoran lo que hace el cuerpo técnico", () => {
    const none = build({});
    expect(none.world.helpersOf("I1")).toEqual([]);
    expect(staffOf(none.inst, "S").staff.members.map((m) => m.kind)).toEqual(["head-coach"]);
    const full = build({ professionalism: 1, "physical-preparation": 1, "opponent-analysis": 1 });
    expect(staffOf(full.inst, "S").staff.members.map((m) => m.kind).sort()).toEqual(["analyst", "assistant-coach", "fitness-coach", "head-coach"]);
    expect(staffOf(full.inst, "S15").staff.members.map((m) => m.kind).sort()).toEqual(["fitness-coach", "head-coach"]);
    expect(staffOf(full.inst, "S").observationSpread()).toBeLessThan(staffOf(none.inst, "S").observationSpread());
  }, 60_000);

  it("el asistente se va con su entrenador; los de la institución se quedan", () => {
    const { world, inst } = build({ professionalism: 1, "physical-preparation": 1, "opponent-analysis": 1 });
    const fitness = world.helpersOf("I1").find((h) => h.category === "S" && h.kind === "fitness-coach")!;
    world.endSeason();
    world.hireCoach("I1", "S", drawCoach(createRandomSource("nuevo"), { id: "nuevo", level: 60, season: 2200 }), 2202);
    const ids = staffOf(inst, "S").staff.members.map((m) => m.id);
    expect(ids).toContain("nuevo");
    expect(ids).toContain("nuevo/asistente");
    expect(ids).toContain(fitness.id);
    expect(ids.filter((id) => id.endsWith("/asistente"))).toHaveLength(1);
  }, 60_000);
});
