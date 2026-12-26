import { loadRootEnv } from './lib/env';
loadRootEnv();

import cors from '@elysiajs/cors';
import { Elysia } from 'elysia';
import { runAgentLoop } from './agent/loop';
import { PERSONAS } from './agent/personas';
import { runMigrations } from './db/migrate';
import { runQueue } from './lib/queue';
import { storage } from './lib/storage';
import { llmClient } from './llm/client';
import { apiKeysRoutes } from './routes/apiKeys';
import { authRoutes } from './routes/auth';
import { eventsRoutes } from './routes/events';
import { openApiRoutes } from './routes/openApi';
import { usersRepo } from './db/repo/users';
import { manualRoutes } from './routes/manual';
import { projectsRoutes } from './routes/projects';
import { repoAuditRoutes } from './routes/repoAudit';
import { reportRoutes } from './routes/report';
import { runsRoutes } from './routes/runs';
import { verifyRoutes } from './routes/verify';
import { ledgerRoutes } from './routes/ledger';
import { scopeRoutes } from './routes/scopeRoutes';
import { studioRoutes } from './routes/studio';
import { testRoutes } from './routes/testUtils';

// 1. Initialize SQLite tables & default admin user
runMigrations();
usersRepo.ensureDefaultAdmin().catch(() => {});

// 1b. Run automatic artifact retention cleanup (skip during test runs)
if (process.env.NODE_ENV !== 'test') {
  const cleaned = storage.cleanupOldArtifacts();
  if (cleaned.removedIds.length > 0) {
    console.log(`[Storage] Cleaned ${cleaned.removedIds.length} expired run artifact dir(s).`);
  }
  const cleanupTimer = setInterval(() => {
    storage.cleanupOldArtifacts();
  }, 6 * 60 * 60 * 1000);
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();
}

// 2. Wire queue worker to agent execution loop
runQueue.setHandler(async (runId: string) => {
  await runAgentLoop(runId);
});

// 3. Assemble Elysia Application
const port = Number(process.env.PORT) || 3001;

const app = new Elysia()
  .use(
    cors({
      origin: true,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    })
  )
  .get('/health', () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'gremlin-api',
    ai: {
      enabled: llmClient.hasLLMConfigured(),
      model: llmClient.getModelName(),
    },
  }))
  .get('/personas', () => Object.values(PERSONAS))
  .use(authRoutes)
  .use(apiKeysRoutes)
  .use(openApiRoutes)
  .use(runsRoutes)
  .use(projectsRoutes)
  .use(repoAuditRoutes)
  .use(verifyRoutes)
  .use(manualRoutes)
  .use(eventsRoutes)
  .use(reportRoutes)
  .use(ledgerRoutes)
  .use(scopeRoutes)
  .use(studioRoutes)
  .use(testRoutes)
  .listen(port);

console.log(` Gremlin API running on http://localhost:${port}`);

export type App = typeof app;
export { app };
