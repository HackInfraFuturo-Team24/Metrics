type Node = { type: string; value?: string; children?: Node[]; data?: Record<string, unknown> }

// Money, percentages, thousands and «N de M» counts: the figures a reader scans for.
const FIGURE =
  /(\$\s?\d[\d.]*(?:,\d+)?|\b\d[\d.]*\s(?:pesos|mil pesos|UF)\b|\d+(?:[.,]\d+)?\s?%|\b\d{1,3}(?:\.\d{3})+\b|\b\d+ de \d+\b)/g

export function split(node: Node): Node[] {
  const value = node.value ?? ''
  const out: Node[] = []
  let last = 0
  for (const match of value.matchAll(FIGURE)) {
    const at = match.index ?? 0
    if (at > last) out.push({ type: 'text', value: value.slice(last, at) })
    out.push({
      type: 'figure',
      data: { hName: 'span', hProperties: { className: 'figure' } },
      children: [{ type: 'text', value: match[0] }],
    })
    last = at + match[0].length
  }
  if (last < value.length) out.push({ type: 'text', value: value.slice(last) })
  return out.length ? out : [node]
}

function walk(node: Node) {
  if (!node.children || ['link', 'inlineCode', 'figure'].includes(node.type)) return
  node.children = node.children.flatMap((child) => (child.type === 'text' ? split(child) : [child]))
  for (const child of node.children) walk(child)
}

export const highlightFigures = () => (tree: Node) => walk(tree)
