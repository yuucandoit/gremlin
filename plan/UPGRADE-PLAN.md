# Gremlin Upgrade Plan — AI Full-Cycle QA Agent

> **Tujuan**: Mengubah Gremlin dari "One-Prompt QA Test Runner" menjadi **AI Full-Cycle QA Agent** dengan alur:
> 
> **PRD + Repository → REA → AI Test Case Generation → AI Automation Script Generation → Automation Execution → Evidence Collection → AI Bug Analysis & Reporting**

---

## Status Existing vs Requirement

| # | Requirement | Status |
|---|---|---|
| 1 | Test Case Management | ✅ Ada (scope_test_cases 21-field, test_cases, CRUD, grouping) |
| 2 | AI Chatbox | ❌ **BELUM ADA** |
| 3 | AI-Powered REA | ❌ **BELUM ADA** |
| 4 | Chat-Based Project | ⚠️ Parsial (project ada, tapi bukan chat-based) |
| 5 | Project Credentials (Staging + Repo) | ⚠️ Parsial (env_profiles ada, tapi gak encrypted, gak ada repo credentials) |
| 6 | Automation Script Management & Execution | ✅ Ada |
| 7 | Execution Dashboard + Evidence + Report | ✅ Ada |
| 8 | End-to-End Workflow | ❌ Pipeline belum nyambung |
| + | Self-Healing Automation | ✅ Ada |
| + | Bug Detection & Reporting | ⚠️ Parsial (bug tracker ada, AI analysis belum) |
| + | Requirement Traceability | ❌ BELUM ADA |
| + | AI Test Maintenance | ❌ BELUM ADA |
| + | Human Approval | ⚠️ Parsial |
| + | Execution Isolation | ✅ Ada |

---

## Rencana Implementasi — 8 Phase

### PHASE 1: Database Schema & Shared Types (Foundation)
**Estimasi: 1–2 hari**

Tambah tabel & types baru yang jadi fondasi seluruh fitur chat.

#### 1A. Tabel Baru di `schema.sql`

```sql
-- ============================================================
-- AI Chatbox — Conversations & Messages
-- ============================================================
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  project_id TEXT,                    -- nullable saat awal, terisi setelah project terbuat
  title TEXT NOT NULL DEFAULT 'New Chat',
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- active | archived
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_project ON conversations(project_id);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',    -- user | assistant | system | tool
  content TEXT NOT NULL,
  metadata_json TEXT,                   -- tool calls, citations, generated artifacts, etc.
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at ASC);

-- ============================================================
-- File Attachments (PRD, DOCX, XLSX, etc.)
-- ============================================================
CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  project_id TEXT,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  storage_path TEXT NOT NULL,           -- path di disk: data/attachments/{id}/{filename}
  parsed_text TEXT,                     -- extracted text content (dari PDF/DOCX/XLSX parser)
  status TEXT NOT NULL DEFAULT 'pending', -- pending | parsed | failed
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE SET NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_attachments_conversation ON attachments(conversation_id);
CREATE INDEX IF NOT EXISTS idx_attachments_project ON attachments(project_id);

-- ============================================================
-- Project Credentials (Encrypted)
-- ============================================================
CREATE TABLE IF NOT EXISTS project_credentials (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  cred_type TEXT NOT NULL,              -- staging | repository
  label TEXT NOT NULL DEFAULT 'Default',
  
  -- Staging fields
  staging_url TEXT,
  username TEXT,
  password_encrypted TEXT,              -- AES-256-GCM encrypted
  extra_json_encrypted TEXT,            -- API keys, tokens, etc. (encrypted)
  
  -- Repository fields
  repo_url TEXT,
  repo_provider TEXT,                   -- github | gitlab | bitbucket
  access_token_encrypted TEXT,          -- PAT/token (encrypted)
  branch TEXT DEFAULT 'main',
  
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_project_credentials_project ON project_credentials(project_id);

-- ============================================================
-- REA (Reverse Engineering Analysis) Results
-- ============================================================
CREATE TABLE IF NOT EXISTS rea_analyses (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  conversation_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | cloning | analyzing | completed | failed
  repo_url TEXT,
  branch TEXT,
  
  -- Analysis outputs (stored as JSON)
  structure_json TEXT,                  -- folder structure, file tree
  tech_stack_json TEXT,                 -- frameworks, languages, dependencies
  api_endpoints_json TEXT,              -- discovered routes/endpoints
  db_schema_json TEXT,                  -- database models/schema
  components_json TEXT,                 -- UI components, pages
  business_logic_json TEXT,             -- user flows, business rules
  
  -- PRD mapping
  requirements_json TEXT,               -- extracted requirements from PRD
  feature_mapping_json TEXT,            -- requirement → code mapping
  
  summary_md TEXT,                      -- human-readable REA document (markdown)
  
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_rea_analyses_project ON rea_analyses(project_id);

-- ============================================================
-- Requirement Traceability Matrix
-- ============================================================
CREATE TABLE IF NOT EXISTS requirements (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  rea_id TEXT,
  code TEXT NOT NULL,                   -- REQ-001, REQ-002, etc.
  title TEXT NOT NULL,
  description TEXT,
  source TEXT,                          -- 'prd', 'rea', 'manual'
  priority TEXT DEFAULT 'Medium',
  status TEXT DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (rea_id) REFERENCES rea_analyses(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_requirements_project ON requirements(project_id);

CREATE TABLE IF NOT EXISTS requirement_traces (
  id TEXT PRIMARY KEY,
  requirement_id TEXT NOT NULL,
  trace_type TEXT NOT NULL,             -- test_case | automation_script | bug | execution
  trace_target_id TEXT NOT NULL,        -- ID of linked entity
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (requirement_id) REFERENCES requirements(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_requirement_traces_req ON requirement_traces(requirement_id);
CREATE INDEX IF NOT EXISTS idx_requirement_traces_target ON requirement_traces(trace_target_id);
```

#### 1B. Shared Types (`packages/shared/src/chat.ts`)

```typescript
// Conversation & Messages
export interface Conversation {
  id: string;
  projectId?: string | null;
  title: string;
  userId: string;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';

export interface MessageMetadata {
  toolCalls?: ToolCallResult[];
  generatedTestCases?: string[];     // IDs of generated test cases
  generatedScripts?: string[];       // IDs of generated scripts  
  reaId?: string;
  attachmentIds?: string[];
  citations?: string[];
}

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  metadata?: MessageMetadata | null;
  createdAt: string;
}

export interface Attachment {
  id: string;
  conversationId?: string | null;
  projectId?: string | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  parsedText?: string | null;
  status: 'pending' | 'parsed' | 'failed';
  createdAt: string;
}

// Tool system for AI agent
export type ToolCallType = 
  | 'create_project'
  | 'analyze_repo'
  | 'parse_document'
  | 'generate_test_cases'
  | 'generate_automation_scripts'
  | 'run_automation'
  | 'get_execution_results'
  | 'analyze_bug'
  | 'update_test_case';

export interface ToolCallResult {
  tool: ToolCallType;
  input: Record<string, any>;
  output: Record<string, any>;
  status: 'success' | 'error';
}

// Credentials
export interface ProjectCredential {
  id: string;
  projectId: string;
  credType: 'staging' | 'repository';
  label: string;
  stagingUrl?: string | null;
  username?: string | null;
  repoUrl?: string | null;
  repoProvider?: 'github' | 'gitlab' | 'bitbucket' | null;
  branch?: string | null;
  createdAt: string;
  updatedAt: string;
  // Note: encrypted fields NEVER exposed to frontend
}

// REA
export interface REAAnalysis {
  id: string;
  projectId: string;
  conversationId?: string | null;
  status: 'pending' | 'cloning' | 'analyzing' | 'completed' | 'failed';
  repoUrl?: string | null;
  branch?: string | null;
  techStack?: Record<string, any> | null;
  apiEndpoints?: any[] | null;
  components?: any[] | null;
  summaryMd?: string | null;
  error?: string | null;
  createdAt: string;
  completedAt?: string | null;
}

// Requirement Traceability
export interface Requirement {
  id: string;
  projectId: string;
  reaId?: string | null;
  code: string;
  title: string;
  description?: string | null;
  source: 'prd' | 'rea' | 'manual';
  priority: string;
  status: string;
  createdAt: string;
}

export interface RequirementTrace {
  id: string;
  requirementId: string;
  traceType: 'test_case' | 'automation_script' | 'bug' | 'execution';
  traceTargetId: string;
  createdAt: string;
}
```

#### 1C. File Tasks

| File | Aksi |
|---|---|
| `packages/shared/src/chat.ts` | Buat baru — semua types di atas |
| `packages/shared/src/index.ts` | Tambah `export * from './chat'` |
| `apps/api/src/db/schema.sql` | Tambah semua tabel baru |
| `apps/api/src/db/migrate.ts` | Tambah migration safety untuk tabel baru |
| `apps/api/src/db/repo/conversations.ts` | Buat baru — CRUD conversations |
| `apps/api/src/db/repo/messages.ts` | Buat baru — CRUD messages |
| `apps/api/src/db/repo/attachments.ts` | Buat baru — CRUD attachments |
| `apps/api/src/db/repo/credentials.ts` | Buat baru — CRUD credentials (with encrypt/decrypt) |
| `apps/api/src/db/repo/rea.ts` | Buat baru — CRUD rea_analyses |
| `apps/api/src/db/repo/requirements.ts` | Buat baru — CRUD requirements + traces |

---

### PHASE 2: Encryption & Credential Management
**Estimasi: 1 hari**

#### 2A. Crypto Utility (`apps/api/src/lib/crypto.ts`)

- AES-256-GCM encryption/decryption using `GREMLIN_ENCRYPTION_KEY` from `.env`
- Kalau key kosong, fallback ke warning + base64 (dev mode only)
- Functions: `encrypt(plaintext)`, `decrypt(ciphertext)`, `hashToken(token)`

#### 2B. Credentials API Routes (`apps/api/src/routes/credentials.ts`)

| Method | Path | Fungsi |
|---|---|---|
| GET | `/projects/:id/credentials` | List credentials (masked password/token) |
| POST | `/projects/:id/credentials` | Create credential (staging or repo) |
| PUT | `/credentials/:credId` | Update credential |
| DELETE | `/credentials/:credId` | Delete credential |
| POST | `/credentials/:credId/test` | Test connection (ping staging URL / validate repo access) |

#### 2C. `.env` Additions

```env
# Encryption key for credential storage (generate: openssl rand -hex 32)
GREMLIN_ENCRYPTION_KEY=
```

---

### PHASE 3: File Upload & Document Parsing
**Estimasi: 1–2 hari**

#### 3A. Upload API (`apps/api/src/routes/attachments.ts`)

| Method | Path | Fungsi |
|---|---|---|
| POST | `/attachments/upload` | Upload file (multipart/form-data), max 50MB |
| GET | `/attachments/:id` | Get metadata |
| GET | `/attachments/:id/content` | Download original file |
| GET | `/attachments/:id/text` | Get parsed text |
| DELETE | `/attachments/:id` | Delete file |

#### 3B. Document Parser (`apps/api/src/lib/documentParser.ts`)

Parsers per mime type:
- **PDF** → `pdf-parse` (atau `pdfjs-dist`)
- **DOCX** → `mammoth`
- **XLSX** → `xlsx` / `SheetJS`
- **TXT/MD** → langsung baca
- **CSV** → split rows
- **Images** → store only (no parse, bisa pakai vision LLM nanti)

Output: extracted plain text disimpan ke `attachments.parsed_text`

#### 3C. Storage

Files disimpan di `data/attachments/{attachmentId}/{filename}`

#### 3D. Dependencies

```bash
bun add pdf-parse mammoth xlsx
```

---

### PHASE 4: AI Chatbox — Backend (Conversation Engine)
**Estimasi: 2–3 hari**

Ini inti besarnya. AI Chat yang bisa:
- Percakapan streaming (SSE)
- Context-aware (ingat seluruh history chat + file yang di-upload)
- Tool calling (create project, generate TC, run automation, etc.)

#### 4A. Chat Routes (`apps/api/src/routes/chat.ts`)

| Method | Path | Fungsi |
|---|---|---|
| GET | `/conversations` | List conversations (sidebar) |
| POST | `/conversations` | Create new conversation |
| GET | `/conversations/:id` | Get conversation with messages |
| PUT | `/conversations/:id` | Update title/status |
| DELETE | `/conversations/:id` | Delete conversation |
| POST | `/conversations/:id/messages` | Send message → AI responds (SSE stream) |
| GET | `/conversations/:id/messages` | Get message history (pagination) |

#### 4B. AI Chat Agent (`apps/api/src/chat/agent.ts`)

Core chat agent yang:
1. Menerima user message + conversation context
2. Builds system prompt dengan project context (credentials, REA results, test cases, etc.)
3. Calls LLM dengan tool definitions
4. Handles tool calls secara rekursif
5. Streams response via SSE

#### 4C. Tool System (`apps/api/src/chat/tools/`)

Setiap tool = satu file:

| Tool | File | Fungsi |
|---|---|---|
| `create_project` | `createProject.ts` | Buat project baru, link ke conversation |
| `set_credentials` | `setCredentials.ts` | Set staging/repo credentials |
| `parse_document` | `parseDocument.ts` | Parse uploaded PRD/doc, extract requirements |
| `analyze_repo` | `analyzeRepo.ts` | Trigger REA (Phase 5) |
| `generate_test_cases` | `generateTestCases.ts` | AI generate test cases dari REA + PRD |
| `generate_scripts` | `generateScripts.ts` | AI generate Playwright scripts dari test cases |
| `run_automation` | `runAutomation.ts` | Trigger automation execution |
| `get_results` | `getResults.ts` | Get execution results, evidence |
| `analyze_failure` | `analyzeFailure.ts` | AI analyze test failure → bug/script/env |
| `update_test_case` | `updateTestCase.ts` | Edit/revise test case |

#### 4D. Chat System Prompt Template

```
You are Gremlin, an AI QA Agent. You help users with:
1. Analyzing their project (REA) from repository + PRD documents
2. Generating comprehensive test cases
3. Creating automation scripts (Playwright)
4. Running automation tests
5. Analyzing results and reporting bugs

Current Project Context:
- Project: {{project.name}} ({{project.baseUrl}})
- REA Status: {{rea.status}}
- Test Cases: {{testCases.count}} ({{testCases.passed}} passed, {{testCases.failed}} failed)
- Uploaded Documents: {{attachments.list}}
- Credentials: Staging ({{creds.staging ? 'configured' : 'not set'}}), Repo ({{creds.repo ? 'configured' : 'not set'}})

Available tools: [tool definitions...]

Rules:
- NEVER expose credentials in chat
- Always confirm before running automation
- Provide clear reasoning for test case decisions
```

---

### PHASE 5: REA Engine (Reverse Engineering Analysis)
**Estimasi: 3–4 hari**

Ini modul paling kompleks. AI menganalisis repository + PRD untuk memahami aplikasi.

#### 5A. Repo Cloner (`apps/api/src/rea/cloner.ts`)

- Clone repo ke `data/repos/{projectId}/{timestamp}/`
- Support GitHub & GitLab via HTTPS + PAT token
- Shallow clone (`--depth 1`) untuk hemat ruang
- Specific branch checkout
- Cleanup setelah analisis selesai

#### 5B. Code Analyzer (`apps/api/src/rea/codeAnalyzer.ts`)

Analisis statis tanpa LLM:
1. **File Tree** — struktur folder, file types, counts
2. **Tech Stack Detection** — package.json, requirements.txt, Gemfile, pom.xml, build.gradle, etc.
3. **Framework Detection** — Next.js, React, Vue, Angular, Laravel, Django, Rails, Spring, etc.
4. **Route/Endpoint Extraction** — Parse routing files:
   - Express: `router.get/post/put/delete`
   - Next.js: `app/` or `pages/` directory structure
   - Laravel: `routes/web.php`, `routes/api.php`
   - Django: `urls.py`
   - Spring: `@RequestMapping`, `@GetMapping`, etc.
5. **DB Schema Extraction** — migrations, models, schema files, Prisma schema, etc.
6. **Component/Page Extraction** — UI components, page files
7. **Config Files** — env files, docker configs, CI configs

#### 5C. PRD Analyzer (`apps/api/src/rea/prdAnalyzer.ts`)

Pakai LLM untuk:
1. Extract requirements dari parsed PRD text
2. Identify features, modules, user stories
3. Detect acceptance criteria
4. Map requirements ke code findings dari 5B

#### 5D. REA Orchestrator (`apps/api/src/rea/orchestrator.ts`)

Main pipeline:
1. Clone repo
2. Run code analyzer (static)
3. Send code analysis + PRD text ke LLM untuk deep analysis
4. Generate REA document (markdown)
5. Extract requirements
6. Create requirement-code feature mapping
7. Save semua results ke `rea_analyses` table

#### 5E. REA Worker

REA berjalan async (bisa lama). Pakai queue system yang sudah ada (`lib/queue.ts`) atau bikin dedicated REA queue.

---

### PHASE 6: AI Test Case & Script Generation (from REA)
**Estimasi: 2–3 hari**

#### 6A. TC Generator (`apps/api/src/chat/tools/generateTestCases.ts`)

Input: REA results + PRD requirements + user instructions
Output: Structured test cases saved to `scope_test_cases` table

Per requirement, generate:
- **Positive test cases** — happy path
- **Negative test cases** — invalid inputs, error handling
- **Edge cases** — boundary values, race conditions
- **Grouped by module/feature**

Each test case includes:
- Scenario, Module, Feature, Ref Requirement
- Precondition, Steps, Test Data, Expected Result
- Priority, Test Type (Positive/Negative/Edge)

#### 6B. Script Generator (`apps/api/src/chat/tools/generateScripts.ts`)

Input: Test cases + REA context (tech stack, routes, selectors)
Output: Playwright automation scripts

- Scripts disesuaikan dengan tech stack & framework yang terdeteksi
- Pakai base URL dari staging credentials
- Pakai self-healing locators dari object repository
- Simpan ke `test_cases.playwright_code`

#### 6C. Traceability Linking

Setiap generated TC & script otomatis di-link ke requirement via `requirement_traces` table.

---

### PHASE 7: AI Chatbox — Frontend
**Estimasi: 3–4 hari**

#### 7A. Chat UI Pages

| Page | File | Fungsi |
|---|---|---|
| `/chat` | `apps/web/src/app/chat/page.tsx` | Chat list (sidebar) + active chat |
| `/chat/[id]` | `apps/web/src/app/chat/[id]/page.tsx` | Individual conversation |

#### 7B. Chat Components

| Component | File | Fungsi |
|---|---|---|
| `ChatSidebar` | `components/chat/ChatSidebar.tsx` | List conversations, new chat button |
| `ChatWindow` | `components/chat/ChatWindow.tsx` | Main chat area (messages + input) |
| `ChatMessage` | `components/chat/ChatMessage.tsx` | Single message bubble (user/AI) |
| `ChatInput` | `components/chat/ChatInput.tsx` | Input textarea + file upload + send |
| `FileUploadZone` | `components/chat/FileUploadZone.tsx` | Drag & drop file upload |
| `ToolCallCard` | `components/chat/ToolCallCard.tsx` | Display tool call results (TC generated, etc.) |
| `ProjectSetupCard` | `components/chat/ProjectSetupCard.tsx` | Inline card for setting up project/credentials |
| `REAProgressCard` | `components/chat/REAProgressCard.tsx` | REA analysis progress display |
| `TestCasePreview` | `components/chat/TestCasePreview.tsx` | Preview generated test cases in chat |

#### 7C. Credential Management UI

| Page | File |
|---|---|
| Project detail → Credentials tab | `apps/web/src/app/projects/[id]/credentials/page.tsx` |

#### 7D. Sidebar Update

Tambah menu "AI Chat" di Sidebar.tsx:

```tsx
{
  title: 'AI Agent',
  items: [
    {
      href: '/chat',
      label: 'AI Chatbox',
      icon: <MessageSquare className="w-4 h-4" />,
      badge: 'NEW',
      badgeColor: 'bg-gremlin-500/20 text-gremlin-400',
    },
  ],
},
```

#### 7E. Streaming Response

- Frontend uses `EventSource` / `fetch` with ReadableStream untuk real-time streaming AI response
- Incremental text rendering (like ChatGPT typing effect)
- Tool call progress indicators

---

### PHASE 8: AI Bug Analysis & Remaining Features
**Estimasi: 2–3 hari**

#### 8A. AI Bug Analysis (`apps/api/src/chat/tools/analyzeFailure.ts`)

Ketika test gagal, AI menganalisis:
1. **App Bug** — aplikasi memang bermasalah
2. **Script Error** — automation script salah (selector berubah, timing issue)
3. **Environment Issue** — staging down, network error, data issue

Output: Structured bug report saved to `scope_bugs` table, linked to test case & requirement.

#### 8B. Human Approval Flow

- Setelah AI generate test cases & scripts, status = `Draft`
- User review di chat → approve → status = `Approved` → bisa di-run
- Tambah field `approval` ke test cases (sudah ada di scope_test_cases)

#### 8C. Requirement Traceability UI

- Halaman `/traceability` atau tab di project detail
- Matrix view: Requirement ↔ Test Case ↔ Script ↔ Execution ↔ Bug
- Coverage percentage per requirement

#### 8D. AI Test Maintenance (Future, bisa Phase 9)

- Webhook / periodic poll: detect repo changes
- Compare diff dengan existing test cases
- AI suggest updates ke affected test cases & scripts
- Notify user via chat

---

## Urutan Eksekusi & Dependencies

```
Phase 1 (DB Schema + Types)
    ↓
Phase 2 (Encryption + Credentials) ←── bisa parallel ──→ Phase 3 (File Upload + Parsing)
    ↓                                                          ↓
    └────────────────────── Phase 4 (Chat Backend) ────────────┘
                                  ↓
                           Phase 5 (REA Engine)
                                  ↓
                     Phase 6 (AI TC + Script Generation)
                                  ↓
                        Phase 7 (Chat Frontend)
                                  ↓
                      Phase 8 (Bug Analysis + Polish)
```

**Total Estimasi: 15–22 hari kerja** (1 developer, focus penuh)

---

## Quick Wins (bisa dikerjain duluan tanpa nunggu semua phase)

1. **Phase 1** — Schema + types bisa langsung, gak breaking
2. **Phase 2** — Credential management bisa langsung dipakai di project page existing
3. **Phase 3** — File upload bisa standalone dulu
4. **Phase 7 partial** — Chat UI skeleton bisa mulai parallel saat backend masih dikerjakan

---

## Tech Decisions

| Concern | Decision | Reasoning |
|---|---|---|
| Chat streaming | SSE (Server-Sent Events) | Sudah dipakai untuk run events, konsisten |
| File storage | Disk (`data/attachments/`) | Konsisten dengan existing `data/` dir |
| Encryption | AES-256-GCM via Node crypto | Standard, no extra dependency |
| Repo cloning | `git` CLI via child_process | Simple, reliable, no library needed |
| PDF parsing | `pdf-parse` | Lightweight, Bun compatible |
| DOCX parsing | `mammoth` | Standard, well-maintained |
| XLSX parsing | `xlsx` (SheetJS) | Most popular, comprehensive |
| LLM Tool Calling | OpenAI-compatible function calling | Already using OpenAI-compatible API |

---

## Mau Mulai Dari Mana?

Recommended: **Phase 1 → Phase 2 → Phase 3** dulu karena ini fondasi yang gak breaking existing functionality. Setelah itu baru masuk ke Phase 4 (Chat Backend) yang merupakan inti besar.
