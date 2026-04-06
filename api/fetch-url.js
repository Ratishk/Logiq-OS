/**
 * Vercel: POST /api/fetch-url  JSON { url, maxChars? }
 * No API key required — only fetches user-supplied public URLs (SSRF-hardened).
 */
import { fetchUrlDocument } from '../server/fetchUrl.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).end()
    return
  }
  let body = req.body
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body || '{}')
    } catch {
      res.status(400).json({ error: 'Invalid JSON body' })
      return
    }
  }
  try {
    const out = await fetchUrlDocument(body || {})
    res.status(200).json(out)
  } catch (e) {
    const msg = String(e.message || e)
    const code = msg.includes('not allowed') || msg.includes('Invalid') ? 400 : msg.includes('too large') ? 413 : 502
    res.status(code).json({ error: msg })
  }
}
