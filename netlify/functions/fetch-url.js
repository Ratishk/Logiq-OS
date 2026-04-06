/**
 * Netlify: POST /.netlify/functions/fetch-url — same contract as Vercel /api/fetch-url
 */
exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: '' }
  }
  let body
  try {
    body = JSON.parse(event.body || '{}')
  } catch {
    return {
      statusCode: 400,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ error: 'Invalid JSON body' }),
    }
  }
  try {
    const { fetchUrlDocument } = await import('../../server/fetchUrl.js')
    const out = await fetchUrlDocument(body)
    return {
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(out),
    }
  } catch (e) {
    const msg = String(e.message || e)
    const code = msg.includes('not allowed') || msg.includes('Invalid') ? 400 : msg.includes('too large') ? 413 : 502
    return {
      statusCode: code,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ error: msg }),
    }
  }
}
