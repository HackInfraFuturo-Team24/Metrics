import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

export const RAW = new URL('../../data/raw/permisos_edificacion/', import.meta.url).pathname;
const UA = 'metrics-hackathon-loader/1.0';
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/** Descarga con caché en data/raw y pausa entre requests. Devuelve null si el sitio responde 403/404. */
export async function traer(url, archivo, { ms = 800 } = {}) {
  mkdirSync(RAW, { recursive: true });
  const ruta = RAW + archivo;
  if (existsSync(ruta)) return readFileSync(ruta, 'utf8');
  await pausa(ms);
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (res.status === 403 || res.status === 404) return null;
  if (!res.ok) throw new Error(`${url} HTTP ${res.status}`);
  const texto = await res.text();
  writeFileSync(ruta, texto);
  return texto;
}

export const sinTildes = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
export const limpiar = (s) => String(s ?? '').replace(/&nbsp;| /g, ' ').replace(/\s+/g, ' ').trim();

export function decodificar(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' })[n]);
}
export const sinHtml = (s) => limpiar(decodificar(String(s).replace(/<[^>]+>/g, ' ')));

/** dd-mm-yy o dd-mm-yyyy → yyyy-mm-dd (los años de 2 dígitos son 20xx). */
export function fechaISO(v) {
  const m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/.exec(String(v ?? '').trim());
  if (!m) return null;
  const anio = m[3].length === 2 ? '20' + m[3] : m[3];
  const d = `${anio}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const t = new Date(d + 'T00:00:00Z');
  return Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== d ? null : d;
}

const JURIDICA = /\b(S\.?\s?A\.?|SPA|S\.P\.A\.?|LTDA\.?|LIMITADA|E\.?I\.?R\.?L\.?|INMOBILIARIA|SOCIEDAD|SOC\.|CONSTRUCTORA|FUNDACI[OÓ]N|CORPORACI[OÓ]N|COMUNIDAD|ASOCIACI[OÓ]N|MUNICIPALIDAD|FISCO|SERVICIO|UNIVERSIDAD|COLEGIO|CLUB|CIA\.?|COMPA[NÑ][IÍ]A|EMPRESA|INVERSIONES|INVERSI[OÓ]N|ADMINISTRADORA|AGENCIA|BANCO|IGLESIA|CONGREGACI[OÓ]N|FONDO|HOLDING|GRUPO|COOPERATIVA|ARZOBISPADO|INSTITUTO|CENTRO|HOSPITAL|CL[IÍ]NICA|HOTEL|COPROPIETARIOS|EDIFICIO|CONDOMINIO|GOBIERNO|MINISTERIO|PARROQUIA|FERROCARRIL|METRO|ENEL|CHILE)\b/i;
const VACIO = /^(sin informaci[oó]n|n\/a|no hay|-+)?$/i;

/** Clasifica al titular. Personas naturales: no se guarda nombre. */
export function titular(nombre) {
  const n = limpiar(nombre);
  if (VACIO.test(n)) return { tipo_titular: null, titular_nombre: null };
  if (JURIDICA.test(n)) return { tipo_titular: 'persona jurídica', titular_nombre: n };
  return { tipo_titular: 'persona natural', titular_nombre: null };
}

const EMPRESA_ARQ = /\b(S\.?A\.?|SPA|LTDA\.?|LIMITADA|ARQUITECTOS|ARQUITECTURA|ASOCIADOS|ESTUDIO|OFICINA|&)\b/i;
export const arquitectoEmpresa = (a) => { const n = limpiar(a); return !VACIO.test(n) && EMPRESA_ARQ.test(n) ? n : null; };

/** Pisos y viviendas que aparecen en el texto libre de la descripción. */
export function pisosYUnidades(texto) {
  const t = sinTildes(String(texto ?? '')).toUpperCase();
  const pisos = [...t.matchAll(/(\d{1,2})\s*(?:°|º)?\s*PISOS?\b/g)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= 80);
  const unid = [...t.matchAll(/(\d{1,4})\s+(?:VIVIENDAS?|VIVIENAS|DEPARTAMENTOS?|UNIDADES|OFICINAS|LOCALES)\b/g)].map((m) => Number(m[1])).filter((n) => n >= 1);
  return { pisos: pisos.length ? Math.max(...pisos) : null, unidades: unid.length ? Math.max(...unid) : null };
}

export function tipoActo(denominacion) {
  const d = sinTildes(denominacion).toUpperCase();
  if (/MODIFICACION/.test(d)) return 'modificación';
  if (/ANTEPROYECTO/.test(d)) return 'anteproyecto';
  if (/RECEPCION/.test(d)) return 'recepción final';
  if (/DEMOLICION/.test(d)) return 'demolición';
  if (/REGULARIZACION/.test(d)) return 'regularización';
  if (/SUBDIVISION|LOTEO|FUSION/.test(d)) return 'subdivisión o loteo';
  if (/OBRA MENOR/.test(d)) return 'permiso de obra menor';
  if (/PERMI/.test(d)) return 'permiso de edificación';
  return 'otro';
}

export function fila(base) {
  const f = {
    comuna: null, cut: null, tipo_acto: null, subtipo: null, numero: null, fecha: null, anio: null, direccion_texto: null,
    descripcion: null, rol_sii: null, destino: null, superficie_m2: null, pisos: null, unidades: null,
    titular_nombre: null, titular_rut: null, titular_norm: null, tipo_titular: null, arquitecto: null,
    lat: null, lon: null, direccion_id: null, fuente_url: null, ...base,
  };
  if (f.fecha && f.fecha > new Date().toISOString().slice(0, 10)) f.fecha = null;
  if (f.fecha) f.anio = Number(f.fecha.slice(0, 4));
  f.clave = [f.cut, f.tipo_acto, f.numero ?? '', f.fecha ?? '', sinTildes(f.direccion_texto ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 60)].join('|');
  return f;
}
