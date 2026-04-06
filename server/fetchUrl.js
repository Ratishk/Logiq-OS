/**
 * Shared URL → plain text for Research Vault (server-side only; avoids browser CORS).
 * Respect robots/ToS of target sites — internal tool use only.
 */

const MAX_BYTES = 2_500_000
const DEFAULT_MAX_CHARS = 400_000

function isUrlAllowed(u) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
  const h = u.hostname.toLowerCase()
  if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '[::1]' || h.endsWith('.localhost'))
    return false
  if (h.endsWith('.local')) return false
  if (/^10\.\d+\.\d+\.\d+$/.test(h)) return false
  if (/^192\.168\.\d+\.\d+$/.test(h)) return false
  if (/^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(h)) return false
  return true
}

function decodeBasicEntities(s) {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
}

function htmlToPlainText(html) {
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
  s = decodeBasicEntities(s)
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim()
}

/**
 * @param {{ url?: string, maxChars?: number }} input
 */
export async function fetchUrlDocument(input) {
  const url = typeof input?.url === 'string' ? input.url.trim() : ''
  const maxChars = Math.min(Number(input?.maxChars) || DEFAULT_MAX_CHARS, 1_000_000)
  if (!url) throw new Error('Missing url')

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('Invalid URL')
  }
  if (!isUrlAllowed(parsed)) throw new Error('URL not allowed — use public http(s) links only')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 25000)
  let res
  try {
    res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'user-agent': 'LogiqOS-VaultFetch/1.0 (internal)',
        accept: 'text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8',
      },
      redirect: 'follow',
    })
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) throw new Error(`Remote server returned ${res.status}`)

  const buf = await res.arrayBuffer()
  if (buf.byteLength > MAX_BYTES) throw new Error('Page too large (max ~2.5 MB)')

  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  const raw = new TextDecoder('utf-8', { fatal: false }).decode(buf)

  let title = parsed.hostname.replace(/^www\./, '')
  let text = ''

  if (contentType.includes('json') || raw.trimStart().startsWith('{') || raw.trimStart().startsWith('[')) {
    try {
      text = JSON.stringify(JSON.parse(raw), null, 2)
    } catch {
      text = raw
    }
    title = `${title} · JSON`
  } else if (contentType.includes('html') || raw.trimStart().startsWith('<')) {
    const m = raw.match(/<title[^>]*>([^<]*)<\/title>/i)
    if (m) title = decodeBasicEntities(m[1].trim()) || title
    text = htmlToPlainText(raw)
  } else {
    text = raw.trim()
  }

  text = text.split('\0').join('')
  if (text.length > maxChars) text = `${text.slice(0, maxChars)}\n\n[Truncated at ${maxChars} characters]`

  return {
    title,
    text,
    contentType: contentType || 'text/plain',
    sourceUrl: url,
    fetchedAt: new Date().toISOString(),
  }
}
