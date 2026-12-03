import { JDate } from "jl-calendar";
import { Country, IFederationCreator, IFederationData, IInstitutionCreator, Institution, Town } from "../JSportModule";
import { AnyTeam, createRandomSource } from "jl-sprt-core";
import { ProfilesFactory, TSport, initialTeam } from "jl-sprt-match";

/** Fuente de azar de los ejemplos (semilla fija: resultados reproducibles). */
const EXAMPLE_RANDOM = createRandomSource('ExampleData');

/**
 * Teams de ejemplo. Cada uno recibe atributos, staff e instalaciones de su
 * institución distintos (helper transitorio de valores iniciales de jl-sprt-match),
 * de modo que los equipos no son todos iguales.
 */
/**
 * Teams de ejemplo. Con `season`, los jugadores (vóley, 3x3, handball) tienen fecha de
 * nacimiento y curva de vida, y maduran o envejecen con las temporadas.
 */
export const getExampleTeams = (n: number, sport: TSport, pid: string = '', season?: number): AnyTeam[] => {
  let out: AnyTeam[] = [];
  const profile = ProfilesFactory.getProfile(sport);
  for (let i = 1; i <= n; i++) {
    const iid = `${pid}-T${1000 + i}`;
    const cid = `C${String(14).padStart(3, '0')}`;
    const tid = `T${String(Math.round(321 * Math.random() + 187 * Math.random())).padStart(8, '0')}`;
    out.push(
      profile.createTeam({
        id: `${'S'}_${iid}`,
        category: 'S',
        owner: new Institution({
          id: iid, name: iid, shortName: iid, abrevName: iid,
          headquarters: new Town({ i: tid, n: tid, c: cid, p: 2, a: 5 }),
          funtationDay: new JDate(13556),
          sport: sport,
          trainingFacilities: EXAMPLE_RANDOM.next(),
        }),
        ...initialTeam(sport, EXAMPLE_RANDOM.next, { season }),
      })
    )
  }
  return out;
}

export const getFederationCreators = (count: number) => {
  let out: IFederationCreator[] = [];

  for (let fede = 1; fede <= count; fede++) {
    const fid = `F${String(fede).padStart(3, '0')}`;
    const cid = `C${String(fede).padStart(3, '0')}`;
    const tid = `T${String(Math.round(fede * 321 * Math.random() + 187 * Math.random())).padStart(8, '0')}`;

    out.push({
      id: fid, areaAsosiated: new Country({ i: cid, n: 'Country_' + cid, r: '1', a: 18141, p: 1576000 }),
      name: `Medval ${fid}`, shortName: fid,
      fundationDay: new JDate(Math.round(378 * (1888 + 24 * Math.random()) + 378 * Math.random())),
      members: new Map<string, Institution>(),
      founderMembers: [], headquarters: new Town({ i: tid, n: 'Town_' + tid, c: '12', a: 18, p: 15400 }),
      cupSystem: {}, leagueSystem: {}, rankings: {}
    });
  }

  return out;
}

export const getInstitutionCreators = (count: number, cid: string) => {
  let out: IInstitutionCreator[] = [];
  for (let ii = 1; ii <= count; ii++) {
    const iid = `${cid}_I${String(ii).padStart(3, '0')}`;
    const tid = `T${String(Math.round(ii * 321 * Math.random() + 187 * Math.random())).padStart(8, '0')}`;

    out.push({
      id: iid, name: iid, shortName: iid, abrevName: iid,
      headquarters: new Town({ i: tid, n: tid, c: cid, p: 2, a: 5 }),
      funtationDay: new JDate(13556),
      sport: "football",
      trainingFacilities: EXAMPLE_RANDOM.next(),
    })

  }

  return out;
}
