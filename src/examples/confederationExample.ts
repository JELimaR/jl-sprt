import { createRandomSource } from "jl-sprt-core";
import { JCalendar, JDateTime } from "jl-calendar";
import { createGSG, TInitialCreator, TPhaseCreator } from "../JSportModule/GeneralStageGraph/GSGCreators";
import { ITournamentFromGSGData } from "../JSportModule/GeneralStageGraph/tournamentFromGSG";
import { IGenericRankItem, Ranking } from "../JSportModule/Ranking";
import { SimulationContext } from "../Tournament/SimulationContext";
import { Tournament } from "../Tournament/Tournament";
import { teamsAssign } from "../Tournament/teamsAssign";
import { FootballProfile, AmericanFootballProfile, VolleyballProfile } from "jl-sprt-match";
import { AdvanceAll } from '../Tournament/Advance';
import { getFederationRankings } from "./graphData01";

/**
 * confederationExample — dos torneos de CONFEDERACIÓN acoplados
 * (tipo Champions League + Europa League).
 *
 * TORNEO A ("Champions"): fase de grupos de 32 (8 grupos de 4).
 *   - Su ranking de salida (rs_) ordena por posición de grupo:
 *       pos 1..8 = 1ros, 9..16 = 2dos, 17..24 = 3ros, 25..32 = 4tos.
 *   - Los TERCEROS de A (posiciones 17..24) "bajan" al Torneo B.
 *
 * TORNEO B ("Europa"): ranking inicial de 40 equipos:
 *   - 8 = los 3ros de A (NO se conocen al inicio; son placeholders que
 *         referencian rs_<grupoA> pos 17..24, resueltos just-in-time por el store).
 *   - 32 = clasificados de las federaciones (van a la fase de grupos de B).
 *
 *   Flujo de B:
 *     Fase grupos de B (32 -> 8 grupos de 4).
 *     Cruce: 3ros de A (8) vs 2dos de grupo de B (8) -> 8 ganadores.
 *     Octavos: ganadores del cruce (8) vs 1ros de grupo de B (8).
 *     ... (para el ejemplo llegamos hasta octavos).
 *
 * DÓNDE SE UBICAN LOS 8 ENTRANTES EN LA LISTA (rankGroupNumbers: [8, 32])
 * ----------------------------------------------------------------------
 * CLAVE: el ruteo del GSG es POSICIONAL y CONSECUTIVO. Cada stage toma un bloque
 * CONTIGUO de la lista ordenada de rank groups. Lo único que determina qué grupos
 * caen juntos en un stage es su POSICIÓN en la lista (no su identidad ni su
 * "mérito deportivo").
 *
 * Los 8 entrantes (3ros de A) NO juegan la fase de grupos de B: la saltean (de
 * hecho, al crear B ni siquiera se sabe quiénes son).
 *
 * RAZÓN 1 — van ARRIBA para que el RESTO quede contiguo. Si los 8 entrantes no
 * estuvieran agrupados en su propio rank group inicial arriba ([8, 32]), los 32
 * que sí van a grupos NO formarían un bloque contiguo consumible por el stage de
 * grupos de B. Ponerlos arriba (y juntos) es lo que deja a los demás en orden
 * continuo para crear los stages de la fase 1.
 *
 * RAZÓN 2 — luego se REORDENA para el cruce. Tras la fase de grupos de B, la lista
 * queda [3rosA, 1rosB, 2dosB, ...]. Los 3ros de A deben cruzar con los 2dos de B,
 * pero 3rosA (idx0) y 2dosB (idx2) no son adyacentes. Un reOrder intercambia
 * (3rosA, 1rosB) dejando [1rosB, 3rosA, 2dosB, ...]: ahora 3rosA queda contiguo a
 * 2dosB (listo para el cruce) y 1rosB queda primero (listo para los octavos).
 *
 * El emparejamiento NO se logra por "jerarquía deportiva", sino REORDENANDO la
 * lista para que el bloque contiguo que consume el cruce sea el correcto. Para eso
 * está el ReOrderStageNode (abajo se detalla el intercambio).
 *
 * ESTADO: FUNCIONAL. Tanto A como B se ejecutan end-to-end en un mismo
 * SimulationContext. El Torneo B usa `teamsAssign` (resolución diferida): sus 8
 * entrantes (los 3ros de A) NO se conocen al crearlo, pero se resuelven solos
 * cuando la fase de grupos de A termina y escribe su `rs_` en el store. El
 * `ReOrderStageNode` reacomoda esos entrantes en la lista para que el cruce los
 * tome junto a los 2dos de B. Ver docs/plans/COUPLED_TOURNAMENTS.md.
 */

const SEASON = 1990;
const A_GROUP_STAGE_ID = 'confedA_p01_s01'; // <tournamentId>_p01_s01 (lo arma createGSG)

// =============================================================================
// TORNEO A — Champions COMPLETO: grupos de 32 -> eliminatoria (octavos a semis
// en UN solo playoff de 3 rondas, ida/vuelta) -> final (estadio neutral, fase
// aparte por ser partido único).
//
// Orden de rank groups tras la fase de grupos (8 grupos de 4):
//   [1ros(8), 2dos(8), 3ros(8), 4tos(8)].
//   - 1ros + 2dos (16) avanzan a la fase eliminatoria.
//   - 3ros (8) "bajarían" al Torneo B (acá se arrastran a FIN como rama aparte).
//   - 4tos (8) eliminados (se arrastran a FIN).
//
// CLAVE: un playoff con value:3 (roundsNumber=3) sobre 16 equipos hace octavos,
// cuartos y semis en un SOLO stage. Su getRanksGroupNumbers da [2,2,4,8]:
//   [finalistas(2), perdedores_semi(2), perdedores_cuartos(4), perdedores_octavos(8)].
// Los 2 finalistas van a la final (fase aparte, neutral). No hace falta una fase
// por ronda: un playoff ya encadena sus rondas internamente.
//
// Cada rama que no avanza se arrastra con `transfer` hasta el FinalNode (principio:
// toda rama se cierra explícitamente, no queda colgada).
// =============================================================================
function buildTournamentA(): ITournamentFromGSGData {
  const iniCreator: TInitialCreator = {
    tournamentId: 'confedA',
    qualyrankList: championsQualyList(), // 32 mejores de las federaciones
    rankGroupNumbers: [32],
  };

  const phaseArr: TPhaseCreator[] = [
    // Fase 1: grupos. Produce [1ros(8), 2dos(8), 3ros(8), 4tos(8)].
    { id: 1, stages: [{ count: 1, stage: { type: 'group', value: 8, opt: 'h&a' } }] },

    // Fase 2: ELIMINATORIA (octavos->cuartos->semis) en un playoff de 3 rondas h&a.
    // 1ros+2dos (16) al playoff; 3ros y 4tos se arrastran.
    // Consume [1ros, 2dos, 3ros, 4tos]. playoff count2 value3 -> 4 RG:
    //   [finalistas(2), perd_semi(2), perd_cuartos(4), perd_octavos(8)].
    // Produce [finalistas(2), perd_semi(2), perd_cuartos(4), perd_octavos(8), 3ros(8), 4tos(8)].
    {
      id: 2,
      stages: [
        { count: 2, stage: { type: 'playoff', value: 3, opt: 'h&a' } }, // 1ros+2dos (16)
        { count: 1, stage: { type: 'transfer' } }, // 3ros (bajarían a B / eliminados)
        { count: 1, stage: { type: 'transfer' } }, // 4tos (eliminados)
      ],
    },

    // Fase 3: FINAL en estadio NEUTRAL (partido único). Los 2 finalistas juegan la
    // final; el resto se arrastra al FinalNode.
    // Consume [finalistas, perd_semi, perd_cuartos, perd_octavos, 3ros, 4tos].
    {
      id: 3,
      stages: [
        { count: 1, stage: { type: 'playoff', value: 1, opt: 'neutral' } }, // FINAL (2 -> campeón)
        { count: 1, stage: { type: 'transfer' } }, // perd_semi
        { count: 1, stage: { type: 'transfer' } }, // perd_cuartos
        { count: 1, stage: { type: 'transfer' } }, // perd_octavos
        { count: 1, stage: { type: 'transfer' } }, // 3ros
        { count: 1, stage: { type: 'transfer' } }, // 4tos
      ],
    },
  ];

  // Fechas reales por fase: grupos=6, eliminatoria(3 rondas h&a)=6, final(neutral)=1
  //  ->  total 13 fechas.
  return {
    name: 'Confed A - Champions',
    gsgData: { initialCreator: iniCreator, phaseArr },
    matchList: [10, 12, 14, 16, 18, 20, /*elim*/ 26, 28, 34, 36, 42, 44, /*final*/ 50],
    schedList: [8, 8, 8, 8, 8, 8, /*elim*/ 22, 22, 30, 30, 38, 38, /*final*/ 46],
    qualyRules: [],
  };
}

// =============================================================================
// TORNEO B — 40 equipos (8 entrantes de A + 32 de grupos), multi-fase
// =============================================================================
function buildTournamentB(): ITournamentFromGSGData {
  const iniCreator: TInitialCreator = {
    tournamentId: 'confedB',
    qualyrankList: europaQualyList(), // 8 (3ros de A, arriba) + 32 (federaciones)
    rankGroupNumbers: [8, 32],         // [entrantesA(8), grupos(32)]
  };

  // Recordá el orden de rank groups que produce un StageGroup 8x4:
  //   [1ros(8), 2dos(8), 3ros(8), 4tos(8)]
  const phaseArr: TPhaseCreator[] = [
    // --- Fase 1: la fase de grupos de B; los entrantes esperan (transfer).
    // Consume 2 RG del INI: [entrantesA(8), grupos(32)].
    // Produce: [entrantesA(8), 1rosB(8), 2dosB(8), 3rosB(8), 4tosB(8)] (5 RG).
    {
      id: 1,
      stages: [
        { count: 1, stage: { type: 'transfer' } },              // entrantesA esperan
        { count: 1, stage: { type: 'group', value: 8, opt: 'h&a' } }, // 32 -> 8 grupos de 4
      ],
    },

    // --- Fase 2: REORDEN. Intercambia el par (entrantesA, 1rosB).
    // Consume 5: [entrantesA, 1rosB, 2dosB, 3rosB, 4tosB].
    // reOrder sobre (entrantesA,1rosB) -> (1rosB,entrantesA).
    // Produce: [1rosB(8), entrantesA(8), 2dosB(8), 3rosB(8), 4tosB(8)].
    //
    // POR QUÉ ESTE INTERCAMBIO (es ESTRUCTURAL, por el consumo consecutivo):
    //   Antes:    3rosA  1rosB  2dosB   (entrantesA = 3rosA)
    //   Después:  1rosB  3rosA  2dosB
    //
    // El cruce que sigue (Fase 3) debe emparejar entrantesA (3rosA) con 2dosB. Pero
    // el consumo de rank groups es CONSECUTIVO: un stage toma un bloque contiguo de
    // la lista. En la lista actual [3rosA, 1rosB, 2dosB, ...], 3rosA (idx0) y 2dosB
    // (idx2) NO son adyacentes: 1rosB está en el medio. Para que el playoff del
    // cruce pueda tomarlos juntos, hay que REACOMODAR la lista.
    // El reOrder intercambia (3rosA, 1rosB) -> deja [1rosB, 3rosA, 2dosB, ...]:
    // ahora 3rosA (idx1) queda ADYACENTE a 2dosB (idx2), que es exactamente lo que
    // el cruce consumirá. Como beneficio, 1rosB queda primero, listo para
    // engancharse después con los ganadores del cruce (Fase 4) sin otro reOrder.
    // No es "poner a 1rosB arriba por mérito": es alinear el orden de la lista con
    // el consumo consecutivo posterior.
    {
      id: 2,
      stages: [
        { count: 2, stage: { type: 'reOrder', value: 0 } }, // (entrantesA,1rosB) -> (1rosB,entrantesA)
        { count: 1, stage: { type: 'transfer' } },   // 2dosB
        { count: 1, stage: { type: 'transfer' } },   // 3rosB
        { count: 1, stage: { type: 'transfer' } },   // 4tosB
      ],
    },

    // --- Fase 3: EL CRUCE. entrantesA + 2dosB (adyacentes) en un playoff.
    // Consume 5: [1rosB, entrantesA, 2dosB, 3rosB, 4tosB].
    // 1rosB esperan (transfer); entrantesA + 2dosB (16) al playoff.
    // playoff count2 (16 teams, 1 ronda h&a) -> [ganadores(8), perdedores(8)].
    // Produce: [1rosB(8), ganadores(8), perdedores(8), 3rosB(8), 4tosB(8)].
    {
      id: 3,
      stages: [
        { count: 1, stage: { type: 'transfer' } }, // 1rosB (esperan a octavos)
        { count: 2, stage: { type: 'playoff', value: 1, opt: 'h&a' } }, // entrantesA vs 2dosB
        { count: 1, stage: { type: 'transfer' } }, // 3rosB (eliminados, se arrastran a FIN)
        { count: 1, stage: { type: 'transfer' } }, // 4tosB (eliminados)
      ],
    },

    // --- Fase 4: ELIMINATORIA (octavos->cuartos->semis) en un playoff de 3 rondas.
    // Tras el cruce, 1rosB (idx0) y ganadores (idx1) ya quedan ADYACENTES, así que
    // NO hace falta un reOrder extra: van directo al playoff. (Este es el pago del
    // reOrder de la Fase 2: dejó 1rosB arriba, listos para engancharse con los
    // ganadores del cruce.)
    // Consume 5: [1rosB, ganadores, perdedores, 3rosB, 4tosB].
    // playoff count2 value3 (16 teams) -> 4 RG:
    //   [finalistas(2), perd_semi(2), perd_cuartos(4), perd_octavos(8)].
    // Produce: [finalistas(2), perd_semi(2), perd_cuartos(4), perd_octavos(8),
    //           perdedores_cruce(8), 3rosB(8), 4tosB(8)] (7 RG).
    {
      id: 4,
      stages: [
        { count: 2, stage: { type: 'playoff', value: 3, opt: 'h&a' } }, // 1rosB vs ganadores (16)
        { count: 1, stage: { type: 'transfer' } }, // perdedores del cruce
        { count: 1, stage: { type: 'transfer' } }, // 3rosB
        { count: 1, stage: { type: 'transfer' } }, // 4tosB
      ],
    },

    // --- Fase 5: FINAL de B en estadio NEUTRAL (partido único).
    // Los 2 finalistas juegan la final; el resto se arrastra al FinalNode.
    // Consume 7: [finalistas, perd_semi, perd_cuartos, perd_octavos, perd_cruce, 3rosB, 4tosB].
    {
      id: 5,
      stages: [
        { count: 1, stage: { type: 'playoff', value: 1, opt: 'neutral' } }, // FINAL (2 -> campeón de B)
        { count: 1, stage: { type: 'transfer' } }, // perd_semi
        { count: 1, stage: { type: 'transfer' } }, // perd_cuartos
        { count: 1, stage: { type: 'transfer' } }, // perd_octavos
        { count: 1, stage: { type: 'transfer' } }, // perdedores del cruce
        { count: 1, stage: { type: 'transfer' } }, // 3rosB
        { count: 1, stage: { type: 'transfer' } }, // 4tosB
      ],
    },
  ];

  // Fechas (fases reales): grupos=6, cruce(h&a)=2, eliminatoria(3 rondas h&a)=6,
  // final(neutral)=1. La fase de reorden (Fase 2) ocupa 0 fechas.
  // Total fechas reales = 6 + 2 + 6 + 1 = 15. La fase de grupos de B empieza
  // DESPUÉS de que termine la de A (hw 20).
  return {
    name: 'Confed B - Europa',
    gsgData: { initialCreator: iniCreator, phaseArr },
    matchList: [30, 32, 34, 36, 38, 40, /*cruce*/ 46, 48, /*elim*/ 54, 56, 62, 64, 70, 72, /*final*/ 78],
    schedList: [28, 28, 28, 28, 28, 28, /*cruce*/ 42, 42, /*elim*/ 50, 50, 58, 58, 66, 66, /*final*/ 74],
    qualyRules: [],
  };
}

// =============================================================================
// Listas de clasificados iniciales
// =============================================================================

/** 32 mejores para A: 1ros y 2dos de las federaciones (+ 3ros de las 4 primeras). */
function championsQualyList(): IGenericRankItem[] {
  const out: IGenericRankItem[] = [];
  for (let f = 1; f <= 14; f++) out.push({ origin: `fr_F${String(f).padStart(3, '0')}`, pos: 1 });
  for (let f = 1; f <= 14; f++) out.push({ origin: `fr_F${String(f).padStart(3, '0')}`, pos: 2 });
  for (let f = 1; f <= 4; f++) out.push({ origin: `fr_F${String(f).padStart(3, '0')}`, pos: 3 });
  return out;
}

/**
 * 40 para B, EN ORDEN (rankGroupNumbers [8, 32]):
 *   - primeros 8 = los 3ros de A (origin rs_<grupoA> pos 17..24). Van ARRIBA.
 *   - siguientes 32 = clasificados de federaciones que van a la fase de grupos.
 */
function europaQualyList(): IGenericRankItem[] {
  const out: IGenericRankItem[] = [];

  // 8 entrantes: los 3ros de la fase de grupos de A (posiciones 17..24 de su rs_).
  // Son placeholders: se resuelven cuando la fase de grupos de A termina.
  for (let pos = 17; pos <= 24; pos++) {
    out.push({ origin: `rs_${A_GROUP_STAGE_ID}`, pos });
  }

  // 32 de federaciones para la fase de grupos de B (posiciones más bajas que las de A).
  // 4tos..7mos de F001..F008 = 32 (no coinciden con los equipos de A).
  for (let pos = 4; pos <= 7; pos++) {
    for (let f = 1; f <= 8; f++) out.push({ origin: `fr_F${String(f).padStart(3, '0')}`, pos });
  }

  return out;
}

// =============================================================================
// Runner
// =============================================================================
export function confederationExample() {
  console.log('-------------------- confederation example --------------------');

  // Un único contexto: MISMO calendario y MISMO store para ambos torneos.
  const cal = JCalendar.createFromYear(SEASON);
  const ctx = new SimulationContext(cal, createRandomSource('confederationExample'));

  // 1) Sembrar rankings de federación (fr_F001..fr_F014).
  getFederationRankings(14).forEach((franking: Ranking) => ctx.store.set(franking.context, franking));

  // 2) Construir el Torneo A (funcional).
  const dataA = buildTournamentA();

  // 3) Torneo A: se crea, se asignan equipos y se juega normalmente. Sus orígenes
  //    (fr_) ya están en el store, así que teamsAssign resuelve de una.
  const tournamentA = Tournament.create({ id: 'confedA', season: SEASON }, dataA, ctx, new FootballProfile());
  // const tournamentA = Tournament.create({ id: 'confedA', season: SEASON }, dataA, ctx, new AmericanFootballProfile());
  // const tournamentA = Tournament.create({ id: 'confedA', season: SEASON }, dataA, ctx, new VolleyballProfile());
  teamsAssign(tournamentA, ctx);

  // 4) Torneo B: AHORA es ejecutable. Su ranking inicial de 40 incluye 8 entrantes
  //    (los 3ros de A) que aún no existen al crearlo. Usamos teamsAssign (resolución
  //    diferida): los 32 orígenes fr_ se resuelven ya; los 8 rs_<grupoA> quedan
  //    pendientes y se completan cuando la fase de grupos de A termine (su
  //    Event_StageEnd escribe rs_<grupoA> en el store). Ver RUNTIME_VALIDATIONS.md.
  //    IMPORTANTE: crear B y llamar teamsAssign ANTES de avanzar el calendario, para
  //    que la suscripción quede registrada antes de que A escriba su rs_.
  const dataB = buildTournamentB();
  const tournamentB = Tournament.create({ id: 'confedB', season: SEASON }, dataB, ctx, new FootballProfile());
  // const tournamentB = Tournament.create({ id: 'confedB', season: SEASON }, dataB, ctx, new AmericanFootballProfile());
  // const tournamentB = Tournament.create({ id: 'confedB', season: SEASON }, dataB, ctx, new VolleyballProfile());
  teamsAssign(tournamentB, ctx);

  // 5) Avanzar el calendario: se juegan A y B, en orden temporal. Cuando termina la
  //    fase de grupos de A, se resuelve el ini_ de B y arrancan sus stages.
  AdvanceAll(cal);

  // 6) Resultados de A y los 3ros que "bajaron" a B.
  const rsA = ctx.store.get(`rs_${A_GROUP_STAGE_ID}`);
  if (rsA) {
    console.log('\nRanking de salida de la fase de grupos de A:');
    console.table(rsA.getRankTable().map((ri) => ({ pos: ri.pos, team: ri.team.id })));
    console.log('\nLos 3ros de A (posiciones 17..24) que bajaron al Torneo B:');
    console.table(
      rsA.getRankTable().filter((ri) => ri.pos >= 17 && ri.pos <= 24).map((ri) => ({ pos: ri.pos, team: ri.team.id }))
    );
  }

  console.log('\nRanking final de A:');
  console.table(tournamentA.getRelativeRank().getRankTable().map((ri) => ({ pos: ri.pos, team: ri.team.id })));

  console.log('\nRanking final de B (Europa):');
  console.table(tournamentB.getRelativeRank().getRankTable().map((ri) => ({ pos: ri.pos, team: ri.team.id })));
}
