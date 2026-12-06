// Todos los expedientes del SEIA (e-SEIA) de la Región Metropolitana, con cualquier estado.
// Fuente: Servicio de Evaluación Ambiental, https://seia.sea.gob.cl/busqueda/buscarProyecto.php
// Tabla destino: public.seia_expedientes (sql/020_seia_expedientes.sql).
// Uso: node scripts/cargar_seia_expedientes.mjs --local   (--refrescar ignora la caché de data/raw/seia)
// Por año de presentación baja el listado JSON y el Excel de resultados (que trae fecha de calificación,
// sector y coordenadas, con el id del expediente en los hipervínculos). Después agrega RUT desde el directorio
// de titulares y las observaciones ciudadanas desde la pestaña PAC. No guarda el representante legal: es una persona natural.
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { upsert, sqlLocal, leerXlsx, leerDeZip, num, txt, enRM, revisarFuente, registrarCarga, LOCAL } from './lib/comun.mjs';

if (!LOCAL) throw new Error('Este script carga solo al PostgreSQL local: corre con --local.');

const BASE = 'https://seia.sea.gob.cl';
const FUENTE = `${BASE}/busqueda/buscarProyecto.php`;
const UA = 'metrics-hackathon-loader/1.0';
const RAW = new URL('../data/raw/seia/', import.meta.url).pathname;
const REFRESCAR = process.argv.includes('--refrescar');
mkdirSync(RAW, { recursive: true });

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const latin1 = new TextDecoder('latin1');

class Sesion {
  cookies = new Map();
  async pedir(url, init = {}, intentos = 4) {
    for (let i = 1; ; i++) {
      try {
        const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
        const res = await fetch(url.startsWith('http') ? url : BASE + url, {
          ...init,
          headers: { 'User-Agent': UA, ...(cookie ? { Cookie: cookie } : {}), ...(init.headers ?? {}) },
          signal: AbortSignal.timeout(180_000),
        });
        for (const c of res.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const j = kv.indexOf('='); this.cookies.set(kv.slice(0, j), kv.slice(j + 1)); }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
      } catch (e) {
        if (i >= intentos) throw new Error(`${url}: ${e.message}`);
        await dormir(2000 * i);
      }
    }
  }
  post(url, datos) {
    return this.pedir(url, { method: 'POST', body: new URLSearchParams(datos), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  }
}

const PARAMS_BUSQUEDA = { nombre: '', titular: '', folio: '', selectRegion: '13', selectComuna: '', tipoPresentacion: 'Ambos', projectStatus: '', PresentacionMin: '', PresentacionMax: '', CalificaMin: '', CalificaMax: '', sectores_economicos: '', razoningreso: '', id_tipoexpediente: '', orderColumn: 'FECHA_PRESENTACION', orderDir: 'ASC' };

async function listadoDeBusqueda(s, filtros, limit = 100, soloTotal = false) {
  const pedir = async (offset, lim) => {
    for (let i = 1; ; i++) {
      const b = await s.post('/busqueda/buscarProyectoResumenAction.php', { ...PARAMS_BUSQUEDA, ...filtros, offset: String(offset), limit: String(lim) });
      try { return JSON.parse(latin1.decode(b)); } catch (e) { if (i >= 5) throw e; await dormir(5000 * i); }
    }
  };
  const primera = await pedir(1, limit);
  const total = Number(primera.recordsTotal);
  const filas = [...primera.data];
  if (soloTotal) return { total, filas };
  // El servidor salta (offset - 1) * 10 filas sin importar el límite: con límite 100 hay que avanzar de a 10.
  for (let p = 2; filas.length < total && (p - 1) * limit < total; p++) {
    await dormir(300);
    const r = await pedir(1 + (p - 1) * (limit / 10), limit);
    if (!r.data.length) break;
    filas.push(...r.data);
  }
  return { total, filas };
}

// Excel de la última búsqueda de la sesión: solo entrega los primeros 1000 resultados.
async function excelDeBusqueda(s) {
  const buf = await s.pedir('/busqueda/buscarProyectoActionExcel.php');
  const filas = leerXlsx(buf).slice(1);
  const rels = leerDeZip(buf, 'xl/worksheets/_rels/sheet1.xml.rels');
  const ids = [...rels.matchAll(/id_expediente=(\d+)/g)].map((m) => m[1]);
  if (ids.length !== filas.length) throw new Error(`Excel: ${filas.length} filas y ${ids.length} hipervínculos`);
  const serial = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? new Date(Math.round((Math.floor(n) - 25569) * 86400000)).toISOString().slice(0, 10) : null; };
  return filas.map((f, i) => ({
    id: ids[i], provincia: txt(f[5]), tipologia_codigo: txt(f[6]), fecha_calificacion: serial(f[12]), sector: txt(f[13]),
    lat: num(f[14]), lon: num(f[15]),
  }));
}

async function descargarListado() {
  const cache = RAW + 'expedientes_rm.json';
  if (existsSync(cache) && !REFRESCAR) return JSON.parse(readFileSync(cache, 'utf8'));
  const s = new Sesion();
  await s.pedir('/busqueda/buscarProyecto.php');
  const todo = await listadoDeBusqueda(s, {}, 1, true);
  console.log(`Total RM según el buscador: ${todo.total}`);
  const lista = new Map(), excel = new Map();
  const anioFin = new Date().getFullYear();
  for (let a = 1992; a <= anioFin; a++) {
    const anio = RAW + `anio_${a}.json`;
    let r, ex;
    if (existsSync(anio) && !REFRESCAR) ({ r, ex } = JSON.parse(readFileSync(anio, 'utf8')));
    else {
      r = await listadoDeBusqueda(s, { PresentacionMin: `01/01/${a}`, PresentacionMax: `31/12/${a}` });
      if (r.total >= 1000) throw new Error(`El año ${a} tiene ${r.total} expedientes y el Excel corta en 1000: parte el año en meses.`);
      ex = r.total ? await excelDeBusqueda(s) : [];
      writeFileSync(anio, JSON.stringify({ r, ex }));
    }
    if (!r.total) continue;
    for (const f of r.filas) lista.set(f.EXPEDIENTE_ID, f);
    for (const e of ex) excel.set(e.id, e);
    console.log(`  ${a}: ${r.total} expedientes`);
    await dormir(300);
  }
  if (lista.size !== todo.total) throw new Error(`Por año suman ${lista.size} y el buscador dice ${todo.total}: faltan expedientes sin fecha o fuera de rango.`);
  const salida = [...lista.values()].map((f) => ({ ...f, excel: excel.get(f.EXPEDIENTE_ID) ?? null }));
  writeFileSync(cache, JSON.stringify(salida));
  return salida;
}

const rutValido = (rut) => {
  const m = /^(\d{1,8})-([\dK])$/.exec(rut ?? '');
  if (!m) return false;
  let suma = 0, f = 2;
  for (const d of [...m[1]].reverse()) { suma += Number(d) * f; f = f === 7 ? 2 : f + 1; }
  const dv = 11 - (suma % 11);
  return m[2] === (dv === 11 ? '0' : dv === 10 ? 'K' : String(dv));
};
const claveNombre = (n) => n.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim();

async function directorioRut() {
  const cache = RAW + 'titulares_rm.json';
  if (existsSync(cache) && !REFRESCAR) return JSON.parse(readFileSync(cache, 'utf8'));
  const s = new Sesion();
  await s.pedir('/busqueda/buscarTitular.php');
  const q = new URLSearchParams({ busca: 'true', tipo: 'TITULARES', subtipo: 'EMPRESA', nombre_rut: '', avanzada: '1', presentacion: 'Ambos' });
  q.append('regiones[]', '13');
  await s.pedir('/busqueda/buscarTitularAction.php?' + q);
  const filas = [];
  for (let start = 0; ; start += 1000) {
    const r = JSON.parse(latin1.decode(await s.post('/busqueda/buscarTitularActionAjax.php', { draw: '1', start: String(start), length: '1000', tipo: 'TITULARES', subtipo: 'EMPRESA' })));
    filas.push(...r.data);
    if (filas.length >= r.recordsFiltered || !r.data.length) break;
    await dormir(300);
  }
  const salida = filas.map((f) => ({ nombre: /<a[^>]*>([\s\S]*?)<\/a>/.exec(f[0])?.[1].replace(/&amp;/g, '&').trim() ?? '', rut: String(f[1] ?? '').trim().toUpperCase() }));
  writeFileSync(cache, JSON.stringify(salida));
  return salida;
}

// Persona natural vs empresa: el SEA no lo distingue en el listado. Una persona natural no tiene
// ninguna palabra corporativa ni de institución en el nombre.
const PALABRAS_JURIDICAS = new RegExp('(^|[^a-z])(' + [
  'spa', 'sa', 'ltda', 'limitada', 'eirl', 'ag', 'sociedad', 'sociedades', 'inmobiliaria', 'inmobiliarias', 'inmobiliario', 'constructora', 'empresa', 'empresas',
  'compania', 'cia', 'corporacion', 'fundacion', 'municipalidad', 'ilustre', 'ministerio', 'subsecretaria', 'servicio', 'servicios', 'gobierno', 'fisco', 'direccion', 'comunidad', 'comunidades',
  'cooperativa', 'asociacion', 'club', 'junta', 'banco', 'agricola', 'agricolas', 'forestal', 'minera', 'mineras', 'energia', 'grupo', 'holding', 'chile', 'chilena', 'chileno', 'santiago',
  'parque', 'hospital', 'universidad', 'instituto', 'colegio', 'administradora', 'inversiones', 'inversion', 'transportes', 'transporte', 'industrial', 'industrias', 'comercial', 'comercializadora',
  'proyectos', 'desarrollo', 'propiedades', 'metro', 'aguas', 'gas', 'electrica', 'electricas', 'distribucion', 'generadora', 'solar', 'fotovoltaico', 'eolico', 'concesionaria', 'consorcio',
  'hnos', 'hermanos', 'hijos', 'sucesion', 'parcelacion', 'condominio', 'copropietarios', 'club', 'iglesia', 'obispado', 'congregacion', 'arzobispado', 'sindicato', 'federacion', 'confederacion',
  'cia', 'inc', 'corp', 'gmbh', 'sl', 'ltd', 'llc', 'bv', 'sac', 'srl', 'ingenieria', 'consultora', 'consultores', 'constructoras', 'rentas', 'renta', 'negocios', 'agropecuaria', 'ganadera', 'frutera',
  'vina', 'viña', 'hacienda', 'fundo', 'agroindustrial', 'automotriz', 'logistica', 'supermercados', 'centro', 'clinica', 'laboratorio', 'laboratorios', 'planta', 'plantas', 'terminal', 'terminales', 'puerto',
  'comite', 'allegados', 'nacional', 'regional', 'metropolitana', 'metropolitano', 'publica', 'publico', 'cementerio', 'cementerios', 'parroquia', 'liceo', 'escuela', 'jardin', 'edificio', 'edificios', 'torres', 'torre',
].join('|') + ')([^a-z]|$)');
const esPersonaNatural = (nombre) => {
  const k = claveNombre(nombre).replace(/(^| )s a( |$)/g, ' sa ').replace(/(^| )s p a( |$)/g, ' spa ').replace(/(^| )e i r l( |$)/g, ' eirl ').trim();
  if (!k || /[0-9&]/.test(k) || k.split(' ').some((w) => w.length === 1)) return false;
  if (PALABRAS_JURIDICAS.test(k)) return false;
  const palabras = k.split(' ');
  return palabras.length >= 2 && palabras.length <= 5;
};

const MAX_REINTENTOS_DETALLE = 3;
async function detalles(ids) {
  const archivo = RAW + 'detalle.jsonl';
  const hechos = new Map();
  if (existsSync(archivo) && !REFRESCAR) for (const l of readFileSync(archivo, 'utf8').split('\n')) if (l) { const d = JSON.parse(l); hechos.set(d.id, d); }
  const pendientes = ids.filter((id) => !hechos.has(id));
  console.log(`Detalle (ficha y PAC): ${hechos.size} en caché, ${pendientes.length} por consultar.`);
  const s = new Sesion();
  let i = 0, hechosAhora = 0;
  const trabajador = async () => {
    while (i < pendientes.length) {
      const id = pendientes[i++];
      const d = { id, pac_docs: null, obs: null, error: null };
      try {
        const p = latin1.decode(await s.pedir(`/expediente/xhr_documentos_pac.php?id_expediente=${id}&incluyePac=2`, {}, MAX_REINTENTOS_DETALLE));
        const nombres = [...p.matchAll(/<td class='td-primary'><a [^>]*>([^<]*)<\/a>/g)].map((m) => m[1].replace(/\s+/g, ' ').trim());
        d.obs = nombres.filter((n) => /^observaci[oó]n/i.test(n)).length;
        d.pac_docs = nombres.filter((n) => /\bPAC\b/.test(n)).length;
      } catch (e) { d.error = e.message.slice(0, 200); }
      appendFileSync(archivo, JSON.stringify(d) + '\n');
      hechos.set(id, d);
      if (++hechosAhora % 250 === 0) console.log(`  ${hechosAhora}/${pendientes.length}`);
      await dormir(150);
    }
  };
  await Promise.all([trabajador(), trabajador(), trabajador()]);
  return hechos;
}

const fechaBarras = (v) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v ?? ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const monto = (v) => num(String(v ?? '').replace(/\./g, '').replace(',', '.'));
const arreglar = (t) => txt(t)?.replace(/\s+/g, ' ');

await revisarFuente({ tabla: 'seia_expedientes', fuente_url: FUENTE });
const lista = await descargarListado();
const directorio = await directorioRut();

const rutsPorNombre = new Map();
for (const { nombre, rut } of directorio) {
  if (!rutValido(rut) || rut === '0-0') continue;
  const k = claveNombre(nombre);
  if (!rutsPorNombre.has(k)) rutsPorNombre.set(k, new Set());
  rutsPorNombre.get(k).add(rut);
}

const esEmpresa = new Map();
for (const f of lista) { const n = arreglar(f.TITULAR); esEmpresa.set(f.EXPEDIENTE_ID, !!n && !esPersonaNatural(n)); }
const detalle = await detalles(lista.map((f) => f.EXPEDIENTE_ID));

const filas = [];
let sinCoord = 0, rutAmbiguo = 0;
for (const f of lista) {
  const x = f.excel;
  const comunas = (arreglar(f.COMUNA_NOMBRE) ?? '').split(',').map((c) => c.trim()).filter(Boolean);
  const nombreTitular = arreglar(f.TITULAR);
  const empresa = esEmpresa.get(f.EXPEDIENTE_ID);
  const ruts = empresa ? rutsPorNombre.get(claveNombre(nombreTitular)) : null;
  if (ruts && ruts.size > 1) rutAmbiguo++;
  const d = detalle.get(f.EXPEDIENTE_ID);
  const consultado = d && !d.error && d.obs !== null;
  const coordOk = x && x.lat !== null && x.lon !== null && enRM(x.lat, x.lon);
  if (!coordOk) sinCoord++;
  const cod = x?.tipologia_codigo ?? null;
  filas.push({
    id_expediente: Number(f.EXPEDIENTE_ID),
    nombre: arreglar(f.EXPEDIENTE_NOMBRE) ?? '(sin nombre)',
    tipo: txt(f.WORKFLOW_DESCRIPCION),
    estado: txt(f.ESTADO_PROYECTO),
    fecha_ingreso: fechaBarras(f.FECHA_PRESENTACION_FORMAT),
    fecha_calificacion: x?.fecha_calificacion ?? null,
    region: 'Región Metropolitana de Santiago',
    comuna: comunas[0] ?? null,
    comunas: comunas.length ? comunas : null,
    provincia: x?.provincia ?? null,
    sector: x?.sector ?? null,
    tipologia_codigo: cod ?? txt(f.TIPO_PROYECTO),
    tipologia: arreglar(f.DESCRIPCION_TIPOLOGIA),
    es_inmobiliario: (cod ?? txt(f.TIPO_PROYECTO)) ? /^h(\.|$)/i.test(cod ?? txt(f.TIPO_PROYECTO)) : null,
    inversion_musd: monto(f.INVERSION_MM_FORMAT),
    tipo_titular: nombreTitular ? (empresa ? 'empresa' : 'persona natural') : null,
    titular_nombre: empresa ? nombreTitular : null,
    titular_rut: ruts && ruts.size === 1 ? [...ruts][0] : null,
    tuvo_pac: consultado ? d.obs > 0 || d.pac_docs > 0 : null,
    observaciones_pac: consultado ? d.obs : null,
    url_ficha: f.EXPEDIENTE_URL_FICHA,
    lat: coordOk ? x.lat : null,
    lon: coordOk ? x.lon : null,
    fuente_url: f.EXPEDIENTE_URL_FICHA,
  });
}
if (!filas.length) throw new Error('El SEIA no devolvió expedientes.');

sqlLocal(readFileSync(new URL('../sql/020_seia_expedientes.sql', import.meta.url), 'utf8'));
await upsert('seia_expedientes', filas, 'id_expediente');
sqlLocal(`
update public.seia_expedientes set geom = extensions.st_setsrid(extensions.st_point(lon, lat), 4326) where lat is not null and lon is not null;
update public.seia_expedientes set titular_norm = public.normalizar_nombre(titular_nombre) where titular_nombre is not null;
update public.seia_expedientes e set cut = c.cut from public.comunas_ref c where public.normalizar_nombre(c.nombre) = public.normalizar_nombre(e.comuna);
`);

await registrarCarga({
  tabla: 'seia_expedientes', fuente: 'e-SEIA: expedientes de evaluación ambiental, todos los estados', organismo: 'SEA',
  fuente_url: FUENTE, cobertura: 'Región Metropolitana, 1993 a 2026', filas: filas.length, script: 'scripts/cargar_seia_expedientes.mjs',
  notas: 'Titulares personas naturales sin nombre. observaciones_pac = documentos de observación en la pestaña PAC. RUT desde el directorio de titulares del SEA, solo si el nombre tiene un único RUT válido.',
});
console.log(`Cargados ${filas.length} expedientes (sin coordenadas válidas: ${sinCoord}; nombres de titular con más de un RUT: ${rutAmbiguo}).`);
