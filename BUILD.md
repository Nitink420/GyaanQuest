# GyaanQuest — Build & Deployment Guide (`BUILD.md`)

This guide covers everything required to configure, type-check, test, build, and run **GyaanQuest** locally and in production.

---

## 1. Prerequisites

- **Node.js**: `v20.x` or `v22.x` LTS (needed for `better-sqlite3`, Vite 8, and `tsx`)
- **npm**: `v10+` (or `bun` if preferred; `package.json` uses standard npm scripts)
- **Native Build Tools** (only if prebuilt `better-sqlite3` binaries are unavailable for your OS/CPU): Python 3 + C++ compiler toolchain (`build-essential` on Linux, Xcode CLT on macOS)

---

## 2. Environment Configuration

Create a `.env` file in the repository root from `.env.example`:

```bash
cp .env.example .env
```

### Required / Recommended Variables

| Variable | Purpose | Notes |
| --- | --- | --- |
| `PORT` | HTTP server port | Defaults to `3000` (`0.0.0.0`) |
| `NODE_ENV` | Runtime mode | Use `production` when serving built `dist/` |
| `GEMINI_API_KEY` | Google Gemini API key | Powers `GyaanMitra`, quiz generator, and AI insights; falls back to offline study guide if omitted |
| `AI_PROVIDER` | AI backend selector | `gemini` (default) or `openai` |
| `AI_MODEL` | Model alias | Defaults to `gemini-4-hydrogen` (`gemini-3.1-flash-lite` also supported) |
| `OPENAI_API_KEY` | Optional OpenAI key | Used only when `AI_PROVIDER="openai"` |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | Supabase project credentials | Optional for Supabase Auth OTP verification |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` | Client-side Supabase config | Must use `VITE_` prefix for browser bundle |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `EMAIL_FROM` | SMTP Email OTP delivery | Option A: e.g. `smtp.gmail.com` on port `465` with Gmail App Password |
| `RESEND_API_KEY` | Resend Email API key | Option B: 3,000 free transactional OTP emails/month |
| `APP_URL` | Public deployment URL | Used in email templates and origin references |

> **Security Note**: Never commit `.env` files or API secrets to Git. Only public `VITE_*` values are bundled into client assets.

---

## 3. Clean Install & Development Build

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Start development server (Express API + Vite HMR/middleware)**
   ```bash
   npm run dev
   ```
   - Serves both API routes (`/api/*`) and the React SPA at `http://localhost:3000`.
   - Automatically initializes and seeds `gyaanquest.db` on startup (`initSchema()` + `seedDatabase()`).

---

## 4. Verification Before Production Build

Run all checks in sequence before creating a release build:

1. **TypeScript Type Check (`tsc --noEmit`)**
   ```bash
   npm run lint
   ```

2. **Core Business Logic & API Tests**
   ```bash
   npx tsx tests/core.test.ts
   ```

3. **Production Frontend Bundle**
   ```bash
   npm run build
   ```
   What `npm run build` executes (`vite.config.ts`):
   - Compiles React 19 + TypeScript + Tailwind CSS v4 into `dist/`.
   - Generates PWA service worker (`sw.js`), precache manifest, and Web App Manifest via `vite-plugin-pwa`.
   - Copies unbundled assets from `src/assets/` into `dist/src/assets/` via the `copy-unbundled-src-assets` Rollup hook so runtime images load cleanly without 404s.

4. **Clean Build Artifacts (Optional)**
   ```bash
   npm run clean
   ```
   Removes `dist/` and any stale `server.js` artifacts.

---

## 5. Running in Production

GyaanQuest is a **full-stack application** where `server.ts` serves both the `/api/*` backend routes and the compiled frontend bundle from `dist/` when `NODE_ENV=production`.

```bash
# 1. Build frontend & PWA assets
npm run build

# 2. Start production server on port 3000 (or custom PORT)
NODE_ENV=production npm start
```

Verify the server responds cleanly:

```bash
curl -I http://localhost:3000/
```

Expected status: `200 OK`.

> **Database Persistence**: `gyaanquest.db` (plus `-wal` and `-shm` files) is stored in the working directory. Ensure your deployment volume is writable and persistent if you want user registrations, OTP logs, XP, and quiz history to survive restarts.

---

## 6. Optional Python FastAPI Backend (`backend/`)

The repository also includes a standalone FastAPI service under `backend/` (`backend/README.md`) for environments using Python/Uvicorn:

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

---

## 7. Troubleshooting

- **3D Scenes / WebGL Performance**: Both `KnowledgeDiorama3D` and `GyaanQuest3DGame` auto-detect software renderers (`SwiftShader`, `llvmpipe`, `softpipe`) and adjust pixel ratio, antialiasing, and frame pacing automatically. If WebGL is disabled in a browser, hero dioramas fall back to static artwork cleanly.
- **OTP Emails in Local Dev**: If neither SMTP, Resend, nor Supabase email delivery is configured, OTP codes are logged in the server terminal output rather than displayed in the browser UI.
- **Port 3000 Already in Use**: Stop the conflicting process or set `PORT=3001` before launching `npm run dev` / `npm start`.
- **SQLite Lock or Schema Reset**: Stop the server and remove `gyaanquest.db*` to let `server.ts` recreate and re-seed a clean database on next boot.
