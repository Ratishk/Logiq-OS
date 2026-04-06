import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fetchUrlDocument } from './server/fetchUrl.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'logiq-anthropic-proxy',
        configureServer(server) {
          server.middlewares.use(async (req, res, next) => {
            const path = req.url?.split('?')[0] || ''
            if (!path.startsWith('/api/anthropic')) return next()
            if (req.method !== 'POST') {
              res.statusCode = 405
              res.end()
              return
            }
            const chunks = []
            for await (const ch of req) chunks.push(ch)
            const bodyStr = Buffer.concat(chunks).toString()
            const headerKey = req.headers['x-api-key'] || req.headers['X-Api-Key']
            const key =
              typeof headerKey === 'string' && headerKey.length > 0
                ? headerKey
                : env.VITE_ANTHROPIC_KEY || env.ANTHROPIC_API_KEY
            if (!key) {
              res.statusCode = 401
              res.setHeader('content-type', 'application/json')
              res.end(JSON.stringify({ error: 'Missing Anthropic API key (Settings or .env).' }))
              return
            }
            try {
              const r = await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST',
                headers: {
                  'content-type': 'application/json',
                  'x-api-key': String(key),
                  'anthropic-version': '2023-06-01',
                },
                body: bodyStr,
              })
              const text = await r.text()
              res.statusCode = r.status
              res.setHeader('content-type', r.headers.get('content-type') || 'application/json')
              res.end(text)
            } catch (e) {
              res.statusCode = 502
              res.setHeader('content-type', 'application/json')
              res.end(JSON.stringify({ error: String(e.message || e) }))
            }
          })
        },
      },
      {
        name: 'logiq-fetch-url-proxy',
        configureServer(server) {
          server.middlewares.use(async (req, res, next) => {
            const path = req.url?.split('?')[0] || ''
            if (!path.startsWith('/api/fetch-url')) return next()
            if (req.method !== 'POST') {
              res.statusCode = 405
              res.end()
              return
            }
            const chunks = []
            for await (const ch of req) chunks.push(ch)
            let body
            try {
              body = JSON.parse(Buffer.concat(chunks).toString() || '{}')
            } catch {
              res.statusCode = 400
              res.setHeader('content-type', 'application/json')
              res.end(JSON.stringify({ error: 'Invalid JSON body' }))
              return
            }
            try {
              const out = await fetchUrlDocument(body)
              res.statusCode = 200
              res.setHeader('content-type', 'application/json')
              res.end(JSON.stringify(out))
            } catch (e) {
              const msg = String(e.message || e)
              const code =
                msg.includes('not allowed') || msg.includes('Invalid')
                  ? 400
                  : msg.includes('too large')
                    ? 413
                    : 502
              res.statusCode = code
              res.setHeader('content-type', 'application/json')
              res.end(JSON.stringify({ error: msg }))
            }
          })
        },
      },
    ],
  }
})
