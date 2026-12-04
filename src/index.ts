// ============================================================================
// JSport Library - Public API Exports
// ============================================================================

// Calendar (re-exported from the jl-calendar package)
export {
  JCalendar,
  JDateTime,
  JDate,
  JTime,
  DateToString,
  JEvent,
  JInstantEvent,
  JDurativeEvent,
  DAYSPERYEAR,
  WEEKSPERYEAR,
  MONTHPERYEAR,
  DAYSPERWEEK,
  DAYSPERODDMONTH,
  DAYSPEREVENMONTH,
  INTERVSPERDAY,
  monthsOfYearNames,
  daysOfWeekNames,
} from 'jl-calendar';
export type {
  IJDTCreator,
  TypeHalfWeekOfYear,
  TypeIntervalOfDay,
  IJEventInfo,
  IEventResolution,
  JEventStatus,
  JEventLifecycle,
  TickResult,
  IJDate,
  IJTime,
  IJDateTime,
} from 'jl-calendar';

// Ranking
export { Ranking } from './JSportModule/Ranking/Ranking';
export type { TypeRanking } from './JSportModule/Ranking/Ranking';
export type { IGenericRankItem, IRankItem, TypeTableMatchState, IRankingMetadata, TypeRankingGenerator, TypeRankedEntity } from './JSportModule/Ranking/interfaces';
export { RankingStore } from './JSportModule/Ranking/RankingStore';
export type { RankingStoreListener } from './JSportModule/Ranking/RankingStore';

// Tournament
export { Tournament } from './Tournament/Tournament';
export { Phase } from './Tournament/Phase';
export { SimulationContext, createSimulationContext } from './Tournament/SimulationContext';
export { TournamentConfigStore } from './Tournament/TournamentConfigStore';
export { teamsAssign } from './Tournament/teamsAssign';

// Stages
export { Stage } from './Tournament/Stage/Stage';
export type { TGS } from './Tournament/Stage/Stage';
export { StageGroup } from './Tournament/Stage/StageGroup/StageGroup';
export { StagePlayoff } from './Tournament/Stage/StagePlayoff/StagePlayoff';
export { League } from './Tournament/Stage/StageGroup/League/League';
export { Turn } from './Tournament/Stage/StageGroup/League/Turn';
export type { ITurnInfo } from './Tournament/Stage/StageGroup/League/Turn';
export { SingleElimination } from './Tournament/Stage/StagePlayoff/SingleElimination/SingleElimination';
export { Round } from './Tournament/Stage/StagePlayoff/SingleElimination/Round';
export type { IRoundInfo } from './Tournament/Stage/StagePlayoff/SingleElimination/Round';

// Eventos concretos (necesarios para discriminar eventos del calendario).
// WARNING: exponer estas clases para hacer `instanceof` es un workaround temporal.
// La solución definitiva es un contrato kind/label en el JEvent base (ver docs/BUGS.md).
export { Event_StageStart } from './Tournament/Stage/Event_StageStart';
export { Event_StageEnd } from './Tournament/Stage/Event_StageEnd';
export { Event_ScheduleOfTurnMatches } from './Tournament/Stage/StageGroup/League/Event_ScheduleOfTurnMatches';
export { JEventMatch } from './Tournament/Stage/Match/EventMatch';

// Data & Config types
export type {
  IElementInfo,
  ITournamentConfig,
  IPhaseConfig,
  IStageConfig,
  IStageGroupConfig,
  IStagePlayoffConfig,
  IBaseStageConfig,
  ILeagueConfig,
  ISingleEliminationConfig,
  TQualyCondition,
} from './JSportModule/data/elementsConfig';

// API & Server
export { SportAPIController } from './JSportModule/SportAPI';
export type { ISportFactory, IEntityController, IElementController, ISportAPIController, IPaginationData, ITeamEntityDTO } from './JSportModule/apiInterfaces';
export { SportServerAPI } from './JSportServerModule';

// País (polity) como proceso externo: economía, demografía y eventos bisagra.
export { Polity, backcastMunicipalities, parseMunicipalitiesCsv, DEFAULT_REGIME } from './World/Polity/Polity';
export type { IMunicipalityRecord, IMunicipality, IPolityIndicators, IPolityEventRecord, IPolityOptions } from './World/Polity/Polity';
export { HINGE_EVENT_TYPES } from './World/Polity/hingeEvents';

// Estado de cada deporte en cada país (su época).
export { SportState, PRACTICES, defaultSportEraProfile } from './World/Sport/SportState';
export type { PracticeId, ISportEraProfile, ISportStateOptions, ISportStateRecord } from './World/Sport/SportState';
export { formationEraOf } from './World/Sport/formationEra';
export { DIFFUSION_PARAMS, leisureOf, sportMoney, practiceGate, adoptionHazard, diffuseShare } from './World/Sport/practiceDiffusion';
export {
  PRACTICE_COST, BASE_OPERATIONS, OPERATIONS_FLOOR, facilitiesOf, institutionFormationEra, institutionAdoptionProbability, budgetSharesOf,
  practicesCost, affordablePractices,
} from './World/Management/practices';
export { PRACTICE_DECIDER } from './World/Management/practiceDecider';
export { PLAYER_CONTRACTS, offeredContractLength, contractWeightOf, playerSalary, releaseCost, type IPlayerContract } from './World/Management/PlayerContracts';
export { PLAYER_BELIEFS, updateBelief, beliefFromSigning, beliefDrift, priorWeight, matchExposure, readingBias, DevelopmentTable, type IPlayerBelief, type ISeasonObservation } from './World/Management/PlayerBeliefs';
export { Evaluator, directorEvaluator, EVALUATION, type IEvaluatorProfile, type IEvaluationSource, type ICapacityObservation, type EvaluatorRole, type EvaluationDetail } from './World/Evaluation/Evaluator';
export { Press, PRESS, pressProfile, pressOverall, pressUpdate, pressHearsay, hypeOf } from './World/Evaluation/Press';
export { CHEMISTRY_POINTS, chemistryValue } from './World/Evaluation/Chemistry';
export {
  COACH_MARKET, COACH_DISMISSAL, coachQuality, drawCoach, coachCandidates, estimateCoach, contractLengthOf, coachAge,
  positionValue, coachSalary, updateCoachEvaluation, attributedSurprise, projectPlanOf, projectExpectation, dismissalThreshold, expectedPerformance,
  type ICoach, type ICoachTenure, type IInstitutionProject,
} from './World/Management/Coaches';
export {
  COACH_DECIDER, coachDecider, proposeCoachDecisions, proposeMidSeasonCoachDecisions, estimatedSeniorStrength,
  type ICoachShortlistEntry, type IRenewCoachAction, type IReleaseCoachAction, type ISearchCoachAction, type ISetProjectAction, type CoachAction,
} from './World/Management/coachDecider';
export {
  MEDIA_PARAMS, MEDIA_VISIBILITY, MEDIA_SALIENCE, initialAmbience, updateAmbience, pressureOf, playerHype, mediaBias, signingBiasOf,
  type IAmbience,
} from './World/Management/mediaAmbience';
export { planSquads, squadPlanParamsOf, combinedEstimate, levelFromSpending, DEFAULT_SQUAD_PLAN_PARAMS } from './World/Management/Squads';
export type { ISquadPlan, ISquadPlanParams, ISquadPlayerView } from './World/Management/Squads';
export { simulateManagedClub, DEFAULT_MANAGED_CLUB_OPTIONS } from './World/Validation/managedClubSimulation';
export type { IManagedClubOptions, IManagedSeasonRecord } from './World/Validation/managedClubSimulation';
export { proposeSquadRenewal, applySquadRenewal, SQUAD_RENEWAL_DECIDER, squadRenewalDecider, observeInstitutionPlayers, matchMinutesOf } from './World/Management/squadRenewal';
export type { ISquadRenewalAction, ISquadRenewalRecord } from './World/Management/squadRenewal';
export {
  BUDGET_ITEMS, DEFAULT_BUDGET_SHARES, ECONOMY_PARAMS, attraction, updateReputation, spendShare, followerTargets,
  defaultBudgetTotal, spendingLimit, runSeasonEconomy,
} from './World/Management/Economy';
export type {
  BudgetItem, IBudget, IReputation, IInstitutionEconomyState, IEconomyMarket, IEconomyEntry, IEconomyRecord,
} from './World/Management/Economy';
export {
  TECHNOLOGY_AXES, TECHNOLOGY_MILESTONES, worldTechnology, milestoneLevel, diffusionRate, diffuse, initialAccess,
  informationAccessOf, scoutingRangeOf, practiceAllowed,
} from './World/Technology/technology';
export type { TechnologyAxis, ITechnologyLevels, ITechnologyMilestone, ScoutingRange } from './World/Technology/technology';

// Gestión entre temporadas: decisores y acciones.
export { PASSIVE_DECIDER, combineDeciders } from './World/Management/SeasonDecision';
export type { IManagementAction, IInstitutionSeasonContext, IMidSeasonContext, IInstitutionDecider, ManagementActionHandler, IManagementRecord, SeasonPhase, IInstitutionManagement } from './World/Management/SeasonDecision';
export { DIRECTOR_CAPACITIES, PLAYER_FAMILIES, drawDirector, directorAge, evaluationNoise, judgmentBias, estimateCapacity, sportingDecisionMaker } from './World/Management/Directors';
export type { DirectorRole, DirectorCapacity, PlayerFamily, IDirector, IDirectorJudgment, IDirectorPersonality, IDirectorTenure, IDirectorDrawOptions, IPlayerObservation } from './World/Management/Directors';
export type { IPolityRegime, IHingeEventType, IHingeEffect } from './World/Polity/hingeEvents';
// ElementController DTOs (contrato de la API de simulaciones de torneo).
export type {
  IDateTimeDTO,
  MatchStateDTO,
  SetScoreDTO,
  MatchWinnerDTO,
  IMatchDTO,
  IMatchTeamKitDTO,
  IStandingRowDTO,
  EventKindDTO,
  ICalendarEventDTO,
  ISimulationStateDTO,
  ISimpleLeagueTeamInput,
  ICreateSimpleLeagueInput,
  ICreateCupInput,
  ISimulationRef,
  IAdvanceResultDTO,
  FixtureParticipantRefDTO,
  IFixtureSlotDTO,
  ITeamDTO,
  ITeamTournamentDTO,
} from './JSportModule/elementInterfaces';

// GeneralStageGraph
export { GeneralStageGraph } from './JSportModule/GeneralStageGraph/GeneralStageGraph';
export { createGSG } from './JSportModule/GeneralStageGraph/GSGCreators';
export type { TInitialCreator, TPhaseCreator } from './JSportModule/GeneralStageGraph/GSGCreators';
export { tournamentFromGSG } from './JSportModule/GeneralStageGraph/tournamentFromGSG';
export { createStandardGSGDataFromNParticipants } from './JSportModule/GeneralStageGraph/createStandardGSGDataFromNParticipants';
export type { ITournamentFromGSGData } from './JSportModule/GeneralStageGraph/tournamentFromGSG';

// Entities
export { Institution } from './JSportModule/data/Entities/Institution';
export type { IInstitutionData, IInstitutionCreator } from './JSportModule/data/Entities/Institution';
export { Federation } from './JSportModule/data/Entities/Federation';
export type { IFederationData, IFederationCreator } from './JSportModule/data/Entities/Federation';
export { Confederation } from './JSportModule/data/Entities/Confederation';
export type { IConfederationData } from './JSportModule/data/Entities/Confederation';

// Kits: identidad cromática y equipaciones (generación, validación, choques)
export {
  KIT_PALETTE, SPECIAL_KIT_PALETTE, KIT_PARAMS, SHIRT_PATTERNS, COLLAR_TYPES, KIT_WHITE, KIT_BLACK,
  isHexColor, relativeLuminance, contrastRatio, readableTextColor, deltaE,
  shirtDominant, webColorsOf,
  assertIdentity, assertKitDesign, assertKitSet,
  kitDesignToData, kitDesignFromData, kitSetToData, kitSetFromData,
  generateIdentity, generateInstitutionKits,
  selectMatchKits,
} from './JSportModule/data/Entities/Kits';
export type {
  HexColor, ShirtPattern, CollarType, IShirtDesign, IShortsDesign, ISocksDesign, IKitDesign, IKitSet,
  IInstitutionIdentity, IInstitutionKits, IWebColors, IPaletteColor, IKitParams,
  IKitData, IKitSetData, IMatchKitChoice, IMatchKitsSelection,
} from './JSportModule/data/Entities/Kits';

// Geographic Entities
export { Continent, Country, Town } from './JSportModule/data/Entities/GeogEntity';
export type { IContinentData, ICountryData, ITownData } from './JSportModule/data/Entities/GeogEntity';

// Example data (useful for seeding)
export { getContinentData, getCountriesData, getTownsData } from './examples/APIExample/geogData';
export { getInstitutionsData, getFederationData, getConfederationData } from './examples/APIExample/entitiesData';

// Profiles & Sports (re-exported from jl-sprt-match)
export { ProfilesFactory, SPORTS } from 'jl-sprt-match';
export type { TSport, IFootballScore, IVolleyballScore, IAmericanFootballScore, TSupportedMatchScore } from 'jl-sprt-match';

// Core (jl-sprt-core) — superficie PÚBLICA mínima.
//
// Solo se reexporta lo que el consumidor (frontend / API) necesita como contrato de
// CONSTRUCCIÓN o LECTURA. Las clases abstractas internas del dominio de core
// (A_Match, A_MatchPlay, A_Result, A_Serie, A_Team, A_TeamRoster, A_TeamTableItem,
// Person) y sus tipos de implementación (IMatchCreationInfo, IResultInfo, MatchContext,
// TMatchScore, etc.) NO se exponen: con el ElementController devolviendo DTOs, el front
// ya no instancia ni manipula esas clases. Quien las necesite las importa de
// 'jl-sprt-core' directamente. (Ver docs/plans/API_CONTROLLERS.md §3 y §5.)
export {
  CATEGORIES,
  getCategoryList,
  // Azar reproducible: SimulationContext y SportWorld se crean con una semilla/fuente.
  createRandomSource,
  // Contrato de equipaciones de un deporte (lo usan el visualizador y la app).
  fieldKitSlots,
  specialKitSlotsByPosition,
  requiredKitSlotIds,
} from 'jl-sprt-core';
export type {
  IRandomSource,
  IKitSpec,
  IKitSlotSpec,
  KitGarment,
  KitRole,
  KitContrastTarget,
  AnyMatch,
  AnyTeam,
  ITeamCreator,
  AnySportProfile,
  AnyTeamTableItem,
  arr2,
  TypeBaseStageOption,
  TypeCategory,
  TypeCategoryList,
} from 'jl-sprt-core';

// ============================================================================
// Examples runner - solo se ejecuta si este archivo se corre directamente
// ============================================================================

import { APIExample } from './examples/APIExample';
import { baseStageExample } from './examples/baseStageExample';
import { volleyBaseStageExample } from './examples/volleyBaseStageExample';
import { americanFootballBaseStageExample } from './examples/americanFootballBaseStageExample';
import { handballBaseStageExample } from './examples/handballBaseStageExample';
import { fede_inst_Example } from './examples/fede_inst_Example';
// import {graphExample} from './examples/graphExample';
import { specialStageGroupExample } from './examples/specialStageGroupExample';
import { stageExample01 } from './examples/stageExample01';
import { stageExample02 } from './examples/stageExample02';
import { stageExample03 } from './examples/stageExample03';
import { stageLeagueExample } from './examples/stageLeagueExample';
import { systemExample_01 } from './examples/systemExample_01';
import { confederationExample } from './examples/confederationExample';

/**
 * Ejecuta un ejemplo específico.
 * Descomenta el que quieras probar y ejecuta con `npm start`.
 */
function runExamples() {
  baseStageExample();
  // volleyBaseStageExample();
  // americanFootballBaseStageExample();
  // handballBaseStageExample();
  // stageExample01();
  // stageExample02();
  // stageLeagueExample();
  // specialStageGroupExample();
  // stageExample03();
  // graphExample();
  // systemExample_01();
  // fede_inst_Example();
  // confederationExample();
  // APIExample();
}

// Se ejecuta solo si se invoca directamente (npm start / node dist/index.js)
if (require.main === module) {
  runExamples();

  const formatMemoryUsage = (data: number) => `${Math.round(data / 1024 / 1024 * 100) / 100} MB`;
  const memoryData = process.memoryUsage();
  console.log({
    rss: `${formatMemoryUsage(memoryData.rss)} -> Resident Set Size`,
    heapTotal: `${formatMemoryUsage(memoryData.heapTotal)} -> total heap`,
    heapUsed: `${formatMemoryUsage(memoryData.heapUsed)} -> used heap`,
    external: `${formatMemoryUsage(memoryData.external)} -> V8 external`,
  });
}