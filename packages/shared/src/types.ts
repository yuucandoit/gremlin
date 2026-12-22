import type { CheckKind, CheckSpec } from './checks';

export type RunStatus = 'queued' | 'planning' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';

export type RunMode = 'auto' | 'manual';

export type ViewportMode = 'desktop' | 'tablet' | 'mobile';

export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type SignalType =
  | 'console_error'
  | 'console_warn'
  | 'network_error'
  | 'dead_click'
  | 'stuck_loop'
  | 'unhandled_rejection'
  | 'http_5xx'
  | 'visual_defect';

export type FindingCategory = 'crash' | 'functional' | 'network' | 'ux' | 'accessibility' | 'visual';

export interface Persona {
  id: string;
  name: string;
  tagline: string;
  description: string;
  systemPrompt: string;
  chaosLevel: number; // 0 to 1
  preferredActions: string[];
  avatar?: string;
}

export type ScenarioStatus = 'pending' | 'running' | 'passed' | 'failed' | 'inconclusive' | 'blocked' | 'skipped';
export type ScenarioSource = 'ai' | 'user' | 'template' | 'recorded';
export type ScenarioRisk = 'low' | 'medium' | 'high';
export type AuthMode = 'none' | 'requires' | 'tests_login';

export interface VerdictCheck {
  criterion: string;
  result: 'met' | 'violated' | 'unknown';
  evidence?: string;
  /** Link back to the deterministic CheckSpec that produced this result. */
  checkId?: string;
  kind?: CheckKind;
  expected?: string;
  actual?: string;
}

export interface Scenario {
  id: string;
  runId: string;
  idx: number;
  title: string;
  goal: string;
  personaId?: string;
  viewport?: ViewportMode;
  needsAuth: boolean;
  authMode: AuthMode;
  risk: ScenarioRisk;
  maxSteps: number;
  expect: string[];
  /** Optional explicit deterministic checks. When omitted they are compiled from `expect`. */
  checkSpecs?: CheckSpec[];
  source: ScenarioSource;
  enabled: boolean;
  status: ScenarioStatus;
  verdict?: string | null;
  checks?: VerdictCheck[];
  createdAt: string;
}

export interface ScenarioCoverage {
  total: number;
  enabled: number;
  passed: number;
  failed: number;
  inconclusive: number;
  blocked: number;
  skipped: number;
  pending: number;
  percentage: number;
}

export interface TestPlan {
  overview: string;
  authDetected: boolean;
  phases: string[];
  riskAreas: string[];
  scenarios?: Scenario[];
}

export interface VisualBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
}

export interface Run {
  id: string;
  url: string;
  mode?: RunMode;
  personaId: string;
  viewport?: ViewportMode;
  status: RunStatus;
  maxSteps: number;
  timeoutMs: number;
  currentStep: number;
  totalSignals: number;
  testPlan?: TestPlan | null;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export interface Step {
  id: string;
  runId: string;
  scenarioId?: string | null;
  stepNumber: number;
  actor?: 'agent' | 'human';
  action: import('./actions').AgentAction;
  thought: string;
  screenshotPath?: string | null;
  ariaSnapshot?: string | null;
  durationMs: number;
  timestamp: string;
  signals?: Signal[];
}

export interface Signal {
  id: string;
  runId: string;
  stepNumber?: number | null;
  type: SignalType;
  message: string;
  confidence?: number;
  data?: Record<string, any>;
  timestamp: string;
}

export type FindingLifecycle = 'new' | 'known' | 'regressed' | 'fixed';
export type FindingLedgerStatus = 'open' | 'fixed' | 'regressed' | 'false_positive' | 'wontfix' | 'triaged';

export interface FindingLedgerEntry {
  fingerprint: string;
  projectKey: string;
  title: string;
  severity: Severity;
  category: FindingCategory;
  status: FindingLedgerStatus;
  firstSeenRunId: string;
  lastSeenRunId: string;
  firstSeenAt: string;
  lastSeenAt: string;
  resolvedAt?: string | null;
  resolvedInRunId?: string | null;
  occurrences: number;
  metadata?: Record<string, any>;
}

export interface RunRegressionFinding {
  finding: Finding;
  fingerprint: string;
  lifecycle: FindingLifecycle;
  ledger: FindingLedgerEntry;
}

export interface RunRegressionSummary {
  total: number;
  new: number;
  known: number;
  regressed: number;
  fixed: number;
  newCritical: number;
  newHigh: number;
  regressedCritical: number;
  regressedHigh: number;
}

export interface RunRegressionDiff {
  runId: string;
  projectKey: string;
  baselineRunId?: string | null;
  summary: RunRegressionSummary;
  findings: RunRegressionFinding[];
  fixed: FindingLedgerEntry[];
}

export interface Finding {
  id: string;
  runId: string;
  fingerprint?: string;
  scenarioId?: string | null;
  title: string;
  description: string;
  severity: Severity;
  category: FindingCategory;
  reproductionSteps: string[];
  suggestedFix: string;
  firstDetectedStep: number;
  annotatedScreenshotPath?: string | null;
  visualBoundingBox?: VisualBoundingBox | null;
  evidence?: Record<string, any>;
  timestamp: string;
}

export interface RunReport {
  run: Run;
  persona?: Persona;
  testPlan?: TestPlan | null;
  scenarios?: Scenario[];
  coverage?: ScenarioCoverage;
  steps: Step[];
  signals: Signal[];
  findings: Finding[];
  regressionSpec: string;
  regression?: RunRegressionDiff | null;
  aiEngine?: {
    mode: 'llm' | 'heuristic_fallback';
    model: string;
    verdictEngine: string;
  };
  stats: {
    durationMs: number;
    totalSteps: number;
    totalSignals: number;
    totalFindings: number;
    criticalCount: number;
    highCount: number;
    mediumCount: number;
    lowCount: number;
    visualCount: number;
  };
}

export interface CreateRunRequest {
  url: string;
  mode?: RunMode;
  personaId?: string;
  viewport?: ViewportMode;
  maxSteps?: number;
  timeoutMs?: number;
  chaosMode?: boolean;
  autoApprove?: boolean;
  auth?: {
    loginUrl?: string;
    username: string;
    password: string;
  };
}

export interface CreateScenarioInput {
  title: string;
  goal: string;
  personaId?: string;
  viewport?: ViewportMode;
  needsAuth?: boolean;
  authMode?: AuthMode;
  risk?: ScenarioRisk;
  maxSteps?: number;
  expect?: string[];
  source?: ScenarioSource;
  enabled?: boolean;
}

export interface UpdateScenarioInput {
  title?: string;
  goal?: string;
  personaId?: string;
  viewport?: ViewportMode;
  needsAuth?: boolean;
  authMode?: AuthMode;
  risk?: ScenarioRisk;
  maxSteps?: number;
  expect?: string[];
  enabled?: boolean;
  status?: ScenarioStatus;
  verdict?: string | null;
  checks?: VerdictCheck[];
}

export type ManualActionType =
  | 'click'
  | 'double_click'
  | 'type'
  | 'press_key'
  | 'scroll'
  | 'hover'
  | 'select'
  | 'navigate'
  | 'wait';

export interface ManualActionRequest {
  type: ManualActionType;
  x?: number; // Normalized (0.0 to 1.0) or absolute pixels
  y?: number;
  selector?: string;
  text?: string;
  key?: string;
  deltaX?: number;
  deltaY?: number;
  url?: string;
  value?: string;
  ms?: number;
  clearFirst?: boolean;
}

export interface ManualActionResult {
  success: boolean;
  step: Step;
  signals?: Signal[];
  error?: string | null;
}

export interface ManualSessionSummary {
  run: Run;
  steps: Step[];
  signals: Signal[];
  findings: Finding[];
  regressionSpec: string;
}

export interface InteractiveInputRequest {
  type: 'click' | 'double_click' | 'type' | 'press_key' | 'scroll';
  x?: number; // Normalized (0.0 to 1.0)
  y?: number;
  selector?: string;
  text?: string;
  key?: string;
  deltaX?: number;
  deltaY?: number;
}

export interface InspectElementResult {
  selector: string;
  tagName: string;
  text: string;
  role?: string;
  box: VisualBoundingBox;
}

export interface ManualGuidanceRequest {
  instruction: string;
  targetSelector?: string;
}

export interface SubmitAuthCredentialsRequest {
  emailOrUsername: string;
  password: string;
  submitSelector?: string;
}

export interface AuthPromptInfo {
  url: string;
  message?: string;
  emailSelector?: string;
  passwordSelector?: string;
  submitSelector?: string;
}
