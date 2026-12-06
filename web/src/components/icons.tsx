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
  clip: 'M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  file: 'M14 3H6v18h12V7zM14 3v4h4',
  close: 'M6 6l12 12M18 6 6 18',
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
  buscarWeb: 'globe',
  leerPagina: 'globe',
  buscarArchivos: 'search',
  leerArchivo: 'table',
  buscarProyectos: 'search',
  entornoDePunto: 'pin',
  simularPanel: 'agents',
  simularProyecto: 'agents',
  validarConCasosReales: 'check',
  consultarTabla: 'table',
  mostrar: 'spark',
  ilustrarProyecto: 'layers',
  fichaDireccion: 'pin',
}

export const STACK = [
  { icon: siClaude, label: 'Claude Haiku' },
  { icon: siPostgresql, label: 'PostgreSQL + PostGIS' },
  { icon: siSupabase, label: 'Supabase' },
  { icon: siCloudflare, label: 'Cloudflare Workers' },
  { icon: siOpenstreetmap, label: 'OpenStreetMap' },
]

// Claude mark from svgl.app (claude-ai-icon.svg). SubQ and Velum Labs are redrawn from their logos.
const CLAUDE_PATH =
  'm50.228 170.321 50.357-28.257.843-2.463-.843-1.361h-2.462l-8.426-.518-28.775-.778-24.952-1.037-24.175-1.296-6.092-1.297L0 125.796l.583-3.759 5.12-3.434 7.324.648 16.202 1.101 24.304 1.685 17.629 1.037 26.118 2.722h4.148l.583-1.685-1.426-1.037-1.101-1.037-25.147-17.045-27.22-18.017-14.258-10.37-7.713-5.25-3.888-4.925-1.685-10.758 7-7.713 9.397.649 2.398.648 9.527 7.323 20.35 15.75L94.817 91.9l3.889 3.24 1.555-1.102.195-.777-1.75-2.917-14.453-26.118-15.425-26.572-6.87-11.018-1.814-6.61c-.648-2.723-1.102-4.991-1.102-7.778l7.972-10.823L71.42 0 82.05 1.426l4.472 3.888 6.61 15.101 10.694 23.786 16.591 32.34 4.861 9.592 2.592 8.879.973 2.722h1.685v-1.556l1.36-18.211 2.528-22.36 2.463-28.776.843-8.1 4.018-9.722 7.971-5.25 6.222 2.981 5.12 7.324-.713 4.73-3.046 19.768-5.962 30.98-3.889 20.739h2.268l2.593-2.593 10.499-13.934 17.628-22.036 7.778-8.749 9.073-9.657 5.833-4.601h11.018l8.1 12.055-3.628 12.443-11.342 14.388-9.398 12.184-13.48 18.147-8.426 14.518.778 1.166 2.01-.194 30.46-6.481 16.462-2.982 19.637-3.37 8.88 4.148.971 4.213-3.5 8.62-20.998 5.184-24.628 4.926-36.682 8.685-.454.324.519.648 16.526 1.555 7.065.389h17.304l32.21 2.398 8.426 5.574 5.055 6.805-.843 5.184-12.962 6.611-17.498-4.148-40.83-9.721-14-3.5h-1.944v1.167l11.666 11.406 21.387 19.314 26.767 24.887 1.36 6.157-3.434 4.86-3.63-.518-23.526-17.693-9.073-7.972-20.545-17.304h-1.36v1.814l4.73 6.935 25.017 37.59 1.296 11.536-1.814 3.76-6.481 2.268-7.13-1.297-14.647-20.544-15.1-23.138-12.185-20.739-1.49.843-7.194 77.448-3.37 3.953-7.778 2.981-6.48-4.925-3.436-7.972 3.435-15.749 4.148-20.544 3.37-16.333 3.046-20.285 1.815-6.74-.13-.454-1.49.194-15.295 20.999-23.267 31.433-18.406 19.702-4.407 1.75-7.648-3.954.713-7.064 4.277-6.286 25.47-32.405 15.36-20.092 9.917-11.6-.065-1.686h-.583L44.07 198.125l-12.055 1.555-5.185-4.86.648-7.972 2.463-2.593 20.35-13.999-.064.065Z'

export function ModelLogo({ id, size = 20 }: { id: 'haiku' | 'subq' | 'velum'; size?: number }) {
  if (id === 'haiku')
    return (
      <svg viewBox="0 0 256 257" width={size} height={size} role="img" aria-label="Claude">
        <path fill="#D97757" d={CLAUDE_PATH} />
      </svg>
    )
  if (id === 'subq')
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} role="img" aria-label="SubQ">
        <rect x="3" y="3" width="6" height="6" fill="#F4DC5A" />
        <rect x="15" y="3" width="6" height="6" fill="#2D45A6" />
        <rect x="9" y="9" width="6" height="6" fill="#8E8E8E" />
        <rect x="3" y="15" width="6" height="6" fill="#DF5A2C" />
        <rect x="15" y="15" width="6" height="6" fill="#3E7A3B" />
      </svg>
    )
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role="img" aria-label="Velum Labs">
      <rect width="24" height="24" fill="#B29CF9" />
      <rect x="10.3" y="4" width="3.4" height="16" fill="#000" />
      <rect x="10.3" y="4" width="3.4" height="16" fill="#000" transform="rotate(60 12 12)" />
      <rect x="10.3" y="4" width="3.4" height="16" fill="#000" transform="rotate(120 12 12)" />
    </svg>
  )
}
