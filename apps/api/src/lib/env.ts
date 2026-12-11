import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

let loaded = false;

/**
 * Loads the monorepo root `.env` file into `process.env` even when `apps/api`
 * is started with `--cwd apps/api` (where Bun only auto-loads `apps/api/.env`).
 * Never overwrites variables that are already set in the shell environment.
 */
export function loadRootEnv(): void {
  if (loaded) return;
  loaded = true;

  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '../../.env'),
    resolve(dirname(import.meta.dir), '../../.env'),
    resolve(dirname(import.meta.dir), '../../../.env'),
  ];

  for (const envPath of candidates) {
    if (!existsSync(envPath)) continue;
    try {
      const content = readFileSync(envPath, 'utf-8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx === -1) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (key && (process.env[key] === undefined || process.env[key] === '')) {
          process.env[key] = val;
        }
      }
      return;
    } catch {
      // try next candidate
    }
  }
}
