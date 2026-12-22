import { API_BASE } from './api';

/* ═══════ Types ═══════ */

export interface ScopeData {
  id: string;
  projectName: string;
  version: string;
  environment: string;
  tester: string;
  approver: string;
  startDate: string;
  endDate: string;
  scopeDescription: string;
  includedModules: string;
  excludedModules: string;
  forbiddenActions: string;
  accessLevel: string;
  testTypes: string[];
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScopeTestCase {
  id: string;               // #1  TC ID
  scopeId: string | null;
  scenario: string;          // #8  Scenario
  module: string;            // #2  Modul / Menu
  feature: string;           // #3  Fitur
  refRequirement: string;    // #4  Ref Requirement
  scopeType: string;         // #5  Test Scope
  relatedTestCases: string;  // #6  Related TC
  relationType: string;      // #7  Relation Type
  testType: string;          // #9  Type
  priority: string;          // #10 Priority
  precondition: string;      // #11 Precondition
  testData: string;          // #12 Test Data
  steps: string;             // #13 Test Steps
  expectedResult: string;    // #14 Expected Result
  actualResult: string;      // #15 Actual Result
  status: string;            // #16 Status
  evidence: string;          // #17 Evidence
  relatedBugId: string;      // #18 Bug ID
  tester: string;            // #19 Tester
  executionDate: string;     // #20 Tanggal Test
  notes: string;             // #21 Notes
  approval: string;
  automationStatus: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScopeBug {
  id: string;               // #1  Bug ID
  scopeId: string | null;
  title: string;             // #5  Judul Bug
  module: string;            // #3  Modul / Fitur
  bugType: string;           // #4  Bug Type
  severity: string;          // #9  Severity
  priority: string;          // #10 Priority
  status: string;            // #17 Status
  environment: string;       // #11 Environment
  browser: string;           // #12 Device / Browser / Unit ID
  reportedBy: string;        // #15 Reported By
  reportedDate: string;      // #2  Tanggal Ditemukan
  assignedTo: string;        // #16 Assigned To (Dev)
  stepsToReproduce: string;  // #6  Langkah Reproduksi
  expectedBehavior: string;  // #7  Expected Result
  actualBehavior: string;    // #8  Actual Result
  evidence: string;          // #13 Evidence (Link)
  relatedTestCase: string;   // #14 Related Test Case ID
  rootCause: string;         // #19 Catatan Dev
  fixDescription: string;
  fixedDate: string;         // #18 Tanggal Fix
  retestResult: string;      // #22 Hasil Retest / Catatan QA
  retestDate: string;        // #20 Tanggal Retest
  retestBy: string;          // #21 Retest By
  agingDays: number;         // #23 Aging (hari)
  buildVersionFound: string; // #24 Versi Build / Firmware (Ditemukan)
  buildVersionFix: string;   // #25 Versi Build / Firmware (Fix)
  triageCategory: string;    // SOP §11.2 triage
  tags: string[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DiscoveryPage {
  id: string;
  scopeId: string | null;
  path: string;
  label: string;
  elements: number;
  forms: number;
  links: number;
  status: string;
  confidence: string;
  source: string;
  appVersion: string;
  roleUsed: string;
  accessMethod: string;
  locators: Record<string, string>[];
  notes: string;
  createdAt: string;
}

export interface DiscoveryChange {
  id: string;
  scopeId: string | null;
  path: string;
  changeType: string;
  detail: string;
  detectedAt: string;
}

export interface KpiReport {
  testCases: {
    total: number;
    byStatus: Record<string, number>;
    executed: number;
    passRate: number;
    failRate: number;
    automationCoverage: number;
    aiTestApprovalRate: number;
    flakyTestRate: number;
    flakyCount: number;
    approvedCount: number;
  };
  bugs: {
    total: number;
    byStatus: Record<string, number>;
    bySeverity: Record<string, number>;
    byTriage: Record<string, number>;
    openCount: number;
    avgAging: number;
    defectDetection: number;
    confirmedDefects: number;
  };
  discovery: {
    totalPages: number;
    totalElements: number;
    totalForms: number;
    totalLinks: number;
    mapped: number;
    pending: number;
    excluded: number;
    mappingValidationRate: number;
    discoveryCoverage: number;
  };
}

export interface TraceabilityRow {
  requirement: string;
  testCases: number;
  executed: number;
  passed: number;
  failed: number;
  bugs: number;
  coverage: number;
}

/* ═══════ Helpers ═══════ */

/** Get auth token from localStorage (set by login flow). */
function authHeaders(): HeadersInit {
  const token = typeof window !== 'undefined' ? localStorage.getItem('gremlin_auth_token') : null;
  return token ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } : { 'Content-Type': 'application/json' };
}

function readHeaders(): HeadersInit {
  const token = typeof window !== 'undefined' ? localStorage.getItem('gremlin_auth_token') : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/* ═══════ Scope CRUD ═══════ */

export async function listScopes(): Promise<ScopeData[]> {
  const res = await fetch(`${API_BASE}/scope`, { cache: 'no-store', headers: readHeaders() });
  if (!res.ok) throw new Error('Failed to fetch scopes');
  return res.json();
}

export async function getScope(id: string): Promise<ScopeData> {
  const res = await fetch(`${API_BASE}/scope/${id}`, { cache: 'no-store', headers: readHeaders() });
  if (!res.ok) throw new Error('Scope not found');
  return res.json();
}

export async function createScope(data: Partial<ScopeData>): Promise<ScopeData> {
  const res = await fetch(`${API_BASE}/scope`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to create scope');
  }
  return res.json();
}

export async function updateScope(id: string, data: Partial<ScopeData>): Promise<ScopeData> {
  const res = await fetch(`${API_BASE}/scope/${id}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to update scope');
  return res.json();
}

export async function deleteScope(id: string): Promise<void> {
  await fetch(`${API_BASE}/scope/${id}`, { method: 'DELETE', headers: authHeaders() });
}

/* ═══════ Test Cases CRUD ═══════ */

export async function listScopeTestCases(opts?: { scopeId?: string; status?: string; search?: string }): Promise<ScopeTestCase[]> {
  const params = new URLSearchParams();
  if (opts?.scopeId) params.set('scopeId', opts.scopeId);
  if (opts?.status) params.set('status', opts.status);
  if (opts?.search) params.set('search', opts.search);
  const res = await fetch(`${API_BASE}/scope/test-cases?${params}`, { cache: 'no-store', headers: readHeaders() });
  if (!res.ok) throw new Error('Failed to fetch test cases');
  return res.json();
}

export async function createScopeTestCase(data: Partial<ScopeTestCase> & { scenario: string }): Promise<ScopeTestCase> {
  const res = await fetch(`${API_BASE}/scope/test-cases`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to create test case');
  }
  return res.json();
}

export async function updateScopeTestCase(id: string, data: Partial<ScopeTestCase>): Promise<ScopeTestCase> {
  const res = await fetch(`${API_BASE}/scope/test-cases/${id}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to update test case');
  return res.json();
}

export async function deleteScopeTestCase(id: string): Promise<void> {
  await fetch(`${API_BASE}/scope/test-cases/${id}`, { method: 'DELETE', headers: authHeaders() });
}

/* ═══════ Test Case Workflow ═══════ */

export type TCApprovalAction = 'submit_review' | 'approve' | 'reject' | 'revoke';
export type TCStatusAction = 'mark_pass' | 'mark_fail' | 'mark_blocked' | 'reset';

export async function transitionTestCase(id: string, action: TCApprovalAction | TCStatusAction): Promise<ScopeTestCase> {
  const res = await fetch(`${API_BASE}/scope/test-cases/${id}/transition`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ action }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Transition ${action} failed`);
  }
  return res.json();
}

/* ═══════ Bugs CRUD ═══════ */

export async function listScopeBugs(opts?: { scopeId?: string; status?: string; search?: string }): Promise<ScopeBug[]> {
  const params = new URLSearchParams();
  if (opts?.scopeId) params.set('scopeId', opts.scopeId);
  if (opts?.status) params.set('status', opts.status);
  if (opts?.search) params.set('search', opts.search);
  const res = await fetch(`${API_BASE}/scope/bugs?${params}`, { cache: 'no-store', headers: readHeaders() });
  if (!res.ok) throw new Error('Failed to fetch bugs');
  return res.json();
}

export async function createScopeBug(data: Partial<ScopeBug> & { title: string }): Promise<ScopeBug> {
  const res = await fetch(`${API_BASE}/scope/bugs`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to create bug');
  }
  return res.json();
}

export async function updateScopeBug(id: string, data: Partial<ScopeBug>): Promise<ScopeBug> {
  const res = await fetch(`${API_BASE}/scope/bugs/${id}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to update bug');
  return res.json();
}

export async function deleteScopeBug(id: string): Promise<void> {
  await fetch(`${API_BASE}/scope/bugs/${id}`, { method: 'DELETE', headers: authHeaders() });
}

/* ═══════ Bug Lifecycle Workflow ═══════ */

export type BugAction = 'start' | 'fix' | 'verify' | 'close' | 'reopen' | 'reject_fix';

export async function transitionBug(id: string, action: BugAction, extra?: Record<string, any>): Promise<ScopeBug> {
  const res = await fetch(`${API_BASE}/scope/bugs/${id}/transition`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ action, ...extra }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Transition ${action} failed`);
  }
  return res.json();
}

/* ═══════ Discovery ═══════ */

export async function listDiscoveryPages(scopeId?: string): Promise<DiscoveryPage[]> {
  const params = scopeId ? `?scopeId=${scopeId}` : '';
  const res = await fetch(`${API_BASE}/scope/discovery/pages${params}`, { cache: 'no-store', headers: readHeaders() });
  if (!res.ok) throw new Error('Failed to fetch discovery pages');
  return res.json();
}

export async function getDiscoverySummary(scopeId?: string) {
  const params = scopeId ? `?scopeId=${scopeId}` : '';
  const res = await fetch(`${API_BASE}/scope/discovery/summary${params}`, { cache: 'no-store', headers: readHeaders() });
  if (!res.ok) throw new Error('Failed to fetch discovery summary');
  return res.json();
}

export async function createDiscoveryPage(data: Partial<DiscoveryPage> & { path: string }): Promise<DiscoveryPage> {
  const res = await fetch(`${API_BASE}/scope/discovery/pages`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to create discovery page');
  return res.json();
}

export async function updateDiscoveryPage(id: string, data: Partial<DiscoveryPage>): Promise<DiscoveryPage> {
  const res = await fetch(`${API_BASE}/scope/discovery/pages/${id}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to update discovery page');
  return res.json();
}

export async function deleteDiscoveryPage(id: string): Promise<void> {
  await fetch(`${API_BASE}/scope/discovery/pages/${id}`, { method: 'DELETE', headers: authHeaders() });
}

export async function listDiscoveryChanges(scopeId?: string): Promise<DiscoveryChange[]> {
  const params = scopeId ? `?scopeId=${scopeId}` : '';
  const res = await fetch(`${API_BASE}/scope/discovery/changes${params}`, { cache: 'no-store', headers: readHeaders() });
  if (!res.ok) throw new Error('Failed to fetch discovery changes');
  return res.json();
}

export async function createDiscoveryChange(data: Partial<DiscoveryChange> & { path: string }): Promise<DiscoveryChange> {
  const res = await fetch(`${API_BASE}/scope/discovery/changes`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Failed to create discovery change');
  return res.json();
}

/* ═══════ Reports ═══════ */

export async function getKpiReport(scopeId?: string): Promise<KpiReport> {
  const params = scopeId ? `?scopeId=${scopeId}` : '';
  const res = await fetch(`${API_BASE}/scope/reports/kpi${params}`, { cache: 'no-store', headers: readHeaders() });
  if (!res.ok) throw new Error('Failed to fetch KPI report');
  return res.json();
}

export async function getTraceabilityMatrix(scopeId?: string): Promise<TraceabilityRow[]> {
  const params = scopeId ? `?scopeId=${scopeId}` : '';
  const res = await fetch(`${API_BASE}/scope/reports/traceability${params}`, { cache: 'no-store', headers: readHeaders() });
  if (!res.ok) throw new Error('Failed to fetch traceability matrix');
  return res.json();
}
