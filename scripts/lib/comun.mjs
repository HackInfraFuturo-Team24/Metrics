// Utilidades compartidas por los scripts de carga.
import { inflateRawSync } from 'node:zlib';
import { execSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

process.loadEnvFile(new URL('../../.env', import.meta.url));
const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
/**
 * Destino de la carga. Por defecto Supabase (REST). Con DESTINO=local en .env o el flag --local,
 * se escribe en el PostgreSQL local de Joaquín (metrics_mejorada, compartido por Tailscale) usando psql.
 * Variables: LOCAL_PSQL (ruta a psql), LOCAL_PGPASSFILE, LOCAL_PGHOST, LOCAL_PGPORT, LOCAL_PGUSER, LOCAL_PGDATABASE.
 */
export const LOCAL = process.env.DESTINO === 'local' || process.argv.includes('--local');
if (!LOCAL && (!SUPABASE_URL || !SUPABASE_SECRET_KEY)) throw new Error('Faltan SUPABASE_URL o SUPABASE_SECRET_KEY en .env');
if (LOCAL) console.log('🖥️  Destino: PostgreSQL local ' + (process.env.LOCAL_PGDATABASE ?? 'metrics_mejorada') + ' (no Supabase)');

// The .env PG* point to Supabase, and psql prefers PGPASSWORD over the passfile.
function envSinSupabase() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^PG[A-Z]+$/.test(k)) delete env[k];
  return env;
}

/** Ejecuta SQL en el PostgreSQL local con psql y devuelve la salida (sin encabezados). db: otra base del mismo servidor. */
export function sqlLocal(sql, { db } = {}) {
  const r = spawnSync(process.env.LOCAL_PSQL ?? 'psql', [
    '-h', process.env.LOCAL_PGHOST ?? '127.0.0.1', '-p', process.env.LOCAL_PGPORT ?? '55443',
    '-U', process.env.LOCAL_PGUSER ?? 'metrics_local', '-d', db ?? process.env.LOCAL_PGDATABASE ?? 'metrics_mejorada',
    '-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1',
  ], {
    input: sql, encoding: 'utf8', maxBuffer: 1 << 30,
    env: { ...envSinSupabase(), PGCLIENTENCODING: 'UTF8', ...(process.env.LOCAL_PGPASSFILE ? { PGPASSFILE: process.env.LOCAL_PGPASSFILE } : {}) },
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error('psql: ' + r.stderr);
  return r.stdout.trim();
}
const literal = (texto) => { const t = '$j' + randomBytes(4).toString('hex') + '$'; return t + texto + t; };
const ident = (n) => '"' + String(n).replace(/"/g, '""') + '"';

const HEADERS = {
  apikey: SUPABASE_SECRET_KEY,
  Authorization: `Bearer ${SUPABASE_SECRET_KEY}`,
  'Content-Type': 'application/json',
};

/** Quién está cargando: CARGADO_POR del .env o, si no está, el nombre de git. */
export function quienCarga() {
  if (process.env.CARGADO_POR) return process.env.CARGADO_POR;
  try {
    return execSync('git config user.name', { encoding: 'utf8' }).trim() || 'desconocido';
  } catch {
    return 'desconocido';
  }
}

/**
 * Revisa registro_cargas ANTES de cargar. Si otra persona ya cargó la misma tabla o la misma
 * URL de origen, se detiene para no duplicar. Para recargar algo ajeno a propósito: --forzar
 */
export async function revisarFuente({ tabla, fuente_url }) {
  let previas;
  if (LOCAL) {
    previas = JSON.parse(sqlLocal("select coalesce(json_agg(r), '[]') from registro_cargas r where tabla = " + literal(tabla) + ' or fuente_url = ' + literal(fuente_url)));
  } else {
  const q = `or=(tabla.eq.${encodeURIComponent(tabla)},fuente_url.eq.${encodeURIComponent(fuente_url)})`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/registro_cargas?select=*&${q}`, { headers: HEADERS });
  if (!res.ok) throw new Error(`No pude leer registro_cargas: HTTP ${res.status} ${await res.text()}`);
  previas = await res.json();
  }
  const yo = quienCarga();
  const ajenas = previas.filter((p) => p.cargado_por !== yo);
  for (const p of previas) {
    console.log(`ℹ️  Ya registrada: tabla "${p.tabla}" desde ${p.fuente_url} por ${p.cargado_por} (última carga ${p.ultima_carga}).`);
  }
  if (ajenas.length && !process.argv.includes('--forzar')) {
    throw new Error(
      `Esta fuente o tabla ya la cargó ${ajenas.map((p) => p.cargado_por).join(', ')}. ` +
        'Coordina con esa persona. Si de verdad hay que recargarla, corre el script con --forzar.',
    );
  }
}

/** Registra (o actualiza) la carga en registro_cargas DESPUÉS de subir los datos. */
export async function registrarCarga({ tabla, fuente, organismo, fuente_url, cobertura, filas, script, notas }) {
  if (LOCAL) {
    await upsert('registro_cargas', [{
      tabla, fuente, organismo, fuente_url, cobertura, filas, script, notas: notas ?? null,
      cargado_por: quienCarga(), ultima_carga: new Date().toISOString(),
    }], 'tabla');
    console.log('✅ Registrada en registro_cargas (local): ' + tabla + ' (' + filas + ' filas, por ' + quienCarga() + ').');
    return;
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/registro_cargas?on_conflict=tabla`, {
    method: 'POST',
    headers: { ...HEADERS, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{
      tabla, fuente, organismo, fuente_url, cobertura, filas, script, notas: notas ?? null,
      cargado_por: quienCarga(), ultima_carga: new Date().toISOString(),
    }]),
  });
  if (!res.ok) throw new Error(`No pude registrar la carga: HTTP ${res.status} ${await res.text()}`);
  console.log(`✅ Registrada en registro_cargas: ${tabla} (${filas} filas, por ${quienCarga()}).`);
}

/** Inserta o actualiza filas en una tabla de Supabase, en lotes. */
export async function upsert(tabla, filas, onConflict, lote = 1000) {
  if (LOCAL) {
    const clave = onConflict.split(',').map((c) => c.trim());
    for (let i = 0; i < filas.length; i += lote) {
      const parte = filas.slice(i, i + lote);
      const cols = [...new Set(parte.flatMap(Object.keys))];
      const lista = cols.map(ident).join(', ');
      const resto = cols.filter((c) => !clave.includes(c));
      const accion = resto.length ? 'do update set ' + resto.map((c) => ident(c) + ' = excluded.' + ident(c)).join(', ') : 'do nothing';
      sqlLocal('insert into public.' + ident(tabla) + ' (' + lista + ') select ' + lista +
        ' from json_populate_recordset(null::public.' + ident(tabla) + ', ' + literal(JSON.stringify(parte)) + ')' +
        ' on conflict (' + clave.map(ident).join(', ') + ') ' + accion + ';');
    }
    return;
  }
  for (let i = 0; i < filas.length; i += lote) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tabla}?on_conflict=${onConflict}`, {
      method: 'POST',
      headers: { ...HEADERS, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(filas.slice(i, i + lote)),
    });
    if (!res.ok) throw new Error(`Supabase ${tabla} HTTP ${res.status}: ${await res.text()}`);
  }
}

/**
 * Descarga todas las filas de una capa ArcGIS REST, paginando.
 * Sin opciones devuelve solo atributos. Con { geometria: true } devuelve { attributes, geometry } en WGS84;
 * simplificar = tolerancia en grados (0.0001 ≈ 10 m) para aligerar polígonos.
 */
export async function arcgisTodo(capaUrl, where, { geometria = false, simplificar, pagina = 1000 } = {}) {
  const filas = [];
  for (let offset = 0; ; offset += pagina) {
    const q = new URLSearchParams({
      where, outFields: '*', returnGeometry: String(geometria), outSR: '4326', f: 'json',
      resultOffset: String(offset), resultRecordCount: String(pagina),
    });
    if (simplificar) q.set('maxAllowableOffset', String(simplificar));
    const res = await fetch(`${capaUrl}/query?${q}`);
    if (!res.ok) throw new Error(`${capaUrl} HTTP ${res.status}`);
    const data = await res.json();
    if (data.error) throw new Error(`${capaUrl}: ${JSON.stringify(data.error)}`);
    filas.push(...data.features.map((f) => (geometria ? f : f.attributes)));
    if (!data.exceededTransferLimit || data.features.length === 0) return filas;
  }
}

/** Convierte anillos Esri (horario = exterior, antihorario = hoyo) a MultiPolygon GeoJSON. */
export function esriAMultiPolygon(rings) {
  const area = (r) => r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + (x2 - x1) * (y2 + y1); }, 0);
  const polys = [];
  for (const ring of rings ?? []) {
    if (ring.length < 4) continue;
    if (area(ring) > 0 || !polys.length) polys.push([ring]);
    else polys.at(-1).push(ring);
  }
  return polys.length ? { type: 'MultiPolygon', coordinates: polys } : null;
}

/** Fecha en milisegundos (ArcGIS) → "yyyy-mm-dd". */
export const fechaMs = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : null);

/** Parser CSV simple con soporte de comillas. */
export function parseCSV(texto, sep = ',') {
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += c;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  const [cab, ...resto] = filas.filter((f) => f.length > 1 || f[0]);
  return resto.map((f) => Object.fromEntries(cab.map((k, j) => [k.replace(/^﻿/, ''), f[j] ?? ''])));
}

/** Extrae un archivo de un .zip en memoria (sin dependencias). */
export function leerDeZip(buffer, nombre, binario = false) {
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buffer.readUInt32LE(eocd + 16);
  const total = buffer.readUInt16LE(eocd + 10);
  for (let i = 0; i < total; i++) {
    const metodo = buffer.readUInt16LE(p + 10);
    const comprimido = buffer.readUInt32LE(p + 20);
    const lenNombre = buffer.readUInt16LE(p + 28);
    const lenExtra = buffer.readUInt16LE(p + 30);
    const lenComent = buffer.readUInt16LE(p + 32);
    const local = buffer.readUInt32LE(p + 42);
    const n = buffer.toString('utf8', p + 46, p + 46 + lenNombre);
    if (n === nombre) {
      const ini = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const datos = buffer.subarray(ini, ini + comprimido);
      const contenido = metodo === 0 ? datos : inflateRawSync(datos);
      return binario ? contenido : contenido.toString('utf8');
    }
    p += 46 + lenNombre + lenExtra + lenComent;
  }
  throw new Error(`${nombre} no está en el zip`);
}

/** Lee la primera hoja de un .xlsx (en memoria) como arreglo de filas [col A, col B, ...]. Sin dependencias. */
export function leerXlsx(buffer) {
  const xml = (n) => { try { return leerDeZip(buffer, n); } catch { return ''; } };
  const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const compartidos = [...xml('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => dec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const hoja = xml('xl/worksheets/sheet1.xml');
  const colIdx = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return [...hoja.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) => {
    const fila = [];
    for (const c of r[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, ref, attrs, cuerpo = ''] = c;
      const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
      const inline = /<t[^>]*>([\s\S]*?)<\/t>/.exec(cuerpo)?.[1];
      fila[colIdx(ref)] = /t="s"/.test(attrs) ? compartidos[Number(v)] : dec(inline ?? v ?? '');
    }
    return fila;
  });
}

export const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
export const txt = (v) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
/** "dd-mm-yyyy" → "yyyy-mm-dd" */
export const fechaDMY = (v) => {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(v ?? '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
/** Caja aproximada de la Región Metropolitana, para descartar coordenadas erróneas. */
export const enRM = (lat, lon) => lat > -34.4 && lat < -32.8 && lon > -71.8 && lon < -69.7;
