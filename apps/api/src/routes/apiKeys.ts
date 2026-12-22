import { Elysia } from 'elysia';
import { apiKeysRepo, DEFAULT_API_KEY_SCOPES } from '../db/repo/apiKeys';
import { requireAuth } from '../middleware/requireAuth';

export const apiKeysRoutes = new Elysia({ prefix: '/api-keys' })
  .get('/', ({ headers, set }) => {
    const user = requireAuth(headers as any, set);
    if (!user) return { error: 'Unauthorized' };
    return {
      keys: apiKeysRepo.list(),
      availableScopes: DEFAULT_API_KEY_SCOPES,
    };
  })

  .post('/', ({ headers, body, set }) => {
    const user = requireAuth(headers as any, set);
    if (!user) return { error: 'Unauthorized' };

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
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { revoked: apiKeysRepo.revoke(params.id) };
  })

  .delete('/:id', ({ headers, params, set }) => {
    if (!requireAuth(headers as any, set)) return { error: 'Unauthorized' };
    return { deleted: apiKeysRepo.delete(params.id) };
  });
