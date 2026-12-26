import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, extname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import {
  repoAuditsRepo,
  type RepoAdvisory,
  type RepoAuditFinding,
  type RepoAuditRecord,
  type RepoCheckSummaryItem,
  type RepoDismissedFinding,
  type RepoFolderStat,
  type RepoRouteEndpoint,
  type RepoStructureInfo,
} from '../db/repo/repoAudits';
import { llmClient } from '../llm/client';

const execFileAsync = promisify(execFile);

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  '.next',
  'dist',
  'build',
  'out',
  'vendor',
  '.venv',
  'venv',
  '__pycache__',
  'coverage',
  '.turbo',
  'storage',
]);

const ALLOWED_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.php',
  '.py',
  '.go',
  '.rs',
  '.rb',
  '.java',
  '.cs',
  '.svelte',
  '.vue',
  '.env',
  '.json',
  '.yaml',
  '.yml',
  '.sql',
  '.toml',
]);

interface StaticRule {
  ruleId: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  category: 'secrets' | 'owasp';
  pattern: RegExp;
  explanation: string;
  defaultFix: string;
}

export const STATIC_RULES: StaticRule[] = [
  {
    ruleId: 'SECRET_AWS_KEY',
    title: 'Hardcoded AWS Access Key',
    severity: 'CRITICAL',
    category: 'secrets',
    pattern: /\bAKIA[0-9A-Z]{16}\b/,
    explanation: 'AWS Access Key ID ditemukan langsung di dalam kode sumber dan berisiko dieksploitasi jika repo bocor.',
    defaultFix: 'Pindahkan key ke environment variable (`process.env.AWS_ACCESS_KEY_ID`) dan segera rotate key di AWS IAM.',
  },
  {
    ruleId: 'SECRET_TOKEN_LITERAL',
    title: 'Hardcoded API Key / Private Token',
    severity: 'CRITICAL',
    category: 'secrets',
    pattern: /\b(sk-[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{25,}|xox[baprs]-[a-zA-Z0-9-]{15,}|-----BEGIN (RSA |EC )?PRIVATE KEY-----)\b/,
    explanation: 'Token rahasia atau private key tertulis langsung di kode sumber.',
    defaultFix: 'Simpan credential di `.env` (jangan di-commit) dan baca lewat `process.env` / `env()`.',
  },
  {
    ruleId: 'SECRET_HARDCODED_CREDENTIAL',
    title: 'Hardcoded Password / JWT Secret',
    severity: 'HIGH',
    category: 'secrets',
    pattern: /(jwt[_-]?secret|db[_-]?password|api[_-]?secret|secret[_-]?key)\s*[:=]\s*['"][^'"]{8,}['"]/i,
    explanation: 'Secret atau password sensitif di-hardcode sebagai string literal.',
    defaultFix: 'Ganti dengan `process.env.JWT_SECRET` (atau `config(...)`) dan validasi keberadaannya saat startup.',
  },
  {
    ruleId: 'SQL_INJECTION_RISK',
    title: 'Potential SQL Injection (Raw Query Interpolation)',
    severity: 'HIGH',
    category: 'owasp',
    pattern: /(DB::raw\s*\(|whereRaw\s*\(|query\s*\(\s*`[^`]*\$\{|execute\s*\(\s*`[^`]*\$\{)/,
    explanation: 'Query SQL dibangun dengan interpolasi string atau `raw()` tanpa parameter binding.',
    defaultFix: 'Gunakan prepared statement / parameterized binding (`?` atau `$param`) alih-alih string interpolation.',
  },
  {
    ruleId: 'COMMAND_INJECTION_RISK',
    title: 'Potential Command / Code Injection (`eval` / `exec`)',
    severity: 'CRITICAL',
    category: 'owasp',
    pattern: /(?<![.\w])(?:shell_exec|passthru|eval)\s*\(|child_process.*\bexec\s*\(/,
    explanation: 'Eksekusi perintah shell atau `eval()` berisiko Remote Code Execution (RCE) bila menerima input user.',
    defaultFix: 'Gunakan `execFile` / `subprocess.run([...], shell=False)` dengan argumen array dan hindari `eval()`.',
  },
  {
    ruleId: 'XSS_UNSAFE_HTML',
    title: 'Potential Cross-Site Scripting (Unsafe HTML Render)',
    severity: 'HIGH',
    category: 'owasp',
    pattern: /(dangerouslySetInnerHTML|\.innerHTML\s*=|\{!!\s*\$|v-html\s*=)/,
    explanation: 'Merender HTML mentah tanpa sanitasi memungkinkan serangan Stored/Reflected XSS.',
    defaultFix: 'Gunakan binding teks biasa atau sanitasi terlebih dahulu dengan library seperti `DOMPurify.sanitize(...)`.',
  },
  {
    ruleId: 'CORS_WILDCARD',
    title: 'Permissive CORS Configuration (`*`)',
    severity: 'MEDIUM',
    category: 'owasp',
    pattern: /(Access-Control-Allow-Origin['":\s]+\*|origin:\s*['"]\*['"])/,
    explanation: 'Konfigurasi CORS mengizinkan semua origin (`*`), membuka akses lintas-domain yang terlalu luas.',
    defaultFix: 'Batasi `origin` hanya ke daftar domain frontend resmi melalui environment variable.',
  },
  {
    ruleId: 'WEAK_CRYPTO_MD5_SHA1',
    title: 'Weak Hash Algorithm (`MD5` / `SHA1`)',
    severity: 'MEDIUM',
    category: 'owasp',
    pattern: /\b(md5|sha1)\s*\(|createHash\s*\(\s*['"](md5|sha1)['"]\s*\)/i,
    explanation: 'Algoritma MD5/SHA1 sudah usang dan rentan collision untuk hashing password atau token.',
    defaultFix: 'Gunakan `bcrypt` / `argon2` untuk password, dan `SHA-256` untuk checksum/signature.',
  },
  {
    ruleId: 'PATH_TRAVERSAL_RISK',
    title: 'Potential Path Traversal (Unsanitized File Read)',
    severity: 'HIGH',
    category: 'owasp',
    pattern: /(readFile|readFileSync|createReadStream|file_get_contents|sendFile)\s*\([^)]*(req\.(query|params|body)|\$_GET|\$_POST|params\.)/,
    explanation: 'Membaca file langsung dari input user tanpa normalisasi path memungkinkan attacker mengakses file sensitif (`../../.env`).',
    defaultFix: 'Gunakan `path.basename()` atau validasi `path.resolve(baseDir, input).startsWith(baseDir)` sebelum membaca file.',
  },
  {
    ruleId: 'SSRF_RISK',
    title: 'Potential SSRF (Server-Side Fetch with User Input)',
    severity: 'HIGH',
    category: 'owasp',
    pattern: /\b(fetch|axios\.(get|post|request)|http\.get)\s*\(\s*(req\.(query|params|body)|body\.|query\.)/,
    explanation: 'Server melakukan HTTP request ke URL yang berasal langsung dari input user, berisiko SSRF ke jaringan internal.',
    defaultFix: 'Validasi URL terhadap allowlist host resmi dan blokir IP privat (`127.0.0.1`, `169.254.169.254`, `10.x.x.x`).',
  },
];

function injectTokenIntoHttpsUrl(repoUrl: string, token?: string): string {
  if (!token?.trim()) return repoUrl;
  try {
    const u = new URL(repoUrl);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      u.username = 'oauth2';
      u.password = token.trim();
      return u.toString();
    }
  } catch {}
  return repoUrl;
}

function isConfigOrNonSourceFile(relPath: string): boolean {
  const name = basename(relPath).toLowerCase();
  if (
    name.endsWith('.json') ||
    name.endsWith('.d.ts') ||
    name.endsWith('.md') ||
    name.endsWith('.lock') ||
    name.endsWith('.yaml') ||
    name.endsWith('.yml') ||
    name.includes('.config.') ||
    name.startsWith('.env') ||
    name.startsWith('tsconfig')
  ) {
    return true;
  }
  return false;
}

/**
 * Scans root and monorepo sub-manifests (apps/*, services/*, packages/*, etc.) + dominant file extensions.
 */
function detectTechStack(
  rootDir: string,
  files: string[],
  extensions: Record<string, number>
): string[] {
  const stack = new Set<string>();

  const parsePackageJson = (pkgPath: string) => {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps.next) stack.add('Next.js');
      if (deps.react) stack.add('React');
      if (deps.svelte || deps['@sveltejs/kit']) stack.add('Svelte');
      if (deps.vue || deps.nuxt) stack.add('Vue');
      if (deps.elysia) stack.add('ElysiaJS');
      if (deps.hono) stack.add('Hono');
      if (deps.express) stack.add('Express');
      if (deps['drizzle-orm']) stack.add('Drizzle ORM');
      if (deps['@prisma/client'] || deps.prisma) stack.add('Prisma');
      if (deps.playwright || deps['@playwright/test']) stack.add('Playwright');
      if (deps.tailwindcss) stack.add('Tailwind CSS');
      if (deps.typescript) stack.add('TypeScript');
    } catch {}
  };

  const parseRequirements = (reqPath: string) => {
    try {
      const txt = readFileSync(reqPath, 'utf-8').toLowerCase();
      stack.add('Python');
      if (txt.includes('fastapi')) stack.add('FastAPI');
      if (txt.includes('flask')) stack.add('Flask');
      if (txt.includes('django')) stack.add('Django');
      if (txt.includes('torch') || txt.includes('transformers') || txt.includes('sentence-transformers')) {
        stack.add('PyTorch / AI');
      }
    } catch {}
  };

  const parseComposer = (compPath: string) => {
    try {
      const comp = JSON.parse(readFileSync(compPath, 'utf-8'));
      const req = { ...(comp.require || {}), ...(comp['require-dev'] || {}) };
      if (req['laravel/framework']) stack.add('Laravel');
      else stack.add('PHP');
    } catch {
      stack.add('PHP');
    }
  };

  for (const fullPath of files) {
    const name = basename(fullPath).toLowerCase();
    if (name === 'package.json') parsePackageJson(fullPath);
    else if (name === 'requirements.txt' || name === 'pyproject.toml') parseRequirements(fullPath);
    else if (name === 'composer.json') parseComposer(fullPath);
    else if (name === 'go.mod') stack.add('Go');
    else if (name === 'cargo.toml') stack.add('Rust');
  }

  if (existsSync(join(rootDir, 'bun.lock')) || existsSync(join(rootDir, 'bun.lockb'))) stack.add('Bun');
  if (existsSync(join(rootDir, 'Dockerfile')) || existsSync(join(rootDir, 'docker-compose.yml'))) {
    stack.add('Docker');
  }

  // Dominant languages from file extensions
  if ((extensions['.ts'] || 0) + (extensions['.tsx'] || 0) > 0) stack.add('TypeScript');
  if ((extensions['.js'] || 0) + (extensions['.jsx'] || 0) > 2) stack.add('JavaScript');
  if ((extensions['.py'] || 0) > 0) stack.add('Python');
  if ((extensions['.php'] || 0) > 0) stack.add('PHP');
  if ((extensions['.go'] || 0) > 0) stack.add('Go');
  if ((extensions['.rs'] || 0) > 0) stack.add('Rust');

  return Array.from(stack);
}

/**
 * Extracts real HTTP endpoints `{ method, path, file, line }` from source files
 * (supporting multi-line Prettier formatting, router prefixes, and Next.js App Router `route.ts`),
 * and separates controller/route files without regex matches into `apiFiles`.
 */
function extractRoutesFromFiles(
  rootDir: string,
  files: string[]
): { routes: RepoRouteEndpoint[]; apiFiles: string[] } {
  const routes: RepoRouteEndpoint[] = [];
  const apiFiles: string[] = [];
  const seenRoutes = new Set<string>();

  const elysiaExpressRegex = /\.(get|post|put|patch|delete|all)\(\s*['"`]([^'"`\s]*)['"`]/g;
  const pythonRouteRegex = /@(?:app|router)\.(get|post|put|patch|delete)\(\s*['"]([^'"]*)['"]/g;
  const laravelRouteRegex = /Route::(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g;
  const nextRouteHandlerRegex = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g;

  const lineOfIndex = (text: string, idx: number): number => {
    let line = 1;
    for (let i = 0; i < idx; i++) {
      if (text.charCodeAt(i) === 10) line++;
    }
    return line;
  };

  const joinPrefix = (prefix: string, subPath: string): string => {
    const cleanPrefix = prefix ? (prefix.startsWith('/') ? prefix : `/${prefix}`).replace(/\/+$/, '') : '';
    const cleanSub = subPath ? (subPath.startsWith('/') ? subPath : `/${subPath}`) : '/';
    if (!cleanPrefix) return cleanSub;
    if (cleanSub === '/') return cleanPrefix || '/';
    return `${cleanPrefix}${cleanSub}`;
  };

  for (const fullPath of files) {
    const rel = relative(rootDir, fullPath).replace(/\\/g, '/');
    if (isConfigOrNonSourceFile(rel)) continue;
    if (/\.(test|spec)\.(ts|tsx|js|jsx|py)$/i.test(rel)) continue;

    let content = '';
    try {
      content = readFileSync(fullPath, 'utf-8');
    } catch {
      continue;
    }

    let matchedInFile = 0;

    // 1. Next.js App Router API routes (e.g. src/app/api/users/route.ts)
    const nextMatch = rel.match(/(?:^|\/)app\/(.+)\/route\.(ts|tsx|js|jsx)$/);
    if (nextMatch) {
      const apiPath = `/${nextMatch[1]}`;
      nextRouteHandlerRegex.lastIndex = 0;
      let nm: RegExpExecArray | null;
      while ((nm = nextRouteHandlerRegex.exec(content)) !== null) {
        const method = nm[1].toUpperCase();
        const key = `${method}:${apiPath}:${rel}`;
        if (seenRoutes.has(key)) continue;
        seenRoutes.add(key);
        matchedInFile++;
        if (routes.length < 200) {
          routes.push({
            method,
            path: apiPath,
            file: rel,
            line: lineOfIndex(content, nm.index),
          });
        }
      }
    }

    // 2. Detect router-level prefix (Elysia prefix: '/...', FastAPI APIRouter(prefix='/...'))
    const prefixMatch =
      content.match(/new\s+Elysia\(\s*\{[^}]*prefix:\s*['"`]([^'"`]+)['"`]/) ||
      content.match(/APIRouter\([^)]*prefix\s*=\s*['"]([^'"]+)['"]/);
    const filePrefix = prefixMatch ? prefixMatch[1] : '';

    // 3. Full-content multi-line regexes
    for (const regex of [elysiaExpressRegex, pythonRouteRegex, laravelRouteRegex]) {
      regex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(content)) !== null) {
        const method = m[1].toUpperCase();
        const rawPath = m[2];
        if (rawPath && !rawPath.startsWith('/') && !filePrefix) continue;
        const fullRoutePath = joinPrefix(filePrefix, rawPath || '/');
        const key = `${method}:${fullRoutePath}:${rel}`;
        if (seenRoutes.has(key)) continue;
        seenRoutes.add(key);
        matchedInFile++;
        if (routes.length < 200) {
          routes.push({
            method,
            path: fullRoutePath,
            file: rel,
            line: lineOfIndex(content, m.index),
          });
        }
      }
    }

    if (matchedInFile === 0 && /(routes?|controllers?|endpoints?|api)\//i.test(rel)) {
      if (apiFiles.length < 25) apiFiles.push(rel);
    }
  }

  return { routes, apiFiles };
}

function collectFiles(rootDir: string, maxFiles = 500): {
  files: string[];
  totalFiles: number;
  rootDirs: string[];
  folderStats: RepoFolderStat[];
  extensions: Record<string, number>;
} {
  const files: string[] = [];
  let totalFiles = 0;
  const extensions: Record<string, number> = {};
  const rootDirs: string[] = [];
  const twoLevelCounts = new Map<string, number>();

  try {
    for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
        rootDirs.push(entry.name);
      }
    }
  } catch {}

  const walk = (dir: string) => {
    let entries: any[] = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) continue;

      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }

      if (/\.(min\.js|min\.css|bundle\.js|map)$/i.test(entry.name)) continue;
      const ext = extname(entry.name).toLowerCase();
      const lowerName = entry.name.toLowerCase();
      const isManifest =
        lowerName === 'requirements.txt' ||
        lowerName === 'go.mod' ||
        lowerName === 'cargo.toml' ||
        lowerName === 'dockerfile' ||
        lowerName === '.env.example';
      if (!ALLOWED_EXTS.has(ext) && !isManifest) continue;

      try {
        const st = statSync(fullPath);
        if (st.size > 200_000) continue;
      } catch {
        continue;
      }

      totalFiles++;
      const rel = relative(rootDir, fullPath);
      const parts = rel.split('/');
      if (parts.length >= 3) {
        const key = `${parts[0]}/${parts[1]}`;
        twoLevelCounts.set(key, (twoLevelCounts.get(key) || 0) + 1);
      } else if (parts.length === 2) {
        twoLevelCounts.set(parts[0], (twoLevelCounts.get(parts[0]) || 0) + 1);
      }

      if (files.length >= maxFiles) continue;
      files.push(fullPath);
      extensions[ext || 'other'] = (extensions[ext || 'other'] || 0) + 1;
    }
  };

  walk(rootDir);

  const folderStats: RepoFolderStat[] = Array.from(twoLevelCounts.entries())
    .map(([path, count]) => ({ path, files: count }))
    .sort((a, b) => b.files - a.files)
    .slice(0, 20);

  return {
    files,
    totalFiles,
    rootDirs: rootDirs.slice(0, 25),
    folderStats,
    extensions,
  };
}

function runStaticRules(
  rootDir: string,
  files: string[],
  auditScope: string
): RepoAuditFinding[] {
  if (auditScope === 'structure') return [];

  const activeRules = STATIC_RULES.filter((r) => {
    if (auditScope === 'secrets') return r.category === 'secrets';
    if (auditScope === 'owasp') return r.category === 'owasp';
    return true;
  });

  const findings: RepoAuditFinding[] = [];
  const seen = new Set<string>();

  for (const filePath of files) {
    if (findings.length >= 40) break;
    const rel = relative(rootDir, filePath);
    if (/\.(test|spec)\.(ts|tsx|js|jsx|py)$/i.test(rel)) continue;

    let content = '';
    try {
      content = readFileSync(filePath, 'utf-8');
    } catch {
      continue;
    }

    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i];
      if (!lineText || lineText.length > 500) continue;

      for (const rule of activeRules) {
        if (rule.pattern.test(lineText)) {
          const dedupKey = `${rule.ruleId}:${rel}:${i + 1}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);

          const start = Math.max(0, i - 2);
          const end = Math.min(lines.length, i + 3);
          const snippet = lines.slice(start, end).join('\n');

          findings.push({
            id: `f-${findings.length + 1}`,
            ruleId: rule.ruleId,
            title: rule.title,
            severity: rule.severity,
            category: rule.category,
            file: rel,
            line: i + 1,
            snippet,
            explanation: rule.explanation,
            suggestedFix: rule.defaultFix,
          });
        }
      }
    }
  }

  return findings;
}

function buildChecksSummary(findings: RepoAuditFinding[]): RepoCheckSummaryItem[] {
  return STATIC_RULES.map((rule) => {
    const count = findings.filter((f) => f.ruleId === rule.ruleId).length;
    return {
      ruleId: rule.ruleId,
      title: rule.title,
      severity: rule.severity,
      status: count === 0 ? 'PASS' : 'FAIL',
      failCount: count,
    };
  });
}

export function getScoreBreakdown(findings: RepoAuditFinding[]): {
  baseScore: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  criticalPenalty: number;
  highPenalty: number;
  mediumPenalty: number;
  lowPenalty: number;
  capApplied: number | null;
  finalScore: number;
  reasonText: string;
} {
  let criticalCount = 0;
  let highCount = 0;
  let mediumCount = 0;
  let lowCount = 0;

  for (const f of findings) {
    if (f.severity === 'CRITICAL') criticalCount++;
    else if (f.severity === 'HIGH') highCount++;
    else if (f.severity === 'MEDIUM') mediumCount++;
    else lowCount++;
  }

  const criticalPenalty = criticalCount * 20;
  const highPenalty = highCount * 10;
  const mediumPenalty = Math.min(25, mediumCount * 5);
  const lowPenalty = Math.min(10, lowCount * 2);

  let raw = 100 - criticalPenalty - highPenalty - mediumPenalty - lowPenalty;
  let capApplied: number | null = null;
  if (criticalCount > 0 && raw > 49) {
    raw = 49;
    capApplied = 49;
  } else if (criticalCount === 0 && highCount > 0 && raw > 79) {
    raw = 79;
    capApplied = 79;
  }

  const finalScore = Math.max(0, Math.min(100, raw));
  const reasonText =
    findings.length === 0
      ? 'Tidak ada temuan kerentanan aktif dari 10 aturan static scanner & validasi AI sehingga skor penuh 100/100.'
      : capApplied === 49
        ? `Ditemukan ${criticalCount} temuan CRITICAL — skor otomatis dikunci maksimal 49/100 (Merah).`
        : capApplied === 79
          ? `Ditemukan ${highCount} temuan HIGH — skor otomatis dikunci maksimal 79/100 (Kuning/Amber).`
          : `Skor 100 dikurangi total penalti ${criticalPenalty + highPenalty + mediumPenalty + lowPenalty} poin dari ${findings.length} temuan aktif.`;

  return {
    baseScore: 100,
    criticalCount,
    highCount,
    mediumCount,
    lowCount,
    criticalPenalty,
    highPenalty,
    mediumPenalty,
    lowPenalty,
    capApplied,
    finalScore,
    reasonText,
  };
}

export function computeSecurityScore(findings: RepoAuditFinding[]): number {
  return getScoreBreakdown(findings).finalScore;
}

export async function runRepoAuditJob(params: {
  auditId: string;
  repoUrl: string;
  branch?: string;
  auditScope?: string;
  token?: string;
}): Promise<void> {
  const { auditId, repoUrl, branch = 'main', auditScope = 'full', token } = params;
  const trimmed = repoUrl.trim();
  const isLocalPath = trimmed.startsWith('/') || trimmed.startsWith('file://');
  const tmpCloneDir = `/tmp/gremlin-repo-audit-${auditId}`;

  try {
    let targetDir = tmpCloneDir;
    if (isLocalPath) {
      targetDir = trimmed.startsWith('file://') ? new URL(trimmed).pathname : trimmed;
      if (!existsSync(targetDir)) {
        throw new Error(`Direktori lokal tidak ditemukan: ${targetDir}`);
      }
    } else {
      mkdirSync(tmpCloneDir, { recursive: true });
      const cloneUrl = injectTokenIntoHttpsUrl(trimmed, token);
      const args = ['clone', '--depth', '1', '--single-branch'];
      if (branch && branch !== 'auto') {
        args.push('--branch', branch);
      }
      args.push(cloneUrl, tmpCloneDir);

      try {
        await execFileAsync('git', args, {
          timeout: 35_000,
          env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        });
      } catch (cloneErr: any) {
        if (branch && branch !== 'auto') {
          rmSync(tmpCloneDir, { recursive: true, force: true });
          mkdirSync(tmpCloneDir, { recursive: true });
          await execFileAsync('git', ['clone', '--depth', '1', cloneUrl, tmpCloneDir], {
            timeout: 35_000,
            env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
          });
        } else {
          throw cloneErr;
        }
      }
    }

    const { files, totalFiles, rootDirs, folderStats, extensions } = collectFiles(targetDir);
    const techStack = detectTechStack(targetDir, files, extensions);
    const { routes, apiFiles } = extractRoutesFromFiles(targetDir, files);
    const structure: RepoStructureInfo = {
      rootDirs,
      folderStats,
      routes,
      apiFiles,
      routeFiles: apiFiles,
      extensions,
    };

    let findings = runStaticRules(targetDir, files, auditScope);
    let dismissed: RepoDismissedFinding[] = [];
    let advisories: RepoAdvisory[] = [];
    let aiVerified = false;

    let summary = `Ditemukan ${files.length} dari ${totalFiles} file sumber (${techStack.join(', ') || 'Generic'}) dengan ${findings.length} temuan awal.`;

    if (llmClient.hasLLMConfigured()) {
      const sys = `You are a Senior Application Security & Code Quality Auditor.
Review the repository summary and static candidate findings.
Return STRICT RAW JSON ONLY (no markdown fences):
{
  "summary": "Ringkasan audit arsitektur & keamanan dalam Bahasa Indonesia (2-3 kalimat).",
  "findings": [
    {
      "id": "f-1",
      "valid": true,
      "severity": "CRITICAL|HIGH|MEDIUM|LOW",
      "explanation": "Penjelasan singkat risiko nyata",
      "suggestedFix": "Contoh kode perbaikan (Before -> After) yang aman"
    }
  ],
  "dismissed": [
    {
      "ruleId": "COMMAND_INJECTION_RISK",
      "file": "services/worker-ai/embedder.py",
      "line": 42,
      "reason": "Alasan singkat mengapa ini bukan kerentanan langsung (false positive)"
    }
  ],
  "advisories": [
    {
      "title": "Pin revisi model & matikan remote code",
      "area": "services/worker-ai/embedder.py",
      "recommendation": "Gunakan revision commit hash spesifik dan trust_remote_code=False"
    }
  ]
}`;
      const compactFindings = findings.slice(0, 12).map((f) => ({
        id: f.id,
        ruleId: f.ruleId,
        file: f.file,
        line: f.line,
        severity: f.severity,
        snippet: f.snippet.slice(0, 400),
      }));
      const usr = `Repo: ${trimmed}
Tech Stack: ${techStack.join(', ') || 'Unknown'}
2-Level Folders: ${folderStats.slice(0, 12).map((d) => `${d.path} (${d.files})`).join(', ')}
Extracted Endpoints (${routes.length}): ${routes.slice(0, 12).map((r) => `${r.method} ${r.path}`).join(', ')}
Candidate Findings (${compactFindings.length}):
${JSON.stringify(compactFindings)}`;

      const raw = await llmClient.generateRawText(sys, usr, 25000);
      if (raw) {
        try {
          const start = raw.indexOf('{');
          const end = raw.lastIndexOf('}');
          const parsed = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw);
          if (typeof parsed?.summary === 'string' && parsed.summary.trim()) {
            summary = parsed.summary.trim();
            aiVerified = true;
          }
          if (Array.isArray(parsed?.dismissed)) {
            dismissed = parsed.dismissed
              .filter((d: any) => d?.file && d?.reason)
              .map((d: any) => ({
                ruleId: String(d.ruleId || 'STATIC_RULE'),
                file: String(d.file),
                line: Number(d.line || 0),
                reason: String(d.reason),
              }));
          }
          if (Array.isArray(parsed?.advisories)) {
            advisories = parsed.advisories
              .filter((a: any) => a?.title && a?.recommendation)
              .map((a: any) => ({
                title: String(a.title),
                area: String(a.area || 'Architecture'),
                recommendation: String(a.recommendation),
              }));
          }
          if (Array.isArray(parsed?.findings) && findings.length > 0) {
            aiVerified = true;
            const byId = new Map<string, any>(parsed.findings.map((x: any) => [String(x.id), x]));
            const nextFindings: RepoAuditFinding[] = [];
            for (const f of findings) {
              const reviewed = byId.get(f.id);
              if (reviewed && reviewed.valid === false) {
                if (!dismissed.some((d) => d.file === f.file && d.line === f.line)) {
                  dismissed.push({
                    ruleId: f.ruleId,
                    file: f.file,
                    line: f.line,
                    reason: String(reviewed.explanation || reviewed.reason || 'Dieliminasi oleh AI Reviewer sebagai false positive.'),
                  });
                }
                continue;
              }
              if (!reviewed) {
                nextFindings.push(f);
                continue;
              }
              const sev = String(reviewed.severity || f.severity).toUpperCase();
              nextFindings.push({
                ...f,
                severity: (['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(sev) ? sev : f.severity) as RepoAuditFinding['severity'],
                explanation: reviewed.explanation ? String(reviewed.explanation) : f.explanation,
                suggestedFix: reviewed.suggestedFix ? String(reviewed.suggestedFix) : f.suggestedFix,
              });
            }
            findings = nextFindings;
          }
        } catch (err) {
          console.warn('[RepoAudit] AI review JSON parse fallback:', err);
        }
      }
    }

    const checksSummary = buildChecksSummary(findings);
    const securityScore = computeSecurityScore(findings);

    repoAuditsRepo.update(auditId, {
      status: 'completed',
      techStack,
      structure,
      findings,
      dismissed,
      advisories,
      checksSummary,
      summary,
      securityScore,
      filesScanned: files.length,
      totalFiles,
      aiVerified,
    });
  } catch (err: any) {
    let safeMsg = String(err?.message || err)
      .replace(/oauth2:[^@]+@/g, 'oauth2:***@')
      .replace(/https?:\/\/[^:]+:[^@]+@/g, 'https://***:***@');
    if (token?.trim()) {
      safeMsg = safeMsg.split(token.trim()).join('***');
    }
    repoAuditsRepo.update(auditId, {
      status: 'failed',
      error: safeMsg,
    });
  } finally {
    if (!isLocalPath && existsSync(tmpCloneDir)) {
      rmSync(tmpCloneDir, { recursive: true, force: true });
    }
  }
}

export function buildRepoAuditMarkdown(audit: RepoAuditRecord | null): string {
  if (!audit) return '';
  const checks = audit.checksSummary?.length ? audit.checksSummary : buildChecksSummary(audit.findings);
  const bd = getScoreBreakdown(audit.findings);
  const lines = [
    `# Gremlin Repo Security & Code Audit`,
    ``,
    `## 1. Header & Meta`,
    `- **Project:** ${audit.projectName}`,
    `- **Repository:** ${audit.repoUrl} (branch: \`${audit.branch}\`)`,
    `- **Tanggal:** ${audit.createdAt}`,
    `- **Mode Verifikasi:** ${audit.aiVerified ? 'AI Verified' : 'Static Only (Fallback)'}`,
    `- **Coverage:** ${audit.filesScanned} / ${audit.totalFiles || audit.filesScanned} file`,
    `- **Catatan Scope:** Snapshot Scan (HEAD only — secret di riwayat commit lama & dependency CVE belum dipindai).`,
    ``,
    `## 2. Ringkasan Skor & Eksekutif`,
    `- **Security Score:** **${audit.securityScore}/100**`,
    `- **Penyebab Skor:** ${bd.reasonText}`,
    `- **Rincian Perhitungan:** Dasar \`100\` − CRITICAL (${bd.criticalCount}×20 = \`-${bd.criticalPenalty}\`) − HIGH (${bd.highCount}×10 = \`-${bd.highPenalty}\`) − MEDIUM (${bd.mediumCount}×5, maks 25 = \`-${bd.mediumPenalty}\`) − LOW (${bd.lowCount}×2, maks 10 = \`-${bd.lowPenalty}\`)${bd.capApplied ? ` → **Hard Cap ≤ ${bd.capApplied}**` : ''}`,
    ``,
    audit.summary || '-',
    ``,
    `## 3. Matriks Pemeriksaan (${checks.length} Aturan Static Scanner)`,
    `| Rule ID | Pemeriksaan | Severity | Status |`,
    `|---|---|---|---|`,
    ...checks.map(
      (c) => `| \`${c.ruleId}\` | ${c.title} | ${c.severity} | ${c.status === 'PASS' ? '✅ PASS' : `❌ ${c.failCount} FAIL`} |`
    ),
    ``,
    `## 4. Temuan Aktif (${audit.findings.length})`,
    ``,
  ];

  if (audit.findings.length === 0) {
    lines.push(`Tidak ada temuan kerentanan aktif.`, ``);
  } else {
    for (const f of audit.findings) {
      lines.push(
        `### [${f.severity}] ${f.title}`,
        `- **Lokasi:** \`${f.file}:${f.line}\``,
        `- **Penjelasan:** ${f.explanation}`,
        `- **Kode Terdeteksi:**`,
        '```',
        f.snippet,
        '```',
        `- **Saran Perbaikan:**`,
        f.suggestedFix,
        ``
      );
    }
  }

  lines.push(`## 5. Dieliminasi AI / False Positive (${audit.dismissed.length})`, ``);
  if (audit.dismissed.length === 0) {
    lines.push(`Tidak ada kandidat yang dieliminasi.`, ``);
  } else {
    for (const d of audit.dismissed) {
      lines.push(`- \`${d.ruleId}\` di \`${d.file}:${d.line}\` — ${d.reason}`);
    }
    lines.push(``);
  }

  lines.push(`## 6. Rekomendasi Hardening & Advisory (${audit.advisories.length})`, ``);
  if (audit.advisories.length === 0) {
    lines.push(`Tidak ada advisory tambahan.`, ``);
  } else {
    for (const a of audit.advisories) {
      lines.push(`- **${a.title}** (\`${a.area}\`): ${a.recommendation}`);
    }
    lines.push(``);
  }

  lines.push(
    `## 7. Tech Stack, Struktur Folder (2 Level) & Daftar Endpoint`,
    `- **Tech Stack:** ${audit.techStack.join(', ') || '-'}`,
    ``,
    `### Struktur Folder (2 Level)`,
    ...(audit.structure.folderStats.length > 0
      ? audit.structure.folderStats.map((fs) => `- \`${fs.path}\` (${fs.files} file)`)
      : audit.structure.rootDirs.map((d) => `- \`/${d}\``)),
    ``,
    `### Daftar Endpoint Terdeteksi (${audit.structure.routes.length})`,
    ...(audit.structure.routes.length > 0
      ? audit.structure.routes.map((r) => `- \`${r.method} ${r.path}\` — \`${r.file}:${r.line}\``)
      : ['- Tidak ada definisi endpoint HTTP eksplisit yang terdeteksi.']),
    ``
  );

  return lines.join('\n');
}

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function generateRepoAuditPdf(audit: RepoAuditRecord): Promise<Uint8Array> {
  const checks = audit.checksSummary?.length ? audit.checksSummary : buildChecksSummary(audit.findings);
  const bd = getScoreBreakdown(audit.findings);
  const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; color: #18181b; font-size: 11px; line-height: 1.5; margin: 0; }
  h1 { font-size: 18px; margin: 0 0 4px 0; color: #111827; }
  h2 { font-size: 13px; margin: 16px 0 6px 0; padding-bottom: 3px; border-bottom: 1px solid #e4e4e7; color: #111827; }
  .meta { color: #52525b; font-size: 10px; margin-bottom: 12px; }
  .grid { display: flex; gap: 10px; margin: 10px 0; }
  .card { flex: 1; border: 1px solid #e4e4e7; border-radius: 6px; padding: 8px 10px; background: #fafafa; }
  .card-label { font-size: 9px; text-transform: uppercase; color: #71717a; font-weight: 600; }
  .card-val { font-size: 16px; font-weight: 700; margin-top: 2px; }
  .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 9px; font-weight: 700; font-family: monospace; }
  .pass { background: #dcfce7; color: #166534; }
  .fail { background: #fee2e2; color: #991b1b; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 10px; }
  th, td { border: 1px solid #e4e4e7; padding: 5px 7px; text-align: left; }
  th { background: #f4f4f5; font-weight: 600; }
  pre { background: #f4f4f5; padding: 6px 8px; border-radius: 4px; font-family: monospace; font-size: 9.5px; white-space: pre-wrap; word-break: break-word; }
  .finding { border: 1px solid #e4e4e7; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; }
</style>
</head>
<body>
  <h1>Gremlin Repo Security & Code Audit</h1>
  <div class="meta">
    <strong>Project:</strong> ${escapeHtml(audit.projectName)} &bull;
    <strong>Repo:</strong> ${escapeHtml(audit.repoUrl)} (${escapeHtml(audit.branch)}) &bull;
    <strong>Mode:</strong> ${audit.aiVerified ? 'AI Verified' : 'Static Fallback'} &bull;
    <strong>Coverage:</strong> ${audit.filesScanned}/${audit.totalFiles || audit.filesScanned} file<br/>
    <em>Snapshot HEAD · Dependency/CVE belum dicek.</em>
  </div>

  <div class="grid">
    <div class="card">
      <div class="card-label">Security Score</div>
      <div class="card-val">${audit.securityScore} / 100</div>
    </div>
    <div class="card">
      <div class="card-label">Temuan Aktif</div>
      <div class="card-val">${audit.findings.length}</div>
    </div>
    <div class="card">
      <div class="card-label">Dieliminasi AI</div>
      <div class="card-val">${audit.dismissed.length}</div>
    </div>
    <div class="card">
      <div class="card-label">Tech Stack</div>
      <div style="font-size:10px;margin-top:4px;font-weight:600;">${escapeHtml(audit.techStack.join(', ') || '-')}</div>
    </div>
  </div>

  <h2>Ringkasan Eksekutif</h2>
  <p>${escapeHtml(audit.summary || '-')}</p>
  <p style="font-size:10px;color:#52525b;"><strong>Rincian Skor:</strong> ${escapeHtml(bd.reasonText)} (Dasar 100 − CRITICAL ${bd.criticalCount}×20 − HIGH ${bd.highCount}×10 − MEDIUM ${bd.mediumCount}×5 − LOW ${bd.lowCount}×2${bd.capApplied ? ` → Hard Cap ≤ ${bd.capApplied}` : ''}).</p>

  <h2>Matriks Pemeriksaan (${checks.length} Aturan)</h2>
  <table>
    <thead><tr><th>Rule</th><th>Pemeriksaan</th><th>Severity</th><th>Status</th></tr></thead>
    <tbody>
      ${checks
        .map(
          (c) => `<tr>
            <td style="font-family:monospace;">${escapeHtml(c.ruleId)}</td>
            <td>${escapeHtml(c.title)}</td>
            <td>${escapeHtml(c.severity)}</td>
            <td><span class="badge ${c.status === 'PASS' ? 'pass' : 'fail'}">${c.status === 'PASS' ? 'PASS' : `${c.failCount} FAIL`}</span></td>
          </tr>`
        )
        .join('')}
    </tbody>
  </table>

  <h2>Temuan Aktif (${audit.findings.length})</h2>
  ${
    audit.findings.length === 0
      ? '<p>Tidak ada temuan kerentanan aktif.</p>'
      : audit.findings
          .map(
            (f) => `<div class="finding">
              <div><span class="badge fail">${escapeHtml(f.severity)}</span> <strong>${escapeHtml(f.title)}</strong> &mdash; <code>${escapeHtml(f.file)}:${f.line}</code></div>
              <p>${escapeHtml(f.explanation)}</p>
              <pre>${escapeHtml(f.snippet)}</pre>
              <div><strong>Saran Perbaikan:</strong> ${escapeHtml(f.suggestedFix)}</div>
            </div>`
          )
          .join('')
  }

  ${
    audit.dismissed.length > 0
      ? `<h2>Dieliminasi AI / False Positive (${audit.dismissed.length})</h2>
         <ul>${audit.dismissed
           .map((d) => `<li><code>${escapeHtml(d.ruleId)}</code> (${escapeHtml(d.file)}:${d.line}) — ${escapeHtml(d.reason)}</li>`)
           .join('')}</ul>`
      : ''
  }

  ${
    audit.advisories.length > 0
      ? `<h2>Rekomendasi Hardening & Advisory (${audit.advisories.length})</h2>
         <ul>${audit.advisories
           .map((a) => `<li><strong>${escapeHtml(a.title)}</strong> (<code>${escapeHtml(a.area)}</code>): ${escapeHtml(a.recommendation)}</li>`)
           .join('')}</ul>`
      : ''
  }

  <h2>Daftar Endpoint Terdeteksi (${audit.structure.routes.length})</h2>
  ${
    audit.structure.routes.length > 0
      ? `<table><thead><tr><th>Method</th><th>Path</th><th>File</th></tr></thead><tbody>
         ${audit.structure.routes
           .slice(0, 40)
           .map((r) => `<tr><td><code>${escapeHtml(r.method)}</code></td><td><code>${escapeHtml(r.path)}</code></td><td><code>${escapeHtml(r.file)}:${r.line}</code></td></tr>`)
           .join('')}
         </tbody></table>`
      : '<p>Tidak ada definisi endpoint HTTP eksplisit yang terdeteksi.</p>'
  }
</body>
</html>`;

  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const buf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '14mm', right: '12mm', bottom: '14mm', left: '12mm' },
    });
    return new Uint8Array(buf);
  } finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}
