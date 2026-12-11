import { db } from '../client';

export interface GremlinUser {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: string;
}

function mapUser(row: any): GremlinUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: row.created_at,
  };
}

export const usersRepo = {
  count(): number {
    const row = db.query('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    return row?.cnt || 0;
  },

  findByEmail(email: string): (GremlinUser & { passwordHash: string }) | null {
    const row = db
      .query('SELECT * FROM users WHERE LOWER(email) = LOWER(?)')
      .get(email.trim()) as any;
    if (!row) return null;
    return {
      ...mapUser(row),
      passwordHash: row.password_hash,
    };
  },

  findById(id: string): GremlinUser | null {
    const row = db.query('SELECT * FROM users WHERE id = ?').get(id);
    return row ? mapUser(row) : null;
  },

  async create(input: {
    email: string;
    name: string;
    password: string;
    role?: string;
  }): Promise<GremlinUser> {
    const id = crypto.randomUUID();
    const passwordHash = await Bun.password.hash(input.password);
    const now = new Date().toISOString();
    db.query(
      `INSERT INTO users (id, email, name, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, input.email.trim().toLowerCase(), input.name.trim(), passwordHash, input.role || 'member', now);
    return this.findById(id)!;
  },

  async ensureDefaultAdmin(): Promise<void> {
    if (this.count() > 0) return;
    const email = process.env.GREMLIN_ADMIN_EMAIL || 'admin@gremlin.local';
    const password = process.env.GREMLIN_ADMIN_PASSWORD || 'gremlin123';
    await this.create({
      email,
      name: 'Gremlin Admin',
      password,
      role: 'admin',
    });
    console.log(`[Auth] Seeded default Gremlin admin account: ${email}`);
  },
};

export const authSessionsRepo = {
  create(userId: string, ttlDays = 7): { token: string; expiresAt: string } {
    const token = `${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '')}`;
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
    db.query(
      `INSERT INTO auth_sessions (token, user_id, expires_at) VALUES (?, ?, ?)`
    ).run(token, userId, expiresAt);
    return { token, expiresAt };
  },

  validate(token: string): GremlinUser | null {
    if (!token) return null;
    const row = db
      .query(
        `SELECT u.*, s.expires_at
         FROM auth_sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token) as any;

    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      this.revoke(token);
      return null;
    }
    return mapUser(row);
  },

  revoke(token: string): void {
    db.query('DELETE FROM auth_sessions WHERE token = ?').run(token);
  },
};
