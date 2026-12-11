import { Elysia } from 'elysia';
import { apiKeysRepo, DEFAULT_API_KEY_SCOPES } from '../db/repo/apiKeys';
import { authSessionsRepo } from '../db/repo/users';

function getSessionUser(headers: Record<string, string | undefined>) {
  const authHeader = headers['authorization'] || headers['Authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    return authSessionsRepo.validate(token);
  }
  const cookieHeader = headers['cookie'] || headers['Cookie'];
  if (cookieHeader) {
    const match = cookieHeader.match(/(?:^|;\s*)gremlin_token=([^;]+)/);
    if (match?.[1]) return authSessionsRepo.validate(decodeURIComponent(match[1]));
  }
  return null;
}

export const apiKeysRoutes = new Elysia({ prefix: '/api-keys' })
  .get('/', ({ headers, set }) => {
    const user = getSessionUser(headers);
    if (!user) {
      set.status = 401;
      return { error: 'Unauthorized: login ke Gremlin Dashboard diperlukan.' };
    }
    return {
      keys: apiKeysRepo.list(),
      availableScopes: DEFAULT_API_KEY_SCOPES,
    };
  })

  .post('/', ({ headers, body, set }) => {
    const user = getSessionUser(headers);
    if (!user) {
      set.status = 401;
      return { error: 'Unauthorized: login ke Gremlin Dashboard diperlukan.' };
    }

    const { name, scopes } = (body as any) || {};
    if (!name || !String(name).trim()) {
      set.status = 400;
      return { error: 'Nama API Key wajib diisi (mis. Telegram QA Bot).' };
    }

    const created = apiKeysRepo.create({
      name: String(name),
      scopes: Array.isArray(scopes) && scopes.length > 0 ? scopes : DEFAULT_API_KEY_SCOPES,
      createdByUserId: user.id,
    });

    return {
      apiKey: created.record,
      rawKey: created.rawKey,
      notice: 'Simpan API Key ini sekarang — key asli tidak dapat ditampilkan ulang setelah ditutup.',
    };
  })

  .post('/:id/revoke', ({ headers, params, set }) => {
    const user = getSessionUser(headers);
    if (!user) {
      set.status = 401;
      return { error: 'Unauthorized' };
    }
    return { revoked: apiKeysRepo.revoke(params.id) };
  })

  .delete('/:id', ({ headers, params, set }) => {
    const user = getSessionUser(headers);
    if (!user) {
      set.status = 401;
      return { error: 'Unauthorized' };
    }
    return { deleted: apiKeysRepo.delete(params.id) };
  });
