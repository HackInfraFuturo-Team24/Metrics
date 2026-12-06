// Lector mínimo de archivos SPSS .sav (sin dependencias).
// Soporta: sin compresión y compresión bytecode (la habitual), etiquetas de variable y de valor,
// nombres largos (subtipo 13) y codificación (subtipo 20). No soporta .zsav (compresión zlib).
// Uso: const { variables, filas } = leerSav(buffer)
//   variables: [{ nombre, etiqueta, tipo: 'numero'|'texto', ancho, etiquetas: {codigo: texto} }]
//   filas: [{ nombre: valor }]  (numérico: number|null para perdido de sistema; texto: string recortado)
import { inflateSync } from 'node:zlib';

export function leerSav(buf) {
  const magia = buf.toString('latin1', 0, 4);
  if (magia === '$FL3') throw new Error('.zsav (compresión zlib) no soportado');
  if (magia !== '$FL2') throw new Error('No es un archivo SPSS .sav');
  let le = buf.readInt32LE(64) === 2 || buf.readInt32LE(64) === 3;
  const i32 = (o) => (le ? buf.readInt32LE(o) : buf.readInt32BE(o));
  const f64 = (o) => (le ? buf.readDoubleLE(o) : buf.readDoubleBE(o));
  const compresion = i32(72);
  const nCasos = i32(80);
  const sesgo = f64(84);
  let p = 176;

  const crudas = []; // una por "segmento" de 8 bytes (incluye continuaciones)
  const etiquetasValor = []; // { valores: [Buffer8, etiquetaBuf], indices }
  let nombresLargos = null, codificacion = 'windows-1252', hayCodificacion = false;
  const largas = {}; // subtipo 14

  for (;;) {
    const tipo = i32(p); p += 4;
    if (tipo === 2) {
      const vt = i32(p), conEtiqueta = i32(p + 4), nPerdidos = i32(p + 8);
      const nombreCorto = buf.toString('latin1', p + 20, p + 28).trim();
      p += 28;
      let etiqueta = null;
      if (conEtiqueta) { const l = i32(p); p += 4; etiqueta = buf.subarray(p, p + l); p += Math.ceil(l / 4) * 4; }
      p += Math.abs(nPerdidos) * 8;
      crudas.push({ vt, nombreCorto, etiqueta });
    } else if (tipo === 3) {
      const n = i32(p); p += 4;
      const valores = [];
      for (let k = 0; k < n; k++) {
        const v = buf.subarray(p, p + 8); p += 8;
        const l = buf[p]; const et = buf.subarray(p + 1, p + 1 + l);
        p += Math.ceil((l + 1) / 8) * 8;
        valores.push([v, et]);
      }
      if (i32(p) !== 4) throw new Error('Registro 3 sin registro 4');
      const m = i32(p + 4); p += 8;
      const indices = [];
      for (let k = 0; k < m; k++) { indices.push(i32(p) - 1); p += 4; }
      etiquetasValor.push({ valores, indices });
    } else if (tipo === 6) {
      const n = i32(p); p += 4 + n * 80;
    } else if (tipo === 7) {
      const sub = i32(p), tam = i32(p + 4), cant = i32(p + 8); p += 12;
      const datos = buf.subarray(p, p + tam * cant); p += tam * cant;
      if (sub === 13) nombresLargos = datos;
      else if (sub === 20) { codificacion = datos.toString('latin1').trim(); hayCodificacion = true; }
      else if (sub === 14) {
        for (const par of datos.toString('latin1').split(/\0?\t/)) {
          const [k, v] = par.split('='); if (k && v) largas[k] = parseInt(v, 10);
        }
      }
    } else if (tipo === 999) {
      p += 4; break;
    } else throw new Error(`Tipo de registro desconocido ${tipo} en ${p - 4}`);
  }

  let dec;
  try { dec = new TextDecoder(codificacion.toLowerCase() === 'utf-8' ? 'utf-8' : codificacion); }
  catch { dec = new TextDecoder('windows-1252'); }
  // Sin subtipo 20 (p. ej. archivos de ReadStat) se prueba UTF-8 y, si no es válido, windows-1252.
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  const decodificar = (b) => {
    if (hayCodificacion) return dec.decode(b);
    try { return utf8.decode(b); } catch { return dec.decode(b); }
  };
  const texto = (b) => decodificar(b).replace(/\0+$/, '').trimEnd();

  const mapaLargos = {};
  if (nombresLargos) {
    for (const par of texto(nombresLargos).split('\t')) {
      const i = par.indexOf('='); if (i > 0) mapaLargos[par.slice(0, i)] = par.slice(i + 1);
    }
  }

  // Variables reales (sin continuaciones), con su posición en segmentos
  const variables = [];
  const porSegmento = {};
  crudas.forEach((c, seg) => {
    if (c.vt === -1) return;
    const v = {
      nombre: mapaLargos[c.nombreCorto] ?? c.nombreCorto,
      etiqueta: c.etiqueta ? texto(c.etiqueta) : null,
      tipo: c.vt === 0 ? 'numero' : 'texto',
      ancho: c.vt, seg, nSeg: c.vt === 0 ? 1 : Math.ceil(c.vt / 8), etiquetas: {},
    };
    porSegmento[seg] = v;
    variables.push(v);
  });
  for (const { valores, indices } of etiquetasValor) {
    for (const idx of indices) {
      const v = porSegmento[idx]; if (!v) continue;
      for (const [b, et] of valores) {
        const clave = v.tipo === 'numero' ? String(le ? b.readDoubleLE(0) : b.readDoubleBE(0)) : texto(b).trim();
        v.etiquetas[clave] = texto(et);
      }
    }
  }

  // Datos
  const nSeg = crudas.length;
  const filas = [];
  const SYSMIS = -Number.MAX_VALUE;
  let q = p;
  let bloque = null, bi = 8;
  const siguiente = () => {
    // Devuelve { num } | { raw: Buffer } | null (fin)
    if (compresion === 0) {
      if (q + 8 > buf.length) return null;
      const r = buf.subarray(q, q + 8); q += 8; return { raw: r };
    }
    for (;;) {
      if (bi >= 8) { if (q + 8 > buf.length) return null; bloque = buf.subarray(q, q + 8); q += 8; bi = 0; }
      const c = bloque[bi++];
      if (c === 0) continue;
      if (c === 252) return null;
      if (c === 253) { const r = buf.subarray(q, q + 8); q += 8; return { raw: r }; }
      if (c === 254) return { raw: Buffer.from('        ') };
      if (c === 255) return { num: null };
      return { num: c - sesgo };
    }
  };
  if (compresion === 2) throw new Error('Compresión zlib no soportada');

  const total = nCasos >= 0 ? nCasos : Infinity;
  for (let caso = 0; caso < total; caso++) {
    const segs = [];
    let fin = false;
    for (let s = 0; s < nSeg; s++) { const x = siguiente(); if (!x) { fin = true; break; } segs.push(x); }
    if (fin) break;
    const fila = {};
    for (const v of variables) {
      if (v.tipo === 'numero') {
        const x = segs[v.seg];
        let n = 'num' in x ? x.num : (le ? x.raw.readDoubleLE(0) : x.raw.readDoubleBE(0));
        if (n === SYSMIS || n === undefined) n = null;
        fila[v.nombre] = n;
      } else {
        const partes = [];
        for (let k = 0; k < v.nSeg; k++) { const x = segs[v.seg + k]; partes.push(x.raw ?? Buffer.alloc(8, 32)); }
        const t = texto(Buffer.concat(partes).subarray(0, v.ancho)).trim();
        fila[v.nombre] = t === '' ? null : t;
      }
    }
    filas.push(fila);
  }
  void inflateSync;
  return { variables, filas, codificacion };
}
