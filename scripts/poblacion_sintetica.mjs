// Población sintética sin fuga de respuestas (plan: docs/plan-poblacion-sintetica.md).
// Asigna a cada adulto (18+) del Censo 2024 de la RM un encuestado donante por encuesta, emparejando por
// comuna, sexo, tramo de edad, educación y trabajo, y sorteando con el ponderador dentro de cada grupo.
// Si el grupo está vacío, relaja el criterio en cascada (ver NIVELES). Nunca relaja el tramo de edad.
//
// Escribe en la base censo_santiago_personas, esquema sintetico, del PostgreSQL local. Lee las encuestas de
// metrics_mejorada. Es reproducible (semilla fija) y se puede volver a correr: reemplaza lo anterior.
// Uso: node scripts/poblacion_sintetica.mjs --local [codigo ...]   (sin códigos procesa todas)
import { spawn } from 'node:child_process';
import { LOCAL, sqlLocal } from './lib/comun.mjs';

if (!LOCAL) throw new Error('Este script trabaja solo sobre el Postgres local: corre con --local');
const CENSO = 'censo_santiago_personas';
const ENCUESTAS_DB = process.env.LOCAL_PGDATABASE ?? 'metrics_mejorada';
const SEMILLA = 0.24;

// ---------- Armonización ----------
// Tramos de edad: [min, max, etiqueta]. El censo se agrupa con los mismos tramos que la encuesta.
const TRAMOS = {
  estandar: [[18, 24, '18-24'], [25, 34, '25-34'], [35, 44, '35-44'], [45, 54, '45-54'], [55, 64, '55-64'], [65, 74, '65-74'], [75, 200, '75+']],
  enusc: [[18, 19, '15-19'], [20, 29, '20-29'], [30, 39, '30-39'], [40, 49, '40-49'], [50, 59, '50-59'], [60, 69, '60-69'], [70, 200, '70+']],
  ebs: [[18, 29, '18-29'], [30, 44, '30-44'], [45, 59, '45-59'], [60, 79, '60-79'], [80, 200, '80+']],
  enma: [[18, 30, '18-30'], [31, 45, '31-45'], [46, 60, '46-60'], [61, 200, '61+']],
  injuv: [[18, 24, '18-24'], [25, 29, '25-29'], [30, 39, '30-39'], [40, 49, '40-49'], [50, 59, '50-59']], // la INJUV no tiene mayores de 59
};
const tramoSql = (col, esquema) =>
  `case ${TRAMOS[esquema].map(([a, b, e]) => `when ${col} between ${a} and ${b} then '${e}'`).join(' ')} end`;
const mapaSql = (col, mapa) => `case ${Object.entries(mapa).map(([k, v]) => `when ${col} = '${k.replace(/'/g, "''")}' then '${v}'`).join(' ')} end`;
const sexoSql = (col) => mapaSql(col, { Hombre: 'H', Mujer: 'M' });

// Educación en 3 niveles comparables con el censo:
//   E1 = sin educación, básica o media incompleta · E2 = media completa (o superior incompleta) · E3 = superior completa
// Censo: códigos 1-5 y 12 → E1; 6-7 (secundaria) → E2; 8-11 (terciaria) → E3; -99 → sin dato.
const EDUC_CENSO = `case when p.nivel_educativo_codigo in (1,2,3,4,5,12) then 'E1' when p.nivel_educativo_codigo in (6,7) then 'E2' when p.nivel_educativo_codigo in (8,9,10,11) then 'E3' end`;
// Trabajo: t3 = ocupado/desocupado/inactivo; t2 = trabaja/no trabaja.
const TRAB_CENSO = {
  t3: `case p.situacion_laboral_codigo when 1 then 'ocupado' when 2 then 'desocupado' when 3 then 'inactivo' end`,
  t2: `case when p.situacion_laboral_codigo = 1 then 'trabaja' when p.situacion_laboral_codigo in (2,3) then 'no_trabaja' end`,
};

// Cada encuesta: cómo sacar el perfil armonizado de su tabla (en metrics_mejorada) y su diccionario.
// Columnas que debe devolver «perfil»: id_origen, comuna_cut, comuna_origen, sexo, tramo, educ, trab, ponderador, respuestas
const ENCUESTAS = [
  {
    id: 1, codigo: 'casen_2024', nombre: 'CASEN 2024', tramo: 'estandar', trab: 't3',
    perfil: `select folio || '-' || id_persona, comuna_cod::int, comuna, ${sexoSql('sexo')}, ${tramoSql('edad', 'estandar')},
      ${mapaSql('nivel_educacional', { 'Sin educación formal': 'E1', 'Básica incompleta': 'E1', 'Básica completa': 'E1', 'Media incompleta': 'E1', 'Media completa': 'E2', 'Superior incompleta': 'E2', 'Superior completa': 'E3' })},
      ${mapaSql('actividad', { Ocupados: 'ocupado', Desocupados: 'desocupado', Inactivos: 'inactivo' })}, ponderador, respuestas
      from public.casen_personas where edad >= 18`,
    preguntas: `select variable, pregunta, etiquetas from public.casen_variables where anio = 2024`,
  },
  {
    id: 2, codigo: 'enusc_2025', nombre: 'ENUSC 2025', tramo: 'enusc',
    perfil: `select id_persona, null::int, comuna, ${sexoSql('sexo')},
      ${mapaSql('tramo_edad', { '15 a 19 años': '15-19', '20 a 29 años': '20-29', '30 a 39 años': '30-39', '40 a 49 años': '40-49', '50 a 59 años': '50-59', '60 a 69 años': '60-69', '70 años o más': '70+' })},
      ${mapaSql('nivel_educativo', { 'Nunca asistió a educación formal': 'E1', 'Educación básica': 'E1', 'Educación secundaria': 'E2', 'Educación superior': 'E3' })},
      null, ponderador, respuestas from public.enusc_respuestas where anio = 2025 and region_cod = 13`,
    preguntas: `select variable, pregunta, etiquetas from public.enusc_variables where anio = 2025`,
  },
  {
    id: 3, codigo: 'encavi_2023', nombre: 'ENCAVI 2023-2024', tramo: 'estandar', trab: 't2',
    perfil: `select id_persona, null::int, comuna, ${sexoSql('sexo')}, ${tramoSql('edad', 'estandar')},
      ${mapaSql('nivel_educacional', { 'Básica incompleta o completa': 'E1', 'Media incompleta': 'E1', 'Media completa': 'E2', 'Superior incompleta o completa': 'E3' })},
      ${mapaSql('trabajo_12_meses', { 'Trabajado/ar': 'trabaja', 'No trabajador': 'no_trabaja' })}, ponderador, respuestas
      from public.encavi_personas where edad >= 18`,
    preguntas: `select variable, pregunta, etiquetas from public.encavi_variables`,
  },
  {
    id: 4, codigo: 'ebs_2023', nombre: 'Encuesta de Bienestar Social 2023', tramo: 'ebs',
    perfil: `select id_persona, null::int, null, ${sexoSql('sexo')},
      ${mapaSql('tramo_edad', { '18 a 29 años': '18-29', '30 a 44 años': '30-44', '45 a 59 años': '45-59', '60 A 79 años': '60-79', '80 años o más': '80+' })},
      ${mapaSql('nivel_educacional', { 'Educación básica': 'E1', 'Educación media': 'E2', 'Educación superior': 'E3' })},
      null, ponderador, respuestas from public.ebs_personas`,
    preguntas: `select variable, pregunta, etiquetas from public.ebs_variables`,
  },
  {
    id: 5, codigo: 'minvu_ep_2026', nombre: 'MINVU uso y percepción de espacios públicos 2025-2026', tramo: 'estandar',
    perfil: `select id_persona, null::int, null, ${sexoSql('sexo')}, ${tramoSql('edad', 'estandar')}, null, null, ponderador, respuestas
      from public.minvu_espacio_publico_respuestas where ciudad = 'Gran Santiago'`,
    preguntas: `select variable, pregunta, etiquetas from public.minvu_espacio_publico_variables`,
  },
  {
    id: 6, codigo: 'cep_96', nombre: 'Encuesta CEP 96 (abril-mayo 2026)', tramo: 'estandar',
    perfil: `select id_persona, null::int, null, ${sexoSql('sexo')}, ${tramoSql('edad', 'estandar')}, null, null, ponderador, respuestas
      from public.cep_respuestas where encuesta = 96 and region_cod = 13`,
    preguntas: `select variable, pregunta, etiquetas from public.cep_variables where encuesta = 96`,
  },
  {
    id: 7, codigo: 'enma_2018', nombre: 'Encuesta Nacional de Medio Ambiente 2018', tramo: 'enma',
    perfil: `select id_persona, comuna_cod::int, comuna, null,
      ${mapaSql('tramo_edad', { '18 a 30 años': '18-30', '31 a 45 años': '31-45', '46 a 60 años': '46-60', '61 o + años': '61+' })},
      null, null, ponderador, respuestas from public.enma_respuestas where comuna_cod like '13%'`,
    preguntas: `select variable, pregunta, etiquetas from public.enma_variables`,
  },
  {
    id: 8, codigo: 'injuv_2025', nombre: 'Encuesta Nacional de Juventudes 2025', tramo: 'injuv',
    perfil: `select id_persona, null::int, comuna, ${sexoSql('sexo')}, ${tramoSql('edad', 'injuv')}, null, null, ponderador, respuestas
      from public.injuv_respuestas where edad >= 18 and region_cod = 13`,
    preguntas: `select variable, pregunta, etiquetas from public.injuv_variables`,
  },
];

// Cascada de emparejamiento: del criterio más exigente al más laxo. Siempre incluye el tramo de edad.
const NIVELES = [
  [1, ['comuna_cut', 'sexo', 'tramo', 'educ', 'trab'], 'Comuna, sexo, tramo de edad, educación y trabajo'],
  [2, ['comuna_cut', 'sexo', 'tramo', 'educ'], 'Comuna, sexo, tramo de edad y educación'],
  [3, ['comuna_cut', 'sexo', 'tramo'], 'Comuna, sexo y tramo de edad'],
  [4, ['comuna_cut', 'tramo'], 'Comuna y tramo de edad'],
  [5, ['sexo', 'tramo', 'educ', 'trab'], 'RM: sexo, tramo de edad, educación y trabajo'],
  [6, ['sexo', 'tramo', 'educ'], 'RM: sexo, tramo de edad y educación'],
  [7, ['sexo', 'tramo'], 'RM: sexo y tramo de edad'],
  [8, ['tramo'], 'RM: tramo de edad'],
];

// ---------- Utilidades ----------
const psqlArgs = (db) => [
  '-h', process.env.LOCAL_PGHOST ?? '127.0.0.1', '-p', process.env.LOCAL_PGPORT ?? '55443',
  '-U', process.env.LOCAL_PGUSER ?? 'metrics_local', '-d', db, '-X', '-q', '-v', 'ON_ERROR_STOP=1',
];
const envPsql = { ...process.env, PGCLIENTENCODING: 'UTF8', ...(process.env.LOCAL_PGPASSFILE ? { PGPASSFILE: process.env.LOCAL_PGPASSFILE } : {}) };

/** Copia el resultado de una consulta de una base a una tabla de otra, en streaming (COPY → COPY). */
function copiar(dbOrigen, consulta, dbDestino, destino) {
  return new Promise((resolve, reject) => {
    const psql = process.env.LOCAL_PSQL ?? 'psql';
    // La consulta va por stdin: en Windows los argumentos con tildes llegan en otra codificación.
    const sale = spawn(psql, psqlArgs(dbOrigen), { env: envPsql });
    sale.stdin.end(`copy (${consulta}) to stdout;\n`, 'utf8');
    const entra = spawn(psql, [...psqlArgs(dbDestino), '-c', `copy ${destino} from stdin`], { env: envPsql });
    let err = '';
    sale.stderr.on('data', (d) => (err += d));
    entra.stderr.on('data', (d) => (err += d));
    sale.stdout.pipe(entra.stdin);
    let pendientes = 2;
    const fin = (code) => {
      if (code !== 0) return reject(new Error(`copia falló: ${err}`));
      if (--pendientes === 0) resolve();
    };
    sale.on('close', fin);
    entra.on('close', fin);
  });
}
const censo = (sql) => sqlLocal(`set work_mem = '512MB';\n${sql}`, { db: CENSO });
const t0 = Date.now();
const log = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}`);

// ---------- 1. Esquema ----------
censo(`
create schema if not exists sintetico;
create table if not exists sintetico.encuestas (
  id smallint primary key, codigo text unique not null, nombre text not null, tramos text not null,
  procesada_en timestamptz
);
create table if not exists sintetico.niveles (nivel smallint primary key, claves text[] not null, descripcion text not null);
create table if not exists sintetico.encuestados (
  id serial primary key, encuesta smallint not null references sintetico.encuestas(id),
  id_origen text not null, comuna_cut integer, comuna_origen text,
  sexo text, tramo text, educ text, trab text, ponderador double precision,
  respuestas jsonb not null, unique (encuesta, id_origen)
);
create table if not exists sintetico.preguntas (
  encuesta smallint not null references sintetico.encuestas(id), variable text not null,
  pregunta text, alternativas jsonb, primary key (encuesta, variable)
);
create table if not exists sintetico.donantes (
  encuesta smallint not null references sintetico.encuestas(id), persona_id bigint not null,
  donante integer not null, nivel smallint not null, primary key (encuesta, persona_id)
);
create table if not exists sintetico.validacion (
  encuesta smallint not null, variable text not null, territorio text not null, comuna_cut integer,
  codigo text not null, etiqueta text, pct_encuesta double precision, pct_sintetico double precision, n_encuesta integer
);
insert into sintetico.niveles values ${NIVELES.map(([n, k, d]) => `(${n}, '{${k.join(',')}}', '${d}')`).join(', ')}
on conflict (nivel) do update set claves = excluded.claves, descripcion = excluded.descripcion;
`);
log('Esquema sintetico listo.');

const pedidas = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const aProcesar = ENCUESTAS.filter((e) => !pedidas.length || pedidas.includes(e.codigo));
if (!aProcesar.length) throw new Error(`Ninguna encuesta coincide con ${pedidas.join(', ')}`);

for (const e of aProcesar) {
  // ---------- 2. Encuestados y preguntas (copiados desde metrics_mejorada) ----------
  censo(`
    insert into sintetico.encuestas (id, codigo, nombre, tramos) values (${e.id}, '${e.codigo}', '${e.nombre}', '${e.tramo}')
    on conflict (id) do update set codigo = excluded.codigo, nombre = excluded.nombre, tramos = excluded.tramos;
    delete from sintetico.donantes where encuesta = ${e.id};
    delete from sintetico.validacion where encuesta = ${e.id};
    delete from sintetico.encuestados where encuesta = ${e.id};
    delete from sintetico.preguntas where encuesta = ${e.id};
    drop table if exists sintetico._carga;
    create unlogged table sintetico._carga (id_origen text, comuna_cut integer, comuna_origen text, sexo text, tramo text,
      educ text, trab text, ponderador double precision, respuestas jsonb);
    drop table if exists sintetico._preg;
    create unlogged table sintetico._preg (variable text, pregunta text, alternativas jsonb);`);
  await copiar(ENCUESTAS_DB, e.perfil, CENSO, 'sintetico._carga');
  await copiar(ENCUESTAS_DB, e.preguntas, CENSO, 'sintetico._preg');
  const resumen = censo(`
    -- Comuna por nombre cuando la encuesta no trae código. Se quitan tildes ANTES de upper(): con locale C,
    -- upper() no convierte letras con tilde (í no pasa a Í).
    update sintetico._carga c set comuna_cut = m.comuna_cut
    from censo.comunas m
    where c.comuna_cut is null and c.comuna_origen is not null
      and upper(translate(c.comuna_origen, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')) = upper(translate(m.comuna, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'));
    insert into sintetico.encuestados (encuesta, id_origen, comuna_cut, comuna_origen, sexo, tramo, educ, trab, ponderador, respuestas)
    select ${e.id}, id_origen, comuna_cut, comuna_origen, sexo, tramo, educ, trab, ponderador, respuestas from sintetico._carga;
    insert into sintetico.preguntas (encuesta, variable, pregunta, alternativas)
    select ${e.id}, variable, pregunta, alternativas from sintetico._preg on conflict do nothing;
    select count(*) || ' encuestados, ' || count(*) filter (where comuna_origen is not null and comuna_cut is null) || ' con comuna sin reconocer, '
      || count(*) filter (where tramo is null) || ' sin tramo' from sintetico._carga;
    drop table sintetico._carga; drop table sintetico._preg;`);
  log(`${e.codigo}: ${resumen}`);

  // ---------- 3. Emparejamiento en cascada ----------
  const trabCenso = e.trab ? TRAB_CENSO[e.trab] : 'null::text';
  const pasos = NIVELES.map(([nivel, claves]) => {
    const lista = claves.join(', ');
    const noNulos = claves.map((k) => `${k} is not null`).join(' and ');
    const igual = claves.map((k) => `c.${k} = d.${k}`).join(' and ');
    return `
      drop table if exists celdas;
      create temp table celdas as
      select ${lista}, id,
        (sum(w) over (partition by ${lista} order by id) - w) / sum(w) over (partition by ${lista}) as lo,
        case when row_number() over (partition by ${lista} order by id desc) = 1 then 1.0
             else sum(w) over (partition by ${lista} order by id) / sum(w) over (partition by ${lista}) end as hi
      from don where ${noNulos};
      insert into sintetico.donantes (encuesta, persona_id, donante, nivel)
      select ${e.id}, c.persona_id, d.id, ${nivel}
      from cen c join celdas d on ${igual} and c.u >= d.lo and c.u < d.hi;
      delete from cen c using sintetico.donantes x
      where x.encuesta = ${e.id} and x.nivel = ${nivel} and x.persona_id = c.persona_id;`;
  }).join('\n');
  censo(`
    select setseed(${SEMILLA});
    create temp table cen as
    select p.persona_id, p.comuna_cut,
      case p.sexo_codigo when 1 then 'H' when 2 then 'M' end as sexo,
      ${tramoSql('p.edad', e.tramo)} as tramo, ${EDUC_CENSO} as educ, ${trabCenso} as trab, random() as u
    from censo.personas p where p.edad >= 18 order by p.persona_id;
    create temp table don as
    select id, comuna_cut, sexo, tramo, educ, trab, ponderador as w
    from sintetico.encuestados where encuesta = ${e.id} and ponderador > 0 and tramo is not null;
    ${pasos}
    update sintetico.encuestas set procesada_en = now() where id = ${e.id};`);
  const cobertura = censo(`select string_agg('N' || nivel || ': ' || n, ', ' order by nivel) from
    (select nivel, count(*) n from sintetico.donantes where encuesta = ${e.id} group by nivel) x;`);
  log(`${e.codigo}: asignados por nivel → ${cobertura}`);

  // ---------- 4. Validación: % de la encuesta vs % de la población sintética ----------
  // Solo preguntas con alternativas etiquetadas (no numéricas). RM completa y, si la encuesta trae comuna, por comuna.
  censo(`
    create temp table asig as
    select d.donante, p.comuna_cut, count(*) as n
    from sintetico.donantes d join censo.personas p using (persona_id)
    where d.encuesta = ${e.id} group by 1, 2;
    create temp table resp as
    select e.id, e.comuna_cut, e.ponderador, r.key as variable, r.value #>> '{}' as codigo
    from sintetico.encuestados e cross join jsonb_each(e.respuestas) r
    join sintetico.preguntas q on q.encuesta = e.encuesta and q.variable = r.key and q.alternativas is not null
    where e.encuesta = ${e.id} and e.ponderador > 0 and e.tramo is not null;
    insert into sintetico.validacion (encuesta, variable, territorio, comuna_cut, codigo, pct_encuesta, pct_sintetico, n_encuesta)
    select ${e.id}, coalesce(a.variable, b.variable), 'RM', null, coalesce(a.codigo, b.codigo),
      100 * a.w / sum(a.w) over (partition by a.variable), 100 * b.n / sum(b.n) over (partition by b.variable), a.n
    from (select variable, codigo, sum(ponderador) w, count(*) n from resp group by 1, 2) a
    full join (select r.variable, r.codigo, sum(s.n)::float8 n from resp r join asig s on s.donante = r.id group by 1, 2) b
      on a.variable = b.variable and a.codigo = b.codigo;
    insert into sintetico.validacion (encuesta, variable, territorio, comuna_cut, codigo, pct_encuesta, pct_sintetico, n_encuesta)
    select ${e.id}, coalesce(a.variable, b.variable), m.comuna, coalesce(a.comuna_cut, b.comuna_cut), coalesce(a.codigo, b.codigo),
      100 * a.w / sum(a.w) over (partition by a.variable, a.comuna_cut), 100 * b.n / sum(b.n) over (partition by b.variable, b.comuna_cut), a.n
    from (select variable, comuna_cut, codigo, sum(ponderador) w, count(*) n from resp where comuna_cut is not null group by 1, 2, 3) a
    full join (select r.variable, s.comuna_cut, r.codigo, sum(s.n)::float8 n from resp r join asig s on s.donante = r.id
               where exists (select 1 from sintetico.encuestados x where x.encuesta = ${e.id} and x.comuna_cut is not null)
               group by 1, 2, 3) b
      on a.variable = b.variable and a.comuna_cut = b.comuna_cut and a.codigo = b.codigo
    join censo.comunas m on m.comuna_cut = coalesce(a.comuna_cut, b.comuna_cut);
    update sintetico.validacion v set etiqueta = q.alternativas ->> v.codigo
    from sintetico.preguntas q where v.encuesta = ${e.id} and q.encuesta = v.encuesta and q.variable = v.variable;`);
  const val = censo(`select round(avg(abs(coalesce(pct_encuesta,0) - coalesce(pct_sintetico,0)))::numeric, 2)
    from sintetico.validacion where encuesta = ${e.id} and territorio = 'RM';`);
  log(`${e.codigo}: diferencia media encuesta vs sintética (RM) = ${val} puntos porcentuales por alternativa.`);
}

// ---------- 5. Índices, vistas, permisos ----------
censo(`
create index if not exists encuestados_encuesta_idx on sintetico.encuestados (encuesta);
create index if not exists donantes_donante_idx on sintetico.donantes (encuesta, donante);
create index if not exists validacion_idx on sintetico.validacion (encuesta, variable, territorio);

-- Perfil para el prompt del agente: SOLO datos del censo, sin respuestas.
create or replace view sintetico.perfiles as
select p.persona_id, p.comuna_cut, c.comuna, p.area, p.sexo_censal as sexo, p.edad_censo as edad, p.tramo_edad_censo as tramo_edad,
       p.nivel_educativo, p.situacion_laboral, p.categoria_ocupacional, p.transporte_trabajo, p.lugar_nacimiento
from censo.personas_legibles p join censo.comunas c using (comuna_cut)
where p.edad_censo >= 18;

-- Respuestas heredadas: la REFERENCIA para medir el acierto del agente. No va en el prompt.
create or replace view sintetico.respuestas_heredadas as
select d.persona_id, x.codigo as encuesta, d.nivel, d.donante, r.key as variable, q.pregunta,
       r.value #>> '{}' as codigo, coalesce(q.alternativas ->> (r.value #>> '{}'), r.value #>> '{}') as respuesta
from sintetico.donantes d
join sintetico.encuestas x on x.id = d.encuesta
join sintetico.encuestados e on e.id = d.donante
cross join jsonb_each(e.respuestas) r
left join sintetico.preguntas q on q.encuesta = d.encuesta and q.variable = r.key;

create or replace view sintetico.cobertura as
select x.codigo as encuesta, d.nivel, n.descripcion, count(*) as personas,
       round((100.0 * count(*) / sum(count(*)) over (partition by x.codigo))::numeric, 1) as pct
from sintetico.donantes d join sintetico.encuestas x on x.id = d.encuesta join sintetico.niveles n using (nivel)
group by 1, 2, 3;

create or replace view sintetico.resumen_validacion as
select x.codigo as encuesta, case when v.territorio = 'RM' then 'RM' else 'comunas' end as ambito,
       count(distinct v.variable) as preguntas,
       round(avg(abs(coalesce(v.pct_encuesta,0) - coalesce(v.pct_sintetico,0)))::numeric, 2) as dif_media_pp,
       round((percentile_cont(0.9) within group (order by abs(coalesce(v.pct_encuesta,0) - coalesce(v.pct_sintetico,0))))::numeric, 2) as dif_p90_pp
from sintetico.validacion v join sintetico.encuestas x on x.id = v.encuesta
group by 1, 2;

comment on schema sintetico is 'Población sintética: cada adulto del Censo 2024 (RM) con un encuestado donante por encuesta. Ver docs/plan-poblacion-sintetica.md';
comment on table sintetico.encuestados is 'Encuestados de cada encuesta con su perfil armonizado (comuna, sexo, tramo, educ E1-E3, trabajo) y sus respuestas en código.';
comment on table sintetico.preguntas is 'Banco de preguntas por encuesta: texto y alternativas, SIN respuestas.';
comment on table sintetico.donantes is 'Persona del censo → encuestado donante, por encuesta, con el nivel de coincidencia (ver sintetico.niveles).';
comment on table sintetico.validacion is '% de cada alternativa en la encuesta (ponderado) vs en la población sintética, en la RM y por comuna.';
comment on view sintetico.perfiles is 'Perfil del agente: solo datos del censo. Es lo único que debe ir en el prompt.';
comment on view sintetico.respuestas_heredadas is 'Respuestas heredadas del donante: referencia para medir el acierto. NO va en el prompt.';

grant usage on schema sintetico to equipo;
grant select on all tables in schema sintetico to equipo;
alter default privileges in schema sintetico grant select on tables to equipo;
analyze sintetico.encuestados; analyze sintetico.donantes; analyze sintetico.validacion;
`);
log('Listo. Revisa sintetico.cobertura y sintetico.resumen_validacion.');
