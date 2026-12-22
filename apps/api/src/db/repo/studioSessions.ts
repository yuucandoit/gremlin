import { db } from '../client';

export interface StudioSessionRecord {
  id: string;
  url: string;
  prompt: string;
  viewport: 'desktop' | 'tablet' | 'mobile';
  status: 'generating' | 'ready' | 'failed';
  scripts: any[];
  messages: any[];
  lastRunId: string | null;
  createdAt: string;
  updatedAt: string;
}

function mapRow(row: any): StudioSessionRecord {
  let scripts: any[] = [];
  let messages: any[] = [];
  try {
    scripts = JSON.parse(row.scripts_json || '[]');
  } catch {}
  try {
    messages = JSON.parse(row.messages_json || '[]');
  } catch {}

  return {
    id: row.id,
    url: row.url,
    prompt: row.prompt,
    viewport: (row.viewport || 'desktop') as 'desktop' | 'tablet' | 'mobile',
    status: (row.status || 'ready') as 'generating' | 'ready' | 'failed',
    scripts,
    messages,
    lastRunId: row.last_run_id || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const studioSessionsRepo = {
  create(input: {
    id: string;
    url: string;
    prompt: string;
    viewport?: 'desktop' | 'tablet' | 'mobile';
    status?: 'generating' | 'ready' | 'failed';
    scripts?: any[];
    messages?: any[];
  }): StudioSessionRecord {
    db.prepare(`
      INSERT INTO studio_sessions (id, url, prompt, viewport, status, scripts_json, messages_json, created_at, updated_at)
      VALUES ($id, $url, $prompt, $viewport, $status, $scriptsJson, $messagesJson, datetime('now'), datetime('now'))
    `).run({
      $id: input.id,
      $url: input.url,
      $prompt: input.prompt,
      $viewport: input.viewport || 'desktop',
      $status: input.status || 'generating',
      $scriptsJson: JSON.stringify(input.scripts || []),
      $messagesJson: JSON.stringify(input.messages || []),
    });
    return this.getById(input.id)!;
  },

  getById(id: string): StudioSessionRecord | null {
    const row = db.prepare(`SELECT * FROM studio_sessions WHERE id = $id`).get({ $id: id }) as any;
    return row ? mapRow(row) : null;
  },

  list(limit = 30): StudioSessionRecord[] {
    const rows = db
      .prepare(`SELECT * FROM studio_sessions ORDER BY updated_at DESC, created_at DESC LIMIT $limit`)
      .all({ $limit: limit }) as any[];
    return rows.map(mapRow);
  },

  update(
    id: string,
    patch: {
      status?: 'generating' | 'ready' | 'failed';
      scripts?: any[];
      messages?: any[];
      lastRunId?: string | null;
      viewport?: 'desktop' | 'tablet' | 'mobile';
    }
  ): StudioSessionRecord | null {
    const existing = this.getById(id);
    if (!existing) return null;

    db.prepare(`
      UPDATE studio_sessions
      SET status = $status,
          viewport = $viewport,
          scripts_json = $scriptsJson,
          messages_json = $messagesJson,
          last_run_id = $lastRunId,
          updated_at = datetime('now')
      WHERE id = $id
    `).run({
      $id: id,
      $status: patch.status ?? existing.status,
      $viewport: patch.viewport ?? existing.viewport,
      $scriptsJson: JSON.stringify(patch.scripts ?? existing.scripts),
      $messagesJson: JSON.stringify(patch.messages ?? existing.messages),
      $lastRunId: patch.lastRunId !== undefined ? patch.lastRunId : existing.lastRunId,
    });

    return this.getById(id);
  },
};
