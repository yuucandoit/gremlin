import { Elysia } from 'elysia';
import { db } from '../db/client';

/**
 * Test/dev utility endpoints.
 * Blocked when NODE_ENV=production to prevent accidental data loss.
 */
function guardNonProduction(set: any): boolean {
  if (process.env.NODE_ENV === 'production') {
    set.status = 403;
    return false;
  }
  return true;
}

export const testRoutes = new Elysia({ prefix: '/test' })

  /* POST /test/reset-scope-data — wipe all scope-related tables for clean E2E runs */
  .post('/reset-scope-data', ({ set }) => {
    if (!guardNonProduction(set)) {
      return { error: 'Not available in production' };
    }

    const tables = [
      'scope_test_cases',
      'scope_bugs',
      'discovery_pages',
      'discovery_changes',
      'scopes',
    ];

    const deleted: Record<string, number> = {};
    for (const table of tables) {
      try {
        const result = db.query(`DELETE FROM ${table}`).run();
        deleted[table] = result.changes;
      } catch {
        deleted[table] = 0;
      }
    }

    return { ok: true, deleted };
  })

  /* POST /test/reset-all — wipe all user-generated data (not system tables) */
  .post('/reset-all', ({ set }) => {
    if (!guardNonProduction(set)) {
      return { error: 'Not available in production' };
    }

    const tables = [
      // scope/governance data
      'scope_test_cases',
      'scope_bugs',
      'discovery_pages',
      'discovery_changes',
      'scopes',
      // runs & related
      'finding_occurrences',
      'finding_ledger',
      'findings',
      'signals',
      'steps',
      'run_events',
      'scenarios',
      'runs',
      // project hierarchy
      'test_suite_cases',
      'test_suites',
      'test_cases',
      'datasets',
      'test_objects',
      'heal_audit_logs',
      'env_profiles',
      'projects',
      // api keys (not users — keep default admin)
      'api_keys',
    ];

    const deleted: Record<string, number> = {};
    for (const table of tables) {
      try {
        const result = db.query(`DELETE FROM ${table}`).run();
        deleted[table] = result.changes;
      } catch {
        deleted[table] = 0;
      }
    }

    return { ok: true, deleted };
  });
