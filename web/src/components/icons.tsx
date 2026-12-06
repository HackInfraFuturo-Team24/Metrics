import {
  type SimpleIcon,
  siClaude,
  siCloudflare,
  siOpenstreetmap,
  siPostgresql,
  siSupabase,
} from 'simple-icons'

export function Brand({ icon, size = 16 }: { icon: SimpleIcon; size?: number }) {
  return (
    <svg
      className="brand-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      role="img"
      aria-label={icon.title}
      style={{ '--brand': `#${icon.hex}` } as React.CSSProperties}
    >
      <path d={icon.path} />
    </svg>
  )
}

const GLYPHS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  pin: 'M12 21s-6-5.5-6-11a6 6 0 1 1 12 0c0 5.5-6 11-6 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  database:
    'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  globe:
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z',
  agents:
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M16 3.1a4 4 0 0 1 0 7.8M22 21v-1a6 6 0 0 0-4-5.6',
  chart: 'M4 20V10M10 20V4M16 20v-7M2 20h20',
  check: 'M20 6 9 17l-5-5',
  water: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  layers: 'M12 3 2 8l10 5 10-5zM2 13l10 5 10-5M2 18l10 5 10-5',
  table: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  scale: 'M12 4v16M6 8l-3 6h6zM18 8l-3 6h6zM6 8h12',
} as const

export type Glyph = keyof typeof GLYPHS

export function Icon({ name, size = 14 }: { name: Glyph; size?: number }) {
  return (
    <svg className="glyph" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={GLYPHS[name]} />
    </svg>
  )
}

export const TOOL_GLYPHS: Record<string, Glyph> = {
  catalogoDatos: 'layers',
  buscarPreguntas: 'search',
  distribucionRespuestas: 'chart',
  acuiferoEnPunto: 'water',
  buscarLugar: 'pin',
  geocodificar: 'pin',
  web_search: 'globe',
  web_fetch: 'globe',
  buscarWeb: 'globe',
  leerPagina: 'globe',
  buscarEnCatalogo: 'pin',
  buscarArchivos: 'search',
  leerArchivo: 'table',
  buscarProyectos: 'search',
  entornoDePunto: 'pin',
  simularPanel: 'agents',
  simularProyecto: 'agents',
  validarConCasosReales: 'check',
  consultarTabla: 'table',
}

export const STACK = [
  { icon: siClaude, label: 'Claude Haiku' },
  { icon: siPostgresql, label: 'PostgreSQL + PostGIS' },
  { icon: siSupabase, label: 'Supabase' },
  { icon: siCloudflare, label: 'Cloudflare Workers' },
  { icon: siOpenstreetmap, label: 'OpenStreetMap' },
]
