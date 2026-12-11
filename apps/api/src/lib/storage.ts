import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
};
