import { db } from '../client';
import { randomUUID } from 'node:crypto';

/* ───── 25-field Bug (SOP §8.2) ───── */
/* Bug Type values per SOP §11.1 field #4 */
export type BugType = 'Functional' | 'UI/UX' | 'Validation' | 'API' | 'Data'
  | 'Performance' | 'Security' | 'Compatibility' | 'Hardware' | 'Firmware' | 'Integration';

/* Triage category per SOP §11.2 */
export type TriageCategory = 'Application Defect' | 'Script Defect' | 'Test Data Issue'
  | 'Environment Issue' | 'Requirement Gap';

export interface ScopeBugRow {
  id: string;               // #1  Bug ID
  scopeId: string | null;
  title: string;             // #5  Judul Bug
  module: string;            // #3  Modul / Fitur
  bugType: string;           // #4  Bug Type
  severity: string;          // #9  Severity
  priority: string;          // #10 Priority
  status: string;            // #17 Status
  environment: string;       // #11 Environment
  browser: string;           // #12 Device / Browser / Unit ID
  reportedBy: string;        // #15 Reported By
  reportedDate: string;      // #2  Tanggal Ditemukan
  assignedTo: string;        // #16 Assigned To (Dev)
  stepsToReproduce: string;  // #6  Langkah Reproduksi
  expectedBehavior: string;  // #7  Expected Result
  actualBehavior: string;    // #8  Actual Result
  evidence: string;          // #13 Evidence (Link)
  relatedTestCase: string;   // #14 Related Test Case ID
  rootCause: string;         // #19 Catatan Dev
  fixDescription: string;    // (extra) Fix description
  fixedDate: string;         // #18 Tanggal Fix
  retestResult: string;      // #22 Hasil Retest / Catatan QA
  retestDate: string;        // #20 Tanggal Retest
  retestBy: string;          // #21 Retest By
  agingDays: number;         // #23 Aging (hari)
  buildVersionFound: string; // #24 Versi Build / Firmware (Ditemukan)
  buildVersionFix: string;   // #25 Versi Build / Firmware (Fix)
  triageCategory: string;    // SOP §11.2 triage classification
  tags: string[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

function rowToBug(row: any): ScopeBugRow {
  return {
    id: row.id,
    scopeId: row.scope_id || null,
    title: row.title || '',
    module: row.module || '',
    bugType: row.bug_type || 'Functional',
    severity: row.severity || 'Minor',
    priority: row.priority || 'P3',
    status: row.status || 'Open',
    environment: row.environment || '',
    browser: row.browser || '',
    reportedBy: row.reported_by || '',
    reportedDate: row.reported_date || '',
    assignedTo: row.assigned_to || '',
    stepsToReproduce: row.steps_to_reproduce || '',
    expectedBehavior: row.expected_behavior || '',
    actualBehavior: row.actual_behavior || '',
    evidence: row.evidence || '',
    relatedTestCase: row.related_test_case || '',
    rootCause: row.root_cause || '',
    fixDescription: row.fix_description || '',
    fixedDate: row.fixed_date || '',
    retestResult: row.retest_result || '',
    retestDate: row.retest_date || '',
    retestBy: row.retest_by || '',
    agingDays: row.aging_days || 0,
    buildVersionFound: row.build_version_found || '',
    buildVersionFix: row.build_version_fix || '',
    triageCategory: row.triage_category || '',
    tags: JSON.parse(row.tags_json || '[]'),
    notes: row.notes || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const scopeBugsRepo = {
  list(opts?: { scopeId?: string; status?: string; severity?: string; search?: string }): ScopeBugRow[] {
    let sql = 'SELECT * FROM scope_bugs WHERE 1=1';
    const params: any[] = [];

    if (opts?.scopeId) { sql += ' AND scope_id = ?'; params.push(opts.scopeId); }
    if (opts?.status && opts.status !== 'all') { sql += ' AND status = ?'; params.push(opts.status); }
    if (opts?.severity && opts.severity !== 'all') { sql += ' AND severity = ?'; params.push(opts.severity); }
    if (opts?.search) {
      sql += ' AND (id LIKE ? OR title LIKE ? OR module LIKE ?)';
      const q = `%${opts.search}%`;
      params.push(q, q, q);
    }

    sql += ' ORDER BY created_at DESC';
    const rows = db.query(sql).all(...params);
    return rows.map(rowToBug);
  },

  getById(id: string): ScopeBugRow | null {
    const row = db.query('SELECT * FROM scope_bugs WHERE id = ?').get(id) as any;
    return row ? rowToBug(row) : null;
  },

  create(data: Partial<ScopeBugRow> & { title: string }): ScopeBugRow {
    const id = data.id || `BUG-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 999) + 1).padStart(3, '0')}`;
    const now = new Date().toISOString();
    const today = now.split('T')[0];
    db.query(`
      INSERT OR IGNORE INTO scope_bugs (id, scope_id, title, module, bug_type,
        severity, priority, status,
        environment, browser, reported_by, reported_date, assigned_to,
        steps_to_reproduce, expected_behavior, actual_behavior, evidence,
        related_test_case, root_cause, fix_description, fixed_date,
        retest_result, retest_date, retest_by, aging_days,
        build_version_found, build_version_fix, triage_category,
        tags_json, notes,
        created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      data.scopeId || null,
      data.title,
      data.module || '',
      data.bugType || 'Functional',
      data.severity || 'Minor',
      data.priority || 'P3',
      data.status || 'Open',
      data.environment || '',
      data.browser || '',
      data.reportedBy || '',
      data.reportedDate || today,
      data.assignedTo || '',
      data.stepsToReproduce || '',
      data.expectedBehavior || '',
      data.actualBehavior || '',
      data.evidence || '',
      data.relatedTestCase || '',
      data.rootCause || '',
      data.fixDescription || '',
      data.fixedDate || '',
      data.retestResult || '',
      data.retestDate || '',
      data.retestBy || '',
      data.agingDays ?? 0,
      data.buildVersionFound || '',
      data.buildVersionFix || '',
      data.triageCategory || '',
      JSON.stringify(data.tags || []),
      data.notes || '',
      now,
      now
    );
    return this.getById(id)!;
  },

  update(id: string, data: Partial<ScopeBugRow>): ScopeBugRow | null {
    const existing = this.getById(id);
    if (!existing) return null;
    const now = new Date().toISOString();

    // Auto-calculate aging for open bugs
    let aging = data.agingDays ?? existing.agingDays;
    if ((data.status ?? existing.status) === 'Open' || (data.status ?? existing.status) === 'In Progress') {
      const reported = data.reportedDate ?? existing.reportedDate;
      if (reported) {
        const diff = Date.now() - new Date(reported).getTime();
        aging = Math.max(0, Math.floor(diff / 86400000));
      }
    }

    db.query(`
      UPDATE scope_bugs SET
        scope_id = ?, title = ?, module = ?, bug_type = ?,
        severity = ?, priority = ?, status = ?,
        environment = ?, browser = ?, reported_by = ?, reported_date = ?,
        assigned_to = ?, steps_to_reproduce = ?, expected_behavior = ?,
        actual_behavior = ?, evidence = ?, related_test_case = ?,
        root_cause = ?, fix_description = ?, fixed_date = ?,
        retest_result = ?, retest_date = ?, retest_by = ?,
        aging_days = ?, build_version_found = ?, build_version_fix = ?,
        triage_category = ?, tags_json = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `).run(
      data.scopeId ?? existing.scopeId,
      data.title ?? existing.title,
      data.module ?? existing.module,
      data.bugType ?? existing.bugType,
      data.severity ?? existing.severity,
      data.priority ?? existing.priority,
      data.status ?? existing.status,
      data.environment ?? existing.environment,
      data.browser ?? existing.browser,
      data.reportedBy ?? existing.reportedBy,
      data.reportedDate ?? existing.reportedDate,
      data.assignedTo ?? existing.assignedTo,
      data.stepsToReproduce ?? existing.stepsToReproduce,
      data.expectedBehavior ?? existing.expectedBehavior,
      data.actualBehavior ?? existing.actualBehavior,
      data.evidence ?? existing.evidence,
      data.relatedTestCase ?? existing.relatedTestCase,
      data.rootCause ?? existing.rootCause,
      data.fixDescription ?? existing.fixDescription,
      data.fixedDate ?? existing.fixedDate,
      data.retestResult ?? existing.retestResult,
      data.retestDate ?? existing.retestDate,
      data.retestBy ?? existing.retestBy,
      aging,
      data.buildVersionFound ?? existing.buildVersionFound,
      data.buildVersionFix ?? existing.buildVersionFix,
      data.triageCategory ?? existing.triageCategory,
      JSON.stringify(data.tags ?? existing.tags),
      data.notes ?? existing.notes,
      now,
      id
    );
    return this.getById(id);
  },

  delete(id: string): boolean {
    const result = db.query('DELETE FROM scope_bugs WHERE id = ?').run(id);
    return result.changes > 0;
  },

  countByStatus(scopeId?: string): Record<string, number> {
    const where = scopeId ? ' WHERE scope_id = ?' : '';
    const params = scopeId ? [scopeId] : [];
    const rows = db.query(`SELECT status, COUNT(*) as cnt FROM scope_bugs${where} GROUP BY status`).all(...params) as any[];
    const result: Record<string, number> = {};
    for (const r of rows) result[r.status] = r.cnt;
    return result;
  },

  countBySeverity(scopeId?: string): Record<string, number> {
    const where = scopeId ? ' WHERE scope_id = ?' : '';
    const params = scopeId ? [scopeId] : [];
    const rows = db.query(`SELECT severity, COUNT(*) as cnt FROM scope_bugs${where} GROUP BY severity`).all(...params) as any[];
    const result: Record<string, number> = {};
    for (const r of rows) result[r.severity] = r.cnt;
    return result;
  },
};
