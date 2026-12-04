import { describe, it, expect } from "vitest";
import { simulateManagedClub } from "../managedClubSimulation";

describe("simulación de club con el modelo de gestión", () => {
  it("juega la liga y renueva los planteles; reproducible", () => {
    const run = () => simulateManagedClub({ sport: "handball", seed: "t", seasons: 3, leagueSize: 4 });
    const a = run();
    expect(a).toHaveLength(3);
    for (const r of a) {
      expect(r.wins + r.draws + r.losses).toBe(6);
      expect(r.position).toBeGreaterThanOrEqual(1);
      expect(r.position).toBeLessThanOrEqual(4);
      expect(r.seniorRating).toBeGreaterThan(30);
    }
    expect(a[0].debuts).toBeUndefined();
    expect(a[1].signings).toBeDefined();
    expect(run()).toEqual(a);
  }, 120_000);
});
