import { runsRepo } from '../db/repo/runs';
import { eventBus } from './events';

type RunHandler = (runId: string) => Promise<void>;

class RunQueue {
  private queue: string[] = [];
  private activeRuns = new Set<string>();
  private concurrency = Math.max(1, Math.min(8, Number(process.env.MAX_CONCURRENT_RUNS) || 2));
  private handler: RunHandler | null = null;
  private activeSlots = 0;
  private slotWaiters: (() => void)[] = [];

  getConcurrency(): number {
    return this.concurrency;
  }

  /**
   * Acquires a browser execution slot (used by Data-Driven runner so heavy
   * project executions respect the same RAM/CPU concurrency budget).
   */
  async withBrowserSlot<T>(fn: () => Promise<T>): Promise<T> {
    while (this.activeRuns.size + this.activeSlots >= this.concurrency) {
      await new Promise<void>((resolve) => this.slotWaiters.push(resolve));
    }
    this.activeSlots++;
    try {
      return await fn();
    } finally {
      this.activeSlots--;
      const next = this.slotWaiters.shift();
      if (next) next();
      this.processNext();
    }
  }

  setHandler(handler: RunHandler): void {
    this.handler = handler;
  }

  enqueue(runId: string): void {
    if (this.activeRuns.has(runId) || this.queue.includes(runId)) {
      return;
    }
    this.queue.push(runId);
    this.processNext();
  }

  private async processNext(): Promise<void> {
    if (this.activeRuns.size + this.activeSlots >= this.concurrency) {
      return;
    }

    const runId = this.queue.shift();
    if (!runId) return;

    if (!this.handler) {
      console.warn('[RunQueue] No handler registered for run:', runId);
      return;
    }

    this.activeRuns.add(runId);

    try {
      runsRepo.updateStatus(runId, 'running');
      const run = runsRepo.getById(runId);
      if (run) {
        eventBus.emitRunEvent({
          type: 'run:started',
          runId,
          timestamp: new Date().toISOString(),
          data: { run },
        });
      }

      await this.handler(runId);
    } catch (err: any) {
      console.error(`[RunQueue] Run ${runId} execution failed:`, err);
      runsRepo.updateStatus(runId, 'failed', err?.message || 'Unknown agent execution error');
      eventBus.emitRunEvent({
        type: 'run:failed',
        runId,
        timestamp: new Date().toISOString(),
        data: { runId, error: err?.message || 'Run failed unexpectedly' },
      });
    } finally {
      this.activeRuns.delete(runId);
      // Trigger next job in queue
      this.processNext();
    }
  }

  isProcessing(runId: string): boolean {
    return this.activeRuns.has(runId);
  }

  getActiveCount(): number {
    return this.activeRuns.size;
  }

  getQueueLength(): number {
    return this.queue.length;
  }
}

export const runQueue = new RunQueue();
