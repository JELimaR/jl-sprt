
import { JCalendar } from "jl-calendar";
import { IBaseStageConfig, IElementInfo, TCC, TypeTableMatchState } from "../../JSportModule";
import { AnyTeam }from "jl-sprt-core";
import { AnyMatch } from "jl-sprt-core";
import { AnyTeamTableItem } from "jl-sprt-core";
import { AnySportProfile, type IRandomSource } from "jl-sprt-core";
import { IFixtureSlot } from "./Fixture";
import type { RivalryRegistry } from "../Rivalry";

/**
 * En el BaseStage es donde se configuran las rondas o turnos y los partidos de un torneo.
 * Pueden implementar una eliminacion simple directa o un robinround de todos contra todos.
 */

export abstract class BaseStage<I extends IElementInfo, C extends IBaseStageConfig> extends TCC<I, C> {

  /**
   * Creacion de una BS. Se asigna la config y la info
   * Quedan desconocidos los participants y por tanto no se crean los turns/rounds
   *        -> ESTOS SE CREAN EN LA ASIGNACION -> función assign()
   * 
   */
  private _participants: Map<number, AnyTeam> = new Map<number, AnyTeam>();
  protected _sportProfile: AnySportProfile;
  /** Fuente de azar del BaseStage: cada partido/serie deriva la suya por id. */
  protected readonly _random: IRandomSource;

  /** Rivalidades (opcional): sin ellas, la importancia depende solo de la fase. */
  protected _rivalries: RivalryRegistry | undefined;

  constructor(info: I, config: C, sportProfile: AnySportProfile, random: IRandomSource, rivalries?: RivalryRegistry) {
    super(info, config);
    this._rivalries = rivalries;
    if (!random) throw new Error(`BaseStage ${info.id}: random source is required`);
    this._sportProfile = sportProfile;
    this._random = random;
    this.constructorVerification(config);
  }

  abstract constructorVerification(config: C): void;

  abstract get matches(): AnyMatch[];

  /**
   * Fixture estructural del stage: los partidos que van a ocurrir (half-week +
   * emparejamiento), conocidos desde la creación del torneo, con o sin el Match
   * concreto ya materializado. Ver Fixture.ts.
   *
   * Lo implementa cada stage según su formato (liga: round-robin; playoff: bracket).
   */
  abstract getFixture(): IFixtureSlot[];

  get isFinished(): boolean {
    return this.matches.every((m) => m.state === 'finished');
  }

  get participants(): Map<number, AnyTeam> { return this._participants }
  get teamsArr(): AnyTeam[] { 
    const teams: AnyTeam[] = [];
    this.participants.forEach((t: AnyTeam) => teams.push(t));
    return teams;
   }

  /**
   * En la asignacion de los participantes, se deben crear los correspondientes turns/rounds segun corresponda
   */
  assign(participants: AnyTeam[], cal: JCalendar): void {
    if (this.config.participantsNumber !== participants.length) {
      throw new Error(`cantidad de tms incorrecta:
      presentados: ${participants.length} y se esperaban: ${this.config.participantsNumber}`);
    }
    // verificar que no se repitan
    // assign participants and table items
    participants.forEach((team: AnyTeam, idx: number) => {
      this.participants.set(idx + 1, team);
    })

    this.createChildren(cal);
  }
  abstract createChildren(cal: JCalendar): void;

  /**
   * Calcula los valores de la tabla para cada equipo a partir de los resultados de los partidos.
   * Usa el ISportProfile para crear los items y actualizar las estadísticas.
   */
  calcTableValues(ttms: TypeTableMatchState): AnyTeamTableItem[] {
    const out: AnyTeamTableItem[] = [];
    this.participants.forEach((team: AnyTeam) => out.push(this._sportProfile.createTableItem(team, this.info.id)));

    const matchConditionFunc = BaseStage.getTableCondition(ttms);
  
    this.matches.forEach((m) => {
      if (matchConditionFunc(m) && !!m.result) {
        let homeTTI = out.find(t => t.team.id === m.homeTeam.id);
        let awayTTI = out.find(t => t.team.id === m.awayTeam.id);
  
        if (homeTTI && awayTTI) {
          this._sportProfile.updateTableFromResult(homeTTI, m.result.getResultInfo());
          this._sportProfile.updateTableFromResult(awayTTI, m.result.getResultInfo());
        } else {
          throw new Error(`non finded
          En BaseStage.calcTableValues`);
        }
      }
    })
  
    return out;
  }

  /**
   * 
   * @param ttms 
   */
  static getTableCondition(ttms: TypeTableMatchState): (m: AnyMatch) => boolean {
    switch (ttms) {
      case 'partial':
        return (m => m.state === 'finished' || m.state === 'playing');
      case 'finished':
        return (m => m.state === 'finished');
      default:
        throw new Error('asdfghdhgf');
    }
  }
}
