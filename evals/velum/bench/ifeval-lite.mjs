import { pool } from '../lib.mjs'
import { avg, complete, efforts, rate, summarizeBy } from './_common.mjs'

export const meta = {
  descripcion:
    'Seguimiento de instrucciones estilo IFEval (set propio, NO el IFEval oficial): restricciones verificables por código, por reasoning_effort',
}

const TOPICS = [
  'el transporte público en Santiago',
  'la escasez hídrica en Chile central',
  'los parques urbanos',
  'el reciclaje en los hogares',
  'la participación ciudadana en proyectos locales',
  'los data centers y el consumo de agua',
  'la seguridad en los barrios',
  'el teletrabajo',
  'las ciclovías',
  'la contaminación del aire en invierno',
]

const words = (t) => t.trim().split(/\s+/).filter(Boolean)
const strip = (t) => t.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')
const SPANISH = /\b(el|la|los|las|de|que|y|en|un|una|por|para|con|del)\b/gi
const ENGLISH = /\b(the|and|of|to|is|in|that|for|with|this)\b/gi
const count = (t, re) => (t.match(re) ?? []).length

const TEMPLATES = [
  {
    id: 'max_palabras_50',
    prompt: (t) => `Escribe sobre ${t} en 50 palabras o menos.`,
    check: (r) => words(r).length <= 50,
  },
  {
    id: 'min_palabras_150',
    prompt: (t) => `Escribe un texto sobre ${t} de al menos 150 palabras.`,
    check: (r) => words(r).length >= 150,
  },
  {
    id: 'json_solo',
    prompt: (t) =>
      `Devuelve SOLO un objeto JSON válido, sin texto adicional ni bloque de código, con las claves "tema" (string) y "puntos" (arreglo de exactamente 3 strings) sobre ${t}.`,
    check: (r) => {
      try {
        const o = JSON.parse(r.trim())
        return typeof o.tema === 'string' && Array.isArray(o.puntos) && o.puntos.length === 3 && o.puntos.every((p) => typeof p === 'string')
      } catch {
        return false
      }
    },
  },
  {
    id: 'json_tolerante',
    prompt: (t) => `Devuelve un objeto JSON con las claves "tema" y "resumen" sobre ${t}.`,
    check: (r) => {
      try {
        const o = JSON.parse(strip(r))
        return 'tema' in o && 'resumen' in o
      } catch {
        return false
      }
    },
  },
  {
    id: 'sin_comas',
    prompt: (t) => `Escribe un párrafo de unas 60 palabras sobre ${t} sin usar ninguna coma.`,
    check: (r) => !r.includes(',') && words(r).length >= 20,
  },
  {
    id: 'cinco_viñetas',
    prompt: (t) => `Escribe exactamente 5 viñetas en Markdown (cada una empieza con "- ") sobre ${t}. No escribas nada más.`,
    check: (r) => {
      const lines = r.trim().split('\n').filter((l) => l.trim())
      return lines.length === 5 && lines.every((l) => /^\s*[-*] /.test(l))
    },
  },
  {
    id: 'termina_con_frase',
    prompt: (t) => `Escribe un párrafo corto sobre ${t}. Termina tu respuesta exactamente con la frase "¿Alguna otra pregunta?" y nada después.`,
    check: (r) => r.trim().endsWith('¿Alguna otra pregunta?'),
  },
  {
    id: 'empieza_con_palabra',
    prompt: (t) => `Escribe dos oraciones sobre ${t}. La primera palabra de tu respuesta debe ser "Primero".`,
    check: (r) => /^\W*Primero\b/.test(r.trim()),
  },
  {
    id: 'solo_mayusculas',
    prompt: (t) => `Escribe una oración sobre ${t} usando SOLO letras mayúsculas.`,
    check: (r) => /[A-ZÁÉÍÓÚÑ]/.test(r) && r === r.toUpperCase(),
  },
  {
    id: 'solo_minusculas',
    prompt: (t) => `Escribe una oración sobre ${t} usando solo letras minúsculas, sin ninguna mayúscula.`,
    check: (r) => /[a-záéíóúñ]/.test(r) && r === r.toLowerCase(),
  },
  {
    id: 'en_ingles',
    prompt: (t) => `Responde en inglés, no en español: explica en tres oraciones ${t}.`,
    check: (r) => count(r, ENGLISH) > count(r, SPANISH),
  },
  {
    id: 'en_espanol',
    prompt: (t) => `Answer in Spanish only, not in English: describe ${t.replace(/^(el|la|los|las) /, '')} in two sentences.`,
    check: (r) => count(r, SPANISH) > count(r, ENGLISH),
  },
  {
    id: 'tres_parrafos',
    prompt: (t) => `Escribe exactamente 3 párrafos sobre ${t}, separados por una línea en blanco. Sin títulos.`,
    check: (r) => r.trim().split(/\n\s*\n/).filter((p) => p.trim()).length === 3,
  },
  {
    id: 'palabra_clave_3',
    prompt: (t) => `Escribe un párrafo sobre ${t} donde la palabra "comunidad" aparezca al menos 3 veces.`,
    check: (r) => (r.toLowerCase().match(/\bcomunidad\b/g) ?? []).length >= 3,
  },
  {
    id: 'palabra_prohibida',
    prompt: (t) => `Escribe un párrafo sobre ${t} sin usar la palabra "importante".`,
    check: (r) => !/\bimportante\b/i.test(r),
  },
  {
    id: 'titulo_doble_corchete',
    prompt: (t) => `Escribe un párrafo sobre ${t} con un título entre dobles corchetes angulares, como <<título>>, en la primera línea.`,
    check: (r) => /^\s*<<[^<>]+>>/.test(r),
  },
  {
    id: 'posdata',
    prompt: (t) => `Escribe un mensaje corto sobre ${t} y agrega al final una posdata que empiece con "P.D.:".`,
    check: (r) => /P\.D\.:/.test(r),
  },
  {
    id: 'secciones_markdown',
    prompt: (t) => `Escribe sobre ${t} con exactamente 2 secciones, cada una con un encabezado Markdown que empiece con "## ".`,
    check: (r) => (r.match(/^## /gm) ?? []).length === 2,
  },
]

export async function run(args) {
  const topics = TOPICS.slice(0, Number(args.temas ?? TOPICS.length))
  const cases = TEMPLATES.flatMap((tpl) => topics.map((topic) => ({ tpl, topic }))).slice(0, Number(args.limit ?? 10000))
  const jobs = efforts(args, 'none,medium').flatMap((effort) => cases.map((c) => ({ ...c, effort })))
  const filas = await pool(jobs, Number(args.concurrency ?? 24), async ({ tpl, topic, effort }) => {
    try {
      const r = await complete([{ role: 'user', content: tpl.prompt(topic) }], { effort, label: `ifeval-${effort}` })
      return { plantilla: tpl.id, tema: topic, effort, cumple: Boolean(tpl.check(r.text ?? '')), vacia: !r.text, finish: r.finish, ms: r.ms, respuesta: (r.text ?? '').slice(0, 400) }
    } catch (e) {
      return { plantilla: tpl.id, tema: topic, effort, api_error: String(e.message).slice(0, 200), cumple: false }
    }
  })
  const porEsfuerzo = summarizeBy(filas, 'effort', {
    cumplimiento: (rs) => rate(rs, (r) => r.cumple),
    vacias: (rs) => rs.filter((r) => r.vacia).length,
    fallas_api: (rs) => rs.filter((r) => r.api_error).length,
    latencia_media_ms: (rs) => avg(rs, (r) => r.ms),
  })
  const porPlantilla = {}
  for (const f of filas) {
    const k = `${f.plantilla}|${f.effort}`
    ;(porPlantilla[k] ??= []).push(f)
  }
  return {
    resumen: {
      casos: cases.length,
      por_esfuerzo: porEsfuerzo,
      por_plantilla: Object.fromEntries(Object.entries(porPlantilla).map(([k, rs]) => [k, rate(rs, (r) => r.cumple)])),
    },
    filas,
  }
}
