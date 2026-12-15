import type { AgentAction } from './actions';

export interface Project {
  id: string;
  name: string;
  baseUrl: string;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EnvProfile {
  id: string;
  projectId: string;
  name: string;
  baseUrl: string;
  variables: Record<string, string>;
  isDefault: boolean;
}

export interface TestObjectAttributes {
  tagName?: string;
  text?: string;
  ariaLabel?: string;
  role?: string;
  placeholder?: string;
  testId?: string;
}

export interface TestObject {
  id: string;
  projectId: string;
  name: string;
  pageRoute?: string | null;
  primarySelector: string;
  fallbackSelectors: string[];
  attributes: TestObjectAttributes;
  lastHealedAt?: string | null;
}

export type TestCaseMode = 'table' | 'code' | 'hybrid' | 'exploratory';

export interface TestCaseStep {
  id: string;
  order: number;
  action: AgentAction;
  objectId?: string | null;
  value?: string;
  assertion?: string;
  disabled?: boolean;
}

export interface TestCase {
  id: string;
  projectId: string;
  title: string;
  mode: TestCaseMode;
  steps: TestCaseStep[];
  playwrightCode?: string | null;
  datasetId?: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TestSuite {
  id: string;
  projectId: string;
  name: string;
  envProfileId?: string | null;
  browserMatrix: string[];
  testCaseIds: string[];
  createdAt: string;
}

export type DatasetFormat = 'csv' | 'json';

export interface Dataset {
  id: string;
  projectId: string;
  name: string;
  format: DatasetFormat;
  rows: Record<string, string | number | boolean>[];
  createdAt: string;
}

export interface SelfHealResult {
  healed: boolean;
  usedSelector: string;
  originalSelector: string;
  strategy: 'primary' | 'fallback' | 'heuristic';
  objectId?: string;
}

export interface SelfHealEvent {
  id?: string;
  projectId?: string;
  objectId?: string | null;
  objectName?: string | null;
  originalSelector: string;
  newSelector: string;
  strategy: 'primary' | 'fallback' | 'heuristic';
  stepOrder?: number;
  createdAt: string;
}

export interface DataDrivenIterationResult {
  rowIndex: number;
  rowData: Record<string, string | number | boolean>;
  status: 'passed' | 'failed';
  durationMs: number;
  stepsExecuted: number;
  healedCount: number;
  healEvents?: SelfHealEvent[];
  error?: string;
}

export interface TestCaseExecutionReport {
  testCaseId: string;
  title: string;
  envProfileName?: string;
  totalIterations: number;
  passedIterations: number;
  failedIterations: number;
  iterations: DataDrivenIterationResult[];
}

export type QATestType =
  | 'functional_e2e'
  | 'exploratory_chaos'
  | 'api_contract'
  | 'visual_responsive'
  | 'a11y_security'
  | 'full_suite';

export interface GeneratedTaskItem {
  id: string;
  category: string;
  title: string;
  goal: string;
  stepByStep: string[];
  personaId: string;
  viewport: 'desktop' | 'mobile';
  risk: 'low' | 'medium' | 'high';
  maxSteps: number;
  needsAuth: boolean;
  expect: string[];
  steps: TestCaseStep[];
  enabled: boolean;
}

export interface OnePromptGenerateRequest {
  url: string;
  prompt: string;
  testType: QATestType;
}

export interface OnePromptGenerateResponse {
  summary: string;
  testType: QATestType;
  recommendedPersonaId: string;
  recommendedViewport: 'desktop' | 'mobile';
  detectedCredentials: { username: string; source: 'prompt' | 'env' } | null;
  tasks: GeneratedTaskItem[];
  usedAi: boolean;
}
