// ENUSC 2025 (INE): percepción de inseguridad, desórdenes e incivilidades del barrio, CON comuna.
// Solo informantes Kish de la Región Metropolitana. El INE publica la base 2025 en formato R (.rds);
// se lee con scripts/lib/rds.mjs, que también trae las etiquetas oficiales de cada pregunta.
// Uso: node scripts/cargar_enusc_2025.mjs
import { upsert, revisarFuente, registrarCarga } from './lib/comun.mjs';
import { leerRds } from './lib/rds.mjs';

const ANIO = 2025;
// El servidor del INE entrega el .rds en esta ruta (aunque termine en .dta, el archivo es base-de-datos---enusc-2025.rds).
const RDS = 'https://www.ine.gob.cl/docs/default-source/seguridad-ciudadana/bbdd/2025/base-de-datos---enusc-2025.dta';
await revisarFuente({ tabla: 'enusc_respuestas', fuente_url: RDS });

const res = await fetch(RDS);
if (!res.ok) throw new Error(`INE HTTP ${res.status}`);
const df = leerRds(Buffer.from(await res.arrayBuffer()));

// Mismas preguntas de percepción que la carga 2024, más el indicador de exposición al delito si existe.
const VARIABLES = df.columnas.filter((c) => /^(P_AUMENTO_|P_FUENTE_INFO_.*_1$|P_INSEG_|P_DESORDENES_|P_INCIVILIDADES_|PAD$|PADC$|PADB$)/.test(c));
const col = (n) => df.columna(n);
const reg = col('enc_region').valores, kish = col('Kish').valores;
const filasRM = [];
for (let i = 0; i < reg.length; i++) if (reg[i] === 13 && kish[i] === 1) filasRM.push(i);

// Diccionario desde el propio archivo (etiquetas oficiales)
const datos = {};
const variables = VARIABLES.map((v) => {
  const c = col(v);
  datos[v] = c.valores;
  return { anio: ANIO, variable: v, pregunta: c.etiqueta, etiquetas: c.etiquetas, fuente_url: RDS };
});
await upsert('enusc_variables', variables, 'anio,variable');

const perfil = Object.fromEntries(['rph_ID', 'idhogar', 'enc_comuna', 'rph_edad', 'rph_sexo', 'rph_nivel', 'rph_nse', 'Fact_Pers_Reg', 'Fact_Pers_Com']
  .map((n) => [n, col(n)]));
const etq = (n, i) => {
  const c = perfil[n]; const v = c.valores[i];
  return v === null ? null : c.etiquetas?.[String(v)] ?? String(v);
};

const salida = filasRM.map((i) => {
  const respuestas = {};
  for (const v of VARIABLES) { const x = datos[v][i]; if (x !== null && x !== undefined) respuestas[v] = x; }
  return {
    anio: ANIO,
    id_persona: perfil.rph_ID.valores[i],
    id_hogar: perfil.idhogar.valores[i],
    region_cod: 13,
    comuna: perfil.enc_comuna.valores[i],
    tramo_edad: etq('rph_edad', i),
    sexo: etq('rph_sexo', i),
    nivel_educativo: etq('rph_nivel', i),
    nse: etq('rph_nse', i) ? `NSE ${etq('rph_nse', i).toLowerCase()}` : null,
    ponderador: perfil.Fact_Pers_Reg.valores[i],
    ponderador_comunal: perfil.Fact_Pers_Com.valores[i],
    respuestas,
    fuente_url: RDS,
  };
});

await upsert('enusc_respuestas', salida, 'anio,id_persona', 1000);
const comunas = new Set(salida.map((s) => s.comuna)).size;
await registrarCarga({
  tabla: 'enusc_respuestas', fuente: 'ENUSC 2024 y 2025: percepción de inseguridad, desórdenes e incivilidades (informantes Kish)', organismo: 'INE',
  fuente_url: RDS, cobertura: 'Región Metropolitana (urbana)', filas: null, script: 'scripts/cargar_enusc.mjs (2024) y scripts/cargar_enusc_2025.mjs (2025)',
  notas: `2024: 5.431 personas, sin comuna. 2025: ${salida.length} personas en ${comunas} comunas, con comuna y ponderador_comunal. Filtrar por anio. Usar ponderador (Fact_Pers_Reg) o ponderador_comunal. Licencia CC BY-SA 4.0 (citar INE). Texto en la vista enusc_respuestas_etiquetadas.`,
});
await registrarCarga({
  tabla: 'enusc_variables', fuente: 'Diccionario ENUSC 2024 (PDF del INE) y 2025 (etiquetas del archivo .rds)', organismo: 'INE',
  fuente_url: RDS, cobertura: 'Chile', filas: null, script: 'scripts/cargar_enusc.mjs y scripts/cargar_enusc_2025.mjs',
});
console.log(`Cargadas ${salida.length} personas de la RM (${comunas} comunas) con ${VARIABLES.length} variables de percepción.`);
