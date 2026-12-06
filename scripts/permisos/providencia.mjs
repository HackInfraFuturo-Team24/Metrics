import { traer, sinTildes, fechaISO, tipoActo, pisosYUnidades, fila, limpiar, titular, arquitectoEmpresa } from './comun.mjs';

const BASE = 'https://transparencia.providencia.cl/';
// Tablas desde 2024 (13 columnas, sin propietario) y hasta 2023 (17 columnas, columnas desordenadas entre tablas).
const NUEVAS = [24112, 24113, 24114, 24115];
const HISTORICAS = { 10301: 'anteproyecto', 10302: 'permiso de edificación', 10303: 'permiso de edificación', 10304: 'recepción final' };

function parseCsv(texto) {
  const filas = []; let f = [], c = '', q = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (q) { if (ch === '"' && texto[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ';') { f.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && texto[i + 1] === '\n') i++; f.push(c); filas.push(f); f = []; c = ''; }
    else c += ch;
  }
  if (c || f.length) { f.push(c); filas.push(f); }
  return filas.filter((r) => r.length > 1).map((r) => r.map(limpiar));
}

const vacio = (v) => !v || /^(sin informaci[oó]n|n\/a)$/i.test(v);
const numEs = (v) => (/^\d{1,3}(\.\d{3})*,\d+$/.test(v) || /^\d+,\d+$/.test(v) ? Number(v.replace(/\./g, '').replace(',', '.')) : null);
const DESTINO = /VIVIENDA|OFICINA|COMERCIO|HOTEL|EDUCACI|SALUD|ESTACIONAMIENTO|SERVICIO|EQUIPAMIENTO|CULTO|CULTURA|BODEGA|INDUSTRIA|RESTAURANTE|CENTRO|CL[IÍ]NICA|HOSPITAL|COLEGIO|JARDIN|DEPORT|ESTAB|HOSTAL|MIXTO|TALLER/i;
const DEMAS_EMPRESA = /\b(S\.?A\.?|SPA|LTDA\.?|LIMITADA|ARQUITECTOS|ARQUITECTURA|ASOCIADOS)\b/i;

function nuevas(rows, url) {
  const out = [];
  for (const r of rows) {
    if (r.length < 13) continue;
    const [anio, , den, sub, numero, fechaActo, , , , , desc] = r;
    if (/PLANILLA/i.test(den) || vacio(desc)) continue;
    const fecha = fechaISO(fechaActo);
    if (!fecha) continue;
    const [dir, ...resto] = desc.split(/\s+[-/]\s+(?=[A-ZÁÉÍÓÚÑ]{2})/);
    out.push(fila({
      comuna: 'Providencia', cut: '13123', tipo_acto: tipoActo(den), subtipo: `${den} / ${sub}`, numero: numero || null, fecha,
      direccion_texto: limpiar(dir), descripcion: desc, destino: resto.length ? limpiar(resto.join(' / ')) : null,
      ...pisosYUnidades(desc), fuente_url: r[11]?.startsWith('http') ? r[11] : url,
    }));
  }
  return out;
}

function historicas(rows, url, porDefecto) {
  const out = [];
  for (const r of rows) {
    if (r.length < 15) continue;
    const [, , tipo, dir, numero, fechaActo] = r;
    if (vacio(tipo) || vacio(dir) || /per[ií]odo|planilla/i.test(dir) || /n[oó]mina/i.test(tipo)) continue;
    const fecha = fechaISO(fechaActo);
    if (!fecha) continue;
    const sup = numEs(r[6]) ?? numEs(r[7]);
    const pisosCelda = [r[9], r[10]].find((v) => /^\d{1,2}$/.test(v));
    const [propietario, ...otros] = [r[11], r[12], r[13], r[14]].filter((v) => !vacio(v) && !/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(v));
    const destino = otros.find((v) => DESTINO.test(sinTildes(v)) && !DEMAS_EMPRESA.test(v)) ?? null;
    const arq = otros.find((v) => v !== destino) ?? null;
    out.push(fila({
      comuna: 'Providencia', cut: '13123', tipo_acto: (t => (t === 'otro' ? porDefecto : t))(tipoActo(tipo.replace(/^Recepciones? Finales?/i, 'Recepción final'))),
      subtipo: tipo, numero: numero || null, fecha, direccion_texto: dir, destino,
      superficie_m2: sup && sup > 0 ? sup : null, pisos: pisosCelda ? Number(pisosCelda) : null,
      ...titular(propietario), arquitecto: arquitectoEmpresa(arq), fuente_url: url,
    }));
  }
  return out;
}

export async function cargarProvidencia(log = console.log) {
  const todas = [];
  for (const [ids, parser] of [[NUEVAS.map((id) => [id]), nuevas], [Object.entries(HISTORICAS).map(([id, d]) => [Number(id), d]), historicas]]) {
    for (const [id, porDefecto] of ids) {
      const url = `${BASE}Carpeta/VerTabla/${id}`;
      const csv = await traer(`${BASE}tabla/export/${id}?exportType=csv`, `prov_${id}.csv`, { ms: 1000 });
      if (!csv) { log(`Providencia ${id}: sin datos`); continue; }
      todas.push(...parser(parseCsv(csv.replace(/^﻿/, '')), url, porDefecto));
    }
  }
  log(`Providencia: ${todas.length} filas`);
  return todas;
}
