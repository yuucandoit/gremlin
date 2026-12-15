'use client';

import type { AgentPhase, Finding, Run, RunEvent, Scenario, Signal, Step } from '@gremlin/shared';
import { useEffect, useState } from 'react';
import { API_BASE } from './api';

export interface LiveAgentPhaseState {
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
  timestamp?: string;
}

export interface UseRunEventsState {
  run: Run | null;
  scenarios: Scenario[];
  steps: Step[];
  signals: Signal[];
  findings: Finding[];
  currentPhase?: LiveAgentPhaseState | null;
  discoveredMenus: string[];
  currentProgress?: {
    currentStep: number;
    maxSteps: number;
    message?: string;
  };
  isLive: boolean;
  authPrompt?: {
    url: string;
    message?: string;
    emailSelector?: string;
    passwordSelector?: string;
    submitSelector?: string;
  } | null;
  error?: string | null;
}

export function useRunEvents(runId: string, initialRun?: Run | null, initialScenarios?: Scenario[]) {
  const [state, setState] = useState<UseRunEventsState>({
    run: initialRun || null,
    scenarios: initialScenarios || [],
    steps: [],
    signals: [],
    findings: [],
    currentPhase: null,
    discoveredMenus: [],
    isLive: false,
    authPrompt: null,
    error: null,
  });

  useEffect(() => {
    if (!runId) return;

    let eventSource: EventSource | null = null;
    let isMounted = true;

    try {
      const url = `${API_BASE}/runs/${runId}/events`;
      eventSource = new EventSource(url);

      eventSource.onopen = () => {
        if (!isMounted) return;
        setState((prev) => ({ ...prev, isLive: true }));
      };

      eventSource.onerror = (e) => {
        if (!isMounted) return;
        // EventSource will auto-reconnect if server closes connection or run ends
      };

      const handleEvent = (event: MessageEvent) => {
        if (!isMounted) return;
        try {
          const runEvent: RunEvent = JSON.parse(event.data);

          switch (runEvent.type) {
            case 'run:started': {
              setState((prev) => ({
                ...prev,
                run: runEvent.data.run,
                isLive: true,
              }));
              break;
            }

            case 'run:planning': {
              setState((prev) => ({
                ...prev,
                run: prev.run ? { ...prev.run, status: 'planning' } : prev.run,
              }));
              break;
            }

            case 'agent:phase': {
              const incomingMenus = Array.isArray(runEvent.data.menus) ? runEvent.data.menus : [];
              setState((prev) => ({
                ...prev,
                currentPhase: {
                  phase: runEvent.data.phase,
                  phaseNumber: runEvent.data.phaseNumber,
                  title: runEvent.data.title,
                  detail: runEvent.data.detail,
                  url: runEvent.data.url,
                  menus: incomingMenus.length > 0 ? incomingMenus : prev.currentPhase?.menus,
                  testMode: runEvent.data.testMode,
                  recording: runEvent.data.recording,
                  featureIndex: runEvent.data.featureIndex,
                  featureTotal: runEvent.data.featureTotal,
                  featureName: runEvent.data.featureName,
                  timestamp: runEvent.timestamp,
                },
                discoveredMenus: incomingMenus.length > 0 ? incomingMenus : prev.discoveredMenus,
              }));
              break;
            }

            case 'test_plan:ready': {
              const testPlan = runEvent.data.testPlan;
              const scenarios = runEvent.data.scenarios || testPlan?.scenarios || [];
              setState((prev) => ({
                ...prev,
                run: prev.run ? { ...prev.run, testPlan } : prev.run,
                scenarios: scenarios.length > 0 ? scenarios : prev.scenarios,
              }));
              break;
            }

            case 'scenario:created': {
              const newScenario = runEvent.data.scenario;
              setState((prev) => {
                if (prev.scenarios.some((s) => s.id === newScenario.id)) return prev;
                return {
                  ...prev,
                  scenarios: [...prev.scenarios, newScenario].sort((a, b) => a.idx - b.idx),
                };
              });
              break;
            }

            case 'scenario:updated': {
              const updated = runEvent.data.scenario;
              setState((prev) => ({
                ...prev,
                scenarios: prev.scenarios.map((s) => (s.id === updated.id ? updated : s)),
              }));
              break;
            }

            case 'scenario:deleted': {
              const deletedId = runEvent.data.scenarioId;
              setState((prev) => ({
                ...prev,
                scenarios: prev.scenarios.filter((s) => s.id !== deletedId),
              }));
              break;
            }

            case 'run:paused': {
              setState((prev) => ({
                ...prev,
                run: prev.run ? { ...prev.run, status: 'paused' } : prev.run,
              }));
              break;
            }

            case 'run:resumed': {
              setState((prev) => ({
                ...prev,
                run: prev.run ? { ...prev.run, status: 'running' } : prev.run,
              }));
              break;
            }

            case 'auth:required': {
              setState((prev) => ({
                ...prev,
                authPrompt: runEvent.data,
              }));
              break;
            }

            case 'auth:resolved': {
              setState((prev) => ({
                ...prev,
                authPrompt: null,
              }));
              break;
            }

            case 'run:progress': {
              setState((prev) => ({
                ...prev,
                currentProgress: {
                  currentStep: runEvent.data.currentStep,
                  maxSteps: runEvent.data.maxSteps,
                  message: runEvent.data.message,
                },
              }));
              break;
            }

            case 'step:acted': {
              const newStep = runEvent.data.step;
              setState((prev) => {
                const existingIndex = prev.steps.findIndex((s) => s.id === newStep.id);
                const updatedSteps =
                  existingIndex >= 0
                    ? prev.steps.map((s, idx) => (idx === existingIndex ? newStep : s))
                    : [...prev.steps, newStep];

                return {
                  ...prev,
                  steps: updatedSteps.sort((a, b) => a.stepNumber - b.stepNumber),
                };
              });
              break;
            }

            case 'signal:detected': {
              const newSignal = runEvent.data.signal;
              setState((prev) => {
                if (prev.signals.some((s) => s.id === newSignal.id)) return prev;
                return {
                  ...prev,
                  signals: [...prev.signals, newSignal],
                };
              });
              break;
            }

            case 'finding:created': {
              const newFinding = runEvent.data.finding;
              setState((prev) => {
                if (prev.findings.some((f) => f.id === newFinding.id)) return prev;
                return {
                  ...prev,
                  findings: [...prev.findings, newFinding],
                };
              });
              break;
            }

            case 'run:completed': {
              setState((prev) => ({
                ...prev,
                run: runEvent.data.run,
                isLive: false,
              }));
              if (eventSource) eventSource.close();
              break;
            }

            case 'run:failed': {
              setState((prev) => ({
                ...prev,
                isLive: false,
                error: runEvent.data.error,
              }));
              if (eventSource) eventSource.close();
              break;
            }
          }
        } catch (err) {
          console.error('[useRunEvents] Failed parsing event data:', err);
        }
      };

      // Listen to generic messages and typed events
      eventSource.onmessage = handleEvent;
      eventSource.addEventListener('run:started', handleEvent as EventListener);
      eventSource.addEventListener('run:planning', handleEvent as EventListener);
      eventSource.addEventListener('agent:phase', handleEvent as EventListener);
      eventSource.addEventListener('test_plan:ready', handleEvent as EventListener);
      eventSource.addEventListener('scenario:created', handleEvent as EventListener);
      eventSource.addEventListener('scenario:updated', handleEvent as EventListener);
      eventSource.addEventListener('scenario:deleted', handleEvent as EventListener);
      eventSource.addEventListener('run:paused', handleEvent as EventListener);
      eventSource.addEventListener('run:resumed', handleEvent as EventListener);
      eventSource.addEventListener('auth:required', handleEvent as EventListener);
      eventSource.addEventListener('auth:resolved', handleEvent as EventListener);
      eventSource.addEventListener('run:progress', handleEvent as EventListener);
      eventSource.addEventListener('step:acted', handleEvent as EventListener);
      eventSource.addEventListener('signal:detected', handleEvent as EventListener);
      eventSource.addEventListener('finding:created', handleEvent as EventListener);
      eventSource.addEventListener('run:completed', handleEvent as EventListener);
      eventSource.addEventListener('run:failed', handleEvent as EventListener);
    } catch (err: any) {
      console.error('[useRunEvents] Connection failed:', err);
    }

    return () => {
      isMounted = false;
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [runId]);

  return state;
}
