import type { Finding, Run, Scenario, Signal, Step, TestPlan } from './types';

export type AgentPhase =
  | 'phase1_login'
  | 'phase1_analyze'
  | 'phase1_logout'
  | 'phase1_plan'
  | 'phase2_login'
  | 'phase2_test'
  | 'phase2_logout'
  | 'phase2_recap'
  | 'phase3_report'
  | 'authenticating'
  | 'analyzing'
  | 'planning'
  | 'testing'
  | 'sub_discovery'
  | 'reporting';

export type RunEventType =
  | 'run:started'
  | 'run:planning'
  | 'run:paused'
  | 'run:resumed'
  | 'run:cancelled'
  | 'agent:phase'
  | 'auth:required'
  | 'auth:resolved'
  | 'test_plan:ready'
  | 'scenario:created'
  | 'scenario:updated'
  | 'scenario:deleted'
  | 'run:progress'
  | 'step:observed'
  | 'step:acted'
  | 'signal:detected'
  | 'finding:created'
  | 'run:completed'
  | 'run:failed'
  | 'heartbeat';

export interface BaseRunEvent<TType extends RunEventType, TPayload> {
  type: TType;
  runId: string;
  timestamp: string;
  data: TPayload;
}

export type RunStartedEvent = BaseRunEvent<'run:started', { run: Run }>;

export type RunPlanningEvent = BaseRunEvent<'run:planning', { runId: string; message?: string }>;

export type RunPausedEvent = BaseRunEvent<'run:paused', { runId: string }>;

export type RunResumedEvent = BaseRunEvent<'run:resumed', { runId: string }>;

export type RunCancelledEvent = BaseRunEvent<'run:cancelled', { runId: string }>;

export type AgentPhaseEvent = BaseRunEvent<
  'agent:phase',
  {
    phase: AgentPhase;
    phaseNumber?: 1 | 2 | 3;
    title: string;
    detail?: string;
    url?: string;
    menus?: string[];
    testMode?: 'negative' | 'positive' | 'mixed';
    recording?: boolean;
    featureIndex?: number;
    featureTotal?: number;
    featureName?: string;
  }
>;

export type AuthRequiredEvent = BaseRunEvent<
  'auth:required',
  {
    url: string;
    message?: string;
    emailSelector?: string;
    passwordSelector?: string;
    submitSelector?: string;
  }
>;

export type AuthResolvedEvent = BaseRunEvent<
  'auth:resolved',
  {
    success: boolean;
    email?: string;
    message?: string;
  }
>;

export type TestPlanReadyEvent = BaseRunEvent<'test_plan:ready', { testPlan: TestPlan; scenarios?: Scenario[] }>;

export type ScenarioCreatedEvent = BaseRunEvent<'scenario:created', { scenario: Scenario }>;

export type ScenarioUpdatedEvent = BaseRunEvent<'scenario:updated', { scenario: Scenario }>;

export type ScenarioDeletedEvent = BaseRunEvent<'scenario:deleted', { scenarioId: string }>;

export type RunProgressEvent = BaseRunEvent<
  'run:progress',
  {
    currentStep: number;
    maxSteps: number;
    status: string;
    message?: string;
  }
>;

export type StepObservedEvent = BaseRunEvent<'step:observed', { step: Step }>;

export type StepActedEvent = BaseRunEvent<
  'step:acted',
  {
    step: Step;
    nextSelector?: string;
  }
>;

export type SignalDetectedEvent = BaseRunEvent<'signal:detected', { signal: Signal }>;

export type FindingCreatedEvent = BaseRunEvent<'finding:created', { finding: Finding }>;

export type RunCompletedEvent = BaseRunEvent<
  'run:completed',
  {
    run: Run;
    totalSteps: number;
    totalSignals: number;
    totalFindings: number;
  }
>;

export type RunFailedEvent = BaseRunEvent<'run:failed', { runId: string; error: string }>;

export type HeartbeatEvent = BaseRunEvent<'heartbeat', { count: number }>;

export type RunEvent =
  | RunStartedEvent
  | RunPlanningEvent
  | RunPausedEvent
  | RunResumedEvent
  | RunCancelledEvent
  | AgentPhaseEvent
  | AuthRequiredEvent
  | AuthResolvedEvent
  | TestPlanReadyEvent
  | ScenarioCreatedEvent
  | ScenarioUpdatedEvent
  | ScenarioDeletedEvent
  | RunProgressEvent
  | StepObservedEvent
  | StepActedEvent
  | SignalDetectedEvent
  | FindingCreatedEvent
  | RunCompletedEvent
  | RunFailedEvent
  | HeartbeatEvent;
