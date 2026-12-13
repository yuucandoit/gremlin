import type {
  Dataset,
  DatasetFormat,
  EnvProfile,
  Project,
  SelfHealEvent,
  TestCase,
  TestCaseMode,
  TestCaseStep,
  TestObject,
  TestObjectAttributes,
  TestSuite,
} from '@gremlin/shared';
import { db } from '../client';

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function parseCsvRows(csvText: string): Record<string, string>[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = splitLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) row[h] = values[idx] ?? '';
    });
    return row;
  });
}

// ============================================================
// Projects Repo
// ============================================================
function mapProject(row: any): Project {
  return {
    id: row.id,
    name: row.name,
    baseUrl: row.base_url,
    description: row.description ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const projectsRepo = {
  list(): Project[] {
    const rows = db.query('SELECT * FROM projects ORDER BY updated_at DESC').all();
    return rows.map(mapProject);
  },

  getById(id: string): Project | null {
    const row = db.query('SELECT * FROM projects WHERE id = ?').get(id);
    return row ? mapProject(row) : null;
  },

  create(input: { id?: string; name: string; baseUrl: string; description?: string }): Project {
    const id = input.id || crypto.randomUUID();
    const now = new Date().toISOString();
    db.query(
      `INSERT INTO projects (id, name, base_url, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, input.name, input.baseUrl, input.description ?? null, now, now);

    // Create default 'local' environment profile automatically
    envProfilesRepo.create({
      projectId: id,
      name: 'default',
      baseUrl: input.baseUrl,
      variables: {},
      isDefault: true,
    });

    return this.getById(id)!;
  },

  update(id: string, patch: { name?: string; baseUrl?: string; description?: string }): Project | null {
    const existing = this.getById(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    db.query(
      `UPDATE projects SET name = ?, base_url = ?, description = ?, updated_at = ? WHERE id = ?`
    ).run(
      patch.name ?? existing.name,
      patch.baseUrl ?? existing.baseUrl,
      patch.description !== undefined ? patch.description : existing.description ?? null,
      now,
      id
    );
    return this.getById(id);
  },

  delete(id: string): boolean {
    const res = db.query('DELETE FROM projects WHERE id = ?').run(id);
    return res.changes > 0;
  },
};

// ============================================================
// Environment Profiles Repo
// ============================================================
function mapEnvProfile(row: any): EnvProfile {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    baseUrl: row.base_url,
    variables: parseJson<Record<string, string>>(row.variables_json, {}),
    isDefault: Boolean(row.is_default),
  };
}

export const envProfilesRepo = {
  listByProject(projectId: string): EnvProfile[] {
    const rows = db
      .query('SELECT * FROM env_profiles WHERE project_id = ? ORDER BY is_default DESC, name ASC')
      .all(projectId);
    return rows.map(mapEnvProfile);
  },

  getById(id: string): EnvProfile | null {
    const row = db.query('SELECT * FROM env_profiles WHERE id = ?').get(id);
    return row ? mapEnvProfile(row) : null;
  },

  create(input: {
    id?: string;
    projectId: string;
    name: string;
    baseUrl: string;
    variables?: Record<string, string>;
    isDefault?: boolean;
  }): EnvProfile {
    const id = input.id || crypto.randomUUID();
    if (input.isDefault) {
      db.query('UPDATE env_profiles SET is_default = 0 WHERE project_id = ?').run(input.projectId);
    }
    db.query(
      `INSERT INTO env_profiles (id, project_id, name, base_url, variables_json, is_default)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.projectId,
      input.name,
      input.baseUrl,
      JSON.stringify(input.variables || {}),
      input.isDefault ? 1 : 0
    );
    return this.getById(id)!;
  },

  update(
    id: string,
    patch: { name?: string; baseUrl?: string; variables?: Record<string, string>; isDefault?: boolean }
  ): EnvProfile | null {
    const existing = this.getById(id);
    if (!existing) return null;
    if (patch.isDefault) {
      db.query('UPDATE env_profiles SET is_default = 0 WHERE project_id = ?').run(existing.projectId);
    }
    db.query(
      `UPDATE env_profiles SET name = ?, base_url = ?, variables_json = ?, is_default = ? WHERE id = ?`
    ).run(
      patch.name ?? existing.name,
      patch.baseUrl ?? existing.baseUrl,
      JSON.stringify(patch.variables ?? existing.variables),
      patch.isDefault !== undefined ? (patch.isDefault ? 1 : 0) : existing.isDefault ? 1 : 0,
      id
    );
    return this.getById(id);
  },

  delete(id: string): boolean {
    const res = db.query('DELETE FROM env_profiles WHERE id = ?').run(id);
    return res.changes > 0;
  },
};

// ============================================================
// Object Repository (Self-Healing Locators)
// ============================================================
function mapTestObject(row: any): TestObject {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    pageRoute: row.page_route ?? null,
    primarySelector: row.primary_selector,
    fallbackSelectors: parseJson<string[]>(row.fallback_selectors_json, []),
    attributes: parseJson<TestObjectAttributes>(row.attributes_json, {}),
    lastHealedAt: row.last_healed_at ?? null,
  };
}

export const testObjectsRepo = {
  listByProject(projectId: string): TestObject[] {
    const rows = db.query('SELECT * FROM test_objects WHERE project_id = ? ORDER BY name ASC').all(projectId);
    return rows.map(mapTestObject);
  },

  getById(id: string): TestObject | null {
    const row = db.query('SELECT * FROM test_objects WHERE id = ?').get(id);
    return row ? mapTestObject(row) : null;
  },

  create(input: {
    id?: string;
    projectId: string;
    name: string;
    pageRoute?: string;
    primarySelector: string;
    fallbackSelectors?: string[];
    attributes?: TestObjectAttributes;
  }): TestObject {
    const id = input.id || crypto.randomUUID();
    db.query(
      `INSERT INTO test_objects (id, project_id, name, page_route, primary_selector, fallback_selectors_json, attributes_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.projectId,
      input.name,
      input.pageRoute ?? null,
      input.primarySelector,
      JSON.stringify(input.fallbackSelectors || []),
      JSON.stringify(input.attributes || {})
    );
    return this.getById(id)!;
  },

  update(
    id: string,
    patch: {
      name?: string;
      pageRoute?: string | null;
      primarySelector?: string;
      fallbackSelectors?: string[];
      attributes?: TestObjectAttributes;
    }
  ): TestObject | null {
    const existing = this.getById(id);
    if (!existing) return null;
    db.query(
      `UPDATE test_objects
       SET name = ?, page_route = ?, primary_selector = ?, fallback_selectors_json = ?, attributes_json = ?
       WHERE id = ?`
    ).run(
      patch.name ?? existing.name,
      patch.pageRoute !== undefined ? patch.pageRoute : existing.pageRoute ?? null,
      patch.primarySelector ?? existing.primarySelector,
      JSON.stringify(patch.fallbackSelectors ?? existing.fallbackSelectors),
      JSON.stringify(patch.attributes ?? existing.attributes),
      id
    );
    return this.getById(id);
  },

  recordHeal(
    id: string,
    newPrimarySelector: string,
    strategy: 'fallback' | 'heuristic' = 'fallback'
  ): TestObject | null {
    const existing = this.getById(id);
    if (!existing) return null;

    // Keep previous primary selector in fallback list so no history is lost
    const fallbacks = Array.from(
      new Set([existing.primarySelector, ...existing.fallbackSelectors].filter((s) => s !== newPrimarySelector))
    );
    const now = new Date().toISOString();
    db.query(
      `UPDATE test_objects
       SET primary_selector = ?, fallback_selectors_json = ?, last_healed_at = ?
       WHERE id = ?`
    ).run(newPrimarySelector, JSON.stringify(fallbacks), now, id);

    // Persist audit log so engineers can review selector drift vs real UI bug
    db.query(
      `INSERT INTO heal_audit_logs (id, project_id, object_id, object_name, original_selector, new_selector, strategy, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      existing.projectId,
      existing.id,
      existing.name,
      existing.primarySelector,
      newPrimarySelector,
      strategy,
      now
    );

    return this.getById(id);
  },

  listHealLogs(projectId: string, limit = 50): SelfHealEvent[] {
    const rows = db
      .query(
        `SELECT * FROM heal_audit_logs WHERE project_id = ? ORDER BY created_at DESC LIMIT ?`
      )
      .all(projectId, limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      projectId: r.project_id,
      objectId: r.object_id ?? null,
      objectName: r.object_name ?? null,
      originalSelector: r.original_selector,
      newSelector: r.new_selector,
      strategy: r.strategy,
      createdAt: r.created_at,
    }));
  },

  delete(id: string): boolean {
    const res = db.query('DELETE FROM test_objects WHERE id = ?').run(id);
    return res.changes > 0;
  },
};

// ============================================================
// Datasets Repo (Data-Driven CSV / JSON)
// ============================================================
function mapDataset(row: any): Dataset {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    format: row.format as DatasetFormat,
    rows: parseJson<Record<string, string | number | boolean>[]>(row.rows_json, []),
    createdAt: row.created_at,
  };
}

export const datasetsRepo = {
  listByProject(projectId: string): Dataset[] {
    const rows = db.query('SELECT * FROM datasets WHERE project_id = ? ORDER BY created_at DESC').all(projectId);
    return rows.map(mapDataset);
  },

  getById(id: string): Dataset | null {
    const row = db.query('SELECT * FROM datasets WHERE id = ?').get(id);
    return row ? mapDataset(row) : null;
  },

  create(input: {
    id?: string;
    projectId: string;
    name: string;
    format: DatasetFormat;
    rows?: Record<string, string | number | boolean>[];
    rawContent?: string;
  }): Dataset {
    const id = input.id || crypto.randomUUID();
    let parsedRows = input.rows || [];

    if (!parsedRows.length && input.rawContent) {
      if (input.format === 'csv') {
        parsedRows = parseCsvRows(input.rawContent);
      } else {
        const parsed = JSON.parse(input.rawContent);
        parsedRows = Array.isArray(parsed) ? parsed : [parsed];
      }
    }

    const now = new Date().toISOString();
    db.query(
      `INSERT INTO datasets (id, project_id, name, format, rows_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, input.projectId, input.name, input.format, JSON.stringify(parsedRows), now);

    return this.getById(id)!;
  },

  delete(id: string): boolean {
    const res = db.query('DELETE FROM datasets WHERE id = ?').run(id);
    return res.changes > 0;
  },
};

// ============================================================
// Test Cases Repo
// ============================================================
function mapTestCase(row: any): TestCase {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    mode: row.mode as TestCaseMode,
    steps: parseJson<TestCaseStep[]>(row.steps_json, []),
    playwrightCode: row.playwright_code ?? null,
    datasetId: row.dataset_id ?? null,
    tags: parseJson<string[]>(row.tags_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const testCasesRepo = {
  listByProject(projectId: string): TestCase[] {
    const rows = db
      .query('SELECT * FROM test_cases WHERE project_id = ? ORDER BY updated_at DESC')
      .all(projectId);
    return rows.map(mapTestCase);
  },

  getById(id: string): TestCase | null {
    const row = db.query('SELECT * FROM test_cases WHERE id = ?').get(id);
    return row ? mapTestCase(row) : null;
  },

  create(input: {
    id?: string;
    projectId: string;
    title: string;
    mode?: TestCaseMode;
    steps?: TestCaseStep[];
    playwrightCode?: string | null;
    datasetId?: string | null;
    tags?: string[];
  }): TestCase {
    const id = input.id || crypto.randomUUID();
    const now = new Date().toISOString();
    db.query(
      `INSERT INTO test_cases (id, project_id, title, mode, steps_json, playwright_code, dataset_id, tags_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.projectId,
      input.title,
      input.mode || 'hybrid',
      JSON.stringify(input.steps || []),
      input.playwrightCode ?? null,
      input.datasetId ?? null,
      JSON.stringify(input.tags || []),
      now,
      now
    );
    return this.getById(id)!;
  },

  update(
    id: string,
    patch: {
      title?: string;
      mode?: TestCaseMode;
      steps?: TestCaseStep[];
      playwrightCode?: string | null;
      datasetId?: string | null;
      tags?: string[];
    }
  ): TestCase | null {
    const existing = this.getById(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    db.query(
      `UPDATE test_cases
       SET title = ?, mode = ?, steps_json = ?, playwright_code = ?, dataset_id = ?, tags_json = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      patch.title ?? existing.title,
      patch.mode ?? existing.mode,
      JSON.stringify(patch.steps ?? existing.steps),
      patch.playwrightCode !== undefined ? patch.playwrightCode : existing.playwrightCode ?? null,
      patch.datasetId !== undefined ? patch.datasetId : existing.datasetId ?? null,
      JSON.stringify(patch.tags ?? existing.tags),
      now,
      id
    );
    return this.getById(id);
  },

  delete(id: string): boolean {
    const res = db.query('DELETE FROM test_cases WHERE id = ?').run(id);
    return res.changes > 0;
  },
};

// ============================================================
// Test Suites Repo
// ============================================================
function mapTestSuite(row: any): TestSuite {
  const caseRows = db
    .query('SELECT test_case_id FROM test_suite_cases WHERE suite_id = ? ORDER BY order_idx ASC')
    .all(row.id) as { test_case_id: string }[];

  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    envProfileId: row.env_profile_id ?? null,
    browserMatrix: parseJson<string[]>(row.browser_matrix_json, ['chromium']),
    testCaseIds: caseRows.map((c) => c.test_case_id),
    createdAt: row.created_at,
  };
}

export const testSuitesRepo = {
  listByProject(projectId: string): TestSuite[] {
    const rows = db
      .query('SELECT * FROM test_suites WHERE project_id = ? ORDER BY created_at DESC')
      .all(projectId);
    return rows.map(mapTestSuite);
  },

  getById(id: string): TestSuite | null {
    const row = db.query('SELECT * FROM test_suites WHERE id = ?').get(id);
    return row ? mapTestSuite(row) : null;
  },

  create(input: {
    id?: string;
    projectId: string;
    name: string;
    envProfileId?: string | null;
    browserMatrix?: string[];
    testCaseIds?: string[];
  }): TestSuite {
    const id = input.id || crypto.randomUUID();
    const now = new Date().toISOString();
    db.query(
      `INSERT INTO test_suites (id, project_id, name, env_profile_id, browser_matrix_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.projectId,
      input.name,
      input.envProfileId ?? null,
      JSON.stringify(input.browserMatrix || ['chromium']),
      now
    );

    if (input.testCaseIds?.length) {
      this.setCases(id, input.testCaseIds);
    }

    return this.getById(id)!;
  },

  setCases(suiteId: string, testCaseIds: string[]): void {
    db.query('DELETE FROM test_suite_cases WHERE suite_id = ?').run(suiteId);
    const stmt = db.query(
      'INSERT INTO test_suite_cases (suite_id, test_case_id, order_idx) VALUES (?, ?, ?)'
    );
    testCaseIds.forEach((tcId, idx) => {
      stmt.run(suiteId, tcId, idx);
    });
  },

  update(
    id: string,
    patch: { name?: string; envProfileId?: string | null; browserMatrix?: string[]; testCaseIds?: string[] }
  ): TestSuite | null {
    const existing = this.getById(id);
    if (!existing) return null;
    db.query(
      `UPDATE test_suites SET name = ?, env_profile_id = ?, browser_matrix_json = ? WHERE id = ?`
    ).run(
      patch.name ?? existing.name,
      patch.envProfileId !== undefined ? patch.envProfileId : existing.envProfileId ?? null,
      JSON.stringify(patch.browserMatrix ?? existing.browserMatrix),
      id
    );
    if (patch.testCaseIds !== undefined) {
      this.setCases(id, patch.testCaseIds);
    }
    return this.getById(id);
  },

  delete(id: string): boolean {
    const res = db.query('DELETE FROM test_suites WHERE id = ?').run(id);
    return res.changes > 0;
  },
};
