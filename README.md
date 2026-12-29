# Student CRUD & Local AI Assistant
<img width="1825" height="1072" alt="docsimagesstudent-directory" src="https://github.com/user-attachments/assets/21d4d325-86a7-4371-9943-9c1ebf1bf043" />
<img width="1507" height="1078" alt="docsimageslocal-ai-assistant" src="https://github.com/user-attachments/assets/43585f36-6fea-4678-81cd-2844eb90e07f" />
<img width="1722" height="1071" alt="docsimagesdeployment-reference" src="https://github.com/user-attachments/assets/ff20ac80-f0cb-4272-98e3-c8f7697378bd" />
A complete full-stack project combining:

1. **Python FastAPI Backend** with SQLAlchemy + SQLite (`students.db`), Pydantic v2 validation, CORS, HTTP status codes (`201`, `204`, `404`, `409`, `422`, `503`), and structured JSON logging for `journalctl`.
2. **Local Ollama Llama Integration** (`llama3.2` by default) with zero paid external API keys, optional live student context grounding, graceful offline handling, and persistent `qa_history`.
3. **Linux Background Service (`new.service`)** configured for `/opt/student-ai` on port `8000`.
4. **Warm Editorial React Web UI** (plus an Express preview mirror so the UI runs interactively immediately inside Node.js environments).

---

## Project Structure

```text
.
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── config.py          # pydantic-settings (.env configuration)
│   │   ├── database.py        # SQLAlchemy engine & SessionLocal (SQLite default)
│   │   ├── logging_config.py  # Structured JSON stdout/stderr logger
│   │   ├── main.py            # FastAPI routes, CORS, lifespan, error handling
│   │   ├── models.py          # Student & QAHistory ORM models
│   │   ├── ollama_client.py   # Async Ollama HTTP client & context builder
│   │   └── schemas.py         # Pydantic v2 request/response schemas
│   └── init_db.py             # Idempotent schema creation + 6 sample students
├── scripts/
│   └── test_api.sh            # curl smoke tests for health, CRUD, and /ai/ask
├── systemd/
│   └── new.service            # Production systemd unit (/opt/student-ai :8000)
├── src/                       # React + Vite + Tailwind warm editorial frontend
├── server.ts                  # Express preview API mirror for Node.js runtime
├── requirements.txt           # Python dependencies
├── .env.example               # Environment variable template
└── README.md
```

---

## Quick Start (Linux / FastAPI + SQLite + Ollama)

### 1. Prepare `/opt/student-ai` and Virtual Environment

```bash
sudo mkdir -p /opt/student-ai
sudo chown -R $USER:$USER /opt/student-ai
cp -r . /opt/student-ai/
cd /opt/student-ai

python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
cp .env.example .env
```

### 2. Initialize the Database (Creates Tables + Seeds 6 Students)

```bash
python backend/init_db.py
```

The initializer is idempotent—re-running it skips existing roll numbers. To switch from SQLite to PostgreSQL or MySQL, update `DATABASE_URL` in `.env`.

### 3. Install and Start Ollama with `llama3.2`

```bash
ollama serve
ollama pull llama3.2
curl http://127.0.0.1:11434/api/tags
```

### 4. Run Locally (Development)

```bash
uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --reload
```

Interactive OpenAPI docs are available at `http://127.0.0.1:8000/docs`.

---

## Install as a Linux `systemd` Service (`new.service`)

Edit `User=` and `Group=` in `systemd/new.service` if your host user differs from `ubuntu`.

```bash
sudo nano /etc/systemd/system/new.service
sudo systemctl daemon-reload
sudo systemctl enable --now new.service
sudo systemctl start new.service
sudo systemctl status new.service
sudo journalctl -u new.service -f
```

You can also copy the pre-built file directly before inspecting:

```bash
sudo cp /opt/student-ai/systemd/new.service /etc/systemd/system/new.service
```

---

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Service status, DB counts, and Ollama reachability |
| `POST` | `/students` | Create student (`201 Created`, `409` duplicate, `422` invalid) |
| `GET` | `/students` | List students (`?search=`, `?department=`, `?year=`) |
| `GET` | `/students/{student_id}` | Retrieve one student (`404` if missing) |
| `PUT` | `/students/{student_id}` | Update student record (`404` / `409` / `422`) |
| `DELETE` | `/students/{student_id}` | Delete student record (`204 No Content`) |
| `POST` | `/ai/ask` | Query local Ollama (`POST /bot/ask` alias supported) |
| `GET` | `/ai/history` | List persisted Q&A exchanges newest-first |
| `DELETE` | `/ai/history/{id}` | Delete one saved exchange (`204` / `404`) |
| `DELETE` | `/ai/history` | Clear all saved Q&A history (`204`) |

Run the automated `curl` smoke test against FastAPI (default port `8000`) or the preview server (port `3000`):

```bash
bash scripts/test_api.sh http://127.0.0.1:8000
```

---

## Running the Web UI Preview

```bash
npm install
npm run dev
```

In Node.js preview mode, `server.ts` serves both the React interface and an Express API mirror backed by `./data/preview_store.json` (seeded idempotently with the same 6 sample students). When Ollama is not running locally, `POST /ai/ask` returns a structured HTTP `503` diagnostic with remediation steps and a preview of the exact student context prepared for Llama.
