import type { Flow, ToolPart } from './flow'

const pct = (n: number) => `${(n * 100).toFixed(1).replace('.', ',')}%`

function toolText(part: ToolPart): string {
  if (part.state !== 'output-available' || part.preliminary) return ''
  switch (part.type) {
    case 'tool-distribucionRespuestas': {
      const o = part.output
      return [
        o.pregunta ?? '',
        ...o.respuestas.map((r) => `- ${r.valor}: ${pct(r.pct)}`),
        `Fuente: ${o.encuesta}${o.edicion ? ` ${o.edicion}` : ''}${o.comuna ? `, ${o.comuna}` : ''}, ${o.total} respuestas${o.fuente_url ? ` (${o.fuente_url})` : ''}`,
      ].join('\n')
    }
    case 'tool-simularProyecto': {
      const o = part.output
      if (o.error !== null) return ''
      const dist = (d?: Record<string, number>) =>
        o.opciones.map((op) => `${op} ${pct(d?.[op] ?? 0)}`).join(', ')
      return [
        `Simulación (no es dato real): ${o.agentes} agentes, ${o.rondasTotal} rondas, SubQ Snap 1.3. Pregunta: ${o.pregunta}`,
        ...o.grupos.map(
          (g) =>
            `- ${g.nombre} (${g.agentes} agentes): inicio ${dist(g.rondas[0]?.distribucion)}; final ${dist(g.rondas.at(-1)?.distribucion)}`,
        ),
        `Terminaron con otra postura que al inicio: ${o.cambiaron} de ${o.agentes}.`,
      ].join('\n')
    }
    case 'tool-validarConCasosReales': {
      const o = part.output
      if (o.error !== null) return ''
      return [
        `Validación contra votaciones reales (simulación, ${o.agentes} agentes por caso): acierta la opción ganadora en ${o.resumen.aciertos} de ${o.resumen.casos}.`,
        ...o.casos.map(
          (c) =>
            `- ${c.titulo} (${c.comuna}${c.anio ? `, ${c.anio}` : ''}): real ${c.opciones.map((op) => `${op} ${pct(c.real[op] ?? 0)}`).join(', ')}; simulado ${c.simulado ? c.opciones.map((op) => `${op} ${pct(c.simulado?.[op] ?? 0)}`).join(', ') : 'sin resultado'}${c.fuente_url ? ` · fuente: ${c.fuente_url}` : ''}`,
        ),
      ].join('\n')
    }
    case 'tool-entornoDePunto': {
      const o = part.output
      return [
        `Entorno a ${o.radio_m} m de ${o.lugar ?? `${o.lat}, ${o.lon}`}:`,
        ...o.capas.map((c) => `- ${c.capa}: ${c.total}${c.extra ? ` (${c.extra})` : ''}`),
      ].join('\n')
    }
    case 'tool-acuiferoEnPunto':
      return part.output.acuiferos.map((a) => `Acuífero ${a.shac}: ${a.estado}`).join('\n')
    case 'tool-simularPanel': {
      const o = part.output
      if (o.error || !o.opciones) return ''
      return [
        `Simulación ${o.modelo}: ${o.pregunta}`,
        ...o.opciones.map(
          (op) => `- ${op.valor}: simulado ${pct(op.simulado)}, real ${pct(op.real)}`,
        ),
      ].join('\n')
    }
    case 'tool-mostrar':
      return part.output.bloques
        .flatMap((b) =>
          b.tipo === 'cifras'
            ? b.items.map((i) => `- ${i.etiqueta}: ${i.valor} (${b.fuente})`)
            : b.tipo === 'barras'
              ? [
                  b.titulo,
                  ...b.items.map(
                    (i) => `- ${i.etiqueta}: ${i.valor}${b.unidad === '%' ? '%' : ''}`,
                  ),
                ]
              : b.tipo === 'citas'
                ? b.items.map((i) => `«${i.texto}» (${i.quien}, ${i.postura})`)
                : [],
        )
        .join('\n')
    default:
      return ''
  }
}

export const toPlainText = (flow: Flow) =>
  [
    ...flow.shown.map((part) => (part.type === 'text' ? part.text : toolText(part))),
    flow.sources.length
      ? [
          'Fuentes web (no verificadas):',
          ...flow.sources.map((s) => `- ${s.title ?? s.url}: ${s.url}`),
        ].join('\n')
      : '',
  ]
    .filter(Boolean)
    .join('\n\n')
