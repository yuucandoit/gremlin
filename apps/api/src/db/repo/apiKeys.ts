import { db } from '../client';

export interface ApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  createdByUserId: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export const DEFAULT_API_KEY_SCOPES = [
  'tests:generate',
  'runs:write',
  'runs:read',
  'reports:read',
  'projects:read',
  'projects:write',
];

export function hashApiKey(rawKey: string): string {
  const hasher = new Bun.CryptoHasher('sha256');
  hasher.update(rawKey);
  return hasher.digest('hex');
}

function mapApiKey(row: any): ApiKeyRecord {
  let scopes: string[] = [];
  try {
    scopes = JSON.parse(row.scopes_json || '[]');
  } catch {
    scopes = [];
  }
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.key_prefix,
    scopes,
    createdByUserId: row.created_by_user_id ?? null,
    lastUsedAt: row.last_used_at ?? null,
    revokedAt: row.revoked_at ?? null,
    createdAt: row.created_at,
  };
}

export const apiKeysRepo = {
  list(): ApiKeyRecord[] {
    const rows = db
      .query('SELECT * FROM api_keys ORDER BY created_at DESC')
      .all();
    return rows.map(mapApiKey);
  },

  getById(id: string): ApiKeyRecord | null {
    const row = db.query('SELECT * FROM api_keys WHERE id = ?').get(id);
    return row ? mapApiKey(row) : null;
  },

  create(input: {
    name: string;
    scopes?: string[];
    createdByUserId?: string | null;
  }): { record: ApiKeyRecord; rawKey: string } {
    const id = crypto.randomUUID();
    const randomPart = `${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const rawKey = `grm_live_${randomPart}`;
    const keyPrefix = `${rawKey.slice(0, 16)}...`;
    const keyHash = hashApiKey(rawKey);
    const scopes = input.scopes && input.scopes.length > 0 ? input.scopes : DEFAULT_API_KEY_SCOPES;
    const now = new Date().toISOString();

    db.query(
      `INSERT INTO api_keys (id, name, key_prefix, key_hash, scopes_json, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, input.name.trim(), keyPrefix, keyHash, JSON.stringify(scopes), input.createdByUserId ?? null, now);

    return {
      record: this.getById(id)!,
      rawKey,
    };
  },

  verify(rawKey: string, requiredScope?: string): ApiKeyRecord | null {
    if (!rawKey || !rawKey.startsWith('grm_')) return null;
    const keyHash = hashApiKey(rawKey.trim());
    const row = db
      .query('SELECT * FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL')
      .get(keyHash);
    if (!row) return null;

    const record = mapApiKey(row);
    if (
      requiredScope &&
      !record.scopes.includes('*') &&
      !record.scopes.includes(requiredScope)
    ) {
      return null;
    }

    const now = new Date().toISOString();
    db.query('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(now, record.id);
    record.lastUsedAt = now;
    return record;
  },

  revoke(id: string): boolean {
    const now = new Date().toISOString();
    const res = db
      .query('UPDATE api_keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
      .run(now, id);
    return res.changes > 0;
  },

  delete(id: string): boolean {
    const res = db.query('DELETE FROM api_keys WHERE id = ?').run(id);
    return res.changes > 0;
  },
};
