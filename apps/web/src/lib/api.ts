import type {
  CreateRunRequest,
  ManualActionRequest,
  ManualActionResult,
  ManualSessionSummary,
  Run,
  RunReport,
  Scenario,
  ScenarioCoverage,
  ViewportMode,
} from '@gremlin/shared';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

/** Get auth headers for write operations (POST/PUT/DELETE). */
function authHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('gremlin_auth_token') : null;
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

/** Get auth headers for read operations (GET). */
function readHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('gremlin_auth_token') : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function createRun(payload: CreateRunRequest): Promise<Run> {
  const res = await fetch(`${API_BASE}/runs`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: 'Failed to create run' }));
    throw new Error(error.error || 'Failed to start run');
  }

  return res.json();
}

export async function createManualSession(payload: {
  url: string;
  viewport?: ViewportMode;
}): Promise<Run> {
  const res = await fetch(`${API_BASE}/manual`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: 'Failed to start manual session' }));
    throw new Error(error.error || 'Failed to start manual session');
  }

  return res.json();
}

export async function performManualAction(
  runId: string,
  action: ManualActionRequest
): Promise<ManualActionResult> {
  const res = await fetch(`${API_BASE}/manual/${runId}/actions`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(action),
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: 'Manual action failed' }));
    throw new Error(error.error || 'Manual action failed');
  }

  return res.json();
}

export async function finishManualSession(runId: string): Promise<ManualSessionSummary> {
  const res = await fetch(`${API_BASE}/manual/${runId}/finish`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: 'Failed to finish manual session' }));
    throw new Error(error.error || 'Failed to finish manual session');
  }
  return res.json();
}

export async function listRuns(): Promise<Run[]> {
  const res = await fetch(`${API_BASE}/runs`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch runs');
  return res.json();
}

export async function getRun(id: string): Promise<{
  run: Run;
  steps: any[];
  signals: any[];
  findings: any[];
}> {
  const res = await fetch(`${API_BASE}/runs/${id}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch run details');
  return res.json();
}

export async function getRunReport(id: string): Promise<RunReport> {
  const res = await fetch(`${API_BASE}/runs/${id}/report`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch run report');
  return res.json();
}

export async function cancelRun(id: string): Promise<void> {
  await fetch(`${API_BASE}/runs/${id}/cancel`, { method: 'POST', headers: authHeaders() });
}

export async function deleteRun(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/runs/${id}`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to delete run');
}

export async function clearAllRuns(): Promise<{ count: number }> {
  const res = await fetch(`${API_BASE}/runs`, { method: 'DELETE', headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to clear runs history');
  return res.json();
}

export async function pauseRun(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/runs/${id}/pause`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to pause run');
}

export async function resumeRun(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/runs/${id}/resume`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to resume run');
}

export async function sendPlaygroundInput(
  id: string,
  input: import('@gremlin/shared').InteractiveInputRequest
): Promise<any> {
  const res = await fetch(`${API_BASE}/runs/${id}/input`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Input failed' }));
    throw new Error(err.error || 'Failed to dispatch input');
  }
  return res.json();
}

export async function inspectPlaygroundElement(
  id: string,
  x: number,
  y: number
): Promise<import('@gremlin/shared').InspectElementResult | null> {
  const res = await fetch(`${API_BASE}/runs/${id}/inspect`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ x, y }),
  });
  if (!res.ok) return null;
  return res.json();
}

export async function submitPlaygroundGuidance(
  id: string,
  instruction: string,
  targetSelector?: string
): Promise<void> {
  const res = await fetch(`${API_BASE}/runs/${id}/instruct`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ instruction, targetSelector }),
  });
  if (!res.ok) throw new Error('Failed to submit guidance instruction');
}

export function getArtifactUrl(runId: string, relativePath: string): string {
  return `${API_BASE}/runs/${runId}/artifacts/${relativePath}`;
}

export async function getScenarios(runId: string): Promise<{ scenarios: Scenario[]; coverage: ScenarioCoverage }> {
  const res = await fetch(`${API_BASE}/runs/${runId}/scenarios`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to fetch scenarios');
  return res.json();
}

export async function approvePlan(runId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/runs/${runId}/approve`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to approve test plan');
}

export async function createScenario(runId: string, payload: any): Promise<Scenario> {
  const res = await fetch(`${API_BASE}/runs/${runId}/scenarios`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create scenario');
  return res.json();
}

export async function updateScenario(runId: string, scenarioId: string, partial: any): Promise<Scenario> {
  const res = await fetch(`${API_BASE}/runs/${runId}/scenarios/${scenarioId}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(partial),
  });
  if (!res.ok) throw new Error('Failed to update scenario');
  return res.json();
}

export async function deleteScenario(runId: string, scenarioId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/runs/${runId}/scenarios/${scenarioId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to delete scenario');
}

export async function reorderScenarios(runId: string, scenarioIds: string[]): Promise<Scenario[]> {
  const res = await fetch(`${API_BASE}/runs/${runId}/scenarios/reorder`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ scenarioIds }),
  });
  if (!res.ok) throw new Error('Failed to reorder scenarios');
  const data = await res.json();
  return data.scenarios;
}

export async function submitAuthLogin(
  runId: string,
  payload: { emailOrUsername: string; password: string; submitSelector?: string }
): Promise<{ success: boolean; message: string; redirectedUrl?: string }> {
  const res = await fetch(`${API_BASE}/runs/${runId}/auth-login`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({ error: 'Gagal mengirim form login' }));
  if (!res.ok) {
    throw new Error(data.error || data.message || 'Login gagal');
  }
  return data;
}

export async function dismissAuthPrompt(runId: string): Promise<void> {
  await fetch(`${API_BASE}/runs/${runId}/auth-dismiss`, { method: 'POST', headers: authHeaders() });
}

export async function getAuthStatus(
  runId: string
): Promise<{ hasAuth: boolean; authRequired: boolean; authInfo: any }> {
  const res = await fetch(`${API_BASE}/runs/${runId}/auth-status`, { cache: 'no-store' });
  if (!res.ok) return { hasAuth: false, authRequired: false, authInfo: null };
  return res.json();
}


export async function verifyRunSpec(
  runId: string,
  options: { repeats?: number; timeoutMs?: number; targetUrl?: string; sourceUrl?: string } = {}
): Promise<any> {
  const res = await fetch(`${API_BASE}/runs/${runId}/verify`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(options),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to verify regression spec' }));
    throw new Error(err.error || 'Failed to verify regression spec');
  }
  return res.json();
}

export async function minimizeRunScenario(
  runId: string,
  scenarioId: string,
  options: { maxIterations?: number; timeoutMs?: number } = {}
): Promise<any> {
  const res = await fetch(`${API_BASE}/runs/${runId}/minimize`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ scenarioId, ...options }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to minimize scenario' }));
    throw new Error(err.error || 'Failed to minimize scenario');
  }
  return res.json();
}
