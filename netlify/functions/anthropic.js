/**
 * Netlify Function: POST /.netlify/functions/anthropic
 * Redirect /api/anthropic → this function via netlify.toml
 */
exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: '' }
  }
  const serverKey = process.env.ANTHROPIC_API_KEY || process.env.VITE_ANTHROPIC_KEY
  const headerKey = event.headers['x-api-key'] || event.headers['X-Api-Key']
  const key = serverKey || headerKey || ''
  if (!key) {
    return {
      statusCode: 401,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ error: 'Missing Anthropic API key.' }),
    }
  }
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body: event.body || '{}',
    })
    const text = await r.text()
    return {
      statusCode: r.status,
      headers: { 'content-type': r.headers.get('content-type') || 'application/json' },
      body: text,
    }
  } catch (e) {
    return {
      statusCode: 502,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ error: String(e.message || e) }),
    }
  }
}
