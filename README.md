**Student Ledger — Student CRUD & Local AI Assistant**

A full-stack application combining student record management (CRUD) with a local AI assistant powered by Ollama (qwen2.5:0.5b or any local model), backed by FastAPI + Uvicorn, a React + TypeScript + Vite frontend, and a Linux systemd deployment setup.

Screenshots

**1. Student Directory (CRUD Workspace)**
<img width="1825" height="1072" alt="docsimagesstudent-directory" src="https://github.com/user-attachments/assets/5354e2f3-2c24-4afb-8ec0-6d383cbf5ab5" />

Create, search, filter by department or year (Y1–Y4), edit, and delete student records persisted to the local database. Every change is immediately available as grounding context for the local Ollama assistant.


Figure 1: Student Directory workspace with search, department dropdown, and year filters.

**2. Local AI Assistant**
<img width="1507" height="1078" alt="docsimageslocal-ai-assistant" src="https://github.com/user-attachments/assets/b426abf7-31cb-4010-a6c5-f42ce2bc8aa0" />

Ask natural-language questions sent directly to your local Ollama daemon via POST /ai/ask with zero paid external API keys. Includes quick-prompt chips, optional grounding in current student records, and persistent qa_history.


Figure 2: Local AI Assistant interface connected to Ollama with saved Q&A History.

**3. Linux Service & FastAPI Deployment**
<img width="1722" height="1071" alt="docsimagesdeployment-reference" src="https://github.com/user-attachments/assets/53e29ea4-e89f-45b3-ab50-dd9056ed0f9f" />

Built-in reference view with the ready-to-use /etc/systemd/system/new.service unit file, copyable systemctl commands, and environment bootstrap instructions for /opt/student-ai on port 8000.


Figure 3: Linux Service & FastAPI Deployment reference view.

**Key Features:**

Students Workspace: Full CRUD operations with live search (name, roll number, email, notes), department dropdown, and year filters (All, Y1–Y4).

Local AI Assistant: Powered by a local Ollama instance (e.g., qwen2.5:0.5b) with record grounding and saved Q&A History.

Service Health Bar: Live indicators for API Ready, Ollama Connected, student count, Q&A log count, and quick-copy systemctl / journalctl commands.

Deployment Reference: In-app systemd unit file generator and step-by-step Linux deployment guide.

**Project Structure:**

<img width="1728" height="2304" alt="Gemini_Generated_Image_1084cae261cc6654" src="https://github.com/user-attachments/assets/bf15c179-961b-4dfa-98e8-c332d9549243" />



**Prerequisites:**

Node.js & npm (for the frontend and server.ts)

Python 3 (for the FastAPI backend)

Ollama installed and running locally with a pulled model:

ollama pull qwen2.5:0.5b


**Local Setup & Installation:**

1. Environment Variables:

cp .env.example .env


2. Backend Setup (FastAPI + Uvicorn):

python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python backend/init_db.py
uvicorn backend.app.main:app --host 0.0.0.0 --port 8000 --reload


3. Frontend Setup:

npm install
npm run dev


**API Testing:**

Run the included test script against your running backend:

bash scripts/test_api.sh


**Linux Deployment (systemd):**

The repository includes a sample unit file at systemd/new.service configured for /opt/student-ai on port 8000.

1. Bootstrap Environment:

sudo mkdir -p /opt/student-ai && cd /opt/student-ai
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt


2. Install & Start the Service:

sudo nano /etc/systemd/system/new.service
sudo systemctl daemon-reload
sudo systemctl enable --now new.service
sudo systemctl status new.service


3. Follow Live Logs:

sudo journalctl -u new.service -f



