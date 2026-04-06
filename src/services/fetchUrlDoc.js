/**
 * Calls same-origin POST /api/fetch-url (Vite dev middleware, Vercel, or Netlify).
 */
export async function fetchUrlForVault({ url, maxChars } = {}) {
  const res = await fetch('/api/fetch-url', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, maxChars }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}
