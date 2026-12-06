import { traer, fila, limpiar } from './comun.mjs';

const SERVICIO = 'https://services9.arcgis.com/kKJR3Qt68ohAWuet/arcgis/rest/services/Permisos_edificacion_2010_2018/FeatureServer/0';
const COMUNAS = {
  13120: 'Ñuñoa', 13101: 'Santiago', 13106: 'Estación Central', 13130: 'San Miguel', 13110: 'La Florida', 13118: 'Macul',
  13108: 'Independencia', 13127: 'Recoleta', 13132: 'Vitacura', 13115: 'Lo Barnechea', 13119: 'Maipú',
};

/** Permisos INE 2010-2018 georreferenciados (Observatorio de Ciudades UC). Un punto por permiso, sin dirección ni fecha: solo año. */
export async function cargarIne(log = console.log) {
  const todas = [];
  for (const [cut, comuna] of Object.entries(COMUNAS)) {
    for (let offset = 0; ; offset += 2000) {
      const q = new URLSearchParams({ where: `COD_COMUNA=${cut}`, outFields: '*', outSR: '4326', orderByFields: 'FID', resultOffset: String(offset), resultRecordCount: '2000', f: 'json' });
      const url = `${SERVICIO}/query?${q}`;
      const txt = await traer(url, `ine_${cut}_${offset}.json`, { ms: 500 });
      if (!txt) throw new Error(`INE ${comuna}: sin respuesta`);
      const d = JSON.parse(txt);
      if (d.error) throw new Error(`INE ${comuna}: ${JSON.stringify(d.error)}`);
      for (const f of d.features) {
        const a = f.attributes;
        const x = fila({
          comuna, cut, tipo_acto: 'permiso de edificación', subtipo: `INE 2010-2018: ${limpiar(a.GLOSA_DEST)}`, numero: String(a.FID),
          destino: limpiar(a.USO_DESTIN) || limpiar(a.GLOSA_DEST) || null, superficie_m2: a.SUPERFICIE > 0 ? a.SUPERFICIE : null,
          pisos: a.NUM_PISOS > 0 ? a.NUM_PISOS : null, unidades: a.CANTIDAD_U > 0 ? a.CANTIDAD_U : null,
          lat: f.geometry?.y ?? null, lon: f.geometry?.x ?? null,
          descripcion: 'Permiso de edificación del INE, georreferenciado; sin dirección ni fecha exacta (solo año).',
          fuente_url: 'https://geoine-ine-chile.opendata.arcgis.com/datasets/f034dd83d9de4526939fed750aa58e5f (réplica Observatorio de Ciudades UC: ' + SERVICIO + ')',
        });
        x.anio = a['AÑO'];
        x.clave = `ine|${cut}|${a.FID}`;
        todas.push(x);
      }
      if (!d.exceededTransferLimit) break;
    }
    log(`INE ${comuna}: ${todas.filter((t) => t.cut === cut).length} permisos`);
  }
  return todas;
}
