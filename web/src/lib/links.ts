const URL_RE = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g

export type Piece = { text: string } | { url: string; label: string }

// A pasted ad link is mostly tracking parameters; the reader only needs the site and the page.
export const shortUrl = (raw: string) => {
  try {
    const u = new URL(raw)
    const path = u.pathname.replace(/\/$/, '')
    const host = u.hostname.replace(/^www\./, '')
    return path ? `${host}${path.length > 24 ? `${path.slice(0, 24)}…` : path}` : host
  } catch {
    return raw.length > 40 ? `${raw.slice(0, 40)}…` : raw
  }
}

export function splitLinks(text: string): Piece[] {
  const out: Piece[] = []
  let last = 0
  for (const m of text.matchAll(URL_RE)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) })
    out.push({ url: m[0], label: shortUrl(m[0]) })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}
