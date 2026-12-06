// Fiscalización ambiental de la SMA en la RM: unidades fiscalizables (titular, RUT, dirección), sanciones con multa en UTA,
// fiscalizaciones, medidas provisionales y programas de cumplimiento. Tablas creadas por sql/022_sma_fiscalizacion.sql.
// Fuentes: SNIFA datos abiertos (Google Drive publicado en https://snifa.sma.gob.cl/DatosAbiertos), IDE de la SMA (ArcGIS)
// y la ficha pública de cada unidad en SNIFA (RUT del titular).
// Uso: node scripts/cargar_sma_fiscalizacion.mjs --local   (--sin-ruts omite el scraping de fichas)
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { upsert, arcgisTodo, parseCSV, num, txt, fechaMs, fechaDMY, revisarFuente, registrarCarga, sqlLocal } from './lib/comun.mjs';

const UA = 'metrics-hackathon-loader/1.0';
const IDE = 'https://ideserver.sma.gob.cl/arcgis/rest/services/IDE';
const URL_UF = `${IDE}/UF_total/MapServer/0`;
const URL_REG = `${IDE}/Registro_sanciones/MapServer`;
const URL_MP = `${IDE}/Medidas_provisionales/MapServer/0`;
const URL_PDC = `${IDE}/PDCxmonto/MapServer/0`;
const DRIVE = { sanc: '1hPEwmUFZpmD7xFbJy-kjhhzjplnUB1mH', fisc: '1KDhdZccB7Gg_wnieWrHlK6OJR28Pb4az' };
const URL_DATOS = 'https://snifa.sma.gob.cl/DatosAbiertos';
const URL_FICHA = (id) => `https://snifa.sma.gob.cl/UnidadFiscalizable/Ficha/${id}`;
const RAW = new URL('../data/raw/sma_snifa/', import.meta.url).pathname;
const FUENTE_CSV = { sanc: `${URL_DATOS} (Sancionatorios.csv)`, fisc: `${URL_DATOS} (Fiscalizaciones.csv)` };
const TABLAS = ['sma_unidades_fiscalizables', 'sma_sanciones', 'sma_fiscalizaciones', 'sma_medidas', 'sma_programas_cumplimiento'];

for (const t of TABLAS) await revisarFuente({ tabla: t, fuente_url: t === 'sma_unidades_fiscalizables' ? URL_UF : t === 'sma_sanciones' ? FUENTE_CSV.sanc : t === 'sma_fiscalizaciones' ? FUENTE_CSV.fisc : t === 'sma_medidas' ? URL_MP : URL_PDC });
mkdirSync(RAW, { recursive: true });

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const esRM = (r) => /metropolitana/i.test(r ?? '');

// ---------- comunas (nombre oficial y CUT) ----------
const titulo = (s) => s.toLowerCase().split(' ').map((w) => (w === 'de' || w === 'del' ? w : w[0].toUpperCase() + w.slice(1))).join(' ');
const comunas = new Map();
for (const l of sqlLocal("select cut || '|' || comuna from censo_comunas where cod_region = '13'").split('\n').filter((x) => x.includes('|'))) {
  const [cut, nombre] = l.split('|');
  comunas.set(sinTildes(nombre), { cut, comuna: titulo(nombre) });
}
for (const [alias, real] of [['TIL TIL', 'TILTIL'], ['MARIA PINTO', 'MARÍA PINTO']]) if (comunas.has(sinTildes(real))) comunas.set(sinTildes(alias), comunas.get(sinTildes(real)));
const sinComuna = new Set();
const comunaDe = (n) => {
  const c = comunas.get(sinTildes(n));
  if (!c && txt(n)) sinComuna.add(n);
  return c ?? { cut: null, comuna: txt(n) };
};

// ---------- descargas ----------
async function csvDrive(id, archivo) {
  const ruta = RAW + archivo;
  if (!existsSync(ruta)) {
    const res = await fetch(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`${archivo}: HTTP ${res.status}`);
    writeFileSync(ruta, Buffer.from(await res.arrayBuffer()));
  }
  return parseCSV(new TextDecoder('latin1').decode(readFileSync(ruta)), ';');
}
const sanc = (await csvDrive(DRIVE.sanc, 'Sancionatorios.csv')).filter((r) => esRM(r.RegionNombre));
const fisc = (await csvDrive(DRIVE.fisc, 'Fiscalizaciones.csv')).filter((r) => esRM(r.RegionNombre));
if (!sanc.length || !fisc.length) throw new Error('Los CSV de SNIFA no traen filas de la RM.');

const ufRaw = await arcgisTodo(URL_UF, "RegionNombre like '%Metropolitana%'");
const regRaw = [];
for (const capa of [0, 1, 2, 3]) regRaw.push(...(await arcgisTodo(`${URL_REG}/${capa}`, "RegionNombre like '%etropolitana%'")));
const mpRaw = await arcgisTodo(URL_MP, "Region like '%Metropolitana%'");
const pdcRaw = await arcgisTodo(URL_PDC, "RegionNombre like '%Metropolitana%'");
if (!ufRaw.length) throw new Error('UF_total no devolvió unidades de la RM.');

// ---------- RUT del titular (ficha pública de SNIFA, con caché y cortesía) ----------
const cacheRuts = RAW + 'ruts_fichas.jsonl';
const ruts = new Map();
if (existsSync(cacheRuts)) for (const l of readFileSync(cacheRuts, 'utf8').split('\n').filter(Boolean)) { const o = JSON.parse(l); ruts.set(o.id, o.titulares); }
const decEnt = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
function parseFicha(html) {
  const t = /<table id="tResultado1"[\s\S]*?<\/table>/.exec(html)?.[0] ?? '';
  return [...t.matchAll(/<td data-label="Rut">([^<]*)<\/td>\s*<td data-label="Nombre Raz[^"]*">([^<]*)<\/td>/g)]
    .map((m) => ({ rut: decEnt(m[1]).trim(), nombre: decEnt(m[2]).replace(/\s+/g, ' ').trim() }));
}
let fichasBloqueadas = false;
const MAX_MIN = Number(process.argv.find((a) => a.startsWith('--max-min='))?.split('=')[1] ?? 20);
async function scrapearRuts(ids) {
  const pend = ids.filter((id) => !ruts.has(id));
  const limite = Date.now() + MAX_MIN * 60_000;
  console.log(`Fichas SNIFA: ${ids.length - pend.length} en caché, ${pend.length} por pedir.`);
  let i = 0, hechas = 0, fallos = 0;
  const trabajador = async () => {
    while (!fichasBloqueadas && Date.now() < limite) {
      const id = pend[i++];
      if (id === undefined) return;
      try {
        const res = await fetch(URL_FICHA(id), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120_000) });
        if (res.status === 403 || res.status === 429) { if (++fallos > 5) { fichasBloqueadas = true; console.warn(`SNIFA bloqueó las fichas (HTTP ${res.status}); paro el scraping.`); } await dormir(5000); i--; continue; }
        if (!res.ok) { fallos++; continue; }
        const titulares = parseFicha(await res.text());
        ruts.set(id, titulares);
        appendFileSync(cacheRuts, JSON.stringify({ id, titulares }) + '\n');
        if (++hechas % 500 === 0) console.log(`  ${hechas}/${pend.length} fichas`);
      } catch { fallos++; }
      await dormir(250);
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabajador));
  console.log(`Fichas SNIFA: ${hechas} pedidas, ${fallos} fallos; en total ${ruts.size}/${ids.length} con ficha.`);
}

// ---------- unidades ----------
const unidades = new Map();
const cols = (o) => ({ comuna: o.comuna, cut: o.cut });
for (const a of ufRaw) {
  const id = a.UnidadFiscalizableId;
  if (id == null || unidades.has(id)) continue;
  const c = comunaDe(a.ComunaNombre);
  unidades.set(id, {
    id_unidad: id, nombre: txt(a.Nombre), categoria: txt(a.CategoriaEconomicaNombre), subcategoria: null,
    titular_nombre: txt(a.NombreRazonSocial)?.replace(/\s+/g, ' ') ?? null, persona_id: a.PersonaId ?? null,
    direccion_texto: txt(a.Direccion), ...cols(c), lat: num(a.Latitud), lon: num(a.Longitud),
    cuenta_fiscalizaciones: a['CuentaProcesosFiscalización'] ?? null, cuenta_sancionatorios: a.CuentaProcesosSancionatorios ?? null,
    cuenta_pdc: a.CuentaPDC ?? null, cuenta_medidas: a.CuentaMP ?? null, estado_actual: txt(a.EstadoActual),
    url_snifa: txt(a.UrlSnifa) ?? URL_FICHA(id), fuente_url: URL_UF,
  });
}
const completa = (r, csv, fuente) => {
  const id = Number(r.UnidadFiscalizableId);
  if (!id) return;
  const u = unidades.get(id);
  if (u) { u.subcategoria ??= txt(r.SubCategoriaEconomicaNombre); return; }
  const c = comunaDe(r.ComunaNombre);
  unidades.set(id, {
    id_unidad: id, nombre: txt(r.Nombre), categoria: txt(r.CategoriaEconomicaNombre), subcategoria: txt(r.SubCategoriaEconomicaNombre),
    titular_nombre: null, persona_id: null, direccion_texto: null, ...cols(c), lat: num(r.Latitud), lon: num(r.Longitud),
    cuenta_fiscalizaciones: null, cuenta_sancionatorios: null, cuenta_pdc: null, cuenta_medidas: null, estado_actual: null,
    url_snifa: URL_FICHA(id), fuente_url: fuente,
  });
};
for (const r of sanc) completa(r, 'sanc', FUENTE_CSV.sanc);
for (const r of fisc) completa(r, 'fisc', FUENTE_CSV.fisc);
console.log(`Unidades: ${unidades.size} (${ufRaw.length} filas de UF_total).`);

// Primero las unidades con procedimientos: SNIFA tarda unos 30 s por ficha, así que --max-min=N acota el tiempo y la caché permite seguir después.
const prioridad = (u) => (sanc.some((r) => Number(r.UnidadFiscalizableId) === u.id_unidad) ? 0 : (u.cuenta_pdc || u.cuenta_medidas || u.cuenta_sancionatorios) ? 1 : 2);
const PRIORITARIAS = [19540];
if (!process.argv.includes('--sin-ruts')) await scrapearRuts([...PRIORITARIAS, ...[...unidades.values()].sort((a, b) => prioridad(a) - prioridad(b)).map((u) => u.id_unidad)].filter((id, i, a) => a.indexOf(id) === i && unidades.has(id)));

// Personas naturales: RUT < 50.000.000. Sin RUT, solo se conserva el nombre si es evidentemente una organización.
const ORG = /\b(S\.?A\.?|SPA|S\.?P\.?A|LTDA|LIMITADA|E\.?I\.?R\.?L|SOCIEDAD|CONDOMINIO|COMUNIDAD|MUNICIPALIDAD|I\. ?MUNICIPALIDAD|ILUSTRE|FISCO|SERVICIO|EMPRESA|CORPORACION|FUNDACION|ASOCIACION|CLUB|COOPERATIVA|JUNTA|INMOBILIARIA|CONSTRUCTORA|COMPA[NÑ]IA|INVERSIONES|AGRICOLA|COMERCIAL|MINISTERIO|UNIVERSIDAD|HOSPITAL|CLINICA|COLEGIO|INSTITUTO|PARROQUIA|IGLESIA|ADMINISTRADORA|DISTRIBUIDORA|INDUSTRIAL|PETROLEOS|CHILE|CHILENA|CHILENO|GOBIERNO|DIRECCION|SUBSECRETARIA|CORPORACI[OÓ]N)\b/i;
const nRut = (r) => Number(String(r).split('-')[0].replace(/\D/g, ''));
const normRut = (r) => { const m = /^(\d{1,2})\.?(\d{3})\.?(\d{3})-?([\dkK])$/.exec(String(r).trim()); return m ? `${Number(m[1] + m[2] + m[3])}-${m[4].toUpperCase()}` : null; };
const tokens = (s) => new Set(sinTildes(s).split(/[^A-Z0-9]+/).filter((w) => w.length > 2));
let nNaturales = 0, nRutOk = 0, nSinRut = 0;
for (const u of unidades.values()) {
  const fichas = ruts.get(u.id_unidad) ?? [];
  const ficha = fichas.find((f) => sinTildes(f.nombre) === sinTildes(u.titular_nombre)) ?? fichas[0];
  const rut = ficha ? normRut(ficha.rut) : null;
  const nombreTitular = u.titular_nombre ?? (ficha ? ficha.nombre : null);
  u.titular_rut = null; u.titular_nombre = nombreTitular; u.titular_norm = null; u.tipo_titular = null;
  if (rut) {
    nRutOk++;
    if (nRut(rut) < 50_000_000) u.tipo_titular = 'persona natural';
    else { u.tipo_titular = 'persona juridica'; u.titular_rut = rut; }
  } else if (nombreTitular && ORG.test(nombreTitular)) { u.tipo_titular = 'persona juridica'; nSinRut++; }
  else if (nombreTitular) u.tipo_titular = null;
  if (u.tipo_titular !== 'persona juridica' && nombreTitular) {
    if (u.tipo_titular === 'persona natural') nNaturales++;
    const tt = tokens(nombreTitular);
    if (u.nombre && [...tokens(u.nombre)].filter((w) => tt.has(w)).length >= 2) u.nombre = null;
    u.titular_nombre = null;
  }
}
// Titular tomado del informe de fiscalización de SNIFA (https://snifa.sma.gob.cl/General/Descargar/1104294342): la ficha no lo trae y UF_total lo da como persona natural.
const TITULAR_DOC = { 19540: { nombre: 'Plaza Egaña SpA', rut: '76447826-0', fuente: 'https://snifa.sma.gob.cl/General/Descargar/1104294342' } };
for (const [id, t] of Object.entries(TITULAR_DOC)) {
  const u = unidades.get(Number(id));
  if (u) Object.assign(u, { titular_nombre: t.nombre, titular_rut: t.rut, tipo_titular: 'persona juridica', titular_fuente: t.fuente });
}
console.log(`Titulares: ${nRutOk} con RUT, ${nNaturales} personas naturales (sin nombre ni RUT), ${nSinRut} jurídicas por nombre sin RUT.`);

const filasUF = [...unidades.values()].map((u) => ({ titular_fuente: null, ...u }));

const titDe = (id) => {
  const u = unidades.get(id);
  return { titular_nombre: u?.titular_nombre ?? null, titular_rut: u?.titular_rut ?? null, titular_norm: null };
};
const nombreDe = (id, raw) => (unidades.has(id) ? unidades.get(id).nombre : txt(raw));

// ---------- sanciones ----------
const regPorProceso = new Map();
for (const r of regRaw) {
  const k = r.ProcesoSancionId;
  const e = regPorProceso.get(k) ?? { tipos: new Set(), pago: null };
  if (txt(r.TipoSancion)) e.tipos.add(txt(r.TipoSancion));
  e.pago ??= txt(r.PagoMulta);
  regPorProceso.set(k, e);
}
const RESULTADO = { 'Terminado - Sanción': 'Sanción', 'Terminado - Absolución': 'Absolución', 'Terminado - Archivado': 'Archivado', 'Terminado - PDC Satisfactorio': 'PdC satisfactorio' };
const sanciones = new Map();
for (const r of sanc) {
  const pid = Number(r.ProcesoSancionId);
  if (!pid) continue;
  const id = Number(r.UnidadFiscalizableId) || null;
  const c = comunaDe(r.ComunaNombre);
  const reg = regPorProceso.get(pid);
  const estado = txt(r.ProcesoSancionEstado);
  sanciones.set(pid, {
    proceso_sancion_id: pid, expediente: txt(r.Expediente), id_unidad: id, nombre_unidad: nombreDe(id, r.Nombre), categoria: txt(r.CategoriaEconomicaNombre),
    ...titDe(id), tipo_procedimiento: txt(r.ProcesoSancionTipoNombre), estado, resultado: RESULTADO[estado] ?? 'En tramitación',
    fecha: fechaDMY(r.FechaInicio), fecha_termino: fechaDMY(r.FechaTermino), multa_uta: num(r.MultaTotalUTA),
    tipos_sancion: reg ? [...reg.tipos].join(', ') || null : null, pago_multa: reg?.pago ?? null, confirma_pdc: /^s/i.test(r.ConfirmaPdC ?? '') ? true : /^n/i.test(r.ConfirmaPdC ?? '') ? false : null,
    ...cols(c), lat: num(r.Latitud), lon: num(r.Longitud), url: txt(r.LinkSNIFA), fuente_url: FUENTE_CSV.sanc,
  });
}

// ---------- fiscalizaciones ----------
const fiscalizaciones = new Map();
for (const r of fisc) {
  const pid = Number(r.ProcesoFiscalizacionId);
  if (!pid) continue;
  const id = Number(r.UnidadFiscalizableId) || null;
  const c = comunaDe(r.ComunaNombre);
  fiscalizaciones.set(pid, {
    proceso_fiscalizacion_id: pid, expediente: txt(r.Expediente), anio: num(r.Ano), mes: num(r.Mes), organismo: txt(r.OrganismoPublico),
    id_unidad: id, nombre_unidad: nombreDe(id, r.Nombre), categoria: txt(r.CategoriaEconomicaNombre), subcategoria: txt(r.SubCategoriaEconomicaNombre),
    ...titDe(id), ...cols(c), lat: num(r.Latitud), lon: num(r.Longitud), url: txt(r.LinkSNIFA), fuente_url: FUENTE_CSV.fisc,
  });
}

// ---------- medidas provisionales (la capa no trae id de unidad: se cruza por nombre, comuna y cercanía) ----------
const porNombre = new Map();
for (const u of unidades.values()) { const k = sinTildes(u.nombre) + '|' + sinTildes(u.comuna); (porNombre.get(k) ?? porNombre.set(k, []).get(k)).push(u); }
const medidas = new Map();
for (const a of mpRaw) {
  const exp = txt(a.Expediente);
  if (!exp) continue;
  const c = comunaDe(a.Comuna);
  const cand = porNombre.get(sinTildes(a.UnidadFiscalizable) + '|' + sinTildes(c.comuna)) ?? [];
  const u = cand.length === 1 ? cand[0] : null;
  medidas.set(exp, {
    expediente: exp, id_unidad: u?.id_unidad ?? null, nombre_unidad: u ? u.nombre : txt(a.UnidadFiscalizable), categoria: txt(a.Categoria),
    ...(u ? titDe(u.id_unidad) : { titular_nombre: null, titular_rut: null, titular_norm: null }),
    estado: txt(a.Estado), fecha_inicio: fechaDMY(a.MedidaProvisionalFechaInicio), ...cols(c), lat: num(a.Latitud), lon: num(a.Longitud),
    url: txt(a.URLSnifa), fuente_url: URL_MP,
  });
}

// ---------- programas de cumplimiento ----------
const fechaIso = (v) => (/^\d{4}-\d{2}-\d{2}/.test(v ?? '') ? v.slice(0, 10) : fechaDMY(v));
const pdcs = new Map();
for (const a of pdcRaw.sort((x, y) => (x.UltimaVersion ?? 0) - (y.UltimaVersion ?? 0))) {
  const pdcId = Number(/Ficha\/(\d+)/.exec(a.Ficha_SNIFA ?? '')?.[1]);
  if (!pdcId) continue;
  const id = a.UnidadFiscalizableId ?? null;
  const c = comunaDe(a.ComunaNombre);
  pdcs.set(pdcId, {
    pdc_id: pdcId, proceso_sancion_id: a.ProcesoSancionId ?? null, expediente: txt(a.Expediente), tipo: txt(a.Tipo), estado: txt(a.Estao),
    fecha_resolucion: fechaIso(a.FechaResolucion), fecha_termino: fechaIso(a.FechaTermino), monto_clp: num(a.Monto_CLP),
    id_unidad: id, nombre_unidad: nombreDe(id, a.Nombre), ...titDe(id), ...cols(c), lat: num(a.DireccionLatitud), lon: num(a.DireccionLongitud),
    url: txt(a.Ficha_SNIFA), fuente_url: URL_PDC,
  });
}

// ---------- carga ----------
const lista = (m) => [...m.values()];
const juegos = [
  ['sma_unidades_fiscalizables', filasUF, 'id_unidad'],
  ['sma_sanciones', lista(sanciones), 'proceso_sancion_id'],
  ['sma_fiscalizaciones', lista(fiscalizaciones), 'proceso_fiscalizacion_id'],
  ['sma_medidas', lista(medidas), 'expediente'],
  ['sma_programas_cumplimiento', lista(pdcs), 'pdc_id'],
];
for (const [t, filas, clave] of juegos) {
  if (!filas.length) throw new Error(`${t}: la fuente no dio filas, no cargo una tabla vacía.`);
  await upsert(t, filas, clave);
}
const conGeom = ['sma_unidades_fiscalizables', 'sma_sanciones', 'sma_fiscalizaciones', 'sma_medidas', 'sma_programas_cumplimiento'];
sqlLocal("update public.sma_unidades_fiscalizables set geom = extensions.st_setsrid(extensions.st_point(lon, lat), 4326) where lat is not null and lon is not null and geom is null");
if (sqlLocal("select to_regproc('public.normalizar_nombre') is not null") === 't') {
  for (const t of conGeom) sqlLocal(`update public.${t} set titular_norm = public.normalizar_nombre(titular_nombre) where titular_nombre is not null and titular_norm is null`);
}

const notasComunes = 'RM. Titular y RUT de la ficha SNIFA; personas naturales sin nombre ni RUT.';
const reg = [
  ['sma_unidades_fiscalizables', 'Unidades fiscalizables SMA con titular, RUT y dirección', URL_UF, filasUF.length, 'Fuente: IDE UF_total + fichas SNIFA (' + URL_FICHA('<id>') + '). ' + notasComunes],
  ['sma_sanciones', 'Procedimientos sancionatorios SMA con resultado y multa (UTA)', FUENTE_CSV.sanc, sanciones.size, 'Complementa IDE Registro_sanciones (tipo de sanción y pago).'],
  ['sma_fiscalizaciones', 'Fiscalizaciones ambientales publicadas en SNIFA', FUENTE_CSV.fisc, fiscalizaciones.size, 'Titular desde sma_unidades_fiscalizables.'],
  ['sma_medidas', 'Medidas provisionales SMA', URL_MP, medidas.size, 'La capa no trae id de unidad: cruzada por nombre y comuna cuando es única.'],
  ['sma_programas_cumplimiento', 'Programas de cumplimiento SMA con monto', URL_PDC, pdcs.size, 'Monto en CLP.'],
];
for (const [tabla, fuente, fuente_url, filas, notas] of reg) {
  await registrarCarga({ tabla, fuente, organismo: 'SMA', fuente_url, cobertura: 'Región Metropolitana', filas, script: 'scripts/cargar_sma_fiscalizacion.mjs', notas });
}
if (sinComuna.size) console.warn('Comunas sin CUT:', [...sinComuna]);
if (fichasBloqueadas) console.warn('Las fichas SNIFA quedaron bloqueadas: faltan RUT.');
