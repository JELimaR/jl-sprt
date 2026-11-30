import { createRandomSource } from "jl-sprt-core";
import { describe, it, expect } from "vitest";
import { Bombo } from "../Bombo";

const SEED = 13;

// -----------------------------------------------------------------------------
// Capa 4 — Bombo (sorteo determinista)
//
// El Bombo baraja sus elementos con su propia fuente de azar (IRandomSource), de
// modo que misma semilla ⇒ mismo sorteo, sin depender de otros sorteos o partidos.
// -----------------------------------------------------------------------------

/** Vacía el bombo devolviendo todos sus elementos en orden de extracción. */
function drain<T>(b: Bombo<T>): T[] {
  const out: T[] = [];
  while (b.state !== 'finished') out.push(b.getNextElement());
  return out;
}

describe("Bombo - extracción", () => {

  it("devuelve todos los elementos exactamente una vez (permutación)", () => {
    const elems = [1, 2, 3, 4, 5, 6];
    const b = new Bombo(elems, createRandomSource(SEED));
    const out = drain(b);
    expect(out.length).toBe(elems.length);
    expect([...out].sort((a, z) => a - z)).toEqual(elems);
  });

  it("state pasa de reseted -> started -> finished", () => {
    const b = new Bombo([1, 2], createRandomSource(SEED));
    expect(b.state).toBe('reseted');
    b.getNextElement();
    expect(b.state).toBe('started');
    b.getNextElement();
    expect(b.state).toBe('finished');
  });

  it("lanza cuando ya no quedan elementos", () => {
    const b = new Bombo([1], createRandomSource(SEED));
    b.getNextElement(); // último -> finished
    expect(() => b.getNextElement()).toThrow();
  });
});

describe("Bombo - determinismo", () => {
  it("misma semilla -> mismo orden de extracción", () => {
    const build = () => {
      return drain(new Bombo([1, 2, 3, 4, 5, 6, 7, 8], createRandomSource(SEED)));
    };
    expect(build()).toEqual(build());
  });

  it("reset permite volver a sortear (nuevo shuffle, reproducible)", () => {
    const run = () => {
      const b = new Bombo([1, 2, 3, 4, 5, 6, 7, 8], createRandomSource(SEED));
      const first = drain(b);
      b.reset();
      expect(b.state).toBe('reseted');
      return [first, drain(b)];
    };
    const [first, second] = run();
    // el segundo sorteo es otra permutación de los mismos elementos...
    expect([...second].sort((a, z) => a - z)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(second).not.toEqual(first);
    // ...y la secuencia completa se reproduce con la misma semilla
    expect(run()).toEqual([first, second]);
  });

  it("semillas distintas -> sorteos distintos", () => {
    const a = drain(new Bombo([1, 2, 3, 4, 5, 6, 7, 8], createRandomSource(1)));
    const b = drain(new Bombo([1, 2, 3, 4, 5, 6, 7, 8], createRandomSource(2)));
    expect(a).not.toEqual(b);
  });
});
