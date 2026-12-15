import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

function getWorkspaceRoot(): string {
  let curr = import.meta.dir;
  while (curr !== '/' && dirname(curr) !== curr) {
    if (existsSync(join(curr, 'apps')) && existsSync(join(curr, 'packages'))) {
      return curr;
    }
    curr = dirname(curr);
  }
  return process.cwd();
}

const root = getWorkspaceRoot();
const DATA_ROOT = process.env.DATA_DIR
  ? resolve(process.cwd(), process.env.DATA_DIR)
  : join(root, 'data');

export const storage = {
  getRoot(): string {
    return DATA_ROOT;
  },

  getRunDir(runId: string): string {
    const dir = join(DATA_ROOT, 'runs', runId);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    return dir;
  },

  getStepsDir(runId: string): string {
    const dir = join(this.getRunDir(runId), 'steps');
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    return dir;
  },

  getStepScreenshotPath(runId: string, stepNumber: number): string {
    const padded = String(stepNumber).padStart(3, '0');
    return join(this.getStepsDir(runId), `${padded}.png`);
  },

  getStepScreenshotRelative(runId: string, stepNumber: number): string {
    const padded = String(stepNumber).padStart(3, '0');
    return `steps/${padded}.png`;
  },

  getRegressionSpecPath(runId: string): string {
    return join(this.getRunDir(runId), 'regression.spec.ts');
  },

  getTracePath(runId: string): string {
    return join(this.getRunDir(runId), 'trace.zip');
  },

  getVideoDir(runId: string): string {
    const dir = join(this.getRunDir(runId), 'videos');
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    return dir;
  },

  getVideoPath(runId: string): string {
    return join(this.getRunDir(runId), 'video.webm');
  },

  getExcelReportPath(runId: string): string {
    return join(this.getRunDir(runId), 'report.xls');
  },

  getPdfReportPath(runId: string): string {
    return join(this.getRunDir(runId), 'report.pdf');
  },

  saveExcelReport(runId: string, xmlContent: string): string {
    const filePath = this.getExcelReportPath(runId);
    writeFileSync(filePath, xmlContent, 'utf-8');
    return filePath;
  },

  findRecordedVideoPath(runId: string): string | null {
    const primary = this.getVideoPath(runId);
    if (existsSync(primary)) return primary;

    const videoDir = join(this.getRunDir(runId), 'videos');
    if (existsSync(videoDir)) {
      const files = readdirSync(videoDir).filter((f) => f.endsWith('.webm'));
      if (files.length > 0) {
        return join(videoDir, files[0]);
      }
    }
    return null;
  },

  getMinimalSpecPath(runId: string): string {
    return join(this.getRunDir(runId), 'minimal-repro.spec.ts');
  },

  saveRegressionSpec(runId: string, content: string): string {
    const filePath = this.getRegressionSpecPath(runId);
    writeFileSync(filePath, content, 'utf-8');
    return filePath;
  },

  saveMinimalSpec(runId: string, content: string): string {
    const filePath = this.getMinimalSpecPath(runId);
    writeFileSync(filePath, content, 'utf-8');
    return filePath;
  },

  getPublicArtifactUrl(runId: string, relativePath: string): string {
    return `/runs/${runId}/artifacts/${relativePath}`;
  },

  deleteRunDir(runId: string): void {
    const dir = join(DATA_ROOT, 'runs', runId);
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  },

  clearAllRunsDir(): void {
    const runsDir = join(DATA_ROOT, 'runs');
    if (existsSync(runsDir)) {
      rmSync(runsDir, { recursive: true, force: true });
      mkdirSync(runsDir, { recursive: true });
    }
  },

  /**
   * Automatic artifact retention cleanup: deletes run directories older than
   * `maxAgeDays` or exceeding `maxRunsToKeep` (newest kept), skipping `activeRunIds`.
   */
  cleanupOldArtifacts(options: {
    maxAgeDays?: number;
    maxRunsToKeep?: number;
    activeRunIds?: Set<string>;
  } = {}): { removedIds: string[]; keptCount: number } {
    const runsDir = join(DATA_ROOT, 'runs');
    if (!existsSync(runsDir)) {
      return { removedIds: [], keptCount: 0 };
    }

    const maxAgeDays = options.maxAgeDays ?? (Number(process.env.ARTIFACT_RETENTION_DAYS) || 14);
    const maxRunsToKeep = options.maxRunsToKeep ?? (Number(process.env.ARTIFACT_MAX_RUNS) || 100);
    const activeRunIds = options.activeRunIds || new Set<string>();
    const cutoffMs = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;

    const entries = readdirSync(runsDir)
      .map((name) => {
        const fullPath = join(runsDir, name);
        try {
          const st = statSync(fullPath);
          return st.isDirectory() ? { id: name, fullPath, mtimeMs: st.mtimeMs } : null;
        } catch {
          return null;
        }
      })
      .filter((e): e is { id: string; fullPath: string; mtimeMs: number } => e !== null)
      .sort((a, b) => b.mtimeMs - a.mtimeMs); // newest first

    const removedIds: string[] = [];
    let keptCount = 0;

    entries.forEach((entry, index) => {
      if (activeRunIds.has(entry.id)) {
        keptCount++;
        return;
      }
      const isExpired = entry.mtimeMs < cutoffMs;
      const exceedsQuota = index >= maxRunsToKeep;
      if (isExpired || exceedsQuota) {
        rmSync(entry.fullPath, { recursive: true, force: true });
        removedIds.push(entry.id);
      } else {
        keptCount++;
      }
    });

    return { removedIds, keptCount };
  },
};
