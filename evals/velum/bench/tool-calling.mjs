import { pool } from '../lib.mjs'
import { avg, complete, efforts, rate, summarizeBy } from './_common.mjs'

export const meta = {
  descripcion:
    'Llamadas a herramientas estilo OpenAI (tools/tool_choice): acepta el parámetro, elige la función correcta y arma argumentos exactos. Set propio con llamadas esperadas deterministas.',
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'clima',
      description: 'Pronóstico del tiempo de hoy para una ciudad',
      parameters: { type: 'object', properties: { ciudad: { type: 'string' } }, required: ['ciudad'], additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'convertir_moneda',
      description: 'Convierte un monto entre monedas (códigos ISO 4217 de 3 letras)',
      parameters: {
        type: 'object',
        properties: { monto: { type: 'number' }, desde: { type: 'string' }, hacia: { type: 'string' } },
        required: ['monto', 'desde', 'hacia'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'buscar_proyectos',
      description: 'Busca proyectos del SEIA en una comuna de la Región Metropolitana, opcionalmente filtrando por año mínimo',
      parameters: {
        type: 'object',
        properties: { comuna: { type: 'string' }, desde_anio: { type: 'integer' } },
        required: ['comuna'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'agendar_reunion',
      description: 'Agenda una reunión en una fecha (YYYY-MM-DD) y hora (HH:MM, 24 h) con una duración en minutos',
      parameters: {
        type: 'object',
        properties: { fecha: { type: 'string' }, hora: { type: 'string' }, minutos: { type: 'integer' } },
        required: ['fecha', 'hora', 'minutos'],
        additionalProperties: false,
      },
    },
  },
]

const CITIES = ['Santiago', 'Valparaíso', 'Concepción', 'Temuco', 'Antofagasta', 'Puerto Montt', 'La Serena', 'Arica', 'Punta Arenas', 'Talca', 'Rancagua', 'Iquique']
const MONEY = [
  [100, 'USD', 'CLP', 'Cuánto son 100 dólares estadounidenses en pesos chilenos?'],
  [2500, 'EUR', 'USD', 'Convierte 2500 euros a dólares de Estados Unidos.'],
  [50000, 'CLP', 'EUR', 'Pasa 50000 pesos chilenos a euros.'],
  [75.5, 'GBP', 'JPY', 'Cuántos yenes japoneses son 75.5 libras esterlinas?'],
  [1200, 'ARS', 'CLP', 'Convierte 1200 pesos argentinos a pesos chilenos.'],
  [10, 'BTC', 'USD', 'Cuánto valen 10 BTC en dólares estadounidenses?'],
  [999, 'MXN', 'BRL', 'Pasa 999 pesos mexicanos a reales brasileños.'],
  [3.25, 'USD', 'PEN', 'Convierte 3.25 dólares estadounidenses a soles peruanos.'],
  [420, 'CAD', 'AUD', 'Cuántos dólares australianos son 420 dólares canadienses?'],
  [15000, 'COP', 'USD', 'Convierte 15000 pesos colombianos a dólares estadounidenses.'],
  [1, 'CHF', 'EUR', 'Cuántos euros es 1 franco suizo?'],
  [640, 'CNY', 'CLP', 'Pasa 640 yuanes chinos a pesos chilenos.'],
]
const PROJECTS = [
  ['Quilicura', null],
  ['Pudahuel', 2015],
  ['Maipú', null],
  ['Lampa', 2020],
  ['Providencia', null],
  ['Puente Alto', 2010],
  ['Colina', 2018],
  ['San Bernardo', null],
  ['Las Condes', 2022],
  ['Renca', null],
  ['Til Til', 2005],
  ['Peñalolén', null],
]
const MEETINGS = [
  ['2026-12-10', '09:30', 30],
  ['2027-01-05', '15:00', 60],
  ['2026-12-24', '11:15', 45],
  ['2027-03-01', '08:00', 90],
  ['2027-02-14', '19:45', 20],
  ['2026-12-31', '23:00', 15],
  ['2027-04-22', '13:30', 120],
  ['2027-06-06', '10:00', 50],
  ['2027-07-18', '16:20', 25],
  ['2027-08-09', '07:05', 10],
  ['2027-09-30', '12:00', 75],
  ['2027-11-11', '18:30', 40],
]

function cases() {
  const out = []
  for (const c of CITIES) out.push({ prompt: `¿Cómo va a estar el tiempo hoy en ${c}?`, esperado: { name: 'clima', args: { ciudad: c } } })
  for (const [monto, desde, hacia, q] of MONEY) out.push({ prompt: q, esperado: { name: 'convertir_moneda', args: { monto, desde, hacia } } })
  for (const [comuna, anio] of PROJECTS)
    out.push({
      prompt: `Busca los proyectos del SEIA en ${comuna}${anio ? ` desde el año ${anio}` : ''}.`,
      esperado: { name: 'buscar_proyectos', args: anio ? { comuna, desde_anio: anio } : { comuna } },
    })
  for (const [fecha, hora, minutos] of MEETINGS)
    out.push({
      prompt: `Agenda una reunión el ${fecha} a las ${hora} que dure ${minutos} minutos.`,
      esperado: { name: 'agendar_reunion', args: { fecha, hora, minutos } },
    })
  for (const q of ['Hola, ¿cómo estás?', '¿Cuánto es 7 por 8?', 'Escribe un haiku sobre la lluvia.', '¿Quién escribió Cien años de soledad?', 'Dame un sinónimo de rápido.', 'Traduce "gracias" al inglés.', 'Cuéntame un chiste corto.', '¿Qué día viene después del lunes?', 'Resume en una frase qué es la fotosíntesis.', '¿Cuál es la capital de Francia?', 'Dime un número primo mayor que 10.', 'Explica qué es una variable en programación en una frase.'])
    out.push({ prompt: q, esperado: null })
  return out
}

const norm = (v) => (typeof v === 'string' ? v.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '') : v)
function argsMatch(got, want) {
  const keys = new Set([...Object.keys(got ?? {}), ...Object.keys(want)])
  for (const k of keys) {
    if (!(k in want)) return false
    const a = got?.[k]
    const b = want[k]
    if (typeof b === 'number' ? Number(a) !== b : norm(a) !== norm(b)) return false
  }
  return true
}

export async function run(args) {
  const all = cases().slice(0, Number(args.limit ?? 1000))
  const jobs = efforts(args, 'none,medium').flatMap((effort) => all.map((c) => ({ c, effort })))
  const filas = await pool(jobs, Number(args.concurrency ?? 24), async ({ c, effort }) => {
    let r
    try {
      r = await complete(
        [
          { role: 'system', content: 'Usa una herramienta solo si la pregunta la necesita. Si no, responde directo.' },
          { role: 'user', content: c.prompt },
        ],
        { effort, label: `tools-${effort}`, extra: { tools: TOOLS, tool_choice: 'auto' } },
      )
    } catch (e) {
      return { prompt: c.prompt, effort, api_error: String(e.message).slice(0, 300), correcto: false, tipo: c.esperado ? 'con_llamada' : 'sin_llamada' }
    }
    const calls = r.message.tool_calls ?? []
    const first = calls[0]?.function
    let parsed = null
    let jsonValido = null
    if (first) {
      try {
        parsed = JSON.parse(first.arguments)
        jsonValido = true
      } catch {
        jsonValido = false
      }
    }
    const nombreOk = c.esperado ? first?.name === c.esperado.name : calls.length === 0
    const argsOk = c.esperado ? jsonValido === true && argsMatch(parsed, c.esperado.args) : null
    return {
      prompt: c.prompt,
      effort,
      tipo: c.esperado ? 'con_llamada' : 'sin_llamada',
      esperado: c.esperado,
      llamadas: calls.map((x) => ({ name: x.function?.name, arguments: x.function?.arguments })),
      texto: (r.text ?? '').slice(0, 200),
      nombre_ok: nombreOk,
      json_valido: jsonValido,
      args_ok: argsOk,
      correcto: c.esperado ? nombreOk && argsOk : nombreOk,
      mas_de_una_llamada: calls.length > 1,
      finish: r.finish,
      ms: r.ms,
    }
  })
  const fields = {
    exactitud: (rs) => rate(rs, (r) => r.correcto),
    funcion_correcta: (rs) => rate(rs.filter((r) => r.tipo === 'con_llamada'), (r) => r.nombre_ok),
    args_exactos: (rs) => rate(rs.filter((r) => r.tipo === 'con_llamada'), (r) => r.args_ok),
    json_invalido: (rs) => rs.filter((r) => r.json_valido === false).length,
    llamadas_de_mas_sin_necesidad: (rs) => rs.filter((r) => r.tipo === 'sin_llamada' && !r.nombre_ok).length,
    fallas_api: (rs) => rs.filter((r) => r.api_error).length,
    latencia_media_ms: (rs) => avg(rs, (r) => r.ms),
  }
  return {
    resumen: {
      casos: all.length,
      por_esfuerzo: summarizeBy(filas, 'effort', fields),
      ejemplo_error_api: filas.find((f) => f.api_error)?.api_error ?? null,
    },
    filas,
  }
}
