import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const OLLAMA_BASE_URL = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';
const OLLAMA_TIMEOUT_MS = Math.min(Math.max(Number(process.env.OLLAMA_TIMEOUT_SECONDS || 60) * 1000, 3000), 120000);
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'preview_store.json');

interface StudentRecord {
  id: number;
  name: string;
  roll_number: string;
  email: string;
  department: string;
  year: number;
  phone: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface QARecord {
  id: number;
  prompt: string;
  response: string;
  model: string;
  include_students_context: boolean;
  created_at: string;
}

interface StoreData {
  nextStudentId: number;
  nextQaId: number;
  students: StudentRecord[];
  qa_history: QARecord[];
}

interface ValidationErrorItem {
  loc: (string | number)[];
  msg: string;
  type: string;
}

const SEED_STUDENTS: Omit<StudentRecord, 'id' | 'created_at' | 'updated_at'>[] = [
  {
    name: 'Ananya Rao',
    roll_number: 'CS-2023-014',
    email: 'ananya.rao@university.edu',
    department: 'Computer Science',
    year: 3,
    phone: '+1 555-0142',
    notes: 'Focus on distributed systems and FastAPI backend tooling.',
  },
  {
    name: 'Marcus Chen',
    roll_number: 'DS-2022-008',
    email: 'marcus.chen@university.edu',
    department: 'Data Science',
    year: 4,
    phone: '+1 555-0188',
    notes: 'Senior capstone on local quantized language models.',
  },
  {
    name: 'Priya Nair',
    roll_number: 'EE-2024-021',
    email: 'priya.nair@university.edu',
    department: 'Electrical Engineering',
    year: 2,
    phone: '+1 555-0124',
    notes: 'Embedded Linux lab assistant; manages sensor gateways.',
  },
  {
    name: 'David Okafor',
    roll_number: 'ME-2023-032',
    email: 'david.okafor@university.edu',
    department: 'Mechanical Engineering',
    year: 3,
    phone: '+1 555-0195',
    notes: 'CAD automation lead for the robotics student group.',
  },
  {
    name: 'Hannah Lindqvist',
    roll_number: 'MA-2025-003',
    email: 'hannah.lindqvist@university.edu',
    department: 'Mathematics',
    year: 1,
    phone: '+1 555-0167',
    notes: 'Interested in numerical optimization and linear algebra.',
  },
  {
    name: 'Rohan Kulkarni',
    roll_number: 'PH-2022-011',
    email: 'rohan.kulkarni@university.edu',
    department: 'Physics',
    year: 4,
    phone: '+1 555-0173',
    notes: 'Computational optics researcher; Python & SQLite user.',
  },
];

function logStructured(level: 'INFO' | 'WARNING' | 'ERROR', payload: Record<string, unknown>): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'student-crud-preview',
    ...payload,
  };
  const line = JSON.stringify(entry);
  if (level === 'ERROR') {
    process.stderr.write(line + '\n');
  } else {
    process.stdout.write(line + '\n');
  }
}

function createInitialStore(): StoreData {
  const now = new Date();
  const students: StudentRecord[] = SEED_STUDENTS.map((item, idx) => {
    const ts = new Date(now.getTime() - (SEED_STUDENTS.length - idx) * 86_400_000).toISOString();
    return {
      ...item,
      id: idx + 1,
      created_at: ts,
      updated_at: ts,
    };
  });
  return {
    nextStudentId: students.length + 1,
    nextQaId: 1,
    students,
    qa_history: [],
  };
}

function readStore(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createInitialStore();
    writeStore(initial);
    logStructured('INFO', { msg: 'Initialized preview store with sample students', seeded_count: initial.students.length });
    return initial;
  }
  const raw = fs.readFileSync(STORE_PATH, 'utf-8');
  return JSON.parse(raw) as StoreData;
}

function writeStore(data: StoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tempPath = path.resolve(DATA_DIR, `.preview_store.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tempPath, STORE_PATH);
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_MODEL_PATTERN = /^[a-zA-Z0-9._:/-]{1,80}$/;

function validateStudentBody(body: unknown): {
  data?: Omit<StudentRecord, 'id' | 'created_at' | 'updated_at'>;
  errors: ValidationErrorItem[];
} {
  const errors: ValidationErrorItem[] = [];
  if (!body || typeof body !== 'object') {
    return {
      errors: [{ loc: ['body'], msg: 'Request body must be a JSON object', type: 'type_error' }],
    };
  }
  const raw = body as Record<string, unknown>;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const roll_number = typeof raw.roll_number === 'string' ? raw.roll_number.trim() : '';
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  const department = typeof raw.department === 'string' ? raw.department.trim() : '';
  const phone = typeof raw.phone === 'string' ? raw.phone.trim() : '';
  const notes = typeof raw.notes === 'string' ? raw.notes.trim() : '';
  const parsedYear = typeof raw.year === 'number' ? raw.year : Number(raw.year);

  if (name.length < 2 || name.length > 120) {
    errors.push({ loc: ['body', 'name'], msg: 'Full name must be between 2 and 120 characters.', type: 'value_error' });
  }
  if (roll_number.length < 2 || roll_number.length > 40) {
    errors.push({ loc: ['body', 'roll_number'], msg: 'Roll number is required (2-40 characters).', type: 'value_error' });
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 160) {
    errors.push({ loc: ['body', 'email'], msg: 'Enter a valid email address.', type: 'value_error' });
  }
  if (department.length < 2 || department.length > 80) {
    errors.push({ loc: ['body', 'department'], msg: 'Department is required.', type: 'value_error' });
  }
  if (!Number.isInteger(parsedYear) || parsedYear < 1 || parsedYear > 4) {
    errors.push({ loc: ['body', 'year'], msg: 'Academic year must be an integer between 1 and 4.', type: 'value_error' });
  }
  if (phone.length > 40) {
    errors.push({ loc: ['body', 'phone'], msg: 'Phone number cannot exceed 40 characters.', type: 'value_error' });
  }
  if (notes.length > 1000) {
    errors.push({ loc: ['body', 'notes'], msg: 'Notes cannot exceed 1000 characters.', type: 'value_error' });
  }

  if (errors.length > 0) {
    return { errors };
  }

  return {
    data: { name, roll_number, email, department, year: parsedYear, phone, notes },
    errors: [],
  };
}

function buildStudentContextSummary(students: StudentRecord[]): string {
  if (students.length === 0) {
    return 'There are currently 0 students in the database.';
  }
  const byDept = new Map<string, number>();
  for (const s of students) {
    byDept.set(s.department, (byDept.get(s.department) || 0) + 1);
  }
  const deptSummary = Array.from(byDept.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([dept, count]) => `${dept}: ${count}`)
    .join(', ');

  const lines = students.slice(0, 60).map((s) => {
    const notePart = s.notes ? ` | Notes: ${s.notes}` : '';
    return `- ${s.name} (${s.roll_number}), ${s.department}, Year ${s.year}, ${s.email}${notePart}`;
  });

  return `Total students: ${students.length}\nBy department: ${deptSummary}\n\nRecords:\n${lines.join('\n')}`;
}

async function probeOllama(): Promise<{
  reachable: boolean;
  base_url: string;
  default_model: string;
  available_models: string[];
  error: string | null;
}> {
  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
      method: 'GET',
      signal: AbortSignal.timeout(1800),
    });
    if (!res.ok) {
      return {
        reachable: false,
        base_url: OLLAMA_BASE_URL,
        default_model: OLLAMA_MODEL,
        available_models: [],
        error: `Ollama returned HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as { models?: { name?: string }[] };
    const available_models = Array.isArray(json.models)
      ? json.models.map((m) => (typeof m.name === 'string' ? m.name : '')).filter(Boolean)
      : [];
    return {
      reachable: true,
      base_url: OLLAMA_BASE_URL,
      default_model: OLLAMA_MODEL,
      available_models,
      error: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Connection refused';
    return {
      reachable: false,
      base_url: OLLAMA_BASE_URL,
      default_model: OLLAMA_MODEL,
      available_models: [],
      error: `Unreachable at ${OLLAMA_BASE_URL} (${message})`,
    };
  }
}

function parsePositiveId(rawId: string): number | null {
  if (!/^\d+$/.test(rawId)) return null;
  const num = Number(rawId);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

// Ensure preview store is initialized on boot.
readStore();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// CORS aligned with local & LAN development configuration.
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  if (origin && (allowedOrigins.length === 0 || allowedOrigins.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Structured request logging.
app.use((req: Request, res: Response, next: NextFunction) => {
  const startedAt = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/api/') || req.path === '/health' || req.path.startsWith('/students') || req.path.startsWith('/ai/')) {
      logStructured('INFO', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        duration_ms: Date.now() - startedAt,
      });
    }
  });
  next();
});

const api = express.Router();

api.get('/health', async (_req: Request, res: Response) => {
  const store = readStore();
  const ollama = await probeOllama();
  res.json({
    status: ollama.reachable ? 'ok' : 'degraded',
    service: 'Student CRUD & Local AI Assistant',
    runtime: 'Node.js Express Preview Mirror (FastAPI + SQLite bundle included)',
    database: 'preview_store.json (mirrors SQLite students.db)',
    student_count: store.students.length,
    qa_count: store.qa_history.length,
    ollama,
    timestamp: new Date().toISOString(),
  });
});

api.get('/students', (req: Request, res: Response) => {
  const store = readStore();
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const department = typeof req.query.department === 'string' ? req.query.department.trim() : '';
  const yearRaw = typeof req.query.year === 'string' ? req.query.year.trim() : '';
  const year = yearRaw ? Number(yearRaw) : null;

  let filtered = store.students;
  if (search) {
    filtered = filtered.filter(
      (s) =>
        s.name.toLowerCase().includes(search) ||
        s.roll_number.toLowerCase().includes(search) ||
        s.email.toLowerCase().includes(search) ||
        s.department.toLowerCase().includes(search) ||
        s.notes.toLowerCase().includes(search)
    );
  }
  if (department && department.toLowerCase() !== 'all') {
    filtered = filtered.filter((s) => s.department.toLowerCase() === department.toLowerCase());
  }
  if (year !== null && Number.isInteger(year) && year >= 1 && year <= 4) {
    filtered = filtered.filter((s) => s.year === year);
  }

  const ordered = [...filtered].sort((a, b) => b.id - a.id);
  res.json(ordered);
});

api.get('/students/:studentId', (req: Request, res: Response) => {
  const id = parsePositiveId(req.params.studentId);
  if (!id) {
    res.status(422).json({ detail: 'student_id must be a positive integer.' });
    return;
  }
  const store = readStore();
  const found = store.students.find((s) => s.id === id);
  if (!found) {
    res.status(404).json({ detail: `Student with id ${id} not found.` });
    return;
  }
  res.json(found);
});

api.post('/students', (req: Request, res: Response) => {
  const { data, errors } = validateStudentBody(req.body);
  if (errors.length > 0 || !data) {
    res.status(422).json({ detail: errors });
    return;
  }
  const store = readStore();
  const dupRoll = store.students.find((s) => s.roll_number.toLowerCase() === data.roll_number.toLowerCase());
  if (dupRoll) {
    res.status(409).json({ detail: `A student with roll number "${data.roll_number}" already exists.` });
    return;
  }
  const dupEmail = store.students.find((s) => s.email.toLowerCase() === data.email.toLowerCase());
  if (dupEmail) {
    res.status(409).json({ detail: `A student with email "${data.email}" already exists.` });
    return;
  }

  const now = new Date().toISOString();
  const created: StudentRecord = {
    id: store.nextStudentId++,
    ...data,
    created_at: now,
    updated_at: now,
  };
  store.students.push(created);
  writeStore(store);
  res.status(201).json(created);
});

api.put('/students/:studentId', (req: Request, res: Response) => {
  const id = parsePositiveId(req.params.studentId);
  if (!id) {
    res.status(422).json({ detail: 'student_id must be a positive integer.' });
    return;
  }
  const { data, errors } = validateStudentBody(req.body);
  if (errors.length > 0 || !data) {
    res.status(422).json({ detail: errors });
    return;
  }
  const store = readStore();
  const idx = store.students.findIndex((s) => s.id === id);
  if (idx === -1) {
    res.status(404).json({ detail: `Student with id ${id} not found.` });
    return;
  }
  const dupRoll = store.students.find(
    (s) => s.id !== id && s.roll_number.toLowerCase() === data.roll_number.toLowerCase()
  );
  if (dupRoll) {
    res.status(409).json({ detail: `A student with roll number "${data.roll_number}" already exists.` });
    return;
  }
  const dupEmail = store.students.find((s) => s.id !== id && s.email.toLowerCase() === data.email.toLowerCase());
  if (dupEmail) {
    res.status(409).json({ detail: `A student with email "${data.email}" already exists.` });
    return;
  }

  const existing = store.students[idx];
  const updated: StudentRecord = {
    ...existing,
    ...data,
    updated_at: new Date().toISOString(),
  };
  store.students[idx] = updated;
  writeStore(store);
  res.json(updated);
});

api.delete('/students/:studentId', (req: Request, res: Response) => {
  const id = parsePositiveId(req.params.studentId);
  if (!id) {
    res.status(422).json({ detail: 'student_id must be a positive integer.' });
    return;
  }
  const store = readStore();
  const idx = store.students.findIndex((s) => s.id === id);
  if (idx === -1) {
    res.status(404).json({ detail: `Student with id ${id} not found.` });
    return;
  }
  store.students.splice(idx, 1);
  writeStore(store);
  res.status(204).end();
});

api.post('/ai/ask', async (req: Request, res: Response) => {
  const raw = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';
  const requestedModel = typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim() : OLLAMA_MODEL;
  const includeStudentsContext =
    typeof raw.include_students_context === 'boolean' ? raw.include_students_context : true;

  if (!prompt || prompt.length > 4000) {
    res.status(422).json({
      detail: [{ loc: ['body', 'prompt'], msg: 'Prompt must be between 1 and 4000 characters.', type: 'value_error' }],
    });
    return;
  }
  if (!SAFE_MODEL_PATTERN.test(requestedModel)) {
    res.status(422).json({
      detail: [{ loc: ['body', 'model'], msg: 'Model name contains invalid characters.', type: 'value_error' }],
    });
    return;
  }

  const store = readStore();
  const contextText = includeStudentsContext ? buildStudentContextSummary(store.students) : '';
  const fullPrompt = includeStudentsContext
    ? [
        'You are a concise, accurate academic assistant answering questions about a student database.',
        'Ground answers strictly in the provided student records when relevant.',
        '',
        contextText,
        '',
        `Question: ${prompt}`,
      ].join('\n')
    : prompt;

  const ollamaStatus = await probeOllama();
  if (!ollamaStatus.reachable) {
    logStructured('INFO', {
      msg: 'Ollama not running in preview environment; returned offline setup guidance',
      model: requestedModel,
    });
    res.status(200).json({
      status: 'ollama_offline',
      detail: `Local Ollama daemon is not reachable at ${OLLAMA_BASE_URL}. This preview container runs Node.js without Ollama installed.`,
      code: 'OLLAMA_UNREACHABLE',
      base_url: OLLAMA_BASE_URL,
      model: requestedModel,
      remediation: [
        'Start Ollama on your Linux host: ollama serve',
        `Pull the configured model: ollama pull ${requestedModel}`,
        'Run the included FastAPI bundle under /opt/student-ai via new.service',
      ],
      ...(includeStudentsContext ? { context_preview: contextText } : {}),
    });
    return;
  }

  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: requestedModel,
        prompt: fullPrompt,
        stream: false,
      }),
      signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      logStructured('INFO', { msg: 'Ollama returned non-OK status', status: response.status, model: requestedModel });
      res.status(200).json({
        status: 'ollama_offline',
        detail: `Ollama returned HTTP ${response.status}${errorText ? `: ${errorText.slice(0, 200)}` : ''}`,
        code: 'OLLAMA_HTTP_ERROR',
        base_url: OLLAMA_BASE_URL,
        model: requestedModel,
        remediation: [
          `Verify model availability with: ollama pull ${requestedModel}`,
          'Check Ollama logs with: sudo journalctl -u ollama -n 50',
        ],
        ...(includeStudentsContext ? { context_preview: contextText } : {}),
      });
      return;
    }

    const data = (await response.json()) as { response?: string };
    const answerText = typeof data.response === 'string' && data.response.trim()
      ? data.response.trim()
      : 'No response text was returned by Ollama.';

    const record: QARecord = {
      id: store.nextQaId++,
      prompt,
      response: answerText,
      model: requestedModel,
      include_students_context: includeStudentsContext,
      created_at: new Date().toISOString(),
    };
    store.qa_history.unshift(record);
    writeStore(store);
    res.json(record);
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    logStructured('INFO', {
      msg: isTimeout ? 'Ollama generation timed out' : 'Ollama disconnected during generation',
      model: requestedModel,
      timeout: isTimeout,
    });
    res.status(200).json({
      status: 'ollama_offline',
      detail: isTimeout
        ? `Ollama timed out after ${Math.round(OLLAMA_TIMEOUT_MS / 1000)}s while running "${requestedModel}".`
        : `Local Ollama daemon disconnected at ${OLLAMA_BASE_URL} during generation.`,
      code: isTimeout ? 'OLLAMA_TIMEOUT' : 'OLLAMA_UNREACHABLE',
      base_url: OLLAMA_BASE_URL,
      model: requestedModel,
      remediation: [
        'Start Ollama on your Linux host: ollama serve',
        `Pull the configured model: ollama pull ${requestedModel}`,
        'Run the included FastAPI bundle under /opt/student-ai via new.service',
      ],
      ...(includeStudentsContext ? { context_preview: contextText } : {}),
    });
  }
});

api.get('/ai/history', (_req: Request, res: Response) => {
  const store = readStore();
  res.json(store.qa_history);
});

api.delete('/ai/history/:historyId', (req: Request, res: Response) => {
  const id = parsePositiveId(req.params.historyId);
  if (!id) {
    res.status(422).json({ detail: 'history_id must be a positive integer.' });
    return;
  }
  const store = readStore();
  const idx = store.qa_history.findIndex((item) => item.id === id);
  if (idx === -1) {
    res.status(404).json({ detail: `Q&A history record ${id} not found.` });
    return;
  }
  store.qa_history.splice(idx, 1);
  writeStore(store);
  res.status(204).end();
});

api.delete('/ai/history', (_req: Request, res: Response) => {
  const store = readStore();
  store.qa_history = [];
  writeStore(store);
  res.status(204).end();
});

// Mount under /api for the React SPA.
app.use('/api', api);

// Also expose FastAPI-parity root routes when requested directly by API clients (curl, HTTP tools).
app.use((req: Request, res: Response, next: NextFunction) => {
  const acceptsHtml = req.headers.accept?.includes('text/html') ?? false;
  const isApiPath =
    req.path === '/health' ||
    req.path === '/students' ||
    req.path.startsWith('/students/') ||
    req.path === '/ai/ask' ||
    req.path === '/ai/history' ||
    req.path.startsWith('/ai/history/');
  if (isApiPath && (req.method !== 'GET' || !acceptsHtml)) {
    api(req, res, next);
    return;
  }
  next();
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    logStructured('INFO', {
      msg: `Student CRUD preview server listening on http://0.0.0.0:${PORT}`,
      ollama_base_url: OLLAMA_BASE_URL,
      ollama_model: OLLAMA_MODEL,
    });
  });
}

startServer().catch((err) => {
  logStructured('ERROR', { msg: 'Failed to start server', error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
