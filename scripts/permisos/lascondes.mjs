import { traer, sinHtml, fechaISO, tipoActo, pisosYUnidades, fila, limpiar } from './comun.mjs';

const BASE = 'https://transparencia.lascondes.cl/transparencia/';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DESDE = 2019;

function celdas(html) {
  const tabla = html.slice(html.indexOf('<table'));
  return [...tabla.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((tr) => [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((td) => td[1]))
    .filter((c) => c.length >= 10);
}

// La dirección va tras " EN " en permisos y anteproyectos, y antes de "//" en recepciones.
function direccion(descripcion, esRecepcion) {
  if (esRecepcion && descripcion.includes('//')) return limpiar(descripcion.split('//')[0]);
  const i = descripcion.toUpperCase().lastIndexOf(' EN ');
  return limpiar((i >= 0 ? descripcion.slice(i + 4) : descripcion).replace(/\.$/, ''));
}

function filas(html, url, porDefecto) {
  const salida = [];
  for (const c of celdas(html)) {
    // Hasta 2023 la tabla tiene 10 columnas; después, 14.
    const v = c.map(sinHtml);
    const [denom, numero, fechaActo, desc] = c.length >= 12 ? [v[4], v[5], v[6], v[11]] : [v[1], v[2], v[3], v[8]];
    const den = limpiar(denom);
    const t0 = tipoActo(den);
    const tipo = t0 === 'otro' && porDefecto ? porDefecto : t0;
    const fecha = fechaISO(fechaActo);
    if (!fecha || !desc || /^NO HAY$/i.test(desc)) continue;
    const esRec = tipo === 'recepción final';
    const pu = pisosYUnidades(desc);
    salida.push(fila({
      comuna: 'Las Condes', cut: '13114', tipo_acto: tipo, subtipo: den, numero: limpiar(numero) || null, fecha,
      direccion_texto: direccion(desc, esRec), descripcion: desc, ...pu,
      fuente_url: /href="([^"]+)"/.exec(c[c.length >= 12 ? 12 : 9] ?? '')?.[1] ?? url,
    }));
  }
  return salida;
}

export async function cargarLasCondes(log = console.log) {
  const todas = [];
  const hoy = new Date().getFullYear();
  const paginas = [];
  for (let a = DESDE; a <= hoy; a++) {
    for (const m of MESES) {
      paginas.push([`actos_permisos_edificacion_${a}_${m}.html`, `lc_pe_${a}_${m}.html`, 'permiso de edificación']);
      paginas.push([`actos_permisos_certificados_${a}_${m}.html`, `lc_cert_${a}_${m}.html`, null]);
    }
    paginas.push([`actos_anteproyectos_edificacion_${a}.html`, `lc_ante_${a}.html`, 'anteproyecto']);
  }
  for (const [ruta, archivo, porDefecto] of paginas) {
    const url = BASE + ruta;
    const html = await traer(url, archivo);
    if (!html) continue;
    const f = filas(html, url, porDefecto);
    todas.push(...f.map((x) => ({ ...x, fuente_url: x.fuente_url })));
  }
  log(`Las Condes: ${todas.length} filas`);
  return todas;
}
