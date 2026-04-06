# Deploy Logiq OS on the web (no API keys needed)

You can ship the app **without** Polygon, Anthropic, or any other keys. The UI loads; live quotes, AI drafts, and external feeds will stay empty or show errors until you add keys later (in-app **Settings** or your host’s env).

---

## Send the product to someone (Vercel checklist)

Do this once; then share the **Production** URL (e.g. `https://your-project.vercel.app`).

### 1. Put only this app on GitHub

The repository root must be the **`Logiq OS` folder** (the one that contains `package.json`), not your whole home directory.

1. On GitHub: **New repository** → name it (e.g. `logiq-os`) → create it **without** a README (empty repo).
2. On your Mac, in Terminal:

```bash
cd "/Users/ratishkorrapati/Logiq OS"
git init
git add .
git commit -m "Initial Logiq OS"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

(Use your real GitHub username and repo name in the URL. If GitHub shows HTTPS vs SSH, either works.)

### 2. Connect Vercel

1. Sign in at [vercel.com](https://vercel.com) (GitHub login is easiest).
2. **Add New…** → **Project** → **Import** the repo you just pushed.
3. Vercel should detect **Vite**: **Build Command** `npm run build`, **Output** `dist`. Don’t change unless something fails.
4. **Environment Variables**: leave empty for a first share (optional later: `VITE_POLYGON_API_KEY`, `ANTHROPIC_API_KEY`, etc.).
5. Click **Deploy**. When it finishes, open the **Visit** link — that’s your live app.

### 3. Share the link

- Copy **Production** URL from the project **Overview** (or **Domains**).
- Each person’s data (portfolio, CRM, vault) stays in **their browser** only — they are not sharing one database.

### 4. If the CLI says “token is not valid”

Run `npx vercel login` in Terminal, then deploy from the project folder, or skip the CLI and use the steps above (GitHub + dashboard) — that’s the most reliable way to share.

---

## Fastest path: Vercel + GitHub (summary)

1. Put this project in a **GitHub** repository (the repo root should contain `package.json` — this folder).
2. Go to [vercel.com/new](https://vercel.com/new) and **Import** that repository.
3. Leave **Environment Variables** empty for now.
4. Deploy. Vercel will run `npm run build` and serve the `dist` output (Vite is auto-detected).
5. Open the **`.vercel.app` URL** — that’s your live site.

### Updating after you change the code

Connect the Vercel project to your **GitHub repo** and turn on **automatic deployments** for the `main` branch (default when you import). Then:

1. Commit and **push** your changes from your laptop.
2. Vercel starts a new build (`npm run build`) and publishes the new `dist` — usually under a minute.
3. Refresh your `.vercel.app` URL (hard refresh if the browser caches the old JS).

No extra step is required for normal UI changes. **Research Vault → Import from URL** uses the serverless route **`/api/fetch-url`** (included in this repo); it is deployed with the same push — no separate service.

**Later:** Vercel → Project → **Settings** → **Environment Variables** → add e.g. `ANTHROPIC_API_KEY` if you want server-side Claude. For keys only in the browser, users can use **Settings** (gear) in the app after deploy.

---

## Netlify

1. [Netlify](https://app.netlify.com) → **Add new site** → **Import an existing project** from Git.
2. Build command: `npm run build`  
   Publish directory: `dist`  
   (`netlify.toml` already matches this.)
3. Deploy with **no** env vars; add them later if you want.
4. **Import from URL** in Research Vault is wired to **`/.netlify/functions/fetch-url`** via `netlify.toml` (same behavior as Vercel).

---

## From your laptop (Vercel CLI)

```bash
cd "/path/to/Logiq OS"
npm install
npx vercel
```

Log in when prompted, accept defaults. You’ll get a preview URL immediately; `npx vercel --prod` promotes to production.

---

## Reminders

- **Data** (portfolio, CRM, etc.) lives in each person’s **browser** (localStorage), not on Vercel/Netlify.
- **Repo / folder name:** If the path has a space (e.g. `Logiq OS`), that’s fine for Git; use quotes in the terminal as above.
