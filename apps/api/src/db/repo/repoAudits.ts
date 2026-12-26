import { db } from '../client';

export interface RepoAuditFinding {
  id: string;
  ruleId: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  category: string;
  file: string;
  line: number;
  snippet: string;
  explanation: string;
  suggestedFix: string;
}

export interface RepoDismissedFinding {
  ruleId: string;
  file: string;
  line: number;
  reason: string;
}

export interface RepoAdvisory {
  title: string;
  area: string;
  recommendation: string;
}

export interface RepoCheckSummaryItem {
  ruleId: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'PASS' | 'FAIL';
  failCount: number;
}

export interface RepoRouteEndpoint {
  method: string;
  path: string;
  file: string;
  line: number;
}

export interface RepoFolderStat {
  path: string;
  files: number;
}

export interface RepoStructureInfo {
  rootDirs: string[];
  folderStats: RepoFolderStat[];
  routes: RepoRouteEndpoint[];
  apiFiles: string[];
  routeFiles: string[];
  extensions: Record<string, number>;
}

export interface RepoAuditRecord {
  id: string;
  projectId: string;
  projectName: string;
  repoUrl: string;
  branch: string;
  auditScope: string;
  status: 'running' | 'completed' | 'failed';
  techStack: string[];
  structure: RepoStructureInfo;
  findings: RepoAuditFinding[];
  dismissed: RepoDismissedFinding[];
  advisories: RepoAdvisory[];
  checksSummary: RepoCheckSummaryItem[];
  summary: string | null;
  securityScore: number;
  filesScanned: number;
  totalFiles: number;
  aiVerified: boolean;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

function mapRow(row: any): RepoAuditRecord {
  let techStack: string[] = [];
  let structure: Partial<RepoStructureInfo> = {};
  let findings: RepoAuditFinding[] = [];
  let dismissed: RepoDismissedFinding[] = [];
  let advisories: RepoAdvisory[] = [];
  let checksSummary: RepoCheckSummaryItem[] = [];
  try {
    techStack = JSON.parse(row.tech_stack_json || '[]');
  } catch {}
  try {
    structure = JSON.parse(row.structure_json || '{}');
  } catch {}
  try {
    findings = JSON.parse(row.findings_json || '[]');
  } catch {}
  try {
    dismissed = JSON.parse(row.dismissed_json || '[]');
  } catch {}
  try {
    advisories = JSON.parse(row.advisories_json || '[]');
  } catch {}
  try {
    checksSummary = JSON.parse(row.checks_summary_json || '[]');
  } catch {}

  return {
    id: row.id,
    projectId: row.project_id,
    projectName: row.project_name,
    repoUrl: row.repo_url,
    branch: row.branch || 'main',
    auditScope: row.audit_scope || 'full',
    status: (row.status || 'running') as 'running' | 'completed' | 'failed',
    techStack,
    structure: {
      rootDirs: structure.rootDirs || [],
      folderStats: structure.folderStats || [],
      routes: structure.routes || [],
      apiFiles: structure.apiFiles || [],
      routeFiles: structure.routeFiles || [],
      extensions: structure.extensions || {},
    },
    findings,
    dismissed,
    advisories,
    checksSummary,
    summary: row.summary || null,
    securityScore: Number(row.security_score ?? 100),
    filesScanned: Number(row.files_scanned ?? 0),
    totalFiles: Number(row.total_files ?? row.files_scanned ?? 0),
    aiVerified: Boolean(row.ai_verified),
    error: row.error || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const repoAuditsRepo = {
  create(input: {
    id: string;
    projectId: string;
    projectName: string;
    repoUrl: string;
    branch?: string;
    auditScope?: string;
  }): RepoAuditRecord {
    db.prepare(`
      INSERT INTO repo_audits (id, project_id, project_name, repo_url, branch, audit_scope, status, created_at, updated_at)
      VALUES ($id, $projectId, $projectName, $repoUrl, $branch, $auditScope, 'running', datetime('now'), datetime('now'))
    `).run({
      $id: input.id,
      $projectId: input.projectId,
      $projectName: input.projectName,
      $repoUrl: input.repoUrl,
      $branch: input.branch || 'main',
      $auditScope: input.auditScope || 'full',
    });
    return this.getById(input.id)!;
  },

  getById(id: string): RepoAuditRecord | null {
    const row = db.prepare(`SELECT * FROM repo_audits WHERE id = $id`).get({ $id: id }) as any;
    return row ? mapRow(row) : null;
  },

  list(projectId?: string, limit = 40): RepoAuditRecord[] {
    if (projectId) {
      const rows = db
        .prepare(`SELECT * FROM repo_audits WHERE project_id = $projectId ORDER BY created_at DESC LIMIT $limit`)
        .all({ $projectId: projectId, $limit: limit }) as any[];
      return rows.map(mapRow);
    }
    const rows = db
      .prepare(`SELECT * FROM repo_audits ORDER BY created_at DESC LIMIT $limit`)
      .all({ $limit: limit }) as any[];
    return rows.map(mapRow);
  },

  update(
    id: string,
    patch: {
      status?: 'running' | 'completed' | 'failed';
      techStack?: string[];
      structure?: RepoStructureInfo;
      findings?: RepoAuditFinding[];
      dismissed?: RepoDismissedFinding[];
      advisories?: RepoAdvisory[];
      checksSummary?: RepoCheckSummaryItem[];
      summary?: string | null;
      securityScore?: number;
      filesScanned?: number;
      totalFiles?: number;
      aiVerified?: boolean;
      error?: string | null;
    }
  ): RepoAuditRecord | null {
    const existing = this.getById(id);
    if (!existing) return null;

    db.prepare(`
      UPDATE repo_audits
      SET status = $status,
          tech_stack_json = $techStackJson,
          structure_json = $structureJson,
          findings_json = $findingsJson,
          dismissed_json = $dismissedJson,
          advisories_json = $advisoriesJson,
          checks_summary_json = $checksSummaryJson,
          summary = $summary,
          security_score = $securityScore,
          files_scanned = $filesScanned,
          total_files = $totalFiles,
          ai_verified = $aiVerified,
          error = $error,
          updated_at = datetime('now')
      WHERE id = $id
    `).run({
      $id: id,
      $status: patch.status ?? existing.status,
      $techStackJson: JSON.stringify(patch.techStack ?? existing.techStack),
      $structureJson: JSON.stringify(patch.structure ?? existing.structure),
      $findingsJson: JSON.stringify(patch.findings ?? existing.findings),
      $dismissedJson: JSON.stringify(patch.dismissed ?? existing.dismissed),
      $advisoriesJson: JSON.stringify(patch.advisories ?? existing.advisories),
      $checksSummaryJson: JSON.stringify(patch.checksSummary ?? existing.checksSummary),
      $summary: patch.summary !== undefined ? patch.summary : existing.summary,
      $securityScore: patch.securityScore ?? existing.securityScore,
      $filesScanned: patch.filesScanned ?? existing.filesScanned,
      $totalFiles: patch.totalFiles ?? existing.totalFiles,
      $aiVerified: (patch.aiVerified ?? existing.aiVerified) ? 1 : 0,
      $error: patch.error !== undefined ? patch.error : existing.error,
    });

    return this.getById(id);
  },

  delete(id: string): boolean {
    const res = db.prepare(`DELETE FROM repo_audits WHERE id = $id`).run({ $id: id });
    return res.changes > 0;
  },
};
