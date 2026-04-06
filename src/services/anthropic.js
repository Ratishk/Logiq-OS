import { getMergedKeys } from '../utils/keys'

const DIRECT = 'https://api.anthropic.com/v1/messages'

function buildPayload({ system, user, maxTokens }) {
  return {
    model: 'claude-3-5-sonnet-20241022',
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: user }],
  }
}

async function parseClaudeResponse(res) {
  const text = await res.text()
  if (!res.ok) {
    try {
      const j = JSON.parse(text)
      throw new Error(j.error?.message || text || `Anthropic ${res.status}`)
    } catch (e) {
      if (e.message && !e.message.startsWith('{')) throw e
      throw new Error(text || `Anthropic ${res.status}`)
    }
  }
  const json = JSON.parse(text)
  return json.content?.find((b) => b.type === 'text')?.text || ''
}

/**
 * Browser calls cannot hit api.anthropic.com directly (CORS). We POST to same-origin /api/anthropic
 * (Vite dev middleware, Vercel api/anthropic.js, or Netlify function) which forwards the request.
 * Falls back to direct URL only if the proxy returns 404 (e.g. raw static hosting without functions).
 */
export async function callClaude({ system, user, maxTokens = 4096, signal }) {
  const key = getMergedKeys().anthropic
  const payload = buildPayload({ system, user, maxTokens })
  const body = JSON.stringify(payload)
  const headers = {
    'content-type': 'application/json',
    'anthropic-version': '2023-06-01',
  }
  if (key) headers['x-api-key'] = key

  let res = await fetch('/api/anthropic', { method: 'POST', signal, headers, body })
  if (res.status === 404 && key) {
    res = await fetch(DIRECT, {
      method: 'POST',
      signal,
      headers: { ...headers, 'x-api-key': key },
      body,
    })
  }
  return parseClaudeResponse(res)
}

export async function testAnthropicConnection(signal) {
  return callClaude({
    system: 'Reply with exactly OK.',
    user: 'ping',
    maxTokens: 10,
    signal,
  })
}
