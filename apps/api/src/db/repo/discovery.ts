import { db } from '../client';
import { randomUUID } from 'node:crypto';

/* ───── Discovery Page ───── */
/* SOP §6.2: confidence and source categories */
export type DiscoveryConfidence = 'high' | 'medium' | 'low';
export type DiscoverySource = 'observation' | 'ai_inference' | 'human_confirmed';

export interface DiscoveryPageRow {
  id: string;
  scopeId: string | null;
  path: string;
  label: string;
  elements: number;
  forms: number;
  links: number;
  status: string;
  confidence: DiscoveryConfidence;
  source: DiscoverySource;
  appVersion: string;
  roleUsed: string;
  accessMethod: string;
  locators: Record<string, string>[];
  notes: string;
  createdAt: string;
}

function rowToPage(row: any): DiscoveryPageRow {
  return {
    id: row.id,
    scopeId: row.scope_id || null,
    path: row.path,
    label: row.label || '',
    elements: row.elements || 0,
    forms: row.forms || 0,
    links: row.links || 0,
    status: row.status || 'pending',
    confidence: (row.confidence as DiscoveryConfidence) || 'high',
    source: (row.source as DiscoverySource) || 'observation',
    appVersion: row.app_version || '',
    roleUsed: row.role_used || '',
    accessMethod: row.access_method || '',
    locators: JSON.parse(row.locators_json || '[]'),
    notes: row.notes || '',
    createdAt: row.created_at,
  };
}

/* ───── Discovery Change ───── */
export interface DiscoveryChangeRow {
  id: string;
  scopeId: string | null;
  path: string;
  changeType: string;
  detail: string;
  detectedAt: string;
}

function rowToChange(row: any): DiscoveryChangeRow {
  return {
    id: row.id,
    scopeId: row.scope_id || null,
    path: row.path,
    changeType: row.change_type || 'modified',
    detail: row.detail || '',
    detectedAt: row.detected_at,
  };
}

export const discoveryPagesRepo = {
  list(scopeId?: string): DiscoveryPageRow[] {
    if (scopeId) {
      return (db.query('SELECT * FROM discovery_pages WHERE scope_id = ? ORDER BY path').all(scopeId) as any[]).map(rowToPage);
    }
    return (db.query('SELECT * FROM discovery_pages ORDER BY path').all() as any[]).map(rowToPage);
  },

  getById(id: string): DiscoveryPageRow | null {
    const row = db.query('SELECT * FROM discovery_pages WHERE id = ?').get(id) as any;
    return row ? rowToPage(row) : null;
  },

  create(data: Partial<DiscoveryPageRow> & { path: string }): DiscoveryPageRow {
    const id = randomUUID();
    const now = new Date().toISOString();
    db.query(`
      INSERT OR IGNORE INTO discovery_pages (id, scope_id, path, label, elements, forms, links,
        status, confidence, source, app_version, role_used, access_method, locators_json, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, data.scopeId || null, data.path, data.label || '',
      data.elements || 0, data.forms || 0, data.links || 0,
      data.status || 'pending',
      data.confidence || 'high',
      data.source || 'observation',
      data.appVersion || '',
      data.roleUsed || '',
      data.accessMethod || '',
      JSON.stringify(data.locators || []),
      data.notes || '',
      now,
    );
    return this.getById(id)!;
  },

  update(id: string, data: Partial<DiscoveryPageRow>): DiscoveryPageRow | null {
    const existing = this.getById(id);
    if (!existing) return null;
    db.query(`
      UPDATE discovery_pages SET
        scope_id = ?, path = ?, label = ?, elements = ?, forms = ?, links = ?,
        status = ?, confidence = ?, source = ?, app_version = ?,
        role_used = ?, access_method = ?, locators_json = ?, notes = ?
      WHERE id = ?
    `).run(
      data.scopeId ?? existing.scopeId,
      data.path ?? existing.path,
      data.label ?? existing.label,
      data.elements ?? existing.elements,
      data.forms ?? existing.forms,
      data.links ?? existing.links,
      data.status ?? existing.status,
      data.confidence ?? existing.confidence,
      data.source ?? existing.source,
      data.appVersion ?? existing.appVersion,
      data.roleUsed ?? existing.roleUsed,
      data.accessMethod ?? existing.accessMethod,
      JSON.stringify(data.locators ?? existing.locators),
      data.notes ?? existing.notes,
      id
    );
    return this.getById(id);
  },

  delete(id: string): boolean {
    return db.query('DELETE FROM discovery_pages WHERE id = ?').run(id).changes > 0;
  },

  summary(scopeId?: string) {
    const pages = this.list(scopeId);
    return {
      totalPages: pages.length,
      totalElements: pages.reduce((a, p) => a + p.elements, 0),
      totalForms: pages.reduce((a, p) => a + p.forms, 0),
      totalLinks: pages.reduce((a, p) => a + p.links, 0),
      mapped: pages.filter(p => p.status === 'mapped').length,
      pending: pages.filter(p => p.status === 'pending').length,
      excluded: pages.filter(p => p.status === 'excluded').length,
    };
  },
};

export const discoveryChangesRepo = {
  list(scopeId?: string): DiscoveryChangeRow[] {
    if (scopeId) {
      return (db.query('SELECT * FROM discovery_changes WHERE scope_id = ? ORDER BY detected_at DESC').all(scopeId) as any[]).map(rowToChange);
    }
    return (db.query('SELECT * FROM discovery_changes ORDER BY detected_at DESC').all() as any[]).map(rowToChange);
  },

  create(data: Partial<DiscoveryChangeRow> & { path: string }): DiscoveryChangeRow {
    const id = randomUUID();
    const now = new Date().toISOString();
    db.query(`
      INSERT INTO discovery_changes (id, scope_id, path, change_type, detail, detected_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, data.scopeId || null, data.path, data.changeType || 'modified', data.detail || '', data.detectedAt || now);
    return { id, scopeId: data.scopeId || null, path: data.path, changeType: data.changeType || 'modified', detail: data.detail || '', detectedAt: data.detectedAt || now };
  },

  delete(id: string): boolean {
    return db.query('DELETE FROM discovery_changes WHERE id = ?').run(id).changes > 0;
  },
};
