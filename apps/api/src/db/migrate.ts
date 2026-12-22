import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { db } from './client';

export function runMigrations(): void {
  const schemaPath = resolve(import.meta.dir, 'schema.sql');
  const sql = readFileSync(schemaPath, 'utf-8');
  db.exec(sql);

  // Safely alter existing tables if migrating from previous schema
  try {
    db.exec(`ALTER TABLE runs ADD COLUMN mode TEXT NOT NULL DEFAULT 'auto';`);
  } catch {}
  try {
    db.exec(`ALTER TABLE runs ADD COLUMN viewport TEXT DEFAULT 'desktop';`);
  } catch {}
  try {
    db.exec(`ALTER TABLE runs ADD COLUMN auto_approve INTEGER DEFAULT 0;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE runs ADD COLUMN test_plan_json TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE signals ADD COLUMN confidence REAL DEFAULT 1.0;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE findings ADD COLUMN annotated_screenshot_path TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE findings ADD COLUMN visual_bbox_json TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE findings ADD COLUMN fingerprint TEXT;`);
  } catch {}
  try {
    db.exec(`CREATE INDEX IF NOT EXISTS idx_findings_fingerprint ON findings(fingerprint);`);
  } catch {}
  try {
    db.exec(`ALTER TABLE steps ADD COLUMN actor TEXT DEFAULT 'agent';`);
  } catch {}
  try {
    db.exec(`ALTER TABLE steps ADD COLUMN scenario_id TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE findings ADD COLUMN scenario_id TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE scenarios ADD COLUMN auth_mode TEXT DEFAULT 'none';`);
  } catch {}
  try {
    db.exec(`ALTER TABLE scenarios ADD COLUMN checks_json TEXT;`);
  } catch {}
  try {
    db.exec(`UPDATE scenarios SET auth_mode = 'requires' WHERE needs_auth = 1 AND (auth_mode IS NULL OR auth_mode = 'none');`);
  } catch {}
  try {
    db.exec(`ALTER TABLE runs ADD COLUMN project_id TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE runs ADD COLUMN suite_id TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE runs ADD COLUMN test_case_id TEXT;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE runs ADD COLUMN env_profile_id TEXT;`);
  } catch {}

  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_sessions (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      prompt TEXT NOT NULL,
      viewport TEXT NOT NULL DEFAULT 'desktop',
      status TEXT NOT NULL DEFAULT 'generating',
      scripts_json TEXT NOT NULL DEFAULT '[]',
      messages_json TEXT NOT NULL DEFAULT '[]',
      last_run_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

// Auto-run when executed directly
if (import.meta.main) {
  runMigrations();
  console.log('✅ SQLite migrations applied successfully.');
}
