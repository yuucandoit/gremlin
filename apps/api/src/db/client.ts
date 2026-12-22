import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function getWorkspaceRoot(): string {
  let curr = import.meta.dir;
  while (curr !== '/' && dirname(curr) !== curr) {
    if (existsSync(join(curr, 'apps')) && existsSync(join(curr, 'packages'))) {
      return curr;
    }
    curr = dirname(curr);
  }
  return process.cwd();
}

const root = getWorkspaceRoot();
const DB_PATH = process.env.DATABASE_PATH
  ? resolve(process.cwd(), process.env.DATABASE_PATH)
  : join(root, 'data/gremlin.db');

const dir = dirname(DB_PATH);
if (!existsSync(dir)) {
  mkdirSync(dir, { recursive: true });
}

export const db = new Database(DB_PATH, { create: true });

// Optimize for performance and integrity
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA synchronous = NORMAL;');

// Ensure the schema is present as soon as the database module is loaded. This
// keeps CLI scripts, tests, and the API aligned without every entrypoint having
// to remember to call runMigrations() first.
try {
  db.exec(readFileSync(join(import.meta.dir, 'schema.sql'), 'utf-8'));
} catch (err) {
  console.error('[DB] Failed to apply base schema:', err);
}

// Forward-compatible additive migrations for databases created by older builds.
for (const statement of [
  `ALTER TABLE runs ADD COLUMN mode TEXT NOT NULL DEFAULT 'auto';`,
  `ALTER TABLE runs ADD COLUMN viewport TEXT DEFAULT 'desktop';`,
  `ALTER TABLE runs ADD COLUMN auto_approve INTEGER DEFAULT 0;`,
  `ALTER TABLE runs ADD COLUMN test_plan_json TEXT;`,
  `ALTER TABLE signals ADD COLUMN confidence REAL DEFAULT 1.0;`,
  `ALTER TABLE findings ADD COLUMN annotated_screenshot_path TEXT;`,
  `ALTER TABLE findings ADD COLUMN visual_bbox_json TEXT;`,
  `ALTER TABLE findings ADD COLUMN fingerprint TEXT;`,
  `CREATE INDEX IF NOT EXISTS idx_findings_fingerprint ON findings(fingerprint);`,
  `ALTER TABLE steps ADD COLUMN actor TEXT DEFAULT 'agent';`,
  `ALTER TABLE steps ADD COLUMN scenario_id TEXT;`,
  `ALTER TABLE findings ADD COLUMN scenario_id TEXT;`,
  `ALTER TABLE scenarios ADD COLUMN auth_mode TEXT DEFAULT 'none';`,
  `ALTER TABLE scenarios ADD COLUMN checks_json TEXT;`,
  // PRD §8.1 — missing 21-field TC columns
  `ALTER TABLE scope_test_cases ADD COLUMN feature TEXT;`,
  `ALTER TABLE scope_test_cases ADD COLUMN relation_type TEXT DEFAULT 'Pair';`,
  // PRD §8.2 — missing 25-field Bug columns
  `ALTER TABLE scope_bugs ADD COLUMN bug_type TEXT NOT NULL DEFAULT 'Functional';`,
  `ALTER TABLE scope_bugs ADD COLUMN build_version_found TEXT;`,
  `ALTER TABLE scope_bugs ADD COLUMN build_version_fix TEXT;`,
  `ALTER TABLE scope_bugs ADD COLUMN triage_category TEXT;`,
  // SOP §6.2 — discovery REA metadata
  `ALTER TABLE discovery_pages ADD COLUMN confidence TEXT NOT NULL DEFAULT 'high';`,
  `ALTER TABLE discovery_pages ADD COLUMN source TEXT NOT NULL DEFAULT 'observation';`,
  `ALTER TABLE discovery_pages ADD COLUMN app_version TEXT;`,
  `ALTER TABLE discovery_pages ADD COLUMN role_used TEXT;`,
  `ALTER TABLE discovery_pages ADD COLUMN access_method TEXT;`,
  `ALTER TABLE discovery_pages ADD COLUMN locators_json TEXT;`,
  `ALTER TABLE discovery_pages ADD COLUMN notes TEXT;`,
]) {
  try {
    db.exec(statement);
  } catch {
    // Column already exists.
  }
}

try {
  db.exec(
    `UPDATE scenarios SET auth_mode = 'requires' WHERE needs_auth = 1 AND (auth_mode IS NULL OR auth_mode = 'none');`
  );
} catch {}
