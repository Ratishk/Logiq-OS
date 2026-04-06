/**
 * Vercel serverless: forwards POST /api/anthropic → Anthropic Messages API.
 * Set ANTHROPIC_API_KEY (or VITE_ANTHROPIC_KEY) in Vercel env.
 * Client may also send x-api-key if server env is empty (internal use only).
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).end()
    return
  }
  const serverKey = process.env.ANTHROPIC_API_KEY || process.env.VITE_ANTHROPIC_KEY
  const headerKey = req.headers['x-api-key']
  const key = serverKey || (typeof headerKey === 'string' ? headerKey : '')
  if (!key) {
    res.status(401).json({ error: 'Missing Anthropic API key on server or client.' })
    return
  }
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body:
        typeof req.body === 'string'
          ? req.body
          : req.body != null
            ? JSON.stringify(req.body)
            : '{}',
    })
    const text = await r.text()
    res.status(r.status).setHeader('content-type', r.headers.get('content-type') || 'application/json').send(text)
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) })
  }
}
