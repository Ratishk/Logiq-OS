# Logiq OS

Internal firm operating system for Logiq Capital Partners — Vite, React, Tailwind, client-only (localStorage + browser API calls).

## Put it on the web first (no API keys)

See **[DEPLOY.md](./DEPLOY.md)** — Vercel or Netlify from Git, or `npx vercel` from this folder. You do **not** need any env vars to get a live URL; add keys later in **Settings** inside the app or in your host’s dashboard.

## Local development

```bash
npm install
cp .env.example .env   # optional; add keys when ready
npm run dev
```

## Deploy (static site)

Build output is the `dist/` folder. Configure your host for a **single-page app** (all routes → `index.html`).

- **Vercel**: connect the repo; the included `vercel.json` adds SPA rewrites. Add environment variables in the project settings for any `VITE_*` keys if you do not want users to paste keys in Settings.
- **Netlify**: `netlify.toml` is included; set build command `npm run build` and publish `dist`.
- **Internal / S3 / nginx**: upload `dist` and configure the server to serve `index.html` for unknown paths.

**Note:** API keys in `.env` at build time are embedded in the JS bundle. For a shared internal URL, either accept that (trusted users only) or leave keys empty in the build and have each user enter keys once in **Settings** (stored only in that browser’s localStorage).

### Anthropic (LP reports, vault, CRM)

Browsers block direct calls to `api.anthropic.com` (CORS). This app posts to same-origin **`/api/anthropic`**, which is implemented as:

- **Local dev:** Vite middleware in `vite.config.js` (forwards using your Settings / `.env` key).
- **Vercel:** `api/anthropic.js` — set `ANTHROPIC_API_KEY` in project env.
- **Netlify:** `netlify/functions/anthropic.js` + redirect in `netlify.toml`.

### Calendar ↔ Apple / Google

There is no OAuth sync in-app. Use **Download calendar (.ics)** or **Add to Google Calendar** per event. See `docs/CALENDAR_SYNC.md`.

### Portfolio risk (LCII)

The dashboard shows a **Logiq Concentration & Illiquidity Index** — internal heuristic only. Methodology: `docs/RISK_METHODOLOGY.md`.

## React + Vite (template note)

This project started from the Vite React template. Plugins: `@vitejs/plugin-react`, Tailwind v4 via `@tailwindcss/vite`.
