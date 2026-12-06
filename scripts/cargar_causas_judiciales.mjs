// Causas con sentencia del Segundo Tribunal Ambiental de Santiago -> public.causas_judiciales.
// Tabla creada por sql/021_causas_judiciales.sql. Uso: node scripts/cargar_causas_judiciales.mjs --local
// Fuentes públicas: listado de sentencias de tribunalambiental.cl y la API abierta de causas.tribunalambiental.cl
// (listar-causas-con-sentencia y geolocalizacion, las mismas que usa el sitio sin sesión).
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { sqlLocal, upsert, revisarFuente, registrarCarga, enRM, LOCAL } from './lib/comun.mjs';

if (!LOCAL) throw new Error('Este script solo carga al PostgreSQL local: usa --local.');

const UA = { 'User-Agent': 'metrics-hackathon-loader/1.0' };
const TRIBUNAL = 'Segundo Tribunal Ambiental';
const WEB = 'https://tribunalambiental.cl/sentencias-e-informes/sentencias/';
const API = 'https://causas.tribunalambiental.cl/api/causas/listar-causas-con-sentencia?page_size=1000&page_index=1';
const GEO = (id) => `https://causas.tribunalambiental.cl/api/public/causas/${id}/geolocalizacion`;
const RAW = new URL('../data/raw/tribunal-ambiental/', import.meta.url).pathname;
mkdirSync(RAW, { recursive: true });

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, tipo) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { headers: UA });
    if (r.status === 404) return null;
    if (r.ok) return tipo === 'json' ? r.json() : r.text();
    if (r.status === 401 || r.status === 403) throw new Error(`Fuente bloqueada (HTTP ${r.status}): ${url}`);
    await pausa(2000 * (i + 1));
  }
  throw new Error('No pude leer ' + url);
}
const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const norm = (s) => sinTildes(s).replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const limpio = (s) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8220;|&#8221;/g, '"').replace(/&#8217;/g, "'").replace(/\s+/g, ' ').trim();
const dmy = (s) => { const m = /(\d{2})-(\d{2})-(\d{4})/.exec(s ?? ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };

const COMUNAS_RM = ['Alhué', 'Buin', 'Calera de Tango', 'Cerrillos', 'Cerro Navia', 'Colina', 'Conchalí', 'Curacaví', 'El Bosque', 'El Monte', 'Estación Central', 'Huechuraba', 'Independencia', 'Isla de Maipo', 'La Cisterna', 'La Florida', 'La Granja', 'La Pintana', 'La Reina', 'Lampa', 'Las Condes', 'Lo Barnechea', 'Lo Espejo', 'Lo Prado', 'Macul', 'Maipú', 'María Pinto', 'Melipilla', 'Ñuñoa', 'Padre Hurtado', 'Paine', 'Pedro Aguirre Cerda', 'Peñaflor', 'Peñalolén', 'Pirque', 'Providencia', 'Pudahuel', 'Puente Alto', 'Quilicura', 'Quinta Normal', 'Recoleta', 'Renca', 'San Bernardo', 'San Joaquín', 'San José de Maipo', 'San Miguel', 'San Pedro', 'San Ramón', 'Santiago', 'Talagante', 'Tiltil', 'Vitacura'];
const cutPorComuna = new Map(sqlLocal("select cut||'|'||comuna from public.censo_comunas").split('\n').filter(Boolean).map((l) => { const [cut, c] = l.split('|'); return [sinTildes(c), cut]; }));
const comunaOficial = (txt) => COMUNAS_RM.find((c) => sinTildes(txt).trim() === sinTildes(c)) ?? null;
function comunaEnTexto(txt) {
  const m = /comunas? de ([^.,;()]+)/i.exec(txt ?? '');
  if (m) { const c = COMUNAS_RM.find((x) => sinTildes(m[1]).includes(sinTildes(x))); if (c) return c; }
  return null;
}

// 1) API: causas con sentencia (todas las filas en una llamada; una causa repite fila por cada documento).
const rawApi = `${RAW}sentencias_api.json`;
if (!existsSync(rawApi)) writeFileSync(rawApi, JSON.stringify(await get(API, 'json')));
const api = JSON.parse(readFileSync(rawApi, 'utf8'));
if (!api?.items?.length) throw new Error('La API del tribunal no devolvió causas.');
const apiPorRol = new Map();
for (const i of api.items) {
  const previa = apiPorRol.get(i.rol);
  const esSentencia = /^sentencia/i.test(i.sentencia?.nombre_asignado ?? '');
  if (!previa || (esSentencia && !previa.__sent)) apiPorRol.set(i.rol, { ...i, __sent: esSentencia });
}

// 2) Web: listado de sentencias (descripción, región, fecha del fallo, resultado, enlaces).
const rawWeb = `${RAW}sentencias.html`;
if (!existsSync(rawWeb)) writeFileSync(rawWeb, await get(WEB, 'text'));
const html = readFileSync(rawWeb, 'utf8');
const web = new Map();
for (const m of html.matchAll(/<tr class="row-\d+">\s*<td class="column-1">(.*?)<\/td><td class="column-2">(.*?)<\/td>\s*<\/tr>/gs)) {
  const roles = [...limpio(m[1]).matchAll(/[RDCS]-\d+-\d{4}/g)].map((x) => x[0]);
  const cel = m[2];
  const campo = (et) => limpio(new RegExp(`<strong>${et}:</strong>(.*?)<br`, 's').exec(cel)?.[1] ?? '') || null;
  const exp = /href="https?:\/\/causas\.tribunalambiental\.cl\/causas\/(\d+)\/ver"/.exec(cel) ?? /idCausa=(\d+)/.exec(cel);
  const sent = /href="([^"]+)"[^>]*>Ver sentencia/.exec(cel);
  const d = {
    caratula: limpio(cel.split(/<br\s*\/?>/)[0]),
    materia: campo('Relacionado con')?.replace(/\.$/, '') ?? null,
    region: campo('Regi[oó]n')?.replace(/\.$/, '') ?? null,
    fecha_fallo: dmy(campo('Fecha del fallo')),
    resultado: campo('Resuelve')?.replace(/\.$/, '') ?? null,
    enlace_sentencia: sent?.[1] ?? null,
    causa_id: exp ? Number(exp[1]) : null,
    corte_suprema: limpio(/Corte Suprema[^<]*<\/span><br \/>\s*<strong>Fecha del fallo:<\/strong>([^<]*)<br \/>\s*<strong>Resuelve:<\/strong>([^<]*)/s.exec(cel)?.slice(1).join(' resuelve ') ?? '') || null,
  };
  for (const rol of roles) if (!web.has(rol)) web.set(rol, d);
}
if (!web.size) throw new Error('No pude leer el listado de sentencias de la web.');

const roles = [...new Set([...apiPorRol.keys(), ...web.keys()])];

// 3) Geolocalización pública por causa (caché en data/raw, reanudable).
const rawGeo = `${RAW}geolocalizacion.json`;
const geo = existsSync(rawGeo) ? JSON.parse(readFileSync(rawGeo, 'utf8')) : {};
const idDe = (rol) => apiPorRol.get(rol)?.id ?? web.get(rol)?.causa_id ?? null;
let nuevos = 0;
for (const rol of roles) {
  const id = idDe(rol);
  if (!id || id in geo) continue;
  geo[id] = await get(GEO(id), 'json');
  if (++nuevos % 50 === 0) writeFileSync(rawGeo, JSON.stringify(geo));
  await pausa(600);
}
writeFileSync(rawGeo, JSON.stringify(geo));

// 4) Clasificación de partes sin guardar nombres de personas.
const EMPRESA = /\b(s\.?\s?a\.?|spa|ltda\.?|limitada|e\.?i\.?r\.?l\.?|compa[ñn][ií]a|constructora|inmobiliaria|empresa|sociedad|minera|copec|codelco|corporaci[oó]n nacional del cobre|inversiones|comercial|agr[ií]cola|energ[ií]a|servicios|transportes?|metro|aguas andinas|cementos|forestal|sanitaria|industrial|holding|chile)\b/i;
const ORG = /(junta de vecinos|comunidad|asociaci[oó]n|fundaci[oó]n|corporaci[oó]n|comit[eé]|sindicato|federaci[oó]n|cooperativa|\bong\b|agrupaci[oó]n|club |organizaci[oó]n|colegio|c[aá]mara|movimiento|coordinadora|consejo|parroquia|iglesia|universidad|centro de|oceana|vecinos)/i;
const PUBLICO = /^(servicio|superintendencia|ministerio|direcci[oó]n|consejo de defensa|comisi[oó]n|estado de chile|fisco|gobierno|subsecretar|seremi|delegaci[oó]n|director|directora)/i;
function partes(caratula) {
  const c = String(caratula ?? '').replace(/\s+/g, ' ').trim();
  const m = /^(.*?)(\s+en contra de\s+|\s*\/\s*|\s+c\/\s+)(.*)$/.exec(c);
  return m ? { izq: m[1].trim(), der: m[3].trim(), sep: m[2] } : { izq: c, der: '', sep: '' };
}
function tipoReclamante(izq, derecha) {
  if (!izq) return null;
  if (/^(i\.?\s?)?(municipalidad|ilustre municipalidad)/i.test(izq)) return 'municipio';
  if (PUBLICO.test(izq)) return 'organismo público';
  if (EMPRESA.test(izq) && !/^(junta de vecinos|comunidad|asociaci[oó]n)/i.test(izq)) return /superintendencia del medio ambiente|superintendente del medio ambiente/i.test(derecha) ? 'titular' : 'empresa';
  if (ORG.test(izq)) return 'organización';
  return 'persona natural';
}
function organismo(der) {
  const d = sinTildes(der);
  if (/superintend\w+ del medio ambiente|\bsma\b/.test(d)) return 'Superintendencia del Medio Ambiente';
  if (/comite de ministros/.test(d)) return 'Comité de Ministros';
  if (/servicio de evaluacion ambiental|\bsea\b|direct\w+ ejecutiv/.test(d)) return 'Servicio de Evaluación Ambiental';
  if (/comision de evaluacion/.test(d)) return 'Comisión de Evaluación Ambiental';
  if (/ministerio del medio ambiente|\bmma\b|estado de chile|ministro del medio ambiente/.test(d)) return 'Ministerio del Medio Ambiente';
  if (/direccion general de aguas|\bdga\b/.test(d)) return 'Dirección General de Aguas';
  return der ? der.replace(/\s*\(.*$/, '').slice(0, 120) : null;
}
const TIPOS = { R: 'Reclamación', D: 'Demanda por daño ambiental', C: 'Consulta de la SMA', S: 'Solicitud de la SMA' };

// 5) Proyectos del SEIA para ligar por nombre.
const seia = JSON.parse(sqlLocal("select coalesce(json_agg(json_build_object('id', id, 'nombre', nombre)), '[]') from public.seia_proyectos"))
  .map((p) => ({ ...p, n: norm(p.nombre) })).filter((p) => p.n.length >= 25);
const GENERICOS = /^(planta de tratamiento de aguas servidas|sistema de tratamiento de riles|plantel porcino|sistema de tratamiento de residuos industriales liquidos)$/;
const repetidos = new Map();
for (const p of seia) repetidos.set(p.n, (repetidos.get(p.n) ?? 0) + 1);
function ligarSeia(textoLibre, proyecto) {
  const t = ' ' + norm(textoLibre) + ' ';
  const pn = proyecto ? norm(proyecto) : null;
  const hits = seia.filter((p) => repetidos.get(p.n) === 1 && !GENERICOS.test(p.n) && (t.includes(' ' + p.n + ' ') || (pn && p.n === pn)));
  if (!hits.length) return null;
  const max = Math.max(...hits.map((h) => h.n.length));
  const mejores = hits.filter((h) => h.n.length === max);
  return new Set(mejores.map((h) => h.n)).size === 1 ? mejores[0] : null;
}

const filas = [];
for (const rol of roles) {
  const a = apiPorRol.get(rol);
  const w = web.get(rol);
  const id = idDe(rol);
  const g = id ? geo[id] : null;
  const letra = rol[0];
  const { izq, der, sep } = partes(a?.caratula ?? w?.caratula);
  const tipoRec = letra === 'R' || letra === 'D' ? tipoReclamante(izq, der) : 'organismo público';
  const oculta = tipoRec === 'persona natural';
  const caratulaPub = oculta ? `[${/\by otros?\b/i.test(izq) ? 'personas naturales' : 'persona natural'}]${sep.trim() === 'en contra de' ? ' en contra de ' : ' / '}${der}`.trim() : (a?.caratula ?? w?.caratula)?.replace(/\s+/g, ' ').trim();
  const proyectoEnMateria = /[“"«]([^”"»]{6,120})[”"»]/.exec(w?.materia ?? '')?.[1]?.trim() ?? null;
  const proyecto = proyectoEnMateria && !/^(res|decreto|resoluci)/i.test(proyectoEnMateria) ? proyectoEnMateria : (a?.proyecto_nombre ?? null);
  const ligado = ligarSeia(`${w?.materia ?? ''} ${der}`, proyecto);
  const comunaGeo = comunaOficial(g?.comuna);
  const comuna = comunaGeo ?? comunaEnTexto(w?.materia);
  const lat = g?.latitud != null && g?.longitud != null && enRM(g.latitud, g.longitud) ? g.latitud : null;
  const lon = lat != null ? g.longitud : null;
  const sma = organismo(der) === 'Superintendencia del Medio Ambiente';
  filas.push({
    tribunal: TRIBUNAL,
    rol,
    causa_id: id,
    tipo_causa: TIPOS[letra],
    anio: Number(rol.slice(-4)),
    caratula: caratulaPub ?? null,
    materia: w?.materia ? w.materia + (w.corte_suprema ? `. Corte Suprema, casación: fallo ${w.corte_suprema}` : '') : null,
    organismo_reclamado: letra === 'R' || letra === 'D' ? organismo(der) : null,
    resolucion_reclamada: a?.resolucion_reclamada ?? null,
    fecha_ingreso: a ? dmy(a.fecha_ingreso) : null,
    fecha_fallo: w?.fecha_fallo ?? null,
    estado: a?.etapa ?? (w ? 'Con sentencia' : null),
    resultado: w?.resultado ?? null,
    proyecto_nombre: proyecto,
    tipo_reclamante: tipoRec,
    region: g?.region ?? w?.region ?? null,
    seia_nombre_match: ligado?.nombre ?? null,
    seia_proyecto_id: ligado?.id ?? null,
    enlace_causa: id ? `https://causas.tribunalambiental.cl/causas/${id}/ver` : null,
    enlace_sentencia: w?.enlace_sentencia ?? null,
    direccion_texto: g?.direccion ?? null,
    comuna,
    cut: comuna ? (cutPorComuna.get(sinTildes(comuna)) ?? null) : null,
    lat, lon,
    titular_nombre: tipoRec === 'titular' && sma && /\d{3}|S\.?A|SpA|Ltda|Limitada|Constructora|Inmobiliaria/i.test(izq) ? izq : null,
    fuente_url: a ? API : WEB,
  });
}
if (!filas.length) throw new Error('No hay causas para cargar.');

await revisarFuente({ tabla: 'causas_judiciales', fuente_url: WEB });
await upsert('causas_judiciales', filas, 'tribunal,rol');
sqlLocal('update public.causas_judiciales set geom = extensions.st_setsrid(extensions.st_point(lon, lat), 4326) where lat is not null and lon is not null;');
await registrarCarga({
  tabla: 'causas_judiciales',
  fuente: 'Causas con sentencia del Segundo Tribunal Ambiental (listado web + API pública de causas)',
  organismo: 'Segundo Tribunal Ambiental de Santiago',
  fuente_url: WEB,
  cobertura: 'Chile, roles R-, D-, C-, S- con sentencia (2013-2026); ver region y comuna por fila',
  filas: filas.length,
  script: 'scripts/cargar_causas_judiciales.mjs',
  notas: 'Solo causas con sentencia (el listado de causas en trámite exige sesión). Carátula sin nombres de personas naturales. seia_nombre_match solo cuando el nombre calza exacto.',
});
console.log(`Cargadas ${filas.length} causas (${api.items.length} filas API -> ${apiPorRol.size} causas; ${web.size} roles en la web).`);
