import { authSessionsRepo } from '../db/repo/users';

/**
 * Extract auth token from Authorization header or gremlin_token cookie.
 */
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

/**
 * Elysia-compatible auth guard. Use as beforeHandle or inside route handlers.
 *
 * Returns the authenticated user or sets 401 and returns an error object.
 *
 * Usage inside a route handler:
 *   const user = requireAuth(headers, set);
 *   if (!user) return { error: 'Unauthorized' };
 */
export function requireAuth(
  headers: Record<string, string | undefined>,
  set: { status: number },
): ReturnType<typeof authSessionsRepo.validate> | null {
  const token = extractToken(headers);
  if (!token) {
    set.status = 401;
    return null;
  }
  const user = authSessionsRepo.validate(token);
  if (!user) {
    set.status = 401;
    return null;
  }
  return user;
}
