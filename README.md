# Verdant — Carbon Footprint Awareness Platform

A production-ready full-stack web app that measures a person's **region-specific
daily carbon footprint** and pairs it with a **Sustainability Expert assistant**
that turns the number into practical, localised advice.

Built for a Google Solution Challenge-style hackathon. The defining idea: your
footprint depends heavily on **where you live** and **how you cook** — not just
how far you drive. Verdant models both.

---

## Chosen vertical: Sustainability

Climate action stalls on a simple gap: people don't know *which* of their habits
matters most, and generic "global average" calculators hide the biggest variable
of all — the carbon intensity of their local electricity grid. A kWh in
coal-heavy India emits over **10x** the CO₂ of a kWh in nuclear-heavy France.
Verdant closes that gap with region-aware factors and a cooking-fuel dimension
that matters enormously in many parts of the world.

---

## What it does

1. **Sign up / log in** with email + password *or* Google sign-in.
2. **Pick your region** — this sets your real electricity grid intensity.
3. **Enter daily habits** — transport, electricity, cooking fuel + hours, diet.
4. See an **animated gauge**, a **per-category breakdown**, and a region note.
5. **Chat** with an assistant that references your region and cooking fuel.
6. Every calculation is **saved as a report**. View your history newest-first,
   track progress over time, and **delete** any report (removed from the DB too).

---

## Core approach & logic

### Region-aware calculation

```
transport = distance_km     × factor(vehicle_type)
energy    = electricity_kwh  × grid_intensity(region)      ← region-specific
cooking   = cooking_hours    × cookFactor(fuel, region)    ← induction tracks grid
diet      = factor(diet_type)
score     = transport + energy + cooking + diet            (kg CO₂e / day)
```

All factors live in **one place** — `services/carbon.js` — and are exposed to the
frontend via `GET /api/factors`. The dashboard fetches them once and builds every
dropdown and its instant local estimate from that single source, so the client
and server can never disagree.

### The AI Sustainability Assistant

- **Rule mode (default, no key):** a deterministic expert system ranks your
  largest emission source *and* reasons about your region and cooking fuel
  (e.g. it flags biomass, and recommends induction only where the grid is clean).
  Works fully offline, free.
- **LLM mode (optional):** set `GEMINI_API_KEY` and it calls Google Gemini with
  your full regional context. If the call fails, it falls back to rule mode — the
  chat never breaks.

---

## Scientific assumptions

Approximate lifecycle / well-to-wheel averages in **kg CO₂e**, for awareness and
relative comparison rather than regulatory reporting. Sources (rounded): IEA grid
intensities, UK DEFRA conversion factors, IPCC AR6 lifecycle ranges, published
LPG/biomass combustion factors.

**Electricity grid intensity (kg CO₂e/kWh):** India 0.71 · Australia 0.66 ·
China 0.58 · Global avg 0.45 · US 0.37 · EU 0.25 · UK 0.21 · France 0.06.

**Transport (per km):** electric 0.05 · petrol 0.192 · diesel 0.171 · public 0.041.

**Cooking (per hour):** biomass 1.05 · LPG 0.51 · piped gas 0.43 ·
induction = 0.9 kWh × your region's grid intensity.

**Diet (per day):** meat-heavy 7.2 · vegetarian 3.8 · vegan 2.9.

---

## Tech stack

- **Backend:** Node.js + Express (ES modules)
- **Database:** MongoDB Atlas via Mongoose, with a dedicated `reports` collection
  indexed on `{ userId, createdAt }` for fast newest-first history
- **Auth:** bcrypt (cost 12) + JWT in an httpOnly cookie; Google OAuth via Google
  Identity Services (ID token verified server-side)
- **Frontend:** HTML + Tailwind (CDN) + vanilla JS — no build step
- **Security:** Helmet CSP, rate limiting, an explicit validation layer, secrets
  only in `.env`

---

## Judging-criteria notes

- **Code quality:** single source of truth for factors (no duplication), an
  explicit validation layer returning clear 400s, JSDoc on non-obvious logic.
- **Efficiency:** read paths use `.lean()`; queries are scoped by the JWT
  `userId` with no redundant `User.findById` round-trips; reports are a separate
  indexed collection rather than an unbounded array; the dashboard caches DOM
  nodes and fetches factors once.
- **Accessibility:** WCAG-AA contrast on the dark palette, a skip-to-content
  link, labelled inputs and fieldsets, ARIA live regions, visible focus rings on
  every interactive element, and `prefers-reduced-motion` support.
- **Problem alignment:** regional grid intensity + a dedicated cooking-fuel
  category directly address the "regional lifestyle factors" brief.

---

## Project structure

```
verdant/
├── server.js
├── config/db.js
├── models/{User.js, Report.js}
├── middleware/auth.js
├── routes/{auth.js, api.js}
├── services/{carbon.js, assistant.js, validate.js}
├── public/
│   ├── index.html         # login / signup
│   ├── dashboard.html     # calculator + gauge + chat + reports
│   ├── css/styles.css
│   └── js/{auth.js, dashboard.js}
├── .env.example
└── .gitignore
```

---

## Getting started

```bash
npm install
cp .env.example .env      # then fill in your own values
npm start                 # http://localhost:3000
```

Required `.env`: `MONGODB_URI`, `JWT_SECRET`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, optional `GEMINI_API_KEY`.

You must also: whitelist your IP (or `0.0.0.0/0` on free hosting) in **Atlas →
Network Access**, and add your origin (e.g. `http://localhost:3000`) to
**Authorized JavaScript origins** for your Google OAuth client. No redirect URI
is needed — Verdant uses Google Identity Services, which returns the token to the
browser directly.

### Deploying to Render

Set the same variables under **Environment**, set `NODE_ENV=production`, and add
your `https://<app>.onrender.com` origin to the Google OAuth client. The `.env`
file is gitignored and never deployed.

---

## Security notes

Passwords are bcrypt-hashed and never returned. The session is a JWT in an
httpOnly cookie. No secrets are hardcoded in frontend code — the browser only
receives the *public* Google client ID from `/api/auth/config`. If any credential
is ever exposed, rotate it.

## License

MIT
