import type {
  Dataset,
  DatasetFormat,
  EnvProfile,
  GeneratedTaskItem,
  OnePromptGenerateRequest,
  OnePromptGenerateResponse,
  Project,
  QATestType,
  SelfHealEvent,
  TestCase,
  TestCaseExecutionReport,
  TestCaseStep,
  TestObject,
  TestSuite,
} from '@gremlin/shared';
import { API_BASE } from './api';

/** Get auth headers for write operations. */
function authHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('gremlin_auth_token') : null;
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

export async function generateOnePromptPlan(
  payload: OnePromptGenerateRequest
): Promise<OnePromptGenerateResponse> {
  const res = await fetch(`${API_BASE}/projects/one-prompt/generate`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to generate task plan' }));
    throw new Error(err.error || 'Failed to generate task plan');
  }
  return res.json();
}

export async function saveOnePromptToProject(payload: {
  url: string;
  testType: QATestType;
  projectName?: string;
  tasks: GeneratedTaskItem[];
}): Promise<{ project: Project; suite: TestSuite; testCases: TestCase[] }> {
  const res = await fetch(`${API_BASE}/projects/one-prompt/save`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save generated tasks' }));
    throw new Error(err.error || 'Failed to save generated tasks');
  }
  return res.json();
}

export interface ProjectDetailBundle {
  project: Project;
  envProfiles: EnvProfile[];
  testObjects: TestObject[];
  healLogs?: SelfHealEvent[];
  datasets: Dataset[];
  testCases: TestCase[];
  testSuites: TestSuite[];
}

export async function listProjects(): Promise<Project[]> {
  const res = await fetch(`${API_BASE}/projects`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to load projects');
  return res.json();
}

export async function createProject(payload: {
  name: string;
  baseUrl: string;
  description?: string;
}): Promise<Project> {
  const res = await fetch(`${API_BASE}/projects`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create project');
  return res.json();
}

export async function deleteProject(id: string): Promise<void> {
  await fetch(`${API_BASE}/projects/${id}`, { method: 'DELETE', headers: authHeaders() });
}

export async function getProjectDetail(id: string): Promise<ProjectDetailBundle> {
  const res = await fetch(`${API_BASE}/projects/${id}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Project not found');
  return res.json();
}

export async function createEnvProfile(
  projectId: string,
  payload: { name: string; baseUrl: string; variables?: Record<string, string>; isDefault?: boolean }
): Promise<EnvProfile> {
  const res = await fetch(`${API_BASE}/projects/${projectId}/profiles`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create profile');
  return res.json();
}

export async function deleteEnvProfile(projectId: string, profileId: string): Promise<void> {
  await fetch(`${API_BASE}/projects/${projectId}/profiles/${profileId}`, { method: 'DELETE', headers: authHeaders() });
}

export async function createTestObject(
  projectId: string,
  payload: {
    name: string;
    pageRoute?: string;
    primarySelector: string;
    fallbackSelectors?: string[];
  }
): Promise<TestObject> {
  const res = await fetch(`${API_BASE}/projects/${projectId}/objects`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create test object');
  return res.json();
}

export async function deleteTestObject(projectId: string, objectId: string): Promise<void> {
  await fetch(`${API_BASE}/projects/${projectId}/objects/${objectId}`, { method: 'DELETE', headers: authHeaders() });
}

export async function createDataset(
  projectId: string,
  payload: { name: string; format: DatasetFormat; rawContent: string }
): Promise<Dataset> {
  const res = await fetch(`${API_BASE}/projects/${projectId}/datasets`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create dataset' }));
    throw new Error(err.error || 'Failed to create dataset');
  }
  return res.json();
}

export async function deleteDataset(projectId: string, datasetId: string): Promise<void> {
  await fetch(`${API_BASE}/projects/${projectId}/datasets/${datasetId}`, { method: 'DELETE', headers: authHeaders() });
}

export async function createTestCase(
  projectId: string,
  payload: { title: string; steps?: TestCaseStep[]; datasetId?: string | null }
): Promise<TestCase> {
  const res = await fetch(`${API_BASE}/projects/${projectId}/test-cases`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create test case');
  return res.json();
}

export async function updateTestCase(
  projectId: string,
  caseId: string,
  patch: {
    title?: string;
    steps?: TestCaseStep[];
    playwrightCode?: string;
    datasetId?: string | null;
    syncCodeFromSteps?: boolean;
  }
): Promise<TestCase> {
  const res = await fetch(`${API_BASE}/projects/${projectId}/test-cases/${caseId}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error('Failed to update test case');
  return res.json();
}

export async function deleteTestCase(projectId: string, caseId: string): Promise<void> {
  await fetch(`${API_BASE}/projects/${projectId}/test-cases/${caseId}`, { method: 'DELETE', headers: authHeaders() });
}

export async function executeTestCase(
  projectId: string,
  caseId: string,
  envProfileId?: string
): Promise<TestCaseExecutionReport> {
  const res = await fetch(`${API_BASE}/projects/${projectId}/test-cases/${caseId}/execute`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ envProfileId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Execution failed' }));
    throw new Error(err.error || 'Execution failed');
  }
  return res.json();
}

export async function createTestSuite(
  projectId: string,
  payload: { name: string; envProfileId?: string | null; testCaseIds?: string[] }
): Promise<TestSuite> {
  const res = await fetch(`${API_BASE}/projects/${projectId}/suites`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create test suite');
  return res.json();
}

export async function deleteTestSuite(projectId: string, suiteId: string): Promise<void> {
  await fetch(`${API_BASE}/projects/${projectId}/suites/${suiteId}`, { method: 'DELETE', headers: authHeaders() });
}
