import { Elysia } from 'elysia';
import { authSessionsRepo, usersRepo } from '../db/repo/users';

function extractToken(headers: Record<string, string | undefined>): string | null {
  const authHeader = headers['authorization'] || headers['Authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = headers['cookie'] || headers['Cookie'];
  if (cookieHeader) {
    const match = cookieHeader.match(/(?:^|;\s*)gremlin_token=([^;]+)/);
    if (match?.[1]) return decodeURIComponent(match[1]);
  }
  return null;
}

export const authRoutes = new Elysia({ prefix: '/auth' })
  .post('/login', async ({ body, set }) => {
    const { email, password } = (body as any) || {};
    if (!email || !password) {
      set.status = 400;
      return { error: 'Email dan password wajib diisi.' };
    }

    await usersRepo.ensureDefaultAdmin();

    const user = usersRepo.findByEmail(email);
    if (!user) {
      set.status = 401;
      return { error: 'Email atau password salah.' };
    }

    const valid = await Bun.password.verify(password, user.passwordHash);
    if (!valid) {
      set.status = 401;
      return { error: 'Email atau password salah.' };
    }

    const session = authSessionsRepo.create(user.id);
    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  })

  .post('/register', async ({ body, set }) => {
    const { email, name, password } = (body as any) || {};
    if (!email || !password || !name) {
      set.status = 400;
      return { error: 'Nama, email, dan password wajib diisi.' };
    }
    if (String(password).length < 6) {
      set.status = 400;
      return { error: 'Password minimal 6 karakter.' };
    }

    const existing = usersRepo.findByEmail(email);
    if (existing) {
      set.status = 409;
      return { error: 'Email sudah terdaftar. Silakan login.' };
    }

    const user = await usersRepo.create({ email, name, password });
    const session = authSessionsRepo.create(user.id);

    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user,
    };
  })

  .get('/me', ({ headers, set }) => {
    const token = extractToken(headers);
    if (!token) {
      set.status = 401;
      return { authenticated: false, error: 'Unauthorized' };
    }

    const user = authSessionsRepo.validate(token);
    if (!user) {
      set.status = 401;
      return { authenticated: false, error: 'Sesi tidak valid atau kedaluwarsa' };
    }

    return { authenticated: true, user };
  })

  .post('/logout', ({ headers }) => {
    const token = extractToken(headers);
    if (token) {
      authSessionsRepo.revoke(token);
    }
    return { success: true };
  });
