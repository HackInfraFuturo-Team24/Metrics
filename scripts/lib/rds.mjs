// Lector mínimo de archivos R .rds (serialización XDR, versiones 2 y 3), sin dependencias.
// Pensado para data.frames grandes (encuestas): las columnas se leen de forma diferida, así que solo
// se decodifican las que se piden. Soporta vectores lógicos, enteros, reales y de texto, listas,
// atributos (names, class, levels, labels de haven) y ALTREP comunes (compact_intseq, wrap_*, deferred_string).
//
// const df = leerRds(buffer);           // buffer = contenido del .rds (con o sin gzip)
// df.columnas                            → ['col1', 'col2', ...]
// df.columna('col1')                     → { valores: [...], etiqueta, etiquetas: {codigo: texto}, niveles }
import { gunzipSync } from 'node:zlib';

const NA_INT = -2147483648;

export function leerRds(entrada) {
  const buf = entrada[0] === 0x1f && entrada[1] === 0x8b ? gunzipSync(entrada) : entrada;
  if (buf[0] !== 0x58 || buf[1] !== 0x0a) throw new Error('Solo se soporta .rds en formato XDR ("X\\n")');
  let p = 2;
  const int = () => { const v = buf.readInt32BE(p); p += 4; return v; };
  const version = int(); int(); int();
  if (version === 3) { const n = int(); p += n; }
  const refs = [];

  // Lee un objeto. Los vectores atómicos grandes no se decodifican: se guarda su posición.
  function item() {
    const flags = int();
    const tipo = flags & 0xff;
    const tieneAttr = (flags & (1 << 9)) !== 0;
    const tieneTag = (flags & (1 << 10)) !== 0;
    switch (tipo) {
      case 254: case 242: case 253: case 251: case 252: case 250: return null; // NIL, entornos especiales, MISSINGARG
      case 255: { // REFSXP
        let i = flags >> 8;
        if (i === 0) i = int();
        return refs[i - 1];
      }
      case 1: { const s = item(); const sym = { sym: s }; refs.push(sym); return sym; } // SYMSXP
      case 2: case 6: case 17: { // LISTSXP / LANGSXP / DOTSXP → pares tag/valor
        const attr = tieneAttr ? item() : null;
        const tag = tieneTag ? item() : null;
        const car = item();
        const cdr = item();
        const lista = [{ tag: tag?.sym ?? null, valor: car }, ...(Array.isArray(cdr?.pares) ? cdr.pares : [])];
        return { pares: lista, attr };
      }
      case 9: { // CHARSXP
        const n = int();
        if (n === -1) return null;
        const s = buf.toString((flags >> 12) & 4 ? 'latin1' : 'utf8', p, p + n);
        p += n;
        return s;
      }
      case 10: case 13: case 14: { // LGLSXP / INTSXP / REALSXP: diferido
        let n = int();
        if (n === -1) { const hi = int(), lo = int(); n = hi * 2 ** 32 + lo; }
        const ancho = tipo === 14 ? 8 : 4;
        const v = { tipo, n, pos: p };
        p += n * ancho;
        if (tieneAttr) v.attr = item();
        return v;
      }
      case 16: { // STRSXP
        const n = int();
        const valores = new Array(n);
        for (let i = 0; i < n; i++) valores[i] = item();
        const v = { tipo, n, valores };
        if (tieneAttr) v.attr = item();
        return v;
      }
      case 19: case 20: { // VECSXP / EXPRSXP
        const n = int();
        const valores = new Array(n);
        for (let i = 0; i < n; i++) valores[i] = item();
        const v = { tipo: 19, n, valores };
        if (tieneAttr) v.attr = item();
        return v;
      }
      case 238: { // ALTREP
        const info = item();
        const estado = item();
        const attr = item();
        const clase = info?.pares?.[0]?.valor?.sym ?? '';
        let v;
        if (clase === 'compact_intseq' || clase === 'compact_realseq') {
          const [n, ini, paso] = materializar(estado);
          v = { tipo: clase === 'compact_intseq' ? 13 : 14, n, seq: { ini, paso } };
        } else if (clase.startsWith('wrap_')) {
          v = { ...estado.valores[0] };
        } else if (clase === 'deferred_string') {
          const base = estado.pares[0].valor;
          v = { tipo: 16, n: base.n, valores: materializar(base).map((x) => (x === null ? null : String(x))) };
        } else throw new Error(`ALTREP no soportado: ${clase}`);
        if (attr) v.attr = attr;
        return v;
      }
      default:
        throw new Error(`Tipo de objeto R no soportado: ${tipo} (posición ${p - 4})`);
    }
  }

  function materializar(v) {
    if (!v) return [];
    if (v.valores) return v.tipo === 16 ? v.valores : v.valores;
    if (v.seq) return Array.from({ length: v.n }, (_, i) => v.seq.ini + i * v.seq.paso);
    const out = new Array(v.n);
    if (v.tipo === 14) {
      for (let i = 0, q = v.pos; i < v.n; i++, q += 8) {
        const x = buf.readDoubleBE(q);
        out[i] = Number.isNaN(x) ? null : x;
      }
    } else {
      for (let i = 0, q = v.pos; i < v.n; i++, q += 4) {
        const x = buf.readInt32BE(q);
        out[i] = x === NA_INT ? null : (v.tipo === 10 ? x === 1 : x);
      }
    }
    return out;
  }

  const atributo = (v, nombre) => v?.attr?.pares?.find((x) => x.tag === nombre)?.valor;

  const raiz = item();
  if (raiz?.tipo !== 19) throw new Error('El .rds no contiene una lista o data.frame');
  const nombres = materializar(atributo(raiz, 'names'));
  const idx = Object.fromEntries(nombres.map((n, i) => [n, i]));

  return {
    columnas: nombres,
    filas: raiz.valores[0]?.n ?? 0,
    columna(nombre) {
      const v = raiz.valores[idx[nombre]];
      if (!v) return null;
      const lab = atributo(v, 'labels');
      let etiquetas = null;
      if (lab) {
        const cod = materializar(lab);
        const txt = materializar(atributo(lab, 'names'));
        etiquetas = Object.fromEntries(cod.map((c, i) => [String(c), txt[i]]));
      }
      const etiquetaVar = atributo(v, 'label');
      const niveles = atributo(v, 'levels');
      return {
        valores: materializar(v),
        etiqueta: etiquetaVar ? materializar(etiquetaVar)[0] : null,
        etiquetas,
        niveles: niveles ? materializar(niveles) : null,
      };
    },
  };
}
