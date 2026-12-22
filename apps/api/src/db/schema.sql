-- Gremlin SQLite Schema
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'auto',
  persona_id TEXT NOT NULL DEFAULT 'gremlin',
  viewport TEXT NOT NULL DEFAULT 'desktop',
  status TEXT NOT NULL DEFAULT 'queued',
  auto_approve INTEGER NOT NULL DEFAULT 0,
  max_steps INTEGER NOT NULL DEFAULT 20,
  timeout_ms INTEGER NOT NULL DEFAULT 60000,
  current_step INTEGER NOT NULL DEFAULT 0,
  total_signals INTEGER NOT NULL DEFAULT 0,
  test_plan_json TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_runs_created_at ON runs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status);

CREATE TABLE IF NOT EXISTS steps (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  scenario_id TEXT,
  step_number INTEGER NOT NULL,
  actor TEXT NOT NULL DEFAULT 'agent',
  action_json TEXT NOT NULL,
  thought TEXT NOT NULL,
  screenshot_path TEXT,
  aria_snapshot TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE,
  FOREIGN KEY (scenario_id) REFERENCES scenarios(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_steps_run_id ON steps(run_id);
CREATE INDEX IF NOT EXISTS idx_steps_run_step ON steps(run_id, step_number);

CREATE TABLE IF NOT EXISTS signals (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  step_number INTEGER,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  confidence REAL DEFAULT 1.0,
  data_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_signals_run_id ON signals(run_id);
CREATE INDEX IF NOT EXISTS idx_signals_type ON signals(type);

CREATE TABLE IF NOT EXISTS findings (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  scenario_id TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL,
  category TEXT NOT NULL,
  reproduction_steps_json TEXT NOT NULL,
  suggested_fix TEXT NOT NULL,
  fingerprint TEXT,
  first_detected_step INTEGER NOT NULL DEFAULT 1,
  annotated_screenshot_path TEXT,
  visual_bbox_json TEXT,
  evidence_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE,
  FOREIGN KEY (scenario_id) REFERENCES scenarios(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_findings_run_id ON findings(run_id);
CREATE INDEX IF NOT EXISTS idx_findings_severity ON findings(severity);

CREATE TABLE IF NOT EXISTS scenarios (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  idx INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  goal TEXT NOT NULL,
  persona_id TEXT DEFAULT 'gremlin',
  viewport TEXT DEFAULT 'desktop',
  needs_auth INTEGER NOT NULL DEFAULT 0,
  auth_mode TEXT NOT NULL DEFAULT 'none',
  risk TEXT NOT NULL DEFAULT 'low',
  max_steps INTEGER NOT NULL DEFAULT 8,
  expect_json TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL DEFAULT 'ai',
  enabled INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending',
  verdict TEXT,
  checks_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_scenarios_run ON scenarios(run_id, idx ASC);
CREATE INDEX IF NOT EXISTS idx_scenarios_status ON scenarios(status);

CREATE TABLE IF NOT EXISTS run_events (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_run_events_run_id ON run_events(run_id);


CREATE TABLE IF NOT EXISTS finding_occurrences (
  run_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  finding_id TEXT NOT NULL,
  seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (run_id, fingerprint),
  FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_finding_occurrences_fingerprint ON finding_occurrences(fingerprint);

CREATE TABLE IF NOT EXISTS finding_ledger (
  fingerprint TEXT PRIMARY KEY,
  project_key TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  first_seen_run_id TEXT NOT NULL,
  last_seen_run_id TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  resolved_at TEXT,
  resolved_in_run_id TEXT,
  occurrences INTEGER NOT NULL DEFAULT 1,
  metadata_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_finding_ledger_project ON finding_ledger(project_key, status);
CREATE INDEX IF NOT EXISTS idx_finding_ledger_last_seen ON finding_ledger(last_seen_run_id);

-- ============================================================
-- Plan 1: Katalon-Style Project Hierarchy, Object Repo & Datasets
-- ============================================================
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS env_profiles (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  variables_json TEXT NOT NULL DEFAULT '{}',
  is_default INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_env_profiles_project ON env_profiles(project_id);

CREATE TABLE IF NOT EXISTS test_objects (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  page_route TEXT,
  primary_selector TEXT NOT NULL,
  fallback_selectors_json TEXT NOT NULL DEFAULT '[]',
  attributes_json TEXT NOT NULL DEFAULT '{}',
  last_healed_at TEXT,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_test_objects_project ON test_objects(project_id);

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'json',
  rows_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_datasets_project ON datasets(project_id);

CREATE TABLE IF NOT EXISTS test_cases (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  title TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'hybrid',
  steps_json TEXT NOT NULL DEFAULT '[]',
  playwright_code TEXT,
  dataset_id TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_test_cases_project ON test_cases(project_id);

CREATE TABLE IF NOT EXISTS test_suites (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  env_profile_id TEXT,
  browser_matrix_json TEXT NOT NULL DEFAULT '["chromium"]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (env_profile_id) REFERENCES env_profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_test_suites_project ON test_suites(project_id);

CREATE TABLE IF NOT EXISTS test_suite_cases (
  suite_id TEXT NOT NULL,
  test_case_id TEXT NOT NULL,
  order_idx INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (suite_id, test_case_id),
  FOREIGN KEY (suite_id) REFERENCES test_suites(id) ON DELETE CASCADE,
  FOREIGN KEY (test_case_id) REFERENCES test_cases(id) ON DELETE CASCADE
);

-- ============================================================
-- Gremlin Dashboard Authentication (Users & Sessions)
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);

-- ============================================================
-- Gremlin Open API Keys (Hashed keys for bots, CI/CD & external agents)
-- ============================================================
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL DEFAULT '["*"]',
  created_by_user_id TEXT,
  last_used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);

-- ============================================================
-- Self-Healing Locator Audit Trail
-- ============================================================
CREATE TABLE IF NOT EXISTS heal_audit_logs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  object_id TEXT,
  object_name TEXT,
  original_selector TEXT NOT NULL,
  new_selector TEXT NOT NULL,
  strategy TEXT NOT NULL DEFAULT 'fallback',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (object_id) REFERENCES test_objects(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_heal_audit_project ON heal_audit_logs(project_id, created_at DESC);

-- ============================================================
-- Scope & Authorization (SOP §5)
-- ============================================================
CREATE TABLE IF NOT EXISTS scopes (
  id TEXT PRIMARY KEY,
  project_name TEXT NOT NULL,
  version TEXT,
  environment TEXT NOT NULL DEFAULT 'staging',
  tester TEXT,
  approver TEXT,
  start_date TEXT,
  end_date TEXT,
  scope_description TEXT,
  included_modules TEXT,
  excluded_modules TEXT,
  forbidden_actions TEXT,
  access_level TEXT NOT NULL DEFAULT 'read-write',
  test_types_json TEXT NOT NULL DEFAULT '["Functional E2E"]',
  status TEXT NOT NULL DEFAULT 'draft',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_scopes_status ON scopes(status);

-- ============================================================
-- Test Cases 21-field (SOP §8.1)
-- ============================================================
CREATE TABLE IF NOT EXISTS scope_test_cases (
  id TEXT PRIMARY KEY,
  scope_id TEXT,
  scenario TEXT NOT NULL,
  module TEXT,
  feature TEXT,
  ref_requirement TEXT,
  scope_type TEXT DEFAULT 'Software',
  related_test_cases TEXT,
  relation_type TEXT DEFAULT 'Pair',
  test_type TEXT DEFAULT 'Positive',
  priority TEXT DEFAULT 'Medium',
  precondition TEXT,
  steps TEXT,
  test_data TEXT,
  expected_result TEXT,
  actual_result TEXT,
  status TEXT NOT NULL DEFAULT 'Not Run',
  approval TEXT NOT NULL DEFAULT 'Draft',
  tester TEXT,
  execution_date TEXT,
  evidence TEXT,
  related_bug_id TEXT,
  automation_status TEXT DEFAULT 'Manual',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (scope_id) REFERENCES scopes(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_scope_test_cases_scope ON scope_test_cases(scope_id);
CREATE INDEX IF NOT EXISTS idx_scope_test_cases_status ON scope_test_cases(status);
CREATE INDEX IF NOT EXISTS idx_scope_test_cases_approval ON scope_test_cases(approval);

-- ============================================================
-- Bug Tracker 25-field (SOP §8.2)
-- ============================================================
CREATE TABLE IF NOT EXISTS scope_bugs (
  id TEXT PRIMARY KEY,
  scope_id TEXT,
  title TEXT NOT NULL,
  module TEXT,
  bug_type TEXT NOT NULL DEFAULT 'Functional',
  severity TEXT NOT NULL DEFAULT 'Minor',
  priority TEXT NOT NULL DEFAULT 'P3',
  status TEXT NOT NULL DEFAULT 'Open',
  environment TEXT,
  browser TEXT,
  reported_by TEXT,
  reported_date TEXT,
  assigned_to TEXT,
  steps_to_reproduce TEXT,
  expected_behavior TEXT,
  actual_behavior TEXT,
  evidence TEXT,
  related_test_case TEXT,
  root_cause TEXT,
  fix_description TEXT,
  fixed_date TEXT,
  retest_result TEXT,
  retest_date TEXT,
  retest_by TEXT,
  aging_days INTEGER NOT NULL DEFAULT 0,
  build_version_found TEXT,
  build_version_fix TEXT,
  triage_category TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (scope_id) REFERENCES scopes(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_scope_bugs_scope ON scope_bugs(scope_id);
CREATE INDEX IF NOT EXISTS idx_scope_bugs_status ON scope_bugs(status);
CREATE INDEX IF NOT EXISTS idx_scope_bugs_severity ON scope_bugs(severity);

-- ============================================================
-- Discovery & App Map (SOP §6–§7)
-- ============================================================
CREATE TABLE IF NOT EXISTS discovery_pages (
  id TEXT PRIMARY KEY,
  scope_id TEXT,
  path TEXT NOT NULL,
  label TEXT,
  elements INTEGER NOT NULL DEFAULT 0,
  forms INTEGER NOT NULL DEFAULT 0,
  links INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  confidence TEXT NOT NULL DEFAULT 'high',
  source TEXT NOT NULL DEFAULT 'observation',
  app_version TEXT,
  role_used TEXT,
  access_method TEXT,
  locators_json TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (scope_id) REFERENCES scopes(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_discovery_pages_scope ON discovery_pages(scope_id);

CREATE TABLE IF NOT EXISTS discovery_changes (
  id TEXT PRIMARY KEY,
  scope_id TEXT,
  path TEXT NOT NULL,
  change_type TEXT NOT NULL DEFAULT 'modified',
  detail TEXT,
  detected_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (scope_id) REFERENCES scopes(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_discovery_changes_scope ON discovery_changes(scope_id);
