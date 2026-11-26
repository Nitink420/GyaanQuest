# GyaanQuest — Learn · Play · Grow

GyaanQuest is an offline-first, bilingual (**English + हिन्दी**), gamified AI educational platform for **Classes 6–10** in India. It pairs interactive Three.js 3D experiences and motion-driven UI with adaptive learning analytics, role-based dashboards, email OTP authentication, and **GyaanMitra AI** powered by `@google/genai`.

---

## Key Features

- **Interactive 3D & Motion UI**
  - **3D Knowledge Sanctuary (`KnowledgeDiorama3D`)**: Real-time Three.js floating island diorama on the auth hero, student dashboard, and adventure map with pointer parallax, click-to-spin impulses, clickable orbiting subject satellites, dynamic island color morphing, and automatic software-WebGL detection/pacing.
  - **GyaanQuest 3D Arena (`GyaanQuest3DGame`)**: Playable 3D Knowledge Rover quest with crystal answer beacons, patrol sentinels, boost/combo mechanics, chase/overhead/orbit camera presets, and Web Audio feedback.
  - **Kinetic Card & Progress Motion (`MotionUI`)**: Spring-animated 3D perspective card tilt (`motion/react`) with pointer-tracked sheen across lesson, assignment, recommendation, subject island, and demo profile cards—respecting `prefers-reduced-motion` and coarse touch pointers.
- **Email OTP Authentication & Role Access**
  - Passwordless 6-digit Email OTP login, OTP-verified account registration, and 3-step OTP password reset (`login`, `signup`, `reset_password` purposes).
  - Supports **Supabase Auth**, **SMTP** (e.g. Gmail App Password via `nodemailer`), **Resend HTTP API**, and local console fallback for dev testing.
  - 4 role-based workspaces: **Student**, **Teacher**, **Parent**, and **School Admin**.
- **GyaanMitra AI Tutor & Adaptive Engine**
  - Powered by `@google/genai` (`gemini-4-hydrogen` & `gemini-3.1-flash-lite`) with optional OpenAI provider support and deterministic offline study-guide fallback.
  - Generates personalized learning paths, weak-topic smart challenges, adaptive quizzes, and teacher/parent weekly insights.
- **Offline-First PWA (`vite-plugin-pwa`)**
  - Download lessons to IndexedDB (`Offline Vault`), study without internet, and automatically sync pending completions/quizzes on reconnect.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, `motion/react`, Recharts, Lucide Icons |
| 3D Engine | Three.js (`RoomEnvironment`, `PMREMGenerator`, `OrbitControls`, `InstancedMesh`) |
| Backend | Node.js, Express 4 (`server.ts`), SQLite (`better-sqlite3`), JWT/Session Auth |
| AI SDK | `@google/genai` (Gemini models) |
| Auth & Email | `@supabase/supabase-js`, `nodemailer` (SMTP), Resend API |
| PWA & Offline | `vite-plugin-pwa`, Workbox, IndexedDB |

---

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in your credentials as needed:
   ```bash
   cp .env.example .env
   ```
   - `GEMINI_API_KEY`: Enables live GyaanMitra AI tutor, adaptive quiz generation, and insights (falls back gracefully to built-in study guides when unset).
   - `SUPABASE_URL` / `SUPABASE_ANON_KEY` (and `VITE_*` equivalents): Enables Supabase Auth integration.
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` **or** `RESEND_API_KEY`: Enables live inbox delivery for 6-digit OTP emails.

3. **Start the full-stack app**
   ```bash
   npm run dev
   ```
   The Express API + Vite dev middleware runs at `http://localhost:3000`.

4. **Run tests & type checks**
   ```bash
   npm run lint
   npx tsx tests/core.test.ts
   ```

For complete production build, deployment, and verification steps, see **[BUILD.md](./BUILD.md)**.

---

## Demo Accounts (Password: `gyaan123`)

| Role | Email | Profile |
| --- | --- | --- |
| Student | `ravi@gyaanquest.in` | Ravi Kumar · Class 7 · Hindi · 420 XP |
| Teacher | `meena@gyaanquest.in` | Meena Sharma · Class 7 & 8 Analytics |
| Parent | `suresh@gyaanquest.in` | Suresh Kumar · Linked to Ravi Kumar |
| Admin | `admin@gyaanquest.in` | Dr. Arvind Verma · Saraswati Vidyalaya |

---

## Project Structure

```text
├── server.ts                  # Express API server + Vite dev / production static bootstrap
├── server/
│   ├── ai/                    # Gemini / OpenAI client, adaptive quiz & insights generators
│   ├── auth.ts                # Password hashing, JWT/reset tokens, rate limiting, audit log
│   ├── db.ts                  # SQLite schema initialization & connection (gyaanquest.db)
│   ├── email.ts               # Branded OTP HTML templates + Nodemailer SMTP / Resend delivery
│   ├── gamification.ts        # XP, levels, streaks, badges, smart challenges engine
│   ├── seed.ts                # Initial Indian Classes 6–10 curriculum & demo users
│   ├── supabaseAuth.ts        # Supabase & purpose-scoped Email OTP orchestration
│   └── tutor.ts               # Bilingual GyaanMitra AI tutor handler
├── src/
│   ├── App.tsx                # Root router & global MotionConfig (reducedMotion="user")
│   ├── components/            # Dashboards, AuthScreen, KnowledgeDiorama3D, MotionUI, PWA, etc.
│   ├── game3d/                # Playable 3D Arena engine, procedural models, quests & audio
│   ├── hooks/                 # Online status hook
│   └── lib/                   # API fetch wrapper, i18n (EN/HI), IndexedDB offline vault, Supabase
├── backend/                   # Optional FastAPI SQLite mirror (see backend/README.md)
├── tests/core.test.ts         # Backend, AI & gamification verification suite
├── vite.config.ts             # Vite 8 + Tailwind v4 + VitePWA + asset copy plugin
└── BUILD.md                   # Complete build, verification & production deployment guide
```
