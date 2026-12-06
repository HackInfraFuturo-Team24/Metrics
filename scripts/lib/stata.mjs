// Lector mínimo de archivos Stata .dta (formatos 117, 118 y 119), sin dependencias.
// Devuelve { variables: [{ nombre, etiqueta, tipo, valueLabel }], etiquetas: { lbl: { codigo: texto } }, filas: [[...]] }.
// Valores perdidos de Stata (., .a … .z) se devuelven como null.
// Opciones para archivos grandes:
//   columnas: Set de nombres a leer (el resto se omite; en filas quedan como undefined)
//   filtro:   (leer) => boolean, se evalúa por fila con leer(nombre) para descartar filas temprano
//   soloEsquema: true → no lee filas

export function leerDta(buf, { columnas = null, filtro = null, soloEsquema = false } = {}) {
  const ascii = (a, b) => buf.toString('latin1', a, b);
  const release = Number(/<release>(\d+)<\/release>/.exec(ascii(0, 200))?.[1]);
  if (![117, 118, 119].includes(release)) throw new Error(`Formato .dta ${release} no soportado (solo 117-119)`);
  const le = /<byteorder>LSF<\/byteorder>/.test(ascii(0, 200));
  const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const i32 = (o) => (le ? buf.readInt32LE(o) : buf.readInt32BE(o));
  const i16 = (o) => (le ? buf.readInt16LE(o) : buf.readInt16BE(o));
  const u64 = (o) => Number(le ? buf.readBigUInt64LE(o) : buf.readBigUInt64BE(o));
  const f32 = (o) => (le ? buf.readFloatLE(o) : buf.readFloatBE(o));
  const f64 = (o) => (le ? buf.readDoubleLE(o) : buf.readDoubleBE(o));
  const txt = (a, len) => { const s = buf.subarray(a, a + len); const z = s.indexOf(0); return (release === 117 ? s.toString('latin1', 0, z < 0 ? len : z) : s.toString('utf8', 0, z < 0 ? len : z)); };

  const tagPos = (tag, desde = 0) => { const i = buf.indexOf(`<${tag}>`, desde, 'latin1'); if (i < 0) throw new Error(`Falta <${tag}>`); return i + tag.length + 2; };
  let p = tagPos('K');
  const K = release === 119 ? u32(p) : u16(p);
  p = tagPos('N');
  const N = release === 117 ? u32(p) : u64(p);

  const mapa = tagPos('map');
  const off = Array.from({ length: 14 }, (_, i) => u64(mapa + i * 8));
  const [, , oTipos, oNombres, , , oVL, oEtiq, , oData, oStrls, oValueLabels] = off;
  const lenNombre = release === 117 ? 33 : 129, lenFmt = release === 117 ? 49 : 57, lenEtiq = release === 117 ? 81 : 321;

  const variables = [];
  for (let k = 0; k < K; k++) {
    variables.push({
      tipo: u16(oTipos + 16 + k * 2),
      nombre: txt(oNombres + 10 + k * lenNombre, lenNombre),
      valueLabel: txt(oVL + 19 + k * lenNombre, lenNombre) || null,
      etiqueta: txt(oEtiq + 17 + k * lenEtiq, lenEtiq) || null,
    });
  }
  void lenFmt;

  // strL (tipo 32768): bloques GSO en <strls>
  const strls = new Map();
  let s = oStrls + 7;
  while (ascii(s, s + 3) === 'GSO') {
    const v = u32(s + 3);
    const o = release === 117 ? u32(s + 7) : u64(s + 7);
    const t = buf[s + (release === 117 ? 11 : 15)];
    const len = u32(s + (release === 117 ? 12 : 16));
    const ini = s + (release === 117 ? 16 : 20);
    strls.set(`${v}:${o}`, buf.toString('utf8', ini, ini + len - (t === 130 ? 1 : 0)));
    s = ini + len;
  }

  const ancho = (t) => (t <= 2045 ? t : t === 32768 ? 8 : { 65526: 8, 65527: 4, 65528: 4, 65529: 2, 65530: 1 }[t]);
  const anchoFila = variables.reduce((a, v) => a + ancho(v.tipo), 0);
  const desplaz = []; variables.reduce((a, v, k) => ((desplaz[k] = a), a + ancho(v.tipo)), 0);
  const idxNombre = Object.fromEntries(variables.map((v, k) => [v.nombre, k]));
  const leerCelda = (fila0, k) => {
    const c = fila0 + desplaz[k];
    const t = variables[k].tipo;
    if (t <= 2045) return txt(c, t);
    if (t === 65530) { const x = buf.readInt8(c); return x > 100 ? null : x; }
    if (t === 65529) { const x = i16(c); return x > 32740 ? null : x; }
    if (t === 65528) { const x = i32(c); return x > 2147483620 ? null : x; }
    if (t === 65527) { const x = f32(c); return Math.abs(x) > 1.7e38 ? null : x; }
    if (t === 65526) { const x = f64(c); return Math.abs(x) > 8.98e307 ? null : x; }
    return undefined; // strL: solo en lectura completa
  };
  if (columnas || filtro || soloEsquema) {
    const filasSel = [];
    if (!soloEsquema) {
      const ks = columnas ? [...columnas].map((n) => idxNombre[n]).filter((k) => k !== undefined) : variables.map((_, k) => k);
      for (let n = 0, d0 = oData + 6; n < N; n++, d0 += anchoFila) {
        if (filtro && !filtro((nombre) => leerCelda(d0, idxNombre[nombre]))) continue;
        const fila = new Array(K);
        for (const k of ks) fila[k] = leerCelda(d0, k);
        filasSel.push(fila);
      }
    }
    return { release, variables, etiquetas: leerEtiquetas(), filas: filasSel, N };
  }
  const filas = new Array(N);
  let d = oData + 6;
  for (let n = 0; n < N; n++) {
    const fila = new Array(K);
    let c = d;
    for (let k = 0; k < K; k++) {
      const t = variables[k].tipo;
      let v;
      if (t <= 2045) v = txt(c, t);
      else if (t === 32768) {
        const vv = release === 117 ? u32(c) : u16(c);
        const oo = release === 117 ? u32(c + 4) : Number(le ? buf.readBigUInt64LE(c) >> 16n : 0n);
        v = vv === 0 && oo === 0 ? '' : strls.get(`${release === 117 ? vv : u16(c)}:${release === 117 ? oo : Number((le ? buf.readBigUInt64LE(c) : buf.readBigUInt64BE(c)) >> 16n)}`) ?? null;
      } else if (t === 65530) { const x = buf.readInt8(c); v = x > 100 ? null : x; }
      else if (t === 65529) { const x = i16(c); v = x > 32740 ? null : x; }
      else if (t === 65528) { const x = i32(c); v = x > 2147483620 ? null : x; }
      else if (t === 65527) { const x = f32(c); v = Math.abs(x) > 1.7e38 ? null : x; }
      else if (t === 65526) { const x = f64(c); v = Math.abs(x) > 8.98e307 ? null : x; }
      fila[k] = v;
      c += ancho(t);
    }
    filas[n] = fila;
    d += anchoFila;
  }

  return { release, variables, etiquetas: leerEtiquetas(), filas, N };

  // Etiquetas de valores
  function leerEtiquetas() {
  const etiquetas = {};
  let q = oValueLabels + 14;
  while (ascii(q, q + 5) === '<lbl>') {
    const len = u32(q + 5);
    const nombre = txt(q + 9, lenNombre);
    const t0 = q + 9 + lenNombre + 3;
    const n = u32(t0), txtlen = u32(t0 + 4);
    const tabla = {};
    for (let i = 0; i < n; i++) {
      const o = u32(t0 + 8 + i * 4);
      const val = i32(t0 + 8 + n * 4 + i * 4);
      const ini = t0 + 8 + n * 8 + o;
      const fin = buf.indexOf(0, ini);
      tabla[val] = buf.toString(release === 117 ? 'latin1' : 'utf8', ini, Math.min(fin < 0 ? ini : fin, t0 + 8 + n * 8 + txtlen));
    }
    etiquetas[nombre] = tabla;
    q = t0 + len + 6; // tabla + "</lbl>"
  }
  return etiquetas;
  }
}
