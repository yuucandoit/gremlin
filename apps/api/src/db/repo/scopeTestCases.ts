import { db } from '../client';
import { randomUUID } from 'node:crypto';

/* ───── 21-field Test Case (SOP §8.1) ───── */
export interface ScopeTestCaseRow {
  id: string;
  scopeId: string | null;
  scenario: string;        // #8  Scenario
  module: string;           // #2  Modul / Menu
  feature: string;          // #3  Fitur
  refRequirement: string;   // #4  Ref Requirement
  scopeType: string;        // #5  Test Scope (Software, Hybrid, Hardware)
  relatedTestCases: string; // #6  Related TC
  relationType: string;     // #7  Relation Type (Depends on, Pair, Mixed)
  testType: string;         // #9  Type (Positive, Negative, Edge)
  priority: string;         // #10 Priority
  precondition: string;     // #11 Precondition
  testData: string;         // #12 Test Data
  steps: string;            // #13 Test Steps
  expectedResult: string;   // #14 Expected Result
  actualResult: string;     // #15 Actual Result
  status: string;           // #16 Status (Not Run, Pass, Fail, Blocked, N/A)
  evidence: string;         // #17 Evidence
  relatedBugId: string;     // #18 Bug ID
  tester: string;           // #19 Tester
  executionDate: string;    // #20 Tanggal Test
  notes: string;            // #21 Notes
  approval: string;         // Extra: approval workflow
  automationStatus: string; // Extra: automation candidate tracking
  createdAt: string;
  updatedAt: string;
}

function rowToTC(row: any): ScopeTestCaseRow {
  return {
    id: row.id,
    scopeId: row.scope_id || null,
    scenario: row.scenario || '',
    module: row.module || '',
    feature: row.feature || '',
    refRequirement: row.ref_requirement || '',
    scopeType: row.scope_type || 'Software',
    relatedTestCases: row.related_test_cases || '',
    relationType: row.relation_type || 'Pair',
    testType: row.test_type || 'Positive',
    priority: row.priority || 'Medium',
    precondition: row.precondition || '',
    testData: row.test_data || '',
    steps: row.steps || '',
    expectedResult: row.expected_result || '',
    actualResult: row.actual_result || '',
    status: row.status || 'Not Run',
    evidence: row.evidence || '',
    relatedBugId: row.related_bug_id || '',
    tester: row.tester || '',
    executionDate: row.execution_date || '',
    notes: row.notes || '',
    approval: row.approval || 'Draft',
    automationStatus: row.automation_status || 'Manual',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const scopeTestCasesRepo = {
  list(opts?: { scopeId?: string; status?: string; approval?: string; search?: string }): ScopeTestCaseRow[] {
    let sql = 'SELECT * FROM scope_test_cases WHERE 1=1';
    const params: any[] = [];

    if (opts?.scopeId) { sql += ' AND scope_id = ?'; params.push(opts.scopeId); }
    if (opts?.status && opts.status !== 'all') { sql += ' AND status = ?'; params.push(opts.status); }
    if (opts?.approval && opts.approval !== 'all') { sql += ' AND approval = ?'; params.push(opts.approval); }
    if (opts?.search) {
      sql += ' AND (id LIKE ? OR scenario LIKE ? OR module LIKE ?)';
      const q = `%${opts.search}%`;
      params.push(q, q, q);
    }

    sql += ' ORDER BY created_at DESC';
    const rows = db.query(sql).all(...params);
    return rows.map(rowToTC);
  },

  getById(id: string): ScopeTestCaseRow | null {
    const row = db.query('SELECT * FROM scope_test_cases WHERE id = ?').get(id) as any;
    return row ? rowToTC(row) : null;
  },

  create(data: Partial<ScopeTestCaseRow> & { scenario: string }): ScopeTestCaseRow {
    const id = data.id || `TC-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;
    const now = new Date().toISOString();
    db.query(`
      INSERT OR IGNORE INTO scope_test_cases (id, scope_id, scenario, module, feature,
        ref_requirement, scope_type, related_test_cases, relation_type,
        test_type, priority, precondition, steps, test_data,
        expected_result, actual_result, status, approval, tester, execution_date,
        evidence, related_bug_id, automation_status, notes,
        created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      data.scopeId || null,
      data.scenario,
      data.module || '',
      data.feature || '',
      data.refRequirement || '',
      data.scopeType || 'Software',
      data.relatedTestCases || '',
      data.relationType || 'Pair',
      data.testType || 'Positive',
      data.priority || 'Medium',
      data.precondition || '',
      data.steps || '',
      data.testData || '',
      data.expectedResult || '',
      data.actualResult || '',
      data.status || 'Not Run',
      data.approval || 'Draft',
      data.tester || '',
      data.executionDate || '',
      data.evidence || '',
      data.relatedBugId || '',
      data.automationStatus || 'Manual',
      data.notes || '',
      now,
      now
    );
    return this.getById(id)!;
  },

  update(id: string, data: Partial<ScopeTestCaseRow>): ScopeTestCaseRow | null {
    const existing = this.getById(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    db.query(`
      UPDATE scope_test_cases SET
        scope_id = ?, scenario = ?, module = ?, feature = ?,
        ref_requirement = ?, scope_type = ?, related_test_cases = ?,
        relation_type = ?, test_type = ?, priority = ?, precondition = ?,
        steps = ?, test_data = ?, expected_result = ?, actual_result = ?,
        status = ?, approval = ?, tester = ?, execution_date = ?,
        evidence = ?, related_bug_id = ?,
        automation_status = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `).run(
      data.scopeId ?? existing.scopeId,
      data.scenario ?? existing.scenario,
      data.module ?? existing.module,
      data.feature ?? existing.feature,
      data.refRequirement ?? existing.refRequirement,
      data.scopeType ?? existing.scopeType,
      data.relatedTestCases ?? existing.relatedTestCases,
      data.relationType ?? existing.relationType,
      data.testType ?? existing.testType,
      data.priority ?? existing.priority,
      data.precondition ?? existing.precondition,
      data.steps ?? existing.steps,
      data.testData ?? existing.testData,
      data.expectedResult ?? existing.expectedResult,
      data.actualResult ?? existing.actualResult,
      data.status ?? existing.status,
      data.approval ?? existing.approval,
      data.tester ?? existing.tester,
      data.executionDate ?? existing.executionDate,
      data.evidence ?? existing.evidence,
      data.relatedBugId ?? existing.relatedBugId,
      data.automationStatus ?? existing.automationStatus,
      data.notes ?? existing.notes,
      now,
      id
    );
    return this.getById(id);
  },

  delete(id: string): boolean {
    const result = db.query('DELETE FROM scope_test_cases WHERE id = ?').run(id);
    return result.changes > 0;
  },

  countByStatus(scopeId?: string): Record<string, number> {
    const where = scopeId ? ' WHERE scope_id = ?' : '';
    const params = scopeId ? [scopeId] : [];
    const rows = db.query(`SELECT status, COUNT(*) as cnt FROM scope_test_cases${where} GROUP BY status`).all(...params) as any[];
    const result: Record<string, number> = {};
    for (const r of rows) result[r.status] = r.cnt;
    return result;
  },
};
