import { db } from '../client';
import { randomUUID } from 'node:crypto';

/* ───── Scope (SOP §5) ───── */
export interface ScopeRow {
  id: string;
  projectName: string;
  version: string;
  environment: string;
  tester: string;
  approver: string;
  startDate: string;
  endDate: string;
  scopeDescription: string;
  includedModules: string;
  excludedModules: string;
  forbiddenActions: string;
  accessLevel: string;
  testTypes: string[];
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

function rowToScope(row: any): ScopeRow {
  return {
    id: row.id,
    projectName: row.project_name || '',
    version: row.version || '',
    environment: row.environment || 'staging',
    tester: row.tester || '',
    approver: row.approver || '',
    startDate: row.start_date || '',
    endDate: row.end_date || '',
    scopeDescription: row.scope_description || '',
    includedModules: row.included_modules || '',
    excludedModules: row.excluded_modules || '',
    forbiddenActions: row.forbidden_actions || '',
    accessLevel: row.access_level || 'read-write',
    testTypes: JSON.parse(row.test_types_json || '["Functional E2E"]'),
    status: row.status || 'draft',
    createdBy: row.created_by || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const scopesRepo = {
  list(): ScopeRow[] {
    const rows = db.query('SELECT * FROM scopes ORDER BY created_at DESC').all();
    return rows.map(rowToScope);
  },

  getById(id: string): ScopeRow | null {
    const row = db.query('SELECT * FROM scopes WHERE id = ?').get(id) as any;
    return row ? rowToScope(row) : null;
  },

  create(data: Partial<ScopeRow>): ScopeRow {
    const id = randomUUID();
    const now = new Date().toISOString();
    db.query(`
      INSERT INTO scopes (id, project_name, version, environment, tester, approver,
        start_date, end_date, scope_description, included_modules, excluded_modules,
        forbidden_actions, access_level, test_types_json, status, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      data.projectName || '',
      data.version || '',
      data.environment || 'staging',
      data.tester || '',
      data.approver || '',
      data.startDate || '',
      data.endDate || '',
      data.scopeDescription || '',
      data.includedModules || '',
      data.excludedModules || '',
      data.forbiddenActions || '',
      data.accessLevel || 'read-write',
      JSON.stringify(data.testTypes || ['Functional E2E']),
      data.status || 'draft',
      data.createdBy || '',
      now,
      now
    );
    return this.getById(id)!;
  },

  update(id: string, data: Partial<ScopeRow>): ScopeRow | null {
    const existing = this.getById(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    db.query(`
      UPDATE scopes SET
        project_name = ?, version = ?, environment = ?, tester = ?, approver = ?,
        start_date = ?, end_date = ?, scope_description = ?, included_modules = ?,
        excluded_modules = ?, forbidden_actions = ?, access_level = ?,
        test_types_json = ?, status = ?, updated_at = ?
      WHERE id = ?
    `).run(
      data.projectName ?? existing.projectName,
      data.version ?? existing.version,
      data.environment ?? existing.environment,
      data.tester ?? existing.tester,
      data.approver ?? existing.approver,
      data.startDate ?? existing.startDate,
      data.endDate ?? existing.endDate,
      data.scopeDescription ?? existing.scopeDescription,
      data.includedModules ?? existing.includedModules,
      data.excludedModules ?? existing.excludedModules,
      data.forbiddenActions ?? existing.forbiddenActions,
      data.accessLevel ?? existing.accessLevel,
      JSON.stringify(data.testTypes ?? existing.testTypes),
      data.status ?? existing.status,
      now,
      id
    );
    return this.getById(id);
  },

  delete(id: string): boolean {
    const result = db.query('DELETE FROM scopes WHERE id = ?').run(id);
    return result.changes > 0;
  },
};
