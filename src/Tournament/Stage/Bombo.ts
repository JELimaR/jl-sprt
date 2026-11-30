import { CollectionsUtilsFunctions } from "jl-utlts";
import type { IRandomSource } from "jl-sprt-core";

const CUF = CollectionsUtilsFunctions.getInstance();

// export interface IBomboInfo {
	// elemsNumber: number;
	// selectionPerTime: number[];
// }

export class Bombo<T> {
	public _elements: T[];
	private _stack: T[] = [];
	private _state: 'reseted' | 'started' | 'finished';
	private readonly _random: IRandomSource;

	/** `random`: fuente propia del sorteo (derivada de la de su etapa). */
	constructor(elements: T[], random: IRandomSource) {
		if (!random) throw new Error('Bombo: random source is required');
		this._elements = elements;
		this._random = random;
		this._state = 'reseted';
	}

  get state() {    return this._state  }

	private start(): void {
		if (this._state === 'reseted') {
			this._stack = [...this._elements];
      // El sorteo usa la fuente propia del bombo: es reproducible a partir de la
      // semilla de la simulación y no depende de otros sorteos ni partidos.
      this._stack = CUF.shuffled<T>({ array: this._stack, randFunction: this._random.next });
		}
		this._state = 'started';
	}

  private finish(): void {
		this._state = 'finished';
	}

  getNextElement(): T {
		if (this._state !== 'started') this.start();
		let out: T | undefined = this._stack.shift();
    if (!out) throw new Error(`no hay elementos para elegir en Bombo.getNextElement`)

    if (this._stack.length == 0)
      this.finish();
    
		return out;
	}
	
	reset(): void {
		this._state = 'reseted';
	}
}