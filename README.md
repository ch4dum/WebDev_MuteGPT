<div align="center">
  <h1>MuteGPT</h1>
  <p><strong>Personalized Thai astrology readings with Gemini.</strong><br>
  A Web Development course project that brings five styles of fortune reading into one chat-based web app.</p>
  <p>
    <a href="https://nodejs.org/"><img alt="Node.js" src="https://img.shields.io/badge/Node.js-339933?style=flat&logo=nodedotjs&logoColor=white"></a>
    <a href="https://fastapi.tiangolo.com/"><img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009688?style=flat&logo=fastapi&logoColor=white"></a>
    <a href="https://supabase.com/"><img alt="Supabase" src="https://img.shields.io/badge/Supabase-18694F?style=flat&logo=supabase&logoColor=white"></a>
    <a href="https://ai.google.dev/"><img alt="Gemini" src="https://img.shields.io/badge/Gemini-3B60C4?style=flat&logo=googlegemini&logoColor=white"></a>
    <a href="https://vercel.com/"><img alt="Vercel" src="https://img.shields.io/badge/Vercel-000000?style=flat&logo=vercel&logoColor=white"></a>
    <a href="https://render.com/"><img alt="Render" src="https://img.shields.io/badge/Render-444053?style=flat&logo=render&logoColor=white"></a>
    <a href="https://mute-gpt.vercel.app/"><img alt="Status: course project" src="https://img.shields.io/badge/Status-Course%20project-6A55A3?style=flat"></a>
  </p>
  <p><a href="https://mute-gpt.vercel.app/"><strong>Open the live demo</strong></a></p>
</div>

## What it does

- **Five reading modes.** Choose a love reading, numerology, auspicious colors, Thai astrology, or tarot, then ask questions in Thai.
- **Personalized context.** A Supabase profile supplies details such as a nickname and birth date. Thai astrology uses Swiss Ephemeris for planetary transits and birth-chart context when the required data is available.
- **Interactive readings.** Choose and reveal tarot cards in the browser, ask follow-up questions, and revisit saved sessions in the reading pages.
- **Daily quota.** The gateway checks the signed-in user's allowance in Supabase before forwarding a reading and displays how many readings remain.
- **Readable replies.** Gemini responses are rendered as Markdown and sanitized before they are inserted into the chat.

## Screenshots

![MuteGPT landing page](docs/screenshots/landing.webp)

*The landing page introduces the five reading modes.*

![Dashboard with the reading mode cards](docs/screenshots/dashboard.webp)

*Choose a reading mode from the signed-in dashboard.*

![Interactive tarot card wheel](docs/screenshots/draw.webp)

*Pick tarot cards from an interactive spread.*

<table>
  <tr>
    <td><img src="docs/screenshots/tarot.webp" width="640" alt="Tarot reading with selected cards and formatted results on desktop"></td>
    <td><img src="docs/screenshots/mobile.webp" width="220" alt="Tarot reading on a mobile screen"></td>
  </tr>
  <tr>
    <td><em>Read and revisit a tarot prediction on desktop.</em></td>
    <td><em>Read the same tarot prediction on mobile.</em></td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
    Browser[Browser] -- page requests --> Static[Vercel static frontend]
    Browser -- Google sign-in and profile --> Supabase[(Supabase)]
    Browser -- reading requests --> Gateway[Node gateway on Vercel]
    Gateway -- verify session and record quota --> Supabase
    Gateway -- shared secret header --> FastAPI[FastAPI on Render]
    FastAPI -- calculate charts and transits --> Swiss[Swiss Ephemeris]
    FastAPI -- generate readings --> Gemini[Gemini]
```

Vercel serves `frontend/` and routes `/api` requests to `api/index.js`. The local Node server serves the same frontend and registers the same gateway routes. For a reading, the gateway checks the user's Supabase session and daily quota before sending the request to FastAPI with `X-Python-API-Secret`. The Python service handles the astrological calculations and the Gemini call. The deployed backend's [health endpoint](https://webdev-mutegpt.onrender.com/health) reports readiness and the short commit SHA.

## Stack

| Layer | What |
| --- | --- |
| Frontend | HTML, CSS, vanilla JavaScript, Tailwind CSS, and Lucide |
| Chat rendering | Marked and DOMPurify |
| Gateway | Node.js and Express |
| Reading service | Python 3.11, FastAPI, Pydantic, Swiss Ephemeris, and Flatlib |
| AI | Gemini, with the model configurable through `GEMINI_MODEL` |
| Auth and data | Supabase Auth and Postgres |
| Deployment | Vercel for the frontend and gateway, Render for FastAPI |

## Quickstart

Use Python 3.11, Node.js 18 or later, a Supabase project with Google sign-in configured, and a Gemini API key. Apply the SQL migrations in `supabase/migrations/` to your Supabase project. Allow the local `/separator.html` callback in Supabase if you use Google sign-in.

```bash
# 1. Create the Python environment and install dependencies
python -m venv .venv
source .venv/bin/activate  # PowerShell: .\.venv\Scripts\Activate.ps1
python -m pip install -r backend/python/requirements.txt

# 2. Create the local configuration and fill in its values
test -f backend/python/.env || cp .env.example backend/python/.env

# 3. Start FastAPI in the first terminal
cd backend/python
python -m uvicorn main:app --reload --port 8000

# 4. Start the Node gateway in a second terminal, from the repo root
npm ci --prefix backend/node
node backend/node/server.js
```

Open [localhost:3000](http://localhost:3000). Both local services read `backend/python/.env`. The Node gateway also reads `backend/node/.env` for local overrides when that file exists.

| Variable | Where it is used |
| --- | --- |
| `GEMINI_API_KEY` | FastAPI on Render and locally |
| `GOOGLE_CLIENT_ID` | Node gateway frontend configuration |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Node gateway authentication, quota, and frontend configuration |
| `PYTHON_API_SHARED_SECRET` | Both the Node gateway and FastAPI. Use the same value on both. |
| `PYTHON_API_URL` | Node gateway upstream address. Set it on Vercel. The local gateway defaults to the local FastAPI service. |
| `DAILY_READING_LIMIT` | Optional daily quota override for the gateway |
| `GEMINI_MODEL` | Optional Gemini model override for FastAPI. Defaults to `gemini-3.5-flash-lite` |
| `PORT`, `PYTHON_PORT` | Optional local port overrides for Node and direct Python startup, respectively |

## Browser tests

Run the Tarot end-to-end tests from the repository root with Node.js 20 or later and internet access for the frontend CDN assets.

```bash
npm ci
npx playwright install chromium
npm run test:e2e
```

Chromium opens the real Tarot page and sends requests through the Node reading gateway. The suite uses local Supabase and FastAPI substitutes with a test session, so no credentials are needed. It checks that a successful reading displays a prediction and uses one credit, and that a retry after HTTP 503 reuses the selected card and question after the first charge is refunded.

## Repository map

| Path | What |
| --- | --- |
| `frontend/` | Landing page, dashboard, profile, reading pages, styles, and assets |
| `frontend/js/pages/` | Page-specific browser scripts |
| `frontend/js/reading-chat.js` | Shared chat controls and HTML escaping |
| `api/index.js` | Vercel entry point for the Node gateway |
| `backend/node/` | Local static server and shared reading gateway |
| `backend/python/` | FastAPI routes, environment settings, prompts, and astrology logic |
| `supabase/migrations/` | Postgres schema and migrations for the app |
| `tests/e2e/` | Chromium tests for the Tarot reading and retry flows |
| `vercel.json` | Static output and API routing for Vercel |

## Status

This is a Web Development course project built for learning and experimentation. The demo uses free-tier hosting. Render may take time to wake up after inactivity, so the first reading can take longer.

The Supabase RPC `reserve_reading_usage` checks the daily reading quota and records usage atomically in one transaction. Automated browser coverage includes successful Tarot readings and retry after an upstream overload.

---

## Credits

Built by the GameNoiAutomation group for FRA502 Web Programming.

**Tammapol** worked on the deployment wrapper, reading quotas, Swiss Ephemeris integration and Thai astrology, the color, numerology, love, and tarot backends, and the mobile chat experience.

**Gamedudnam** worked on authentication and profile UI, the profile setup, dashboard, and loading pages, and the initial tarot interface.
