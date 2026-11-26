# GyaanQuest FastAPI Backend

Complete Python **FastAPI** backend for GyaanQuest (`Learn · Play · Grow`), providing parity across authentication, RBAC, SQLite persistence (`gyaanquest.db`), gamification/XP rules, personalized learning profiles, adaptive quizzes, and official `google-genai` Gemini AI tutoring and analytics.

## Tech Stack
- **FastAPI** + **Pydantic v2** + **Uvicorn**
- **SQLite** (`gyaanquest.db`, WAL + Foreign Keys enabled, identical 20-table schema to the Node server)
- **Auth**: `hashlib.scrypt` (`N=16384, r=8, p=1, dklen=64`) + HMAC-SHA256 Bearer tokens (byte-compatible with existing demo/user hashes in `gyaanquest.db`)
- **AI SDK**: Official Python `google-genai` (`gemini-4-hydrogen` with structured JSON schemas and automatic bilingual fallback mode)

## Running Locally (Python 3.11+)

From the repository root:

```bash
python -m venv .venv
source .venv/bin/activate   # On Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt

# Optional: configure Gemini API key and DB path in .env
export GEMINI_API_KEY="your_gemini_api_key"
export SESSION_SECRET="your_session_secret"

uvicorn backend.app.main:app --reload --port 8000
```

Interactive OpenAPI docs will be available at:
- Swagger UI: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/api/health`

## Connecting the Vite Frontend

When running the Vite frontend separately against FastAPI on port `8000`, proxy `/api` in Vite or point `VITE_API_BASE` to `http://localhost:8000`.
> Note: Inside Google AI Studio's live preview container, `server.ts` (Node.js) continues serving port `3000` with `vite.middlewares` because Python `pip`/`fastapi` packages are not pre-installed in the container image.
