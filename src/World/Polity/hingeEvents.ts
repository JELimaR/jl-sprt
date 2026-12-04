/**
 * Eventos bisagra de un país (polity): cambian las tendencias por décadas.
 *
 * Cada evento tiene una tasa anual de base que depende de la estabilidad del
 * país (los que vienen del desorden son más probables con estabilidad baja; las
 * reformas, con estabilidad alta). Su efecto tiene dos partes:
 *  - un golpe inmediato (caída del producto, de la estabilidad, mortalidad o
 *    emigración extra durante unos años);
 *  - un corrimiento del régimen (crecimiento de tendencia, desigualdad
 *    estructural, centralización, movilidad, estabilidad de base) que se
 *    desvanece con una vida media larga. Eso es lo que lo hace bisagra.
 */

/** Las tendencias del país. Los eventos las corren; vuelven despacio a la base. */
export interface IPolityRegime {
  /** Crecimiento anual de tendencia del ingreso por habitante (0.01 = 1 %). */
  trendGrowth: number;
  /** Desigualdad estructural (Gini hacia el que tiende, sin el efecto del desarrollo). */
  giniBase: number;
  /** Cuánto atraen las grandes aglomeraciones: > 0 centraliza, < 0 descentraliza (−1 a 1). */
  centralization: number;
  /** Fracción de la brecha de atracción que se mueve por año (migración interna). */
  mobility: number;
  /** Estabilidad social hacia la que tiende el país sin otros efectos. */
  stabilityBase: number;
  /**
   * Apertura al mundo (0–1): comercio, viajes, medios de afuera. Acelera la llegada de la
   * tecnología y habilita el mercado internacional. No toca la economía (todavía).
   */
  openness: number;
}

export type RegimeShift = Partial<IPolityRegime>;

export interface IHingeEffect {
  /** Corrimientos del régimen, con su vida media en años. */
  shifts: { shift: RegimeShift; halfLife: number }[];
  /** Golpe al producto (log), negativo = caída. */
  outputShock?: number;
  /** Golpe directo a la estabilidad. */
  stabilityShock?: number;
  /** Mortalidad extra por año (fracción de la población) durante `years`. */
  excessMortality?: number;
  /** Emigración extra por año durante `years`. */
  emigration?: number;
  /** Años de la mortalidad y la emigración extra. */
  years?: number;
}

export interface IHingeEventType {
  id: string;
  name: string;
  /** Tasa anual con estabilidad 0.5. */
  baseRate: number;
  /** La tasa se multiplica por exp(k·(0.5 − estabilidad)): k > 0, más probable en el desorden. */
  instabilitySensitivity: number;
  draw(rnd: () => number): IHingeEffect;
}

const between = (rnd: () => number, a: number, b: number): number => a + (b - a) * rnd();

export const HINGE_EVENT_TYPES: IHingeEventType[] = [
  {
    id: 'economic-crisis', name: 'Crisis económica',
    baseRate: 0.035, instabilitySensitivity: 2,
    draw: r => ({
      outputShock: -between(r, 0.06, 0.15),
      stabilityShock: -between(r, 0.08, 0.15),
      shifts: [{ shift: { trendGrowth: -between(r, 0.002, 0.006) }, halfLife: 12 }],
    }),
  },
  {
    id: 'boom', name: 'Auge (industrialización o recursos)',
    baseRate: 0.02, instabilitySensitivity: -1,
    draw: r => ({
      shifts: [
        { shift: { trendGrowth: between(r, 0.006, 0.014) }, halfLife: 20 },
        { shift: { centralization: between(r, 0.15, 0.35), giniBase: between(r, 0.01, 0.04), mobility: 0.01 }, halfLife: 35 },
      ],
    }),
  },
  {
    id: 'political-crisis', name: 'Quiebre institucional',
    baseRate: 0.025, instabilitySensitivity: 3,
    draw: r => ({
      outputShock: -between(r, 0.01, 0.05),
      stabilityShock: -between(r, 0.15, 0.3),
      shifts: [
        { shift: { trendGrowth: -between(r, 0.002, 0.006), stabilityBase: -0.05 }, halfLife: 15 },
        { shift: { centralization: between(r, 0.1, 0.25) }, halfLife: 30 },
        { shift: { openness: -between(r, 0.1, 0.2) }, halfLife: 25 },
      ],
    }),
  },
  {
    id: 'civil-conflict', name: 'Conflicto armado interno',
    baseRate: 0.006, instabilitySensitivity: 4,
    draw: r => {
      const years = Math.floor(between(r, 2, 7));
      return {
        outputShock: -between(r, 0.08, 0.2),
        stabilityShock: -between(r, 0.25, 0.4),
        excessMortality: between(r, 0.002, 0.006),
        emigration: between(r, 0.003, 0.01),
        years,
        shifts: [
          { shift: { trendGrowth: -between(r, 0.004, 0.01) }, halfLife: 20 },
          { shift: { centralization: between(r, 0.1, 0.3) }, halfLife: 20 },
          { shift: { openness: -between(r, 0.15, 0.3) }, halfLife: 20 },
        ],
      };
    },
  },
  {
    id: 'epidemic', name: 'Epidemia',
    baseRate: 0.012, instabilitySensitivity: 0,
    draw: r => ({
      outputShock: -between(r, 0.01, 0.04),
      stabilityShock: -0.03,
      excessMortality: between(r, 0.003, 0.012),
      years: r() < 0.5 ? 1 : 2,
      shifts: [],
    }),
  },
  {
    id: 'decentralization', name: 'Reforma descentralizadora',
    baseRate: 0.012, instabilitySensitivity: -1,
    draw: r => ({
      stabilityShock: 0.04,
      shifts: [{ shift: { centralization: -between(r, 0.3, 0.6) }, halfLife: 45 }],
    }),
  },
  {
    id: 'social-reform', name: 'Reforma social',
    baseRate: 0.015, instabilitySensitivity: -1,
    draw: r => ({
      stabilityShock: 0.05,
      shifts: [{ shift: { giniBase: -between(r, 0.03, 0.07), stabilityBase: 0.04 }, halfLife: 45 }],
    }),
  },
  {
    id: 'economic-opening', name: 'Apertura económica',
    baseRate: 0.015, instabilitySensitivity: -0.5,
    draw: r => ({
      outputShock: -between(r, 0, 0.03),
      shifts: [
        { shift: { trendGrowth: between(r, 0.003, 0.008) }, halfLife: 20 },
        { shift: { giniBase: between(r, 0.02, 0.04) }, halfLife: 30 },
        { shift: { openness: between(r, 0.15, 0.3) }, halfLife: 30 },
      ],
    }),
  },
  {
    id: 'transport', name: 'Revolución del transporte',
    baseRate: 0.01, instabilitySensitivity: -0.5,
    draw: r => ({
      shifts: [{ shift: { mobility: between(r, 0.008, 0.016), trendGrowth: 0.002, openness: 0.05 }, halfLife: 40 }],
    }),
  },
];
